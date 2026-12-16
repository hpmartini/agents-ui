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
/**
 * Reads the open /btw overlay from a pane screen (blank lines kept), or null when none is open.
 * `selectedRow`: the screen row of the question whose answer shows, see `readBtwOverlay`;
 * without it the newest question counts, which the overlay opens on.
 */
export declare function parseBtwOverlay(screen: string, selectedRow?: number | null): BtwScreen | null;
/** The /btw overlay open in `terminal`: the question whose answer shows is the bold one. */
export declare function readBtwOverlay(terminal: ScreenTerminal): BtwScreen | null;
/**
 * Combines two visible pages of the same answer, as the user scrolls the overlay.
 * Pages without any shared lines are kept apart by an ellipsis line (the middle was never seen).
 */
export declare function mergeBtwAnswer(prev: string, next: string): string;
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
export declare function nextBtwEntry(current: BtwCaptured | null, { question, answer: shown, more: moreBelow }: BtwOverlay, now: number, newId: string): BtwCaptured;
/**
 * One capture per pane, fed its overlay on every poll: returns the entry to save, else null.
 * A read counts once it came out the same twice in a row (the TUI may be mid-redraw) and the
 * answer is complete; each opening of the overlay is its own entry.
 */
export declare function createBtwCapture(): (overlay: BtwScreen | null, now: number, newId: string) => BtwCaptured | null;
