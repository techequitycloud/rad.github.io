// Shared helpers for the French translation tooling (check, stale, translate).
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import grayMatter from 'gray-matter';
import GithubSlugger from 'github-slugger';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
export const DOCS_FR = 'i18n/fr/docusaurus-plugin-content-docs/current';
export const PAGES_FR = 'i18n/fr/docusaurus-plugin-content-pages';

/** Sections whose pages are translated. */
export const SECTIONS = ['guides', 'design', 'certification', 'labs', 'modules'];

/** English source path (repo-relative) for a French file, or null. */
export function englishFor(frPath) {
  if (frPath.startsWith(DOCS_FR + '/')) return 'docs/' + frPath.slice(DOCS_FR.length + 1);
  if (frPath.startsWith(PAGES_FR + '/')) return 'src/pages/' + frPath.slice(PAGES_FR.length + 1);
  return null;
}

/** French path for an English source path. */
export function frenchFor(enPath) {
  if (enPath.startsWith('docs/')) return DOCS_FR + '/' + enPath.slice('docs/'.length);
  if (enPath.startsWith('src/pages/')) return PAGES_FR + '/' + enPath.slice('src/pages/'.length);
  return null;
}

export const sha12 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/** Current HEAD commit, short. */
export const headCommit = () => execFileSync('git', ['rev-parse', '--short', 'HEAD'], {cwd: ROOT}).toString().trim();

const MARKER = /<!--\s*translated-from:\s*(\S+)\s*@\s*([0-9a-f]+)(?:\s+sha256:([0-9a-f]+))?\s*-->|\{\/\*\s*translated-from:\s*(\S+)\s*@\s*([0-9a-f]+)(?:\s+sha256:([0-9a-f]+))?\s*\*\/\}/;

/**
 * gray-matter runs the code of a page that begins with "---js" (its JavaScript
 * engine calls eval). These scripts parse text written by a model, on a runner
 * that is signed in to Google Cloud, so only plain "---" YAML is accepted.
 */
const noCode = () => {
  throw new Error('only YAML frontmatter is allowed');
};
export function frontMatter(text) {
  if (/^\uFEFF?---[ \t]*[^\s-]/.test(text)) noCode();
  return grayMatter(text, {language: 'yaml', engines: {javascript: noCode, js: noCode, coffee: noCode, json: noCode}});
}

/**
 * Debris a small model leaves in French text and the English does not have: a
 * word in another script, a tag such as <bos> or an open brace (both break the
 * build: MDX reads them as code), a placeholder of translate.mjs. Code is not looked at; it is compared elsewhere.
 */
export function debris(enText, frText) {
  const plain = (t) => stripHtmlComments(splitFences(t).prose).replace(INLINE_CODE, ' ').replace(/\{#[^}\n]*\}|\{\/\*[\s\S]*?\*\/\}|\\\{/g, ' ');
  const en = plain(enText);
  const found = plain(frText).match(
    /[\p{Script=Cyrillic}\p{Script=Han}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Greek}]+|<\/?[A-Za-z][\w-]*|\{[^}\n]{0,40}|[⟦⟧⟪⟫\uFFFD]/gu,
  );
  return [...new Set(found ?? [])].filter((x) => !en.includes(x));
}

/** {source, commit, sha} from a French file's provenance marker, or null. */
export function readMarker(text) {
  const m = text.match(MARKER);
  if (!m) return null;
  return m[1] ? {source: m[1], commit: m[2], sha: m[3] ?? null} : {source: m[4], commit: m[5], sha: m[6] ?? null};
}

export const markerLine = (source, commit, sha, mdx) =>
  mdx ? `{/* translated-from: ${source} @ ${commit} sha256:${sha} */}` : `<!-- translated-from: ${source} @ ${commit} sha256:${sha} -->`;

/** Replace (or insert after the frontmatter) the provenance marker. */
export function writeMarker(text, line) {
  if (MARKER.test(text)) return text.replace(MARKER, line);
  const fm = text.match(/^---\n[\s\S]*?\n---\n/);
  return fm ? fm[0] + '\n' + line + '\n' + text.slice(fm[0].length) : line + '\n\n' + text;
}

/**
 * Split a markdown body into prose and fenced code. Code is returned verbatim
 * so callers can compare it byte for byte; prose has code removed so a "#"
 * inside a shell block is never mistaken for a heading.
 */
export function splitFences(body) {
  const lines = body.split('\n');
  const prose = [];
  const blocks = [];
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
        blocks.push(buf.join('\n'));
        fence = null;
      }
      continue;
    }
    prose.push(line);
  }
  if (fence) blocks.push(buf.join('\n'));
  return {prose: prose.join('\n'), blocks};
}

const stripHtmlComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

/**
 * Inline code spans, matched the way CommonMark does: a span may continue
 * across a line break inside a paragraph (the break renders as a space), but
 * never across a blank line, and it opens and closes with the same number of
 * backticks. Matching one line at a time paired the wrong backticks wherever
 * the English wrapped a span (`stateful_pvc_enabled =` / `true`), turning the
 * prose between them into "code" -- 112 false failures in the first bulk run.
 * Whitespace inside a span is normalised so a span wrapped differently in
 * French still compares equal.
 */
