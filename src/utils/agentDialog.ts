/**
 * Dialogs an agent waits on in its terminal (Claude Code's AskUserQuestion, permission and other
 * numbered choices, omp's ask box), read from the pane's screen and answered with keys.
 *
 * The screen, not the transcript: Claude logs a pending AskUserQuestion only once it is answered.
 * Each parse mirrors the dialog's current step (one tab, one review); the TUI moves on after a key
 * and the next poll shows the next step. Keys follow what the TUIs do (checked in tmux, v2.1.326
 * and omp 18.21): a digit picks a numbered option (or toggles it in a multi select), arrows move
 * the cursor, typing on the free-text row fills it, Tab on a permission's "No" asks for a reason.
 * Claude's question tabs: ←/→ move between them (stopping at the first tab and at Submit), an
 * answered tab marks its pick with ✔, a pick moves on to the next tab, a multi select moves on
 * with its "Next" row. omp shows all questions of one ask in one box, ↑/↓ run through all of them.
 * omp v19 (19.3.0) opens one question of its form at a time and folds the rest to their question:
 * the questions are the card's tabs, Tab walks them, the row behind the last one is Submit.
 */
import { dialogRange, stripAnsi } from './agentInput';

export type DialogRole = 'option' | 'other' | 'text' | 'dropdown' | 'submit' | 'deny';

export interface DialogOption {
  label: string;
  description?: string;
  role: DialogRole;
  /** Checkbox state in a multi select; undefined for plain options and the submit row */
  checked?: boolean;
  /** The option picked so far: omp radio (the box waits on Submit), Claude tab answered before */
  selected?: boolean;
  /** Digit that picks it (Claude), null where only arrows reach it */
  number: number | null;
  /** omp box with several questions: index into `groups` */
  group?: number;
  /**
   * omp form dropdown: the screen shows the value it is on and its place (`‹ Berlin ›  1/7`), not
   * the other options; `label` is the question
   */
  dropdown?: { value: string; at: number; of: number };
}

export interface AgentDialog {
  kind: 'question' | 'permission' | 'review' | 'choice';
  harness: 'claude' | 'omp';
  /** Question tabs (Claude): header and whether answered */
  tabs: { label: string; done: boolean }[];
  /** Step on screen among `tabs`: a tab's index, `tabs.length` on the review, -1 unknown */
  tab: number;
  /** omp box with several questions: each question, its options point here with `group` */
  groups: string[];
  /** Permission: the tool ("Bash command", "Edit file") */
  title: string;
  /** Permission: command, file, diff; review: the answers */
  detail: string;
  question: string;
  multi: boolean;
  /** Options in cursor order: arrows move along this list */
  options: DialogOption[];
  /** Row the cursor is on */
  cursor: number;
}

export type DialogAnswer =
  | { type: 'pick'; row: number }
  | { type: 'text'; row: number; text: string }
  /** omp form dropdown: one value back or forward (it does not wrap) */
  | { type: 'dropdown'; row: number; by: -1 | 1 }
  /** omp form dropdown: step to the value at `to` (1-based, within the list) */
  | { type: 'dropdownTo'; row: number; to: number }
  /** Claude: go to question tab `tab` (`tabs.length` is the review) */
  | { type: 'tab'; tab: number }
  /** Claude: one tab back or forward */
  | { type: 'step'; by: -1 | 1 };

const OPTION_RE = /^\s*(❯\s*)?(\d+)\.\s(.*)$/;
const RULE_RE = /^\s*─{10,}/;
const TAB_LINE_RE = /^\s*(←\s*)?[☐☒]\s/;
const TAB_RE = /([☐☒✔])\s+(.+?)(?=\s{2,}|\s*[☐☒✔→]|$)/g;
const ASK_HEADER_RE = /^Ask(?: · (\S.*)| {2,}(\S.*))$/;
const SUBMIT_RE = /^(❯\s*)?(Submit|Next)$/;

/**
 * The dialog an agent's screen waits on, or null (no dialog, or one this parser does not know).
 * `activeTab`: the tab label the TUI highlights (colour only, not in the text), see `paneActiveTab`.
 */
export function parseAgentDialog(screen: string, activeTab?: string | null): AgentDialog | null {
  const lines = stripAnsi(screen)
    .split(/\r?\n/)
    .map((l) => l.trimEnd());
  return parseOmpForm(lines) ?? parseOmpAsk(lines) ?? parseClaude(lines, activeTab ?? null);
}

