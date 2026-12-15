import type { ScreenTerminal } from './terminalScreen';

/**
 * Claude Code shows a `/btw` answer only as a TUI overlay: it is written neither to the
 * transcript nor to history.jsonl. The overlay looks like this (Claude Code 2.1.347):
 *
 *   ▔▔▔▔▔▔▔▔▔▔
 *     /btw <earlier question, cut with … at the pane's width>
 *     /btw <question; wrapped over several lines when it is the only one>
 *
 *       <answer to the question in bold, or ✻ Answering…>     ↓
 *
 *     ↑/↓ to scroll · tab to browse · c to copy · f to fork · x to clear history · esc to close
 *
 * The footer names only the keys that work right now: scroll when the answer is longer than the
 * overlay (↓ at the right edge marks that more follows), browse and clear with more than one
 * question, copy once there is an answer. A narrow pane wraps the footer, and a background job
 * (`claude attach`) sets "← 25 agents" to its right, wrapped beside it. The questions are the process's whole history, also
 * from before a /clear.
 */
export interface BtwOverlay {
  question: string;
  answer: string;
  /** More answer below the visible part (↓ at the right edge). */
  more: boolean;
}

export interface BtwScreen extends BtwOverlay {
  /** Claude is still answering; Esc would cancel and drop the answer. */
  pending: boolean;
  /** Questions in the overlay's history, the shown one included */
  count: number;
}

const RULE = /^▔{10,}/;
const FOOTER_KEY =
  /^ {2}(↑\/↓ to scroll|tab to browse|c to copy|f to fork|x to clear|esc to close)/;
const FOOTER_LINE = /^ {2}\S/;
/** The agents hint right of the footer, or its wrapped rest */
const RIGHT_COLUMN = /\s*←.*$|\s{3,}\S.*$/;
const COPY_KEY = /c to copy/;
const HEADER = /^ {2}\/btw\s+(.*)$/;
const SCROLL_MARK = /\s{2,}([↑↓])\s*$/;

const isBlank = (line: string) => line.trim() === '';

const lastMatch = (lines: string[], pattern: RegExp) =>
  lines.map((line) => pattern.test(line)).lastIndexOf(true);

/** The key hints at the bottom of the overlay, unwrapped, and the row they start on */
function findFooter(lines: string[]): { row: number; keys: string } | null {
  const hint = lastMatch(lines, FOOTER_KEY);
  if (hint < 0) return null;
  let row = hint;
  while (row > 0 && FOOTER_LINE.test(lines[row - 1])) row--;
  let end = hint + 1;
  while (end < lines.length && FOOTER_LINE.test(lines[end])) end++;
  const keys = lines
    .slice(row, end)
    .map((line) => line.trim().replace(RIGHT_COLUMN, ''))
    .join(' ');
  return keys.includes('esc to close') ? { row, keys } : null;
}

/**
 * Reads the open /btw overlay from a pane screen (blank lines kept), or null when none is open.
 * `selectedRow`: the screen row of the question whose answer shows, see `readBtwOverlay`;
 * without it the newest question counts, which the overlay opens on.
 */
export function parseBtwOverlay(screen: string, selectedRow?: number | null): BtwScreen | null {
  const lines = screen.split('\n');
  const footer = findFooter(lines);
  if (!footer) return null;
  const rule = lastMatch(lines.slice(0, footer.row), RULE);
  if (rule < 0) return null;

  const questions: { row: number; text: string }[] = [];
  let i = rule + 1;
  for (; i < footer.row && !isBlank(lines[i]); i++) {
    const header = lines[i].match(HEADER);
    if (header) questions.push({ row: i, text: header[1].trim() });
    else if (questions.length) questions[questions.length - 1].text += ` ${lines[i].trim()}`;
    else return null;
  }
  const shown = questions.find((q) => q.row === selectedRow) ?? questions[questions.length - 1];
  if (!shown?.text) return null;

  let more = false;
  const body = lines.slice(i, footer.row).map((line) => {
    const mark = line.match(SCROLL_MARK);
    if (mark) {
      if (mark[1] === '↓') more = true;
      return line.slice(0, mark.index).trimEnd();
    }
    return line.trimEnd();
  });
  while (body.length && isBlank(body[0])) body.shift();
  while (body.length && isBlank(body[body.length - 1])) body.pop();
  const indents = body.filter((l) => !isBlank(l)).map((l) => l.length - l.trimStart().length);
  const indent = indents.length ? Math.min(...indents) : 0;
  const answer = body.map((l) => l.slice(indent)).join('\n');
  return {
    question: shown.text,
    answer,
    more,
    pending: !COPY_KEY.test(footer.keys),
    count: questions.length,
  };
}

