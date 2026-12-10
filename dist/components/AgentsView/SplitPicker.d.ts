import React from 'react';
import type { AgentSession } from '../../types';
import type { HostView } from '../../host';
/** What the empty split turns into */
export type SplitChoice = {
    kind: 'agent';
    cwd: string | null;
} | {
    kind: 'session';
    id: string;
} | {
    kind: 'view';
    key: string;
} | {
    kind: 'browser';
};
/**
 * Fuzzy match: every query character in order (case-insensitive). Score favours matches at word
 * starts and runs of adjacent characters; null when `text` does not contain the query.
 */
export declare function fuzzyScore(query: string, text: string): number | null;
/**
 * Body of an empty split: one search field over a listbox (WAI-ARIA combobox pattern: focus stays
 * in the field, ↑/↓ move the active option, Enter picks, Esc closes the split). Groups: a new agent
 * in the tab's project, the running sessions, every view of the host and the browser.
 */
export declare const SplitPicker: React.FC<{
    /** Folder of the tab's project (its agent or shell pane), null without one */
    projectCwd: string | null;
    sessions: AgentSession[];
    views: HostView[];
    canSpawn: boolean;
    canBrowse: boolean;
    /** Whether this pane has the focus (keyboard goes to the search field) */
    focused: boolean;
    onPick: (choice: SplitChoice) => void;
    onClose: () => void;
    onFocus: () => void;
}>;