function parseClaude(lines: string[], activeTab: string | null): AgentDialog | null {
  // The input line's ghost text "❯ 1. …" is no dialog (see dialogRange)
  const range = dialogRange(lines);
  if (!range) return null;
  // Bottom up: a numbered list in the agent's answer above the dialog must not shadow it
  let anchor = -1;
  for (let i = range.end - 1; i >= range.start && anchor < 0; i--)
    if (OPTION_RE.test(lines[i])) anchor = i;
  if (anchor < 0) return null;

  const raw: { n: number; text: string; more: string[]; cursor: boolean }[] = [];
  // Newer Claude screens omit the numbered "Chat about this" row after Next.
  const next = lines.slice(anchor + 1, range.end).find((line) => SUBMIT_RE.test(line.trim()));
  let more = next ? [next.trim()] : [];
  let top = anchor;
  for (; top >= 0; top--) {
    const line = lines[top];
    const m = OPTION_RE.exec(line);
    if (m) {
      raw.unshift({ n: Number(m[2]), text: m[3].trim(), more, cursor: !!m[1] });
      more = [];
      if (m[2] === '1') break;
    } else if (!RULE_RE.test(line)) more.unshift(line.trim());
  }
  if (top < 0 || raw.some((o, i) => o.n !== i + 1) || raw.length < 2) return null;

  const header: string[] = [];
  for (let i = top - 1; i >= 0 && header.length < 15 && !RULE_RE.test(lines[i]); i--)
    header.unshift(lines[i].replace(/^\s*│\s?/, '').trim());

  const items = raw.filter((o) => o.text !== 'Chat about this');
  // Claude 2.1.348 replaced the checkbox tab strip with "Ask · Heading" or "Ask  A   B   Submit".
  const askHeader = header.find((line) => ASK_HEADER_RE.test(line));
  const ask = askHeader?.match(ASK_HEADER_RE);
  const isReview =
    header.some((l) => /^Review your answers/.test(l)) ||
    (!!ask?.[2] && items.length === 2 && items[0].text === 'Submit answers' && items[1].text === 'Cancel');
  const isQuestion = !isReview && (!!ask || header.some((l) => TAB_LINE_RE.test(l)));
  const options: DialogOption[] = [];
  let cursor = 0;
  items.forEach((o, i) => {
    const box = /^\[(.)\]\s*/.exec(o.text);
    const boxed = box ? o.text.slice(box[0].length) : o.text;
    // a tab answered before marks its pick
    const picked = isQuestion && !box && /\s✔$/.test(boxed);
    const label = picked ? boxed.replace(/\s*✔$/, '') : boxed;
    // the multi select's own row, "Next" on a tab before the last, "Submit" on the last
    const submitAt = o.more.findIndex((l) => SUBMIT_RE.test(l));
    const extra = (submitAt < 0 ? o.more : o.more.slice(0, submitAt)).join(' ').trim();
    if (o.cursor) cursor = options.length;
    const role: DialogRole =
      isQuestion && i === items.length - 1
        ? 'other'
        : !isQuestion && !isReview && /^No\b/.test(label)
          ? 'deny'
          : 'option';
    options.push({
      label: isQuestion ? label : `${label} ${extra}`.trim(),
      ...(isQuestion && extra ? { description: extra } : {}),
      role,
      ...(box ? { checked: box[1] !== ' ' } : {}),
      ...(picked ? { selected: true } : {}),
      number: o.n,
    });
    if (submitAt >= 0) {
      const row = o.more[submitAt];
      if (row.startsWith('❯')) cursor = options.length;
      options.push({ label: row.replace(/^❯\s*/, ''), role: 'submit', number: null });
    }
  });

  const tabs: AgentDialog['tabs'] = [];
  if (ask?.[1]) tabs.push({ label: ask[1], done: false });
  if (ask?.[2]) {
    for (const entry of ask[2].split(/ {2,}/)) {
      const label = entry.replace(/\s+✔$/, '');
      if (label !== 'Submit') tabs.push({ label, done: label !== entry });
    }
  }
  const text: string[] = [];
  for (const line of header) {
    if (line === askHeader) continue;
    if (!TAB_LINE_RE.test(line)) {
      if (line && !/^Tip:/.test(line) && !/^╌+$/.test(line)) text.push(line);
      continue;
    }
    for (const [, mark, label] of line.matchAll(TAB_RE))
      if (label.trim() !== 'Submit') tabs.push({ label: label.trim(), done: mark === '☒' });
  }
  const base = {
    harness: 'claude' as const,
    tabs,
    tab: isReview ? tabs.length : tabs.findIndex((tab) => tab.label === activeTab),
    groups: [],
    multi: options.some((o) => o.checked !== undefined),
    options,
    cursor,
  };
  if (isQuestion)
    return { ...base, kind: 'question', title: '', detail: '', question: text.join(' ') };
  if (isReview)
    return {
      ...base,
      kind: 'review',
      title: '',
      detail: text.filter((l) => !/^(Review your answers|Ready to submit)/.test(l)).join('\n'),
      question: text.find((l) => /^Ready to submit/.test(l)) ?? 'Submit your answers?',
    };
  const asks = text.length > 0 && text[text.length - 1].endsWith('?');
  const question = asks ? text[text.length - 1] : '';
  const rest = asks ? text.slice(0, -1) : text;
  const permission = /^Do you want/.test(question);
  return {
    ...base,
    kind: permission ? 'permission' : 'choice',
    title: permission ? (rest[0] ?? '') : '',
    detail: (permission ? rest.slice(1) : rest).join('\n'),
    question,
  };
}

