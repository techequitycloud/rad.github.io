#!/usr/bin/env node
// Translate English pages into French with an AI model.
//
//   node scripts/i18n/translate.mjs docs/labs/Ghost_CloudRun.md ...
//   ... --from-stale [--include-missing] [--max N]     take the list from stale.mjs
//
// Options:
//   --dry-run        make NO model calls: print, per page, how it would be
//                    translated (sections reused / parts sent), the number of
//                    calls, and an approximate token count and cost.
//   --max-calls N    stop cleanly after N model calls (default 150). Pages not
//                    started are listed in the summary; a page cut off half-way
//                    keeps its previous French. 0 = no limit.
//   --max-usd N      stop cleanly once the tokens used cost N dollars (list price
//                    in PRICES; Vertex only; calls under way still finish).
//   --units          reuse the French of every paragraph, list item and table row the
//                    site already has, and send only the others, pages that need
//                    the fewest first (see units.mjs). Not with --force.
//   --units-file F   with --units: read and write the units translated so far (JSON),
//                    so that text paid for is not lost when its page fails.
//   --model ID       override TRANSLATE_MODEL.
//   --force          translate an explicitly named page even when its French is
//                    already up to date (default: skip it, it would cost a call
//                    and change nothing).
//   --max N          at most N pages.
//
// Providers (TRANSLATE_PROVIDER):
//   vertex     Gemini on Vertex AI (default). Env: VERTEX_PROJECT, VERTEX_LOCATION
//              (default global), TRANSLATE_MODEL (default gemini-3.5-flash-lite;
//              a larger model, e.g. gemini-3.8-flash, is opt-in with --model).
//              Auth: GOOGLE_ACCESS_TOKEN if set, else `gcloud auth print-access-token`
//              (asked for again every 5 minutes) -- in CI, gcloud is signed in through
//              Workload Identity Federation, so no key is stored anywhere.
//              Every request carries labels {caller: "docs-translate"}, so the
//              billing export attributes the spend.
//   anthropic  Claude. Env: ANTHROPIC_API_KEY, TRANSLATE_MODEL (default claude-sonnet-5).
// TRANSLATE_CONCURRENCY (default 10).
//
// Only what changed is sent. A STALE page (stale.mjs: the English moved on since
// the French was stamped) is split at its H2/H3 headings; every section whose
// English is byte-identical to the English the French was made from (read from
// git at the marker's commit, and only trusted when its sha256 matches the
// marker) keeps its existing French, and only the changed sections go to the
// model, adjacent changed sections in one call. A boilerplate edit to one table
// row of 351 module pages is then 351 calls of ~400 words rather than 569 calls
// of whole pages (measured with --dry-run: ~4x fewer input tokens, ~15x fewer
// output tokens). When the old English cannot be
// recovered, the French does not line up with it section for section, or most
// of the page changed, the whole page is translated as before.
//
// Each translation uses scripts/i18n/prompt.md as the system prompt, is
// stamped with its provenance marker, then run through the validator. A page
// that fails is retried once, whole, with the validator's errors; if it still
// fails, the previous French (if any) is restored and the page is reported,
// never written half-right. Writes a JSON summary to stdout.
import {existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {ROOT, frenchFor, readText, readMarker, sha12, markerLine, writeMarker, headCommit, analyse, englishIds, INLINE_CODE, multisetDiff, leftInEnglish, debris} from './lib.mjs';
import {checkFile} from './check.mjs';
import {assemble, batches, buildMemory, joinBatch, splitBatch, unitProblems} from './units.mjs';

const args = process.argv.slice(2);
const flagValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const PROVIDER = process.env.TRANSLATE_PROVIDER || 'vertex';
const MODEL = flagValue('--model') || process.env.TRANSLATE_MODEL || (PROVIDER === 'vertex' ? 'gemini-3.5-flash-lite' : 'claude-sonnet-5');
const MAX_CALLS = Number(flagValue('--max-calls') ?? 150);
const MAX_USD = Number(flagValue('--max-usd') ?? 0);
const UNITS = args.includes('--units');
const DRY_RUN = args.includes('--dry-run');
const FORCE = args.includes('--force');
/** Share of a page's words that may change before it is cheaper and safer to translate it whole. */
const INCREMENTAL_MAX_CHANGED = 0.6;
/** USD per 1M tokens (input, output), list price: for --dry-run, --max-usd and the cost in the summary. */
const PRICES = {
  'gemini-2.5-flash-lite': [0.1, 0.4],
  'gemini-2.5-flash': [0.3, 2.5],
  'gemini-2.5-pro': [1.25, 10],
  'claude-sonnet-5': [3, 15],
  // From third-party price lists; not confirmed on Google's own page (2026-12-31).
  'gemini-3.5-flash-lite': [0.3, 2.5],
};
const CONCURRENCY = Number(process.env.TRANSLATE_CONCURRENCY || 10);
const KEY = process.env.ANTHROPIC_API_KEY;
const VERTEX_PROJECT = process.env.VERTEX_PROJECT;
// Gemini 3.x is served only on the `global` location (NOT_FOUND in us-central1),
// and `global` has no regional host prefix: https://aiplatform.googleapis.com.
const VERTEX_LOCATION = process.env.VERTEX_LOCATION || 'global';
const VERTEX_HOST = VERTEX_LOCATION === 'global' ? 'aiplatform.googleapis.com' : `${VERTEX_LOCATION}-aiplatform.googleapis.com`;
// Small on purpose. With 4,500 words and splits only at H2, one lab part reached
// 10,000 words, and the lite model then left whole paragraphs in English: 82 of
// 111 pages failed for it in the run of 2026-12-31.
const CHUNK_WORDS = 1200;
/** Times one part is sent before the page gives up on it. */
const PIECE_TRIES = 3;
const RULES = readFileSync(path.join(ROOT, 'scripts/i18n/prompt.md'), 'utf8');

const SYSTEM = `${RULES}

## Output contract
Return ONLY the translated markdown of the part you are given: no preamble, no
commentary, and do not wrap it in a code fence. Do not write the provenance
marker; the tooling adds it. Translate every heading, paragraph, list item and
table cell: no English sentence may be left.`;

/** One model call: the provider's streamed text for this prompt. */
const callModel = (user) => (PROVIDER === 'vertex' ? callGemini(user) : callClaude(user));

/** Tokens the provider reported for this run (Vertex only). */
const spent = {input: 0, output: 0};
const spentUSD = () => (PRICES[MODEL] ? (spent.input * PRICES[MODEL][0] + spent.output * PRICES[MODEL][1]) / 1e6 : null);

let token = null;
let tokenAt = 0;
// gcloud hands out its cached token until that expires, so a token asked for at
// minute 45 can end at minute 60. Asking often costs nothing; keeping a token for
// 45 minutes failed 194 pages with 401 in the run of 2026-12-31.
function googleToken() {
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN;
  if (!token || Date.now() - tokenAt > 5 * 60 * 1000) {
    token = execFileSync('gcloud', ['auth', 'print-access-token'], {stdio: ['ignore', 'pipe', 'pipe']}).toString().trim();
    tokenAt = Date.now();
  }
  return token;
}

/** Read a server-sent-event stream, calling onData with each event's parsed JSON. */
async function readSse(res, onData) {
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, {stream: true}).replace(/\r\n/g, '\n');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const event = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = event.split('\n').find((l) => l.startsWith('data: '));
      if (data) onData(JSON.parse(data.slice(6)));
    }
  }
}

