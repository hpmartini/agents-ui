/**
 * What a Cmd-click or middle click on running text means: the URL or file path under the pointer.
 * Pure string work first (`findTextLinks`, `readTextLink`), then the DOM side that reads the text
 * line under the pointer. Nothing is written into the page: long logs keep their nodes and heights.
 */
import { findFilePaths } from './fileLinks';

/** One reading of a path in text: spaces do not say where it ends, only the file system does */
export interface PathReading {
  path: string;
  line?: number;
  col?: number;
}
export type TextLink = { start: number; end: number } & (
  | { kind: 'url'; url: string }
  | ({
      kind: 'path';
      /** Longer readings of the same text (`My Plan.pdf`), longest first; the first that exists wins */
      candidates?: PathReading[];
      /** The text may just as well be no path at all: a miss is no error */
      guess?: boolean;
    } & PathReading)
);

// any scheme: one that may not open is refused aloud (`openLink`), not passed over in silence
// (without slashes only the known ones: `note:this` is prose, `data:null` a field)
const URL_RE =
  /\b(?:[a-z][a-z0-9+.-]*:\/\/|(?:mailto|javascript|vbscript|blob|about|tel|sms|facetime):|data:(?=,|[\w.+-]+\/)|file:(?=\/))[^\s<>"'`]+/gi;
// a dev server as agents write it, without its scheme
const LOCAL_RE = /(?<![\w./@-])(?:localhost|127\.0\.0\.1):\d{2,5}(?:\/[^\s<>"'`]*)?/gi;
const TAIL = /[.,;:!?*]+$/;
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** Without the sentence's punctuation, and without a bracket that closes one outside the URL */
function trimUrl(url: string): string {
  for (;;) {
    let next = url.replace(TAIL, '');
    const close = next.at(-1) ?? '';
    const open = CLOSERS[close];
    if (open && next.split(open).length < next.split(close).length) next = next.slice(0, -1);
    if (next === url) return url;
    url = next;
  }
}

// a file name on its own (`README.md:12`): only known endings, so `e.g.` or a domain is none
const NAME_EXT =
  'md|mdx|txt|log|csv|tsv|json|jsonl|yaml|yml|toml|ini|xml|html|css|scss|ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|sql|sh|command|env|lock|pdf|png|jpg|jpeg|gif|webp|svg|heic|doc|docx|xls|xlsx|ppt|pptx|pages|numbers|key|mp3|mp4|m4a|mov|wav|zip|vue|svelte|astro|diff|patch';
const NAME_RE = new RegExp(
  String.raw`(?<=^|[\s'"\x60(\[<=])([\p{L}\p{N}_][\p{L}\p{N}_.+@-]*\.(?:${NAME_EXT}))(?::(\d+)(?::(\d+))?)?(?![\p{L}\p{N}_/-])`,
  'giu'
);

// words joined by slashes without an ending: a folder (`docs/images`), or just `and/or`
const FOLDER_RE =
  /(?<=^|[\s'"\x60([<=])[\p{L}\p{N}_.@-]+(?:\/[\p{L}\p{N}_.@+-]*[\p{L}\p{N}_@+-])+\/?(?![\p{L}\p{N}_:])/gu;

const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));

/** Every URL and path of one line of text, in order */
export function findTextLinks(text: string): TextLink[] {
  const links: TextLink[] = [];
  const free = (start: number, end: number) => !links.some((l) => start < l.end && end > l.start);
  for (const m of text.matchAll(URL_RE)) {
    const url = trimUrl(m[0]);
    if (/^[a-z][a-z0-9+.-]*:(?:\/\/)?$/i.test(url)) continue;
    links.push({ kind: 'url', url, start: m.index, end: m.index + url.length });
  }
  for (const m of text.matchAll(LOCAL_RE)) {
    const url = trimUrl(m[0]);
    const end = m.index + url.length;
    if (free(m.index, end)) links.push({ kind: 'url', url: `http://${url}`, start: m.index, end });
  }
  for (const p of findFilePaths(text)) if (free(p.start, p.end)) links.push({ kind: 'path', ...p });
  for (const m of text.matchAll(NAME_RE)) {
    const end = m.index + m[0].length;
    if (!free(m.index, end)) continue;
    const at = { path: m[1], line: num(m[2]), col: num(m[3]) };
    links.push({ kind: 'path', guess: true, start: m.index, end, ...at });
  }
  for (const m of text.matchAll(FOLDER_RE)) {
    const end = m.index + m[0].length;
    if (free(m.index, end))
      links.push({ kind: 'path', guess: true, start: m.index, end, path: m[0] });
  }
  return links.sort((a, b) => a.start - b.start);
}

/** `path:12:3`, `path#L12` split into path and position */
export function splitPosition(text: string): PathReading {
  const m = /^(.*?)(?::(\d+)(?::(\d+))?|#L(\d+)(?:-L?\d+)?)?$/s.exec(text)!;
  return { path: m[1], line: num(m[2] ?? m[4]), col: num(m[3]) };
}

const MAX_WORDS = 10;
// where a path with spaces may start: like a path, not in the middle of a word
const STARTS = /(?<=^|[\s'"`([<=:])(?:(?:~|\.{1,2})?\/(?=[^\s/])|[\p{L}\p{N}_.@-]+\/(?=[^\s/]))/gu;

/** Starts like a path or ends like a file: `and/or two` is neither */
const pathLike = (path: string) => /^(?:~|\.{1,2})?\//.test(path) || /\.\w{1,10}$/.test(path);

/** The quoted text around `index` as one path (`"My Folder/a.md"`), if it can be one */
function quotedReading(text: string, index: number, folders = false): PathReading[] {
  for (const m of text.matchAll(/(["'\x60])([^"'\x60]+)\1/g)) {
    if (m.index >= index || index >= m.index + m[0].length - 1) continue;
    const at = splitPosition(m[2].trim());
    return at.path.includes(' ') && at.path.includes('/') && (folders || pathLike(at.path))
      ? [at]
      : [];
  }
  return [];
}

// a relative folder has neither a leading slash nor an ending: its name is a few words at most
const FOLDER_WORDS = 4;

/**
 * Readings with spaces that start at `start` and reach past `past`, longest first. `folders`: also
 * those that look like plain words (`docs/My Folder`), only for a guess, whose miss stays silent
 */
function spacedReadings(text: string, start: number, past: number, folders = false): PathReading[] {
  const rest = text.slice(start).split(/["'`<>|*?\t\n]|: |https?:/, 1)[0];
  const ends = [...rest.matchAll(/ +|$/g)].map((m) => m.index).slice(0, MAX_WORDS);
  return ends
    .map((end, i) => ({
      end,
      // a sentence goes on behind a comma, a folder's name does not
      few: folders && i < FOLDER_WORDS && !/[,;!?.] /.test(rest.slice(0, end)),
      at: splitPosition(rest.slice(0, end).replace(/[.,;:!?)\]}]+$/, '')),
    }))
    .filter(({ end }) => rest.slice(0, end).includes(' ') && start + end > past)
    .filter(({ at, few }) => few || pathLike(at.path))
    .map(({ at }) => at)
    .reverse();
}

/** The link that covers character `index` of a line of text, null for plain words */
export function readTextLink(text: string, index: number): TextLink | null {
  const hit = findTextLinks(text).find((l) => l.start <= index && index < l.end);
  if (hit?.kind === 'url') return hit;
  if (hit && !hit.guess) {
    // quoted: the quotes already say where it ends
    if (/["'`]/.test(text[hit.start - 1] ?? '') && text[hit.start - 1] === text[hit.end])
      return hit;
    // `Büro/Plan.md` may be the end of `/tmp/Mein Büro/Plan.md`: the longer path goes first
    const earlier = /^(?:~|\.{1,2})?\//.test(hit.path)
      ? []
      : [...text.matchAll(STARTS)]
          .filter((m) => m.index < hit.start)
          .flatMap((m) => spacedReadings(text, m.index, index));
    const candidates = [
      ...quotedReading(text, index),
      ...earlier,
      ...spacedReadings(text, hit.start, hit.end),
    ].slice(0, 12);
    return candidates.length ? { ...hit, candidates } : hit;
  }
  // a later word of a path with spaces: only the file system can tell, so a miss stays silent
  const readings = quotedReading(text, index, true);
  let start = readings.length ? index : -1;
  for (const m of text.matchAll(STARTS)) {
    if (m.index > index) break;
    const found = spacedReadings(text, m.index, index, true);
    if (found.length && start < 0) start = m.index;
    readings.push(...found);
  }
  if (!hit && !readings.length) return null;
  // the server tries the candidates first and `path` last: that is the shortest reading
  const all = hit ? [...readings, hit as PathReading] : readings;
  const { path, line, col } = all.at(-1)!;
  const candidates = all.slice(0, -1).slice(0, 12);
  return {
    kind: 'path',
    guess: true,
    start: hit?.start ?? start,
    end: hit?.end ?? index + 1,
    ...{ path, line, col },
    ...(candidates.length ? { candidates } : {}),
  };
}

/** A `file://` or `vscode://file/` URL's path on this machine, null for anything else */
export function localPathOf(url: string): PathReading | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const vscode = parsed.protocol === 'vscode:' && parsed.host === 'file';
  // another host would mount a network share
  if (!vscode && !(parsed.protocol === 'file:' && /^(?:localhost)?$/.test(parsed.host)))
    return null;
  try {
    const path = decodeURIComponent(parsed.pathname);
    return path.includes('\0') ? null : splitPosition(path + parsed.hash);
  } catch {
    return null;
  }
}

/** A markdown link's target that names a file (`docs/My%20File.md#L3`), null for a URL or anchor */
export function pathOfHref(href: string | undefined): PathReading | null {
  if (!href || /^(?:[a-z][a-z0-9+.-]*:|#|\/\/|\?)/i.test(href)) return null;
  let text = href;
  try {
    text = decodeURIComponent(href);
  } catch {
    // a lone % is part of the name
  }
  const at = splitPosition(text);
  return /^(?:~|\.{1,2})?\/./.test(at.path) || /\.\w+$/.test(at.path) || /\/./.test(at.path)
    ? at
    : null;
}

// ---- the text under the pointer

/** Where typing, a terminal or another document owns the click */
const FOREIGN =
  'textarea, input, select, iframe, .xterm, [contenteditable=""], [contenteditable="true"]';

function caretAt(doc: Document, x: number, y: number): { node: Text; index: number } | null {
  const d = doc as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const range = d.caretRangeFromPoint?.(x, y);
  const spot = range
    ? { node: range.startContainer, index: range.startOffset }
    : (({ offsetNode, offset }) => ({ node: offsetNode, index: offset }))(
        d.caretPositionFromPoint?.(x, y) ?? { offsetNode: doc as Node, offset: 0 }
      );
  if (spot.node.nodeType !== Node.TEXT_NODE) return null;
  const node = spot.node as Text;
  // the caret stands between two characters, and beside a line it snaps to its end: the pointer
  // has to be on the character itself
  for (const index of [spot.index, spot.index - 1]) {
    if (index < 0 || index >= node.length) continue;
    const box = doc.createRange();
    box.setStart(node, index);
    box.setEnd(node, index + 1);
    for (const r of box.getClientRects())
      if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1)
        return { node, index };
  }
  return null;
}

const isInline = (el: Element) => {
  const { display } = getComputedStyle(el);
  return display.startsWith('inline') || display === 'contents';
};

/** The line of text around `index` of `node`, over inline elements (highlighted code, emphasis) */
function lineAround(node: Text, index: number) {
  let block: Element = node.parentElement!;
  while (block.parentElement && isInline(block)) block = block.parentElement;
  const parts: { node: Text; start: number }[] = [];
  let text = '';
  let at = 0;
  const read = (el: Node) => {
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child === node) at = text.length + index;
        parts.push({ node: child as Text, start: text.length });
        text += (child as Text).data;
      } else if (child instanceof Element) {
        // a block of its own, a line break, a diff's sign: no text runs across it
        const apart =
          child.tagName === 'BR' || child.matches('.select-none, svg') || !isInline(child);
        if (apart && !child.contains(node)) text += '\n';
        else read(child);
      }
    }
  };
  read(block);
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const end = text.indexOf('\n', at);
  return { text: text.slice(start, end < 0 ? undefined : end), index: at - start, start, parts };
}

// one line of a minified file is no text someone clicks a path in
const MAX_LINE = 20_000;

/** The link in the text under a point, and the range of its characters (for the hover mark) */
export function textLinkAt(
  target: Element,
  x: number,
  y: number
): { link: TextLink; range: Range } | null {
  if (target.closest(FOREIGN)) return null;
  const doc = target.ownerDocument;
  const caret = caretAt(doc, x, y);
  if (!caret || !target.contains(caret.node)) return null;
  const line = lineAround(caret.node, caret.index);
  if (line.text.length > MAX_LINE) return null;
  const link = readTextLink(line.text, line.index);
  if (!link) return null;
  const range = doc.createRange();
  const place = (offset: number) => {
    const part = line.parts.filter((p) => p.start <= offset).at(-1)!;
    return [part.node, Math.min(offset - part.start, part.node.length)] as const;
  };
  range.setStart(...place(line.start + link.start));
  const [node, last] = place(line.start + link.end - 1);
  range.setEnd(node, Math.min(last + 1, node.length));
  return { link, range };
}