const OMP_BOX_RE = /^\s*╭─ Ask /;
const OMP_OPTION_RE = /^(❯\s+)?\s*([○◉☐☑])\s+(.*)$/;

function parseOmpAsk(lines: string[]): AgentDialog | null {
  let start = -1;
  for (let i = lines.length - 1; i >= 0 && start < 0; i--) if (OMP_BOX_RE.test(lines[i])) start = i;
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && /^\s*├/.test(l));
  if (end < 0 || !/⎋ cancel/.test(lines[end + 1] ?? '')) return null;

  const box = lines.slice(start + 1, end);
  const multi = box.some((l) => /[☐☑]/.test(l));
  const options: DialogOption[] = [];
  // One ask can hold several questions: each is a text block above its options
  const questions: string[] = [];
  let inText = false;
  let cursor = 0;
  for (const line of box) {
    const inner = line.replace(/^\s*│\s?/, '').replace(/\s*│\s*$/, '');
    const m = OMP_OPTION_RE.exec(inner);
    const submit = /^(❯\s+)?\s*Submit$/.exec(inner);
    if ((m?.[1] ?? submit?.[1]) !== undefined) cursor = options.length;
    const text = !m && !submit && inner.trim() ? inner.trim() : null;
    if (text && inText) questions[questions.length - 1] += ` ${text}`;
    else if (text) questions.push(text);
    inText = !!text;
    if (m) {
      const other = /^Other:\s*(.*)$/.exec(m[3]);
      const typed = other?.[1].trim();
      options.push({
        label: other ? 'Other' : m[3].trim(),
        ...(typed && typed !== 'type your own' ? { description: typed } : {}),
        role: other ? 'other' : 'option',
        // a radio's dot is the pick so far (it waits on Submit), not a checkbox
        ...(/[☐☑]/.test(m[2]) ? { checked: m[2] === '☑' } : m[2] === '◉' ? { selected: true } : {}),
        number: null,
        ...(questions.length > 1 ? { group: questions.length - 1 } : {}),
      });
    } else if (submit) options.push({ label: 'Submit', role: 'submit', number: null });
  }
  if (options.length < 2) return null;
  // the first question's options were read before a second one showed up
  const groups = questions.length > 1 ? questions : [];
  if (groups.length) for (const o of options) if (o.role !== 'submit') o.group ??= 0;
  return {
    kind: 'question',
    harness: 'omp',
    tabs: [],
    tab: -1,
    groups,
    title: '',
    detail: '',
    question: groups.length ? '' : questions.join(' '),
    multi,
    options,
    cursor,
  };
}

const UP = '\x1b[A';
const DOWN = '\x1b[B';
const LEFT = '\x1b[D';
const RIGHT = '\x1b[C';
const TAB_KEY = '\t';
const SHIFT_TAB = '\x1b[Z';
const move = (from: number, to: number) => (to > from ? DOWN : UP).repeat(Math.abs(to - from));
/**
 * Text typed into a one-line field, as literal text: a newline would submit early, and any other
 * control character (C0, DEL, C1: Ctrl+C, Esc sequences, …) would be a key of the TUI, not text.
 * The keys the answer needs (cursor moves, Tab, Enter) are sent apart from it.
 */
const oneLine = (text: string) =>
  text
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/\t/g, ' ')
    // eslint-disable-next-line no-control-regex -- control characters are what this strips
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim();