/** The /btw overlay open in `terminal`: the question whose answer shows is the bold one. */
export function readBtwOverlay(terminal: ScreenTerminal): BtwScreen | null {
  const buffer = terminal.buffer.active;
  const lines: string[] = [];
  let boldRow: number | null = null;
  for (let row = 0; row < terminal.rows; row++) {
    const line = buffer.getLine(buffer.viewportY + row);
    const text = line?.translateToString(true) ?? '';
    if (HEADER.test(text) && line?.getCell(text.indexOf('/'))?.isBold()) boldRow = row;
    lines.push(text);
  }
  return parseBtwOverlay(lines.join('\n'), boldRow);
}

const containsLines = (outer: string[], inner: string[]) => {
  for (let start = 0; start + inner.length <= outer.length; start++) {
    if (inner.every((line, k) => outer[start + k] === line)) return true;
  }
  return false;
};

/** Largest k with the last k lines of `a` equal to the first k lines of `b`. */
const overlap = (a: string[], b: string[]) => {
  for (let k = Math.min(a.length, b.length); k > 0; k--) {
    if (b.slice(0, k).every((line, j) => a[a.length - k + j] === line)) return k;
  }
  return 0;
};

/**
 * Combines two visible pages of the same answer, as the user scrolls the overlay.
 * Pages without any shared lines are kept apart by an ellipsis line (the middle was never seen).
 */
export function mergeBtwAnswer(prev: string, next: string): string {
  const a = prev.split('\n');
  const b = next.split('\n');
  if (containsLines(b, a)) return next;
  if (containsLines(a, b)) return prev;
  const down = overlap(a, b);
  const up = overlap(b, a);
  if (down >= up && down > 0) return [...a, ...b.slice(down)].join('\n');
  if (up > 0) return [...b, ...a.slice(up)].join('\n');
  return [...a, '…', ...b].join('\n');
}

/** The saved form of an overlay (the transport's BtwEntry) */
export interface BtwCaptured extends BtwOverlay {
  id: string;
  at: number;
}

/**
 * The entry after the overlay showed `overlay`: the same question continues `current` (pages
 * merged; `more` clears once the end was on screen), another one starts a new entry. Returns
 * `current` itself when nothing changed, so the caller saves only on a new object.
 */
export function nextBtwEntry(
  current: BtwCaptured | null,
  { question, answer: shown, more: moreBelow }: BtwOverlay,
  now: number,
  newId: string
): BtwCaptured {
  if (!current || current.question !== question) {
    return { id: newId, at: now, question, answer: shown, more: moreBelow };
  }
  const answer = mergeBtwAnswer(current.answer, shown);
  const more = current.more && moreBelow;
  if (answer === current.answer && more === current.more) return current;
  return { ...current, answer, more };
}

/**
 * One capture per pane, fed its overlay on every poll: returns the entry to save, else null.
 * A read counts once it came out the same twice in a row (the TUI may be mid-redraw) and the
 * answer is complete; each opening of the overlay is its own entry.
 */
export function createBtwCapture(): (
  overlay: BtwScreen | null,
  now: number,
  newId: string
) => BtwCaptured | null {
  let current: BtwCaptured | null = null;
  let lastRead = '';
  return (overlay, now, newId) => {
    const read = overlay ? JSON.stringify(overlay) : '';
    const stable = read === lastRead;
    lastRead = read;
    if (!overlay) {
      current = null;
      return null;
    }
    if (!stable || overlay.pending) return null;
    const next = nextBtwEntry(current, overlay, now, newId);
    if (next === current) return null;
    current = next;
    return next;
  };
}