async function callGemini(user) {
  const url = `https://${VERTEX_HOST}/v1/projects/${VERTEX_PROJECT}/locations/${VERTEX_LOCATION}/publishers/google/models/${MODEL}:streamGenerateContent?alt=sse`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {authorization: `Bearer ${googleToken()}`, 'content-type': 'application/json'},
      body: JSON.stringify({
        systemInstruction: {parts: [{text: SYSTEM}]},
        contents: [{role: 'user', parts: [{text: user}]}],
        // Translation needs no reasoning: thinking off keeps the whole budget
        // for output and the cost to output tokens. Low temperature for a
        // faithful rather than creative rendering.
        generationConfig: {maxOutputTokens: 65535, temperature: 0.2, thinkingConfig: {thinkingBudget: 0}},
        // Attributes the spend in the billing export (cost review 2026-11-15).
        labels: {caller: 'docs-translate'},
      }),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      await new Promise((r) => setTimeout(r, 2 ** attempt * 2000));
      continue;
    }
    if (res.status === 401 && attempt < 4) {
      token = null;
      await new Promise((r) => setTimeout(r, attempt * 5000));
      continue;
    }
    if (!res.ok) throw new Error(`Vertex ${res.status}: ${(await res.text()).slice(0, 300)}`);
    let text = '';
    let finish = null;
    let usage = null;
    await readSse(res, (msg) => {
      usage = msg.usageMetadata ?? usage;
      const cand = msg.candidates?.[0];
      for (const p of cand?.content?.parts ?? []) if (p.text) text += p.text;
      if (cand?.finishReason) finish = cand.finishReason;
    });
    spent.input += usage?.promptTokenCount ?? 0;
    spent.output += (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
    if (finish && finish !== 'STOP') throw new Error(`Gemini stopped early: ${finish}`);
    return text.replace(/^\s*```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/, '$1');
  }
}

async function callClaude(user) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
      body: JSON.stringify({model: MODEL, max_tokens: 32000, stream: true, system: SYSTEM, messages: [{role: 'user', content: user}]}),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 2 ** attempt * 2000;
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (!res.ok) throw new Error(`API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    // Streamed so a long page does not hit the non-streaming request timeout.
    let text = '';
    let stop = null;
    const decoder = new TextDecoder();
    let buf = '';
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, {stream: true});
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const event = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const data = event.split('\n').find((l) => l.startsWith('data: '));
        if (!data) continue;
        const msg = JSON.parse(data.slice(6));
        if (msg.type === 'content_block_delta' && msg.delta?.type === 'text_delta') text += msg.delta.text;
        if (msg.type === 'message_delta') stop = msg.delta?.stop_reason ?? stop;
        if (msg.type === 'error') throw new Error(`API stream error: ${JSON.stringify(msg.error)}`);
      }
    }
    if (stop === 'max_tokens') throw new Error('output truncated (max_tokens)');
    return text.replace(/^\s*```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/, '$1');
  }
}

/** Split a page at H2 boundaries (outside code) into parts of at most ~CHUNK_WORDS. */
function chunk(text) {
  const words = (s) => s.split(/\s+/).filter(Boolean).length;
  if (words(text) <= CHUNK_WORDS) return [text];
  const lines = text.split('\n');
  const parts = [];
  let cur = [];
  let fence = null;
  let inFrontmatter = lines[0] === '---';
  lines.forEach((line, idx) => {
    if (inFrontmatter && idx > 0 && line === '---') inFrontmatter = false;
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) fence = fence ? (line.trim().startsWith(fence) ? null : fence) : f[1];
    if (!fence && !inFrontmatter && /^#{2,3} /.test(line) && words(cur.join('\n')) >= CHUNK_WORDS) {
      parts.push(cur.join('\n'));
      cur = [];
    }
    cur.push(line);
  });
  parts.push(cur.join('\n'));
  return parts;
}

/**
 * Take code out of the model's hands. Every fenced block and inline code span
 * becomes a placeholder (⟦Cn⟧ / ⟦In⟧) before the text is sent, and is put back
 * byte for byte afterwards. Models "helpfully" translate code comments and
 * string defaults -- the first Gemini pilot did on two pages of three -- and a
 * placeholder cannot be translated. It also shrinks the request.
 */
function maskCode(text) {
  const saved = [];
  const put = (kind, s) => `⟦${kind}${saved.push(s) - 1}⟧`;
  const lines = text.split('\n');
  const out = [];
  let fence = null;
  let buf = [];
  for (const line of lines) {
    const open = line.match(/^\s*(`{3,}|~{3,})/);
    if (!fence && open) {
      fence = open[1];
      buf = [line];
      continue;
    }
    if (fence) {
      buf.push(line);
      if (line.trim().startsWith(fence) && line.trim().replace(/[`~]/g, '') === '') {
        out.push(put('C', buf.join('\n')));
        fence = null;
      }
      continue;
    }
    out.push(line);
  }
  if (fence) out.push(put('C', buf.join('\n')));
  // Inline code, matched the way lib.mjs's validator reads it: per paragraph,
  // each table row on its own, so a span the English wraps across a line is
  // masked whole. Fenced blocks are already placeholders by now.
  const masked = out
    .join('\n')
    .split(/(\n[ \t]*\n)/)
    .map((para) => {
      // Units: a run of non-table lines, or one table row. Joined back with the
      // same '\n' that separated them, so the text is reproduced exactly.
      const units = [];
      let run = null;
      for (const line of para.split('\n')) {
        if (/^\s*\|/.test(line)) {
          if (run !== null) units.push(run.join('\n'));
          run = null;
          units.push(line);
        } else (run ??= []).push(line);
      }
      if (run !== null) units.push(run.join('\n'));
      return units.map((u) => u.replace(INLINE_CODE, (m) => put('I', m))).join('\n');
    })
    .join('');
  return {masked, saved};
}

function unmaskCode(text, saved) {
  return text.replace(/⟦([CI])(\d+)⟧/g, (m, _k, n) => (saved[Number(n)] !== undefined ? saved[Number(n)] : m));
}

/** Split a page at its H2 and H3 headings (outside code and frontmatter). Lossless: parts.join('\n') === text. */
function headingSections(text) {
  const lines = text.split('\n');
  const out = [[]];
  let fence = null;
  let inFrontmatter = lines[0] === '---';
  lines.forEach((line, idx) => {
    if (inFrontmatter && idx > 0 && line === '---') inFrontmatter = false;
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) fence = fence ? (line.trim().startsWith(fence) ? null : fence) : f[1];
    if (!fence && !inFrontmatter && /^#{2,3} /.test(line) && idx > 0) out.push([]);
    out.at(-1).push(line);
  });
  return out.map((l) => l.join('\n'));
}

const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

const git = (...a) => {
  try {
    return execFileSync('git', a, {cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20}).toString();
  } catch {
    return null;
  }
};

/**
 * The English the current French was made from, or null. Only trusted when its
 * sha256 matches the marker's. Tried at the marker's commit first, then back
 * through the file's recent history: a page stamped while its English edit was
 * still uncommitted records an older commit than the English it hashed.
 */
function previousEnglish(enRel, frText) {
  const m = readMarker(frText);
  if (!m?.sha || m.source !== enRel) return null;
  const commits = [m.commit, ...(git('rev-list', '-n', '20', 'HEAD', '--', enRel) ?? '').split('\n').filter(Boolean)];
  for (const c of commits) {
    const old = git('show', `${c}:${enRel}`);
    if (old !== null && sha12(old) === m.sha) return old;
  }
  return null;
}

/**
 * How to produce the French for one page: a list of pieces, each either kept
 * French text ({keep}) or English to translate ({en, ids}). Incremental when
 * the existing French lines up with the English it came from, section by
 * section; otherwise the whole page in CHUNK_WORDS parts.
 */
function planPage(enRel, {full = false} = {}) {
  const en = readText(enRel);
  const ids = englishIds(analyse(en).headings);
  const whole = () => {
    let off = 0;
    return {
      mode: 'full',
      pieces: chunk(en).map((part) => {
        const n = analyse(part).headings.length;
        const piece = {en: part, ids: ids.slice(off, off + n)};
        off += n;
        return piece;
      }),
    };
  };
  const frAbs = path.join(ROOT, frenchFor(enRel));
  if (full || !existsSync(frAbs)) return whole();
  const frText = readFileSync(frAbs, 'utf8');
  const old = previousEnglish(enRel, frText);
  if (old === null) return whole();

  const oldSecs = headingSections(old);
  const frSecs = headingSections(frText);
  if (oldSecs.length !== frSecs.length) return whole();
  // The French must line up with the old English: same headings per section,
  // carrying the old English ids.
  const oldIds = englishIds(analyse(old).headings);
  const frenchOf = new Map();
  let off = 0;
  for (let i = 0; i < oldSecs.length; i++) {
    const n = analyse(oldSecs[i]).headings.length;
    const frIds = analyse(frSecs[i]).headings.map((h) => h.id);
    if (frIds.length !== n || frIds.some((id, k) => id !== oldIds[off + k])) return whole();
    off += n;
    if (!frenchOf.has(oldSecs[i])) frenchOf.set(oldSecs[i], {fr: frSecs[i], ids: frIds});
  }

  const pieces = [];
  let changedWords = 0;
  off = 0;
  for (const sec of headingSections(en)) {
    const n = analyse(sec).headings.length;
    const secIds = ids.slice(off, off + n);
    off += n;
    const prior = frenchOf.get(sec);
    // Reuse only when the heading ids it carries are the ones this position
    // needs (a repeated heading text can slug differently elsewhere).
    if (prior && prior.ids.join('\n') === secIds.join('\n')) {
      pieces.push({keep: prior.fr});
      continue;
    }
    changedWords += wordCount(sec);
    const last = pieces.at(-1);
    if (last?.en !== undefined && wordCount(last.en) + wordCount(sec) <= CHUNK_WORDS) {
      last.en += '\n' + sec;
      last.ids.push(...secIds);
    } else pieces.push({en: sec, ids: [...secIds]});
  }
  if (changedWords > INCREMENTAL_MAX_CHANGED * wordCount(en)) return whole();
  return {mode: 'incremental', pieces};
}

const callsIn = (plan) => plan.pieces.filter((p) => p.en !== undefined).length;

function userPrompt(piece, {enRel, label, feedback}) {
  const masked = maskCode(piece.en);
  const text = [
    `Translate this English ${label} into French, following the rules.`,
    `Source file: ${enRel}`,
    piece.ids.length ? `Its headings, in order, must carry exactly these ids: ${piece.ids.map((i) => `{#${i}}`).join(' ')}` : '',
    'Tokens like ⟦C3⟧ and ⟦I12⟧ stand for code that is restored after translation: copy every one exactly, once, in the same place, and never translate or drop one.',
    feedback ? `A previous attempt failed validation. Fix these problems:\n${feedback}` : '',
    '<english>',
    masked.masked,
    '</english>',
  ].filter(Boolean).join('\n\n');
  return {text, masked: masked.masked, saved: masked.saved, maskedChars: masked.masked.length};
}

const pieceLabel = (plan, k, n) =>
  plan.mode === 'incremental'
    ? 'excerpt of a page (the rest of the page is already translated; translate only this excerpt)'
    : `page${n > 1 ? ` (part ${k + 1} of ${n}; translate only this part)` : ''}`;

class BudgetExhausted extends Error {}
const budget = {used: 0, reserved: 0};
/** Reserve n calls against --max-calls; false when they would exceed it. */
const reserve = (n) => {
  if (MAX_CALLS > 0 && budget.reserved + n > MAX_CALLS) return false;
  budget.reserved += n;
  return true;
};

/**
 * Write the expected {#id} onto each translated heading, in order. The ids are
 * derived from the English and handed to the model, but a small model copies
 * them imperfectly (task-4--observe--logging for task-4--observe-logging), and
 * one wrong id fails the page. Only when the piece has exactly as many headings
 * as ids: a different count means the structure itself changed, which the
 * validator must still reject.
 */
function stampIds(text, ids) {
  if (!ids || !ids.length) return text;
  const lines = text.split('\n');
  const at = [];
  let fence = null;
  lines.forEach((line, i) => {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (f && line.trim().startsWith(fence)) fence = null;
      return;
    }
    if (f) {
      fence = f[1];
      return;
    }
    if (/^#{1,6}\s+\S/.test(line)) at.push(i);
  });
  if (at.length !== ids.length) return text;
  at.forEach((i, k) => {
    const h = lines[i].match(/^(#{1,6})\s+(.*?)\s*$/);
    const title = h[2].replace(/\s*\{#[^}]*\}\s*$/, '').trim();
    lines[i] = `${h[1]} ${title} {#${ids[k]}}`;
  });
  return lines.join('\n');
}

/** A key the model added to the frontmatter (it likes sidebar_label) is dropped. */
function dropExtraKeys(en, fr) {
  const head = /^---\n([\s\S]*?)\n---\n/;
  const e = en.match(head);
  const f = fr.match(head);
  if (!e || !f) return fr;
  const keys = new Set([...e[1].matchAll(/^([\w-]+):/gm)].map((m) => m[1]));
  const kept = f[1].split('\n').filter((l) => !/^[\w-]+:/.test(l) || keys.has(l.match(/^[\w-]+/)[0]));
  return `---\n${kept.join('\n')}\n---\n` + fr.slice(f[0].length);
}

/**
 * What is wrong with one translated part, compared with its English; empty when
 * it is good. Lost or repeated code is reported by its token (sent and answer
 * are the masked texts), because the model never sees the code itself.
 */
function pieceProblems(en, fr, sent, answer) {
  let a, b;
  try {
    a = analyse(en);
    b = analyse(fr);
  } catch (e) {
    return [`unparseable: ${e.message}`];
  }
  const out = [];
  const list = (xs) => xs.slice(0, 5).map((x) => JSON.stringify(x).slice(0, 120)).join(', ');
  const keys = (x) => Object.keys(x.frontmatter).sort().join(', ');
  if (keys(a) !== keys(b)) out.push(`the frontmatter between the two --- lines must be kept, with exactly these keys: ${keys(a) || 'none'}`);
  if (a.headings.length !== b.headings.length) out.push(`it has ${b.headings.length} headings, the English has ${a.headings.length}`);
  if (a.blocks.join('\n') !== b.blocks.join('\n')) out.push('a code block token is missing, repeated or moved');
  if (a.tableRows !== b.tableRows) out.push(`it has ${b.tableRows} table rows, the English has ${a.tableRows}`);
  const tokens = (s) => s.match(/⟦[CI]\d+⟧/g) ?? [];
  const t = multisetDiff(tokens(sent), tokens(answer));
  if (t.missing.length) out.push(`these tokens are missing: ${t.missing.slice(0, 20).join(' ')}`);
  if (t.extra.length) out.push(`these tokens are there too often: ${t.extra.slice(0, 20).join(' ')}`);
  for (const [name, x, y] of [['inline code', a.inlineCode, b.inlineCode], ['link targets', a.links, b.links]]) {
    const d = multisetDiff(x, y);
    if (d.missing.length || d.extra.length) out.push(`${name} changed: missing ${list(d.missing)}; extra ${list(d.extra)}`);
  }
  const odd = debris(en, fr);
  if (odd.length) out.push(`it holds ${odd.slice(0, 3).join(' ')}, which is not in the English`);
  const left = leftInEnglish(fr);
  if (left.english >= 15) out.push(`these parts are still English, translate them: ${list(left.units)}`);
  return out;
}

/** Good parts of this run by their English, so that a page's second attempt pays only for the others. */
const goodParts = new Map();
/** Parts that used up their tries: a page's second attempt sends each of them once more, not three times. */
const hopeless = new Set();

async function translatePlan(enRel, plan, feedback, tally) {
  const toSend = plan.pieces.filter((p) => p.en !== undefined);
  const out = [];
  for (const piece of plan.pieces) {
    if (piece.keep !== undefined) {
      out.push(piece.keep);
      continue;
    }
    const key = piece.ids.join(' ') + '\n' + piece.en;
    let fr = goodParts.get(key);
    let problems = null;
    const first = hopeless.has(key) ? PIECE_TRIES : 1;
    for (let n = first; fr === undefined; n++) {
      if (n > first && !reserve(1)) throw new BudgetExhausted('max-calls reached');
      if (n > first) tally.reserved++;
      if (MAX_USD > 0 && spentUSD() >= MAX_USD) throw new BudgetExhausted('max-usd reached');
      if (MAX_CALLS > 0 && budget.used >= MAX_CALLS) throw new BudgetExhausted('max-calls reached');
      const u = userPrompt(piece, {enRel, label: pieceLabel(plan, toSend.indexOf(piece), toSend.length), feedback: problems?.join('\n') ?? feedback});
      budget.used++;
      tally.calls++;
      const answer = (await callModel(u.text)).replace(/\s+$/, '');
      const got = dropExtraKeys(piece.en, stampIds(unmaskCode(answer, u.saved), piece.ids));
      problems = pieceProblems(piece.en, got, u.masked, answer);
      if (!problems.length) goodParts.set(key, (fr = got));
      else if (n >= PIECE_TRIES) {
        hopeless.add(key);
        fr = got; // the page check decides
      }
    }
    // Keep the English piece's trailing blank lines, so the next section starts where it did.
    out.push(fr + piece.en.match(/\s*$/)[0]);
  }
  const text = out.join('\n');
  return text.endsWith('\n') ? text : text + '\n';
}

async function run(enRel, commit) {
  const frRel = frenchFor(enRel);
  const frAbs = path.join(ROOT, frRel);
  const previous = existsSync(frAbs) ? readFileSync(frAbs, 'utf8') : null;
  const stamp = (t) => writeMarker(t, markerLine(enRel, commit, sha12(readText(enRel)), /\.mdx$/.test(enRel)));
  let feedback = null;
  let mode = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    // The retry is always the whole page: a failed incremental result may have
    // failed because of the French it kept.
    const plan = planPage(enRel, {full: FORCE || attempt === 2});
    mode ??= plan.mode;
    const need = callsIn(plan);
    if (!reserve(need)) return restore(enRel, frAbs, previous, 'max-calls reached', {budget: true});
    if (MAX_USD > 0 && spentUSD() >= MAX_USD) return restore(enRel, frAbs, previous, 'max-usd reached', {budget: true});
    const tally = {calls: 0, reserved: need};
    try {
      const fr = stamp(await translatePlan(enRel, plan, feedback, tally));
      mkdirSync(path.dirname(frAbs), {recursive: true});
      writeFileSync(frAbs, fr);
      const r = checkFile(frRel);
      if (!r.errors.length) return {page: enRel, ok: true, mode, attempts: attempt, warnings: r.warnings};
      feedback = r.errors.join('\n');
    } catch (e) {
      if (e instanceof BudgetExhausted) return restore(enRel, frAbs, previous, e.message, {budget: true});
      feedback = null;
      if (attempt === 2) return restore(enRel, frAbs, previous, String(e.message || e));
    } finally {
      // Hand back what this attempt reserved but did not use (it threw part-way).
      budget.reserved -= tally.reserved - tally.calls;
    }
  }
  return restore(enRel, frAbs, previous, feedback);
}

function restore(enRel, frAbs, previous, why, {budget: cut = false} = {}) {
  if (previous !== null) writeFileSync(frAbs, previous);
  else if (existsSync(frAbs)) unlinkSync(frAbs);
  return {page: enRel, ok: false, budget: cut, error: why};
}

/** True when the page's French exists and was made from the current English. */
function upToDate(enRel) {
  const frAbs = path.join(ROOT, frenchFor(enRel));
  if (!existsSync(frAbs)) return false;
  const m = readMarker(readFileSync(frAbs, 'utf8'));
  return !!m?.sha && m.sha === sha12(readText(enRel));
}

// ---- arguments ----
const WITH_VALUE = new Set(['--max', '--max-calls', '--max-usd', '--model', '--units-file']);
let pages = [];
for (let i = 0; i < args.length; i++) {
  if (WITH_VALUE.has(args[i])) i++;
  else if (!args[i].startsWith('--')) pages.push(args[i]);
}
for (const f of ['--max', '--max-calls']) {
  const v = flagValue(f);
  if (v !== undefined && !/^\d+$/.test(v)) {
    console.error(`${f} needs a whole number`);
    process.exit(2);
  }
}
if (UNITS && FORCE) {
  console.error('--units reuses text, --force translates everything again: choose one');
  process.exit(2);
}
if (!(MAX_USD >= 0) || (MAX_USD > 0 && !(PROVIDER === 'vertex' && PRICES[MODEL]))) {
  console.error(`--max-usd needs a number, and works only for a Vertex model with a price in PRICES (${MODEL})`);
  process.exit(2);
}
let skippedUpToDate = [];
if (args.includes('--from-stale')) {
  const s = JSON.parse(execFileSync('node', ['scripts/i18n/stale.mjs', '--json'], {cwd: ROOT}).toString());
  pages = [...s.stale, ...(args.includes('--include-missing') ? s.missing : [])];
} else if (!FORCE) {
  skippedUpToDate = pages.filter(upToDate);
  pages = pages.filter((p) => !skippedUpToDate.includes(p));
}
const maxPages = flagValue('--max');
if (maxPages !== undefined) pages = pages.slice(0, Number(maxPages));

// ---- --units ----
const enPagesWithFrench = () =>
  execFileSync('git', ['ls-files', 'docs'], {cwd: ROOT}).toString().split('\n').filter((f) => /\.mdx?$/.test(f));
const idsOf = (enRel) => englishIds(analyse(readText(enRel)).headings);

/** Send units in batches; what comes back good goes into memory. Smaller batches each round. */
async function translateUnits(units, memory, fresh) {
  let left = units;
  const why = new Map();
  for (const size of [900, 300, 80]) {
    const queue = batches(left, size);
    if (!queue.length) return;
    await Promise.all(
      Array.from({length: Math.min(CONCURRENCY, queue.length)}, async () => {
        while (queue.length) {
          if ((MAX_USD > 0 && spentUSD() >= MAX_USD) || (MAX_CALLS > 0 && budget.used >= MAX_CALLS)) return;
          const batch = queue.shift();
          const m = maskCode(joinBatch(batch));
          const notes = batch.map((u, i) => (why.has(u) ? `⟪U${i + 1}⟫: ${why.get(u)}` : '')).filter(Boolean);
          budget.used++;
          let answer;
          try {
            answer = await callModel(
              [
                'Translate these pieces of English documentation pages into French, following the rules.',
                'Each piece begins with a line such as ⟪U3⟫. Copy that line, then give the French of that piece. Give every piece exactly once, in order, and do not join or split pieces. Keep the form of each piece: a heading stays a heading of the same level without an id, a list item keeps its marker and indentation, a table row stays one line with the same cells. The pieces may come from different places, so do not add linking words.',
                'Tokens like ⟦C3⟧ and ⟦I12⟧ stand for code that is restored after translation: copy every one exactly, once, inside its own piece.',
                notes.length ? `An earlier translation of some pieces was refused:\n${notes.join('\n')}` : '',
                '<english>',
                m.masked,
                '</english>',
              ].filter(Boolean).join('\n\n'),
            );
          } catch (e) {
            console.error(`call failed: ${String(e.message || e).split('\n')[0]}`);
            continue;
          }
          const got = splitBatch(unmaskCode(answer.replace(/<\/?english>/g, ''), m.saved));
          batch.forEach((u, i) => {
            let f = got.get(i + 1);
            if (f === undefined) return void why.set(u, 'it was missing');
            f = u.match(/^\s*/)[0] + f.trimStart();
            if (/^---\n/.test(u)) f = dropExtraKeys(u + '\n', f + '\n').trimEnd();
            if (/^#{1,6} /.test(f)) f = f.replace(/\s*\{#[^}]*\}\s*$/, '');
            const bad = unitProblems(u, f);
            if (bad.length) return void why.set(u, bad.join('; '));
            memory.set(u, f);
            fresh.set(u, f);
          });
        }
      }),
    );
    left = left.filter((u) => !memory.has(u));
  }
}

if (UNITS) {
  const {memory, own} = buildMemory(enPagesWithFrench());
  const file = flagValue('--units-file');
  const fresh = new Map(file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);
  for (const [u, f] of fresh) if (!unitProblems(u, f).length) memory.set(u, f);
  const need = (p) => assemble(readText(p), idsOf(p), memory, own.get(p)).missing;
  const size = new Map(pages.map((p) => [p, wordCount(need(p).join(' '))]));
  pages.sort((a, b) => size.get(a) - size.get(b));
  if (DRY_RUN) {
    const once = new Set(pages.flatMap(need));
    for (const p of pages) console.log(`${p}: ${size.get(p)} words to send`);
    console.log(JSON.stringify({pages: pages.length, ready: pages.filter((p) => !size.get(p)).length, unitsKnown: memory.size, unitsToSend: once.size, wordsToSend: wordCount([...once].join(' '))}, null, 2));
    process.exit(0);
  }
  const commit = headCommit();
  const results = [];
  let stopped = null;
  for (let at = 0; at < pages.length && !stopped; at += 25) {
    const group = pages.slice(at, at + 25);
    await translateUnits([...new Set(group.flatMap(need))], memory, fresh);
    if (file) writeFileSync(file, JSON.stringify([...fresh], null, 1));
    if (MAX_USD > 0 && spentUSD() >= MAX_USD) stopped = 'max-usd';
    else if (MAX_CALLS > 0 && budget.used >= MAX_CALLS) stopped = 'max-calls';
    for (const enRel of group) {
      const en = readText(enRel);
      const {missing, text} = assemble(en, idsOf(enRel), memory, own.get(enRel));
      if (missing.length) {
        if (!stopped) results.push({page: enRel, ok: false, error: `${missing.length} unit(s) without a good translation: ${missing.slice(0, 3).map((u) => JSON.stringify(u.slice(0, 80))).join(', ')}`});
        continue;
      }
      const frAbs = path.join(ROOT, frenchFor(enRel));
      const previous = existsSync(frAbs) ? readFileSync(frAbs, 'utf8') : null;
      mkdirSync(path.dirname(frAbs), {recursive: true});
      writeFileSync(frAbs, writeMarker(text, markerLine(enRel, commit, sha12(en), /\.mdx$/.test(enRel))));
      const r = checkFile(frenchFor(enRel));
      results.push(r.errors.length ? restore(enRel, frAbs, previous, r.errors.join('\n')) : {page: enRel, ok: true, warnings: r.warnings});
    }
  }
  for (const r of results) console.error(`${r.ok ? 'ok  ' : 'FAIL'} ${r.page}${r.ok ? '' : ` -- ${r.error.split('\n')[0]}`}`);
  const done = new Set(results.map((r) => r.page));
  console.log(
    JSON.stringify(
      {
        provider: PROVIDER,
        model: MODEL,
        requested: pages.length,
        translated: results.filter((r) => r.ok).length,
        incremental: results.filter((r) => r.ok).length,
        calls: budget.used,
        stoppedBy: stopped,
        inputTokens: spent.input,
        outputTokens: spent.output,
        costUSD: spentUSD() === null ? null : Number(spentUSD().toFixed(2)),
        maxUSD: MAX_USD || null,
        notTranslated: pages.filter((p) => !done.has(p)),
        failed: results.filter((r) => !r.ok),
      },
      null,
      2,
    ),
  );
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}

if (DRY_RUN) {
  // No model calls: the plan for each page, and what running it would cost.
  const price = PRICES[MODEL];
  let calls = 0;
  let inTok = 0;
  let outTok = 0;
  let withinBudget = 0;
  const modes = {full: 0, incremental: 0};
  for (const page of pages) {
    const plan = planPage(page, {full: FORCE});
    const n = callsIn(plan);
    modes[plan.mode]++;
    const sent = plan.pieces.filter((p) => p.en !== undefined);
    let pin = 0;
    let pout = 0;
    sent.forEach((piece, k) => {
      const u = userPrompt(piece, {enRel: page, label: pieceLabel(plan, k, sent.length)});
      // ~4 characters a token; French output runs ~20% longer than the English.
      pin += Math.ceil((SYSTEM.length + u.text.length) / 4);
      pout += Math.ceil((u.maskedChars * 1.2) / 4);
    });
    if (MAX_CALLS === 0 || calls + n <= MAX_CALLS) withinBudget++;
    calls += n;
    inTok += pin;
    outTok += pout;
    const kept = plan.pieces.filter((p) => p.keep !== undefined).length;
    const words = sent.map((p) => wordCount(p.en));
    console.log(`${page}: ${plan.mode}, ${n} call(s)${plan.mode === 'incremental' ? `, ${kept} section(s) kept` : ''}, words sent ${words.join('+') || 0}`);
  }
  const cost = price ? (inTok * price[0] + outTok * price[1]) / 1e6 : null;
  console.log('');
  console.log(
    JSON.stringify(
      {
        dryRun: true,
        provider: PROVIDER,
        model: MODEL,
        pages: pages.length,
        skippedUpToDate: skippedUpToDate.length,
        modes,
        calls,
        maxCalls: MAX_CALLS || null,
        pagesWithinMaxCalls: withinBudget,
        approxInputTokens: inTok,
        approxOutputTokens: outTok,
        approxCostUSD: cost === null ? `unknown (no price for ${MODEL})` : Number(cost.toFixed(2)),
        note: 'Estimate for one attempt per page; a validation retry re-sends the whole page.',
      },
      null,
      2,
    ),
  );
  process.exit(0);
}
if (PROVIDER === 'anthropic' && !KEY) {
  console.error('ANTHROPIC_API_KEY is not set');
  process.exit(2);
}
if (PROVIDER === 'vertex' && !VERTEX_PROJECT) {
  console.error('VERTEX_PROJECT is not set');
  process.exit(2);
}
const commit = headCommit();
const results = [];
let next = 0;
let stopped = null;
await Promise.all(
  Array.from({length: Math.min(CONCURRENCY, pages.length)}, async () => {
    while (!stopped && next < pages.length) {
      const page = pages[next++];
      const r = await run(page, commit);
      results.push(r);
      if (r.budget) {
        stopped = r.error.split(' ')[0];
        console.error(`stop ${page} -- ${r.error}`);
      } else console.error(`${r.ok ? 'ok  ' : 'FAIL'} ${page}${r.ok ? ` (${r.mode})` : ` -- ${String(r.error).split('\n')[0]}`}`);
    }
  }),
);
const done = new Set(results.filter((r) => !r.budget).map((r) => r.page));
const notTranslated = pages.filter((p) => !done.has(p));
console.log(
  JSON.stringify(
    {
      provider: PROVIDER,
      model: MODEL,
      requested: pages.length,
      skippedUpToDate: skippedUpToDate.length,
      translated: results.filter((r) => r.ok).length,
      incremental: results.filter((r) => r.ok && r.mode === 'incremental').length,
      calls: budget.used,
      maxCalls: MAX_CALLS || null,
      stoppedBy: stopped,
      inputTokens: spent.input,
      outputTokens: spent.output,
      costUSD: spentUSD() === null ? null : Number(spentUSD().toFixed(2)),
      maxUSD: MAX_USD || null,
      notTranslated,
      failed: results.filter((r) => !r.ok && !r.budget),
    },
    null,
    2,
  ),
);
if (stopped) console.error(`Stopped at --${stopped}: ${notTranslated.length} page(s) not translated; run again to continue.`);
process.exit(results.some((r) => !r.ok && !r.budget) ? 1 : 0);