/**
 * omp's v19 form (omp 19.3.0): the ask box holds one form with several questions and opens one
 * question at a time. The open question shows its rows (a radio `○`, a checkbox `☐`, an
 * "Other: type your own" row), the other questions fold to their question with a mark (`○` open,
 * `✓` answered) and their answers as pills. The questions are the form's tabs: Tab walks them, and
 * the row behind the last question is Submit.
 */
const OMP_FORM_TITLE_RE = /^\s*╭─\s*Ask · (\d+) of (\d+) answered/;
const OMP_FORM_FOLDED_RE = /^(○|✓|!) (.*)$/;
const OMP_FORM_LABEL_RE = /^❯ (.*)$/;
const OMP_FORM_OPTION_RE = /^(❯ | {2})([○◉☐☑]) (.*)$/;
// an empty field is the bar alone: the box border took the space behind it
const OMP_FORM_EDITOR_RE = /^ {2}│(?: (.*))?$/;
// a dropdown shows its value and place: `‹ Berlin ›  1/7`
const OMP_FORM_DROPDOWN_RE = /^‹ (.*) ›\s+(\d+)\/(\d+)$/;
const OMP_FORM_SUBMIT_RE = /^(?:❯ )?Submit\b/;

function parseOmpForm(lines: string[]): AgentDialog | null {
  let start = -1;
  for (let i = lines.length - 1; i >= 0 && start < 0; i--) if (OMP_FORM_TITLE_RE.test(lines[i])) start = i;
  if (start < 0) return null;
  // the card ends at its bottom border; a card cut off by the pane ends at the next box
  const end = lines.findIndex((l, i) => i > start && /^\s*[╰╭]/.test(l));
  if (end < 0) return null;

  const tabs: { label: string; done: boolean }[] = [];
  const options: DialogOption[] = [];
  let open = -1;
  let question = '';
  let text = false;
  let cursor = -1;
  let submit = false;
  /** The group's title, right above the question it opens */
  let title: string[] = [];

  const body = lines.slice(start + 1, end);
  for (let i = 0; i < body.length; i++) {
    const inner = body[i].replace(/^\s*│\s?/, '').replace(/\s*│\s*$/, '');
    const trimmed = inner.trim();
    if (!trimmed) {
      title = [];
      continue;
    }
    const folded = OMP_FORM_FOLDED_RE.exec(inner);
    if (folded) {
      tabs.push({ label: folded[2].trim(), done: folded[1] === '✓' });
      title = [];
      i++; // the folded question's answer row
      continue;
    }
    if (OMP_FORM_SUBMIT_RE.test(trimmed)) {
      submit = true;
      title = [];
      continue;
    }
    const row = OMP_FORM_OPTION_RE.exec(inner);
    if (row) {
      if (open < 0) {
        // a radio group over its legend: the title above the rows is the question
        question = title.join(' ');
        open = tabs.length;
        tabs.push({ label: question, done: false });
      }
      text = false;
      const other = /^Other:\s*(.*)$/.exec(row[3]);
      const typed = other?.[1].trim();
      if (row[1] === '❯ ') cursor = options.length;
      options.push({
        label: other ? 'Other' : row[3].trim(),
        ...(typed && typed !== 'type your own' ? { description: typed } : {}),
        role: other ? 'other' : 'option',
        // a radio's dot is the pick so far, a box the toggle
        ...(/[☐☑]/.test(row[2]) ? { checked: row[2] === '☑' } : row[2] === '◉' ? { selected: true } : {}),
        number: null,
      });
      continue;
    }
    // the open question's label comes after its rows are ruled out: a row starts with the glyph
    const label = OMP_FORM_LABEL_RE.exec(inner);
    if (label) {
      open = tabs.length;
      question = label[1].trim();
      tabs.push({ label: question, done: false });
      text = false;
      title = [];
      continue;
    }
    const editor = OMP_FORM_EDITOR_RE.exec(inner);
    if (editor) {
      if (open < 0) {
        question = title.join(' ');
        open = tabs.length;
        tabs.push({ label: question, done: false });
      }
      const dropdown = OMP_FORM_DROPDOWN_RE.exec(editor[1]?.trim() ?? '');
      if (dropdown) {
        // the other values are not on the screen: ←/→ step through them
        options.push({
          label: question,
          role: 'dropdown',
          number: null,
          dropdown: { value: dropdown[1].trim(), at: Number(dropdown[2]), of: Number(dropdown[3]) },
        });
        cursor = options.length - 1;
      } else if (!text && !editor[1]?.includes('‹')) {
        text = true;
        options.push({ label: question, role: 'text', number: null });
        cursor = options.length - 1;
      }
      title = [];
      continue;
    }
    if (/^ {4}\S/.test(inner) && options.length) {
      // a long option label wraps under itself
      const last = options[options.length - 1];
      last.label = `${last.label} ${trimmed}`;
      continue;
    }
    title.push(trimmed);
  }
  if (!tabs.length) return null;

  const multi = options.some((o) => o.checked !== undefined);
  if (submit) options.push({ label: 'Submit', role: 'submit', number: null });
  return {
    kind: 'question',
    harness: 'omp',
    tabs,
    tab: open,
    groups: [],
    title: '',
    detail: '',
    // a text question carries its label on the row itself
    question: text ? '' : question,
    multi,
    options,
    cursor: cursor < 0 ? 0 : cursor,
  };
}

