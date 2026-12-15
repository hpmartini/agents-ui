import type { BtwEntry } from '../transport';
import { type BtwScreen } from './btwOverlay';
export interface BtwPaneAccess {
    read: () => BtwScreen | null;
    press: (keys: string) => boolean;
    type: (text: string) => boolean;
    save: (entry: BtwEntry) => Promise<void>;
    wait: (ms: number) => Promise<void>;
}
/**
 * Reads the `/btw` history Claude Code holds in memory: opens its overlay, walks from the newest
 * to the oldest question (Tab), saves each answer and closes it. Returns how many it saved.
 * Types into the pane, so only on the user's request and with an empty prompt.
 */
export declare function collectBtw(pane: BtwPaneAccess, onProgress: (done: number, total: number) => void, now: number): Promise<number>;
