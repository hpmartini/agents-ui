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
export declare const sentBtwRun: (question: string, now: number) => BtwRun;
/** `entry` is the question `run` is about (either side may be cut off) */
export declare const isOfBtwRun: (run: BtwRun, entry: Pick<BtwEntry, "question" | "at">) => boolean;
/** The run after a look at the pane; `run` itself when nothing changed, null when it is over. */
export declare function nextBtwRun(run: BtwRun | null, screen: BtwScreen | null, entries: readonly Pick<BtwEntry, 'question' | 'at' | 'missing'>[], now: number): BtwRun | null;
