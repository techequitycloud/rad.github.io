// Splits a page into units (a heading, a paragraph, a list item, a table row, a
// code block) and remembers the French of every unit the site already has, so
// that translate.mjs --units sends only text that was never translated. The labs
// share most of their text: on 2026-12-31 this covered 45% of the stale pages.
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {ROOT, analyse, debris, frenchFor, leftInEnglish, multisetDiff, readMarker, readText, sha12, INLINE_CODE} from './lib.mjs';

/** Lossless: splitUnits(t).join('\n') === t. Blank lines are units of their own. */
export function splitUnits(text) {
  const out = [];
  let cur = [];
  let fence = null;
  const flush = () => {
    if (cur.length) out.push(cur.join('\n'));
    cur = [];
  };
  const lines = text.split('\n');
  let head = lines[0] === '---' && lines.indexOf('---', 1) > 0;
  lines.forEach((l, i) => {
    if (head) {
      cur.push(l);
      if (i > 0 && l === '---') {
        head = false;
        flush();
      }
      return;
    }
    const m = l.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      cur.push(l);
      if (m && l.trim().startsWith(fence) && !l.trim().replace(/[`~]/g, '')) {
        fence = null;
        flush();
      }
      return;
    }
    if (m) {
      flush();
      fence = m[1];
      cur.push(l);
    } else if (!l.trim() || /^\s*\|/.test(l) || /^#{1,6} /.test(l)) {
      flush();
      out.push(l);
    } else {
      if (/^\s*([-*+]|\d+\.) /.test(l)) flush();
      cur.push(l);
    }
  });
  flush();
  return out;
}

export function kindOf(u) {
  if (!u.trim()) return 'blank';
  if (/^\s*(`{3,}|~{3,})/.test(u)) return 'code';
  if (/^---\n/.test(u)) return 'head';
  if (/^\s*\|/.test(u)) return 'row';
  const h = u.match(/^#{1,6}(?= )/);
  if (h) return h[0];
  return /^\s*([-*+]|\d+\.) /.test(u) ? 'item' : 'text';
}

/** True when there is nothing to translate: no word left once code, links and tags are gone. */
export function isVerbatim(u) {
  const k = kindOf(u);
  if (k === 'blank' || k === 'code') return true;
  if (k === 'head') return false;
  if (/^(import|export) .*from |^<!--[\s\S]*-->$/.test(u.trim())) return true;
  return !/\p{L}{2,}/u.test(u.replace(INLINE_CODE, ' ').replace(/\]\([^)]*\)/g, ']').replace(/<[^>]+>/g, ' ').replace(/https?:\/\/\S+/g, ' '));
}

const dropId = (u) => (/^#{1,6} /.test(u) ? u.replace(/\s*\{#[^}]*\}\s*$/, '') : u);
const withoutMarker = (t) => t.replace(/<!-- translated-from:.*?-->\n*|\{\/\* translated-from:.*?\*\/\}\n*/g, '');

/** What is wrong with one unit's French; empty when it is good. */
export function unitProblems(en, fr) {
  const out = [];
  if (kindOf(en) !== kindOf(fr) || splitUnits(fr).length !== 1) return ['its form changed (heading level, list item, table row, or a blank line was added)'];
  const lead = (u) => u.match(/^\s*(?:[-*+] |\d+\. )?/)[0];
  if (lead(en) !== lead(fr)) out.push('its indentation or list marker changed');
  let a, b;
  try {
    a = analyse(en);
    b = analyse(fr);
  } catch (e) {
    return [`unparseable: ${e.message}`];
  }
  const keys = (x) => Object.keys(x.frontmatter).sort().join(',');
  if (keys(a) !== keys(b)) out.push(`the keys must be ${keys(a)}`);
  if (a.tableRows !== b.tableRows) out.push('it is no longer one table row');
  const cells = (u) => u.replace(INLINE_CODE, 'x').replace(/\\\|/g, '').split('|').length;
  if (kindOf(en) === 'row' && cells(en) !== cells(fr)) out.push('its number of cells changed');
  for (const [name, x, y] of [['code', a.inlineCode, b.inlineCode], ['link targets', a.links, b.links]]) {
    const d = multisetDiff(x, y);
    if (d.missing.length || d.extra.length) out.push(`${name} missing: ${d.missing.length}, added: ${d.extra.length}`);
  }
  const odd = debris(en, fr);
  if (odd.length) out.push(`it holds ${odd.slice(0, 3).join(' ')}, which is not in the English`);
  if (leftInEnglish(fr).units.length) out.push('it is still English');
  return out;
}

const git = (...a) => {
  try {
    return execFileSync('git', a, {cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20}).toString();
  } catch {
    return null;
  }
};

/**
 * memory: English unit -> its French, from every page whose French lines up with
 * the English it was made from. own: page -> the same for that page alone, which
 * comes first, so that a page keeps its wording.
 */
export function buildMemory(enPages) {
  const seen = new Map();
  const own = new Map();
  for (const rel of enPages) {
    const frAbs = path.join(ROOT, frenchFor(rel));
    if (!existsSync(frAbs) || !existsSync(path.join(ROOT, rel))) continue;
    const fr = readFileSync(frAbs, 'utf8');
    const m = readMarker(fr);
    if (!m?.sha || m.source !== rel) continue;
    let en = readText(rel);
    if (sha12(en) !== m.sha) {
      const commits = [m.commit, ...(git('rev-list', '-n', '20', 'HEAD', '--', rel) ?? '').split('\n').filter(Boolean)];
      en = null;
      for (const c of commits) {
        const old = git('show', `${c}:${rel}`);
        if (old !== null && sha12(old) === m.sha) {
          en = old;
          break;
        }
      }
      if (en === null) continue;
    }
    const a = splitUnits(withoutMarker(en)).filter((u) => u.trim());
    const b = splitUnits(withoutMarker(fr)).filter((u) => u.trim());
    if (a.length !== b.length || a.some((u, i) => kindOf(u) !== kindOf(b[i]))) continue;
    a.forEach((u, i) => {
      if (isVerbatim(u)) return;
      const f = dropId(b[i]);
      if (!unitProblems(u, f).length) (own.get(rel) ?? own.set(rel, new Map()).get(rel)).set(u, f);
      // The header holds the page's own title and description: never shared.
      if (kindOf(u) === 'head') return;
      const c = seen.get(u) ?? seen.set(u, new Map()).get(u);
      c.set(f, (c.get(f) ?? 0) + 1);
    });
  }
  const memory = new Map();
  for (const [en, c] of seen) {
    // The most frequent rendering that passes the check.
    const best = [...c].sort((x, y) => y[1] - x[1]).find(([f]) => !unitProblems(en, f).length);
    if (best) memory.set(en, best[0]);
  }
  return {memory, own};
}

/** The French page, or the units that are still missing. ids: the English heading ids, in order. */
export function assemble(enText, ids, memory, own) {
  const missing = [];
  let h = 0;
  const out = splitUnits(enText).map((u) => {
    let f = isVerbatim(u) ? u : own?.get(u) ?? memory.get(u);
    if (f === undefined) missing.push(u);
    if (/^#{1,6} /.test(u)) f = `${dropId(f ?? u)} {#${ids[h++]}}`;
    return f ?? u;
  });
  return {missing, text: out.join('\n')};
}

const words = (s) => s.split(/\s+/).filter(Boolean).length;

/** Groups of units, each about size words. */
export function batches(units, size) {
  const out = [];
  let n = Infinity;
  for (const u of units) {
    if (n + words(u) > size) {
      out.push([]);
      n = 0;
    }
    out.at(-1).push(u);
    n += words(u);
  }
  return out;
}

export const joinBatch = (units) => units.map((u, i) => `⟪U${i + 1}⟫\n${u}`).join('\n\n');

/** The answer's units by number. A number given twice is left out. */
export function splitBatch(text) {
  const out = new Map();
  const twice = new Set();
  const parts = text.split(/^[ \t]*⟪U(\d+)⟫[ \t]*\n?/m);
  for (let i = 1; i < parts.length; i += 2) {
    const n = Number(parts[i]);
    if (out.has(n)) twice.add(n);
    out.set(n, parts[i + 1].replace(/^\n+/, '').replace(/\s+$/, ''));
  }
  for (const n of twice) out.delete(n);
  return out;
}