export const INLINE_CODE = /(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g;
export function inlineCodeSpans(prose) {
  // Paragraphs end at a blank line; a TABLE ROW is always its own unit (a span
  // never crosses rows), so a stray backtick in one cell cannot pair with a
  // backtick rows away. Whitespace inside a span is ignored for comparison: a
  // span the English wrapped as `a.` / `b` and the French wrote as `a.b` is the
  // same code.
  const units = prose.split(/\n[ \t]*\n/).flatMap((para) => {
    const out = [];
    let run = null;
    for (const line of para.split('\n')) {
      if (/^\s*\|/.test(line)) {
        if (run !== null) out.push(run.join('\n'));
        run = null;
        out.push(line);
      } else (run ??= []).push(line);
    }
    if (run !== null) out.push(run.join('\n'));
    return out;
  });
  return units.flatMap((u) => [...u.matchAll(INLINE_CODE)].map((m) => m[2].replace(/\s+/g, '')));
}

/** Everything the validator compares, extracted from one markdown file. */
export function analyse(text) {
  const parsed = frontMatter(text);
  const {prose, blocks} = splitFences(parsed.content);
  const clean = stripHtmlComments(prose);
  const headings = [];
  for (const line of clean.split('\n')) {
    const h = line.match(/^(#{1,6})\s+(.*?)\s*$/);
    if (!h) continue;
    const idm = h[2].match(/\s*\{#([^}]+)\}\s*$/);
    headings.push({level: h[1].length, text: idm ? h[2].slice(0, idm.index).trim() : h[2].trim(), id: idm ? idm[1] : null});
  }
  const inlineCode = inlineCodeSpans(clean);
  const links = [
    ...[...clean.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]),
    ...[...clean.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)].map((m) => m[1]),
  ];
  const tableRows = clean.split('\n').filter((l) => /^\s*\|.*\|\s*$/.test(l)).length;
  const words = clean.replace(/`[^`]*`/g, ' ').split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
  const numbers = [...clean.replace(/`[^`]*`/g, ' ').matchAll(/\d[\d,.   ]*\d|\d/g)]
    // Thousands separators go first (English 1,000 and French 1 000 both become
    // 1000); a comma left after that is a French decimal, so 0,5 compares as 0.5.
    .map((m) => m[0].replace(/(\d)[,   ](?=\d{3}\b)/g, '$1').replace(/\s+/g, '').replace(/(\d),(\d)/g, '$1.$2'));
  return {frontmatter: parsed.data, headings, blocks, inlineCode, links, tableRows, words, numbers};
}

// Common words that belong to one of the two languages only ("on", "a" and the
// like are both, so they are left out).
const EN_WORDS = new Set('the and of to is are for with that this from your you it when which into by be not have can will its'.split(' '));
const FR_WORDS = new Set("le la les des du et est sont pour avec que cette ce dans votre vous une un sur quand qui par pas être peut au aux en l d n s c qu".split(' '));

/**
 * Prose of a French page that is still English: paragraphs, list items, table
 * rows and headings of at least 8 words with clearly more English than French
 * words. A model sometimes hands a page back untranslated, and every
 * structural check passes then, because an English copy has the right
 * structure. Returns the words in such units, all words, and the units.
 */
export function leftInEnglish(text) {
  const {prose} = splitFences(frontMatter(text).content);
  const clean = stripHtmlComments(prose)
    .replace(/^(?:import|export)\s[\s\S]*?(?=\n\s*\n|$(?![\s\S]))/gm, ' ') // MDX: code, not prose
    .replace(INLINE_CODE, ' ')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{#[^}]*\}/g, ' ');
  let english = 0;
  let total = 0;
  const units = [];
  for (const unit of clean.split(/\n\s*\n|\n(?=\s*(?:[-*|#]|\d+\.))/)) {
    const words = unit.toLowerCase().match(/\p{L}+/gu) ?? [];
    if (words.length < 8) continue;
    total += words.length;
    const en = words.filter((w) => EN_WORDS.has(w)).length;
    const fr = words.filter((w) => FR_WORDS.has(w)).length;
    if (en >= 2 && en > 2 * fr) {
      english += words.length;
      units.push(unit.trim().replace(/\s+/g, ' '));
    }
  }
  return {english, total, units};
}

/** Docusaurus/github-slugger ids for the English headings, in page order. */
export function englishIds(headings) {
  const slugger = new GithubSlugger();
  return headings.map((h) => h.id ?? slugger.slug(h.text));
}

export const readText = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

/** Multiset difference, for "these were dropped / these appeared" reports. */
export function multisetDiff(a, b) {
  const count = new Map();
  for (const x of a) count.set(x, (count.get(x) ?? 0) + 1);
  for (const x of b) count.set(x, (count.get(x) ?? 0) - 1);
  const missing = [];
  const extra = [];
  for (const [k, v] of count) {
    if (v > 0) missing.push(k);
    if (v < 0) extra.push(k);
  }
  return {missing, extra};
}
