import React from 'react';
import type { BtwEntry } from '../../../transport';
import type { BtwPane } from './useBtwPane';
export type BtwState = {
    state: 'loading';
} | {
    state: 'ready';
    entries: BtwEntry[];
} | {
    state: 'error';
};
/**
 * The session's saved /btw answers, newest first; refetched when this window saves one.
 * `null` while the host has no btw store or the pane has no transcript yet.
 */
export declare function useBtwEntries(sessionId: string | null, poll?: boolean): BtwState | null;
/** Footer button next to the artifacts one: opens the window on its BTW tab */
export declare const ChatBtwButton: React.FC<{
    btw: BtwState | null;
    onOpen: () => void;
}>;
/** List of the saved answers on the left, the selected one on the right; arrows move.
 * With `pane` it also shows the question being answered, asks new ones and loads older answers. */
export declare const BtwPanel: React.FC<{
    btw: BtwState;
    listRef: React.RefObject<HTMLDivElement | null>;
    pane?: BtwPane;
}>;
