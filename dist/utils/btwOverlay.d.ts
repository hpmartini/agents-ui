/**
 * Claude Code shows a `/btw` answer only as a TUI overlay: it is written neither to the
 * transcript nor to history.jsonl. The overlay looks like this (Claude Code 2.1.347):
 *
 *   ▔▔▔▔▔▔▔▔▔▔
 *     /btw <question, wrapped over several lines if long>
 *
 *       <answer, indented>                                    ↓
 *
 *     ↑/↓ to scroll · c to copy · f to fork · esc to close
 *
 * The answer can be longer than the overlay; the ↓ at the right edge marks that more follows.
 */
export interface BtwOverlay {
    question: string;
    answer: string;
    /** More answer below the visible part (↓ at the right edge). */
    more: boolean;
}
/** Reads the open /btw overlay from a pane screen (blank lines kept), or null when none is open. */
export declare function parseBtwOverlay(screen: string): BtwOverlay | null;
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
export declare function nextBtwEntry(current: BtwCaptured | null, overlay: BtwOverlay, now: number, newId: string): BtwCaptured;
/**
 * One capture per pane, fed its screen on every poll: returns the entry to save, else null.
 * A read counts once it came out the same twice in a row (the TUI may be mid-redraw); each
 * opening of the overlay is its own entry.
 */
export declare function createBtwCapture(): (screen: string, now: number, newId: string) => BtwCaptured | null;
