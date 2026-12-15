import type { BtwEntry } from '../transport';
import { mergeBtwAnswer, type BtwScreen } from './btwOverlay';
import { newUuid } from './uuid';

export interface BtwPaneAccess {
  read: () => BtwScreen | null;
  press: (keys: string) => boolean;
  type: (text: string) => boolean;
  save: (entry: BtwEntry) => Promise<void>;
  wait: (ms: number) => Promise<void>;
}

const STEP_MS = 100;
const STEPS = 30;
/** A key that changed nothing by then had no effect (end of the text, twin question) */
const UNCHANGED_STEPS = 8;
/** Questions and lines read at most; a stuck overlay must not keep the pane busy */
const MAX_QUESTIONS = 50;
const MAX_LINES = 400;
const DOWN = '\x1b[B';
const TAB = '\t';
const ESC = '\x1b';

/** The overlay once two reads in a row agree (the TUI redraws in steps) and differ from
 * `before`, the screen a key was pressed on; null when it is gone */
async function settled(
  pane: BtwPaneAccess,
  before: BtwScreen | null = null
): Promise<BtwScreen | null> {
  const old = JSON.stringify(before);
  let last = '';
  for (let step = 0; step < STEPS; step++) {
    await pane.wait(STEP_MS);
    const screen = pane.read();
    const read = JSON.stringify(screen);
    const moved = read !== old || step >= UNCHANGED_STEPS;
    if (screen && !screen.pending && read === last && moved) return screen;
    last = read;
  }
  return null;
}

/** The shown answer read to its end, and the screen it ends on */
async function wholeAnswer(pane: BtwPaneAccess, first: BtwScreen) {
  let shown = first;
  let { answer } = first;
  for (let line = 0; shown.more && line < MAX_LINES; line++) {
    // one line at a time: reads that overlap merge without a gap
    if (!pane.press(DOWN)) break;
    const next = await settled(pane, shown);
    if (!next || next.question !== first.question || next.answer === shown.answer) break;
    shown = next;
    answer = mergeBtwAnswer(answer, next.answer);
  }
  return { answer, shown };
}

/**
 * Reads the `/btw` history Claude Code holds in memory: opens its overlay, walks from the newest
 * to the oldest question (Tab), saves each answer and closes it. Returns how many it saved.
 * Types into the pane, so only on the user's request and with an empty prompt.
 */
export async function collectBtw(
  pane: BtwPaneAccess,
  onProgress: (done: number, total: number) => void,
  now: number
): Promise<number> {
  if (!pane.type('/btw')) return 0;
  let screen = await settled(pane);
  if (!screen) return 0;
  const total = Math.min(screen.count, MAX_QUESTIONS);
  let done = 0;
  try {
    onProgress(done, total);
    while (screen) {
      const { answer, shown } = await wholeAnswer(pane, screen);
      // newest first; the real times are gone, the order is not
      const at = now - done;
      await pane.save({
        id: newUuid(),
        question: screen.question,
        answer,
        more: shown.more,
        at,
      });
      onProgress(++done, total);
      if (done >= total || !pane.press(TAB)) break;
      screen = await settled(pane, shown);
    }
    return done;
  } finally {
    if (pane.read()) pane.press(ESC);
  }
}
