import type { BtwEntry } from '../../../transport';
import { type BtwRun } from '../../../utils/btwRunning';
/** Closes Claude Code's /btw overlay when the pane shows one: Esc, then wait until it is gone.
 * Never sends Esc without the overlay, that would interrupt a running turn. False: not connected. */
export declare function closeBtwOverlay(paneId: string): Promise<boolean>;
export interface BtwProgress {
    done: number;
    total: number;
}
/** What the BTW tab needs of the pane its session runs in. `ask` and `load` resolve to an error
 * text, null when it worked. */
export interface BtwPane {
    run: BtwRun | null;
    loading: BtwProgress | null;
    /** Why nothing can be sent right now */
    blocked: string | null;
    ask: (question: string) => Promise<string | null>;
    load: () => Promise<string | null>;
}
/** Follows the pane's /btw overlay: the question being answered, and reading the history Claude
 * Code holds. Lives in the chat pane, so both outlast the window. */
export declare function useBtwPane(paneId: string, sessionId: string | null, entries: BtwEntry[]): {
    run: BtwRun | null;
    sent: (question: string) => void;
    loading: BtwProgress | null;
    load: () => Promise<string | null>;
};
