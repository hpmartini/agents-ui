import { setTabLayout, splitInto, type Workspace } from '../utils/agentWorkspace';
export declare const STORAGE_KEY = "devOrbitAgentWorkspace.v2";
/** Pre-tabs/panes shape `{openIds, activeId}`; read once as a migration source */
export declare const LEGACY_STORAGE_KEY = "devOrbitAgentWorkspace";
export declare const VIEWS_STORAGE_KEY = "devOrbitPaneViews";
/** Last page of each browser pane (its id keeps the first url; typing an address must not remount it) */
export declare const LOCATIONS_STORAGE_KEY = "devOrbitBrowserLocations";
/** How an agent pane shows its one process: the terminal itself, or the UI view of its transcript */
export type PaneView = 'terminal' | 'chat';
/**
 * Attached agent sessions as tabs of panes, persisted in localStorage.
 * All actions are stable callbacks over the pure reducers in utils/agentWorkspace.
 */
export declare function useAgentWorkspace(): {
    attach: (id: string) => void;
    focusPane: (id: string) => void;
    activateTab: (tabId: string) => void;
    closePane: (id: string) => void;
    closeTab: (tabId: string) => void;
    split: (id: string, targetId: string, zone: Parameters<typeof splitInto>[3]) => void;
    openBrowser: (fromId: string, url: string) => void;
    openShell: (cwd: string) => void;
    /** Cmd+D / Cmd+Shift+D on pane `id`; without it (or unknown) a tab with an empty pane */
    splitEmpty: (id: string | null, zone: "right" | "bottom") => void;
    splitView: (key: string, zone: "right" | "bottom") => void;
    openBrowserTab: (url?: string) => void;
    /** The empty split `emptyId` becomes `paneId` (moved here if open elsewhere) */
    fillEmpty: (emptyId: string, paneId: string) => void;
    fillView: (emptyId: string, key: string) => void;
    fillBrowser: (emptyId: string) => void;
    /** A browser pane moved to `url` (http(s) only) */
    setLocation: (id: string, url: string) => void;
    detach: (id: string) => void;
    moveTab: (tabId: string, targetId: string, position: "before" | "after") => void;
    setLayout: (tabId: string, layout: Parameters<typeof setTabLayout>[2]) => void;
    /** Only call once the session list has loaded, so a reload keeps tabs while loading */
    prune: (existing: ReadonlySet<string>) => void;
    /** Switches what pane `id` shows; the process behind it is never touched */
    setView: (id: string, view: PaneView) => void;
    workspace: Workspace;
    openIds: Set<string>;
    views: Record<string, PaneView>;
    locations: Record<string, string>;
};
