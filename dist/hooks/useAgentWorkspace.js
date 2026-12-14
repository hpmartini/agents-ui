import { useEffect, useMemo, useState } from 'react';
import { EMPTY_WORKSPACE, activateTab, closeSession, closeTab, detachSession, focusSession, migrateWorkspace, moveTab, openBrowser, openSession, openShell, pruneMissing, setTabLayout, splitInto, splitEmpty, splitView, openEmptyTab, openBrowserTab, fillEmpty, newViewPaneId, newBrowserPaneId, } from '../utils/agentWorkspace';
export const STORAGE_KEY = 'devOrbitAgentWorkspace.v2';
/** Pre-tabs/panes shape `{openIds, activeId}`; read once as a migration source */
export const LEGACY_STORAGE_KEY = 'devOrbitAgentWorkspace';
export const VIEWS_STORAGE_KEY = 'devOrbitPaneViews';
/** Last page of each browser pane (its id keeps the first url; typing an address must not remount it) */
export const LOCATIONS_STORAGE_KEY = 'devOrbitBrowserLocations';
function load() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
        return raw ? migrateWorkspace(JSON.parse(raw)) : EMPTY_WORKSPACE;
    }
    catch {
        return EMPTY_WORKSPACE;
    }
}
function loadViews() {
    try {
        const raw = JSON.parse(localStorage.getItem(VIEWS_STORAGE_KEY) ?? '{}');
        return Object.fromEntries(Object.entries(raw ?? {}).filter((entry) => entry[1] === 'chat'));
    }
    catch {
        return {};
    }
}
function loadLocations() {
    try {
        const raw = JSON.parse(localStorage.getItem(LOCATIONS_STORAGE_KEY) ?? '{}');
        return Object.fromEntries(Object.entries(raw ?? {}).filter((entry) => typeof entry[1] === 'string' && /^https?:\/\//i.test(entry[1])));
    }
    catch {
        return {};
    }
}
/**
 * Attached agent sessions as tabs of panes, persisted in localStorage.
 * All actions are stable callbacks over the pure reducers in utils/agentWorkspace.
 */
export function useAgentWorkspace() {
    const [workspace, setWorkspace] = useState(load);
    /** Panes shown in the UI view; every other pane shows its terminal */
    const [views, setViews] = useState(loadViews);
    const [locations, setLocations] = useState(loadLocations);
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
        }
        catch {
            // storage unavailable: the workspace just does not survive a reload
        }
    }, [workspace]);
    const actions = useMemo(() => {
        const apply = (fn) => setWorkspace(fn);
        return {
            attach: (id) => apply((ws) => openSession(ws, id)),
            focusPane: (id) => apply((ws) => focusSession(ws, id)),
            activateTab: (tabId) => apply((ws) => activateTab(ws, tabId)),
            closePane: (id) => apply((ws) => closeSession(ws, id)),
            closeTab: (tabId) => apply((ws) => closeTab(ws, tabId)),
            split: (id, targetId, zone) => apply((ws) => splitInto(ws, id, targetId, zone)),
            openBrowser: (fromId, url) => apply((ws) => openBrowser(ws, fromId, url)),
            openShell: (cwd) => apply((ws) => openShell(ws, cwd)),
            /** Cmd+D / Cmd+Shift+D on pane `id`; without it (or unknown) a tab with an empty pane */
            splitEmpty: (id, zone) => apply((ws) => {
                const next = id ? splitEmpty(ws, id, zone) : ws;
                return next === ws ? openEmptyTab(ws) : next;
            }),
            splitView: (key, zone) => apply((ws) => splitView(ws, key, zone)),
            openBrowserTab: (url) => apply((ws) => openBrowserTab(ws, url)),
            /** The empty split `emptyId` becomes `paneId` (moved here if open elsewhere) */
            fillEmpty: (emptyId, paneId) => apply((ws) => fillEmpty(ws, emptyId, paneId)),
            fillView: (emptyId, key) => apply((ws) => fillEmpty(ws, emptyId, newViewPaneId(ws, key))),
            fillBrowser: (emptyId) => apply((ws) => fillEmpty(ws, emptyId, newBrowserPaneId(ws))),
            /** A browser pane moved to `url` (http(s) only) */
            setLocation: (id, url) => setLocations((prev) => prev[id] === url || !/^https?:\/\//i.test(url) ? prev : { ...prev, [id]: url }),
            detach: (id) => apply((ws) => detachSession(ws, id)),
            moveTab: (tabId, targetId, position) => apply((ws) => moveTab(ws, tabId, targetId, position)),
            setLayout: (tabId, layout) => apply((ws) => setTabLayout(ws, tabId, layout)),
            /** Only call once the session list has loaded, so a reload keeps tabs while loading */
            prune: (existing) => apply((ws) => pruneMissing(ws, existing)),
            /** Switches what pane `id` shows; the process behind it is never touched */
            setView: (id, view) => setViews((prev) => {
                if ((prev[id] ?? 'terminal') === view)
                    return prev;
                const next = { ...prev };
                if (view === 'chat')
                    next[id] = view;
                else
                    delete next[id];
                return next;
            }),
        };
    }, []);
    const openIds = useMemo(() => new Set(workspace.tabs.flatMap((t) => t.panes)), [workspace.tabs]);
    // A closed pane forgets its view
    useEffect(() => {
        setViews((prev) => {
            const kept = Object.entries(prev).filter(([id]) => openIds.has(id));
            return kept.length === Object.keys(prev).length ? prev : Object.fromEntries(kept);
        });
    }, [openIds]);
    useEffect(() => {
        setLocations((prev) => {
            const kept = Object.entries(prev).filter(([id]) => openIds.has(id));
            return kept.length === Object.keys(prev).length ? prev : Object.fromEntries(kept);
        });
    }, [openIds]);
    useEffect(() => {
        try {
            localStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(locations));
        }
        catch {
            // storage unavailable: browser panes reopen at their first page
        }
    }, [locations]);
    useEffect(() => {
        try {
            localStorage.setItem(VIEWS_STORAGE_KEY, JSON.stringify(views));
        }
        catch {
            // storage unavailable: panes come back in the terminal view
        }
    }, [views]);
    return { workspace, openIds, views, locations, ...actions };
}