/** omp's form: the questions are tabs, Tab walks them (Shift+Tab back) */
function formTabKeys(dialog: AgentDialog, to: number): string {
  const count = dialog.tabs.length;
  const from = dialog.tab;
  if (to < 0 || to >= count || to === from) return '';
  // the Submit row has the focus: Shift+Tab walks back into the questions
  if (from < 0) return SHIFT_TAB.repeat(count - to);
  const steps = to - from;
  return steps > 0 ? TAB_KEY.repeat(steps) : SHIFT_TAB.repeat(-steps);
}

/**
 * What to send to the terminal to give `answer` to `dialog`, from where its cursor is: key
 * sequences (cursor moves, Tab, Enter) and literal text in separate chunks, in order. Text is
 * stripped of terminal control characters and never shares a chunk with keys.
 */
export function dialogKeys(dialog: AgentDialog, answer: DialogAnswer): string[] {
  const chunks = (...parts: string[]) => parts.filter(Boolean);
  const form = dialog.harness === 'omp' && dialog.tabs.length > 0;
  if (answer.type === 'tab' || answer.type === 'step') {
    if (form)
      return chunks(
        formTabKeys(dialog, answer.type === 'step' ? dialog.tab + answer.by : answer.tab)
      );
    if (dialog.harness !== 'claude' || dialog.tabs.length === 0) return [];
    // ←/→ from the first row: on the free-text row they would move the text cursor instead
    const home = move(dialog.cursor, 0);
    if (answer.type === 'step') return chunks(home + (answer.by < 0 ? LEFT : RIGHT));
    if (answer.tab < 0 || answer.tab > dialog.tabs.length || answer.tab === dialog.tab) return [];
    // Unknown step: back to the first tab (← stops there), then forward
    const from = dialog.tab >= 0 ? dialog.tab : 0;
    const reset = dialog.tab >= 0 ? '' : LEFT.repeat(dialog.tabs.length);
    return chunks(
      home + reset + (answer.tab < from ? LEFT : RIGHT).repeat(Math.abs(answer.tab - from))
    );
  }
  const option = dialog.options[answer.row];
  if (!option) return [];
  if (answer.type === 'dropdownTo') {
    const at = option.dropdown?.at;
    const of = option.dropdown?.of ?? 0;
    if (at === undefined || answer.to < 1 || answer.to > of || answer.to === at) return [];
    // the arrows do not wrap: one write of as many steps as the value is away
    return [(answer.to < at ? LEFT : RIGHT).repeat(Math.abs(answer.to - at))];
  }
  if (answer.type === 'dropdown')
    return option.role === 'dropdown' ? [answer.by < 0 ? LEFT : RIGHT] : [];
  const to = move(dialog.cursor, answer.row);
  if (answer.type === 'text') {
    const text = oneLine(answer.text);
    if (option.role === 'deny') return chunks(`${to}\t`, text, '\r');
    // the form's text field holds the focus: the text goes right into it
    if (option.role === 'text') return chunks(text, '\r');
    // Claude's multi select checks the typed row itself and waits for Next/Submit
    return dialog.harness === 'claude' && dialog.multi
      ? chunks(to, text)
      : chunks(to, text, '\r');
  }
  // the dropdown's value on screen is the pick
  if (option.role === 'dropdown') return ['\r'];
  if (option.role === 'submit') {
    if (form) {
      // Submit sits behind the last question: Tab there, then Enter
      if (dialog.tab < 0) return ['\r'];
      return chunks(TAB_KEY.repeat(dialog.tabs.length - dialog.tab), '\r');
    }
    return chunks(to, '\r');
  }
  if (dialog.harness === 'claude' && option.number !== null) return [String(option.number)];
  // omp: Space toggles a checkbox, Enter picks a radio and moves to the next question
  return chunks(to, option.checked !== undefined ? ' ' : '\r');
}
