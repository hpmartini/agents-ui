import type { BtwEntry } from '../transport';
import type { BtwScreen } from './btwOverlay';

/** A `/btw` question whose answer is not in the list yet */
export interface BtwRun {
  question: string;
  since: number;
  /** The pane's overlay showed it */
  seen: boolean;
  /** When the overlay first showed the whole answer */
  answeredAt: number | null;
  /** Sent, but no overlay appeared: the terminal has to tell why */
  late: boolean;
}

const LATE_MS = 15_000;
const GIVE_UP_MS = 60_000;
/** The capture saves within two polls; without a save the overlay still has the answer */
const SAVE_MS = 5000;
/** The history logs a question typed in the terminal a moment before a poll sees it */
const BEFORE_MS = 5000;

export const sentBtwRun = (question: string, now: number): BtwRun => ({
  question,
  since: now,
  seen: false,
  answeredAt: null,
  late: false,
});

/** With a history the overlay cuts long questions off with an ellipsis */
const sameQuestion = (full: string, shown: string) =>
  full === shown || (shown.endsWith('…') && full.startsWith(shown.slice(0, -1).trimEnd()));

/** `entry` is the question `run` is about (either side may be cut off) */
export const isOfBtwRun = (run: BtwRun, entry: Pick<BtwEntry, 'question' | 'at'>) =>
  entry.at >= run.since - BEFORE_MS &&
  (sameQuestion(run.question, entry.question) || sameQuestion(entry.question, run.question));

/** The run after a look at the pane; `run` itself when nothing changed, null when it is over. */
export function nextBtwRun(
  run: BtwRun | null,
  screen: BtwScreen | null,
  entries: readonly Pick<BtwEntry, 'question' | 'at' | 'missing'>[],
  now: number
): BtwRun | null {
  if (screen?.pending) {
    const known = run && sameQuestion(run.question, screen.question) ? run : null;
    if (known?.seen && known.answeredAt === null) return known;
    return {
      ...(known ?? sentBtwRun(screen.question, now)),
      seen: true,
      answeredAt: null,
      late: false,
    };
  }
  if (!run) return null;
  if (screen && sameQuestion(run.question, screen.question)) {
    const answeredAt = run.answeredAt ?? now;
    const saved = entries.some((e) => !e.missing && isOfBtwRun(run, e));
    if (saved || now - answeredAt >= SAVE_MS) return null;
    return run.answeredAt === null ? { ...run, seen: true, answeredAt, late: false } : run;
  }
  if (run.seen || now - run.since >= GIVE_UP_MS) return null;
  const late = now - run.since >= LATE_MS;
  return late === run.late ? run : { ...run, late };
}
