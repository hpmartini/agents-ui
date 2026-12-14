import { useEffect, useMemo, useState } from 'react';
import {
  EMPTY_WORKSPACE,
  activateTab,
  closeSession,
  closeTab,
  detachSession,
  focusSession,
  migrateWorkspace,
  moveTab,
  openBrowser,
  openSession,
  openShell,
  pruneMissing,
  setTabLayout,
  splitInto,
  splitEmpty,
  splitView,
  openEmptyTab,
  openBrowserTab,
  fillEmpty,
  newViewPaneId,
  newBrowserPaneId,
  type Workspace,
} from '../utils/agentWorkspace';

export const STORAGE_KEY = 'devOrbitAgentWorkspace.v2';
/** Pre-tabs/panes shape `{openIds, activeId}`; read once as a migration source */
export const LEGACY_STORAGE_KEY = 'devOrbitAgentWorkspace';
export const VIEWS_STORAGE_KEY = 'devOrbitPaneViews';
/** Last page of each browser pane (its id keeps the first url; typing an address must not remount it) */
export const LOCATIONS_STORAGE_KEY = 'devOrbitBrowserLocations';

/** How an agent pane shows its one process: the terminal itself, or the UI view of its transcript */
export type PaneView = 'terminal' | 'chat';

function load(): Workspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    return raw ? migrateWorkspace(JSON.parse(raw)) : EMPTY_WORKSPACE;
  } catch {
    return EMPTY_WORKSPACE;
  }
}

function loadViews(): Record<string, PaneView> {
  try {
    const raw = JSON.parse(localStorage.getItem(VIEWS_STORAGE_KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(raw ?? {}).filter((entry): entry is [string, PaneView] => entry[1] === 'chat')
    );
  } catch {
    return {};
  }
}

function loadLocations(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCATIONS_STORAGE_KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(raw ?? {}).filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === 'string' && /^https?:\/\//i.test(entry[1])
      )
    );
  } catch {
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
    } catch {
      // storage unavailable: the workspace just does not survive a reload
    }
  }, [workspace]);

  const actions = useMemo(() => {
    const apply = (fn: (ws: Workspace) => Workspace) => setWorkspace(fn);
    return {
      attach: (id: string) => apply((ws) => openSession(ws, id)),
      focusPane: (id: string) => apply((ws) => focusSession(ws, id)),
      activateTab: (tabId: string) => apply((ws) => activateTab(ws, tabId)),
      closePane: (id: string) => apply((ws) => closeSession(ws, id)),
      closeTab: (tabId: string) => apply((ws) => closeTab(ws, tabId)),
      split: (id: string, targetId: string, zone: Parameters<typeof splitInto>[3]) =>
        apply((ws) => splitInto(ws, id, targetId, zone)),
      openBrowser: (fromId: string, url: string) => apply((ws) => openBrowser(ws, fromId, url)),
      openShell: (cwd: string) => apply((ws) => openShell(ws, cwd)),
      /** Cmd+D / Cmd+Shift+D on pane `id`; without it (or unknown) a tab with an empty pane */
      splitEmpty: (id: string | null, zone: 'right' | 'bottom') =>
        apply((ws) => {
          const next = id ? splitEmpty(ws, id, zone) : ws;
          return next === ws ? openEmptyTab(ws) : next;
        }),
      splitView: (key: string, zone: 'right' | 'bottom') => apply((ws) => splitView(ws, key, zone)),
      openBrowserTab: (url?: string) => apply((ws) => openBrowserTab(ws, url)),
      /** The empty split `emptyId` becomes `paneId` (moved here if open elsewhere) */
      fillEmpty: (emptyId: string, paneId: string) => apply((ws) => fillEmpty(ws, emptyId, paneId)),
      fillView: (emptyId: string, key: string) =>
        apply((ws) => fillEmpty(ws, emptyId, newViewPaneId(ws, key))),
      fillBrowser: (emptyId: string) => apply((ws) => fillEmpty(ws, emptyId, newBrowserPaneId(ws))),
      /** A browser pane moved to `url` (http(s) only) */
      setLocation: (id: string, url: string) =>
        setLocations((prev) =>
          prev[id] === url || !/^https?:\/\//i.test(url) ? prev : { ...prev, [id]: url }
        ),
      detach: (id: string) => apply((ws) => detachSession(ws, id)),
      moveTab: (tabId: string, targetId: string, position: 'before' | 'after') =>
        apply((ws) => moveTab(ws, tabId, targetId, position)),
      setLayout: (tabId: string, layout: Parameters<typeof setTabLayout>[2]) =>
        apply((ws) => setTabLayout(ws, tabId, layout)),
      /** Only call once the session list has loaded, so a reload keeps tabs while loading */
      prune: (existing: ReadonlySet<string>) => apply((ws) => pruneMissing(ws, existing)),
      /** Switches what pane `id` shows; the process behind it is never touched */
      setView: (id: string, view: PaneView) =>
        setViews((prev) => {
          if ((prev[id] ?? 'terminal') === view) return prev;
          const next = { ...prev };
          if (view === 'chat') next[id] = view;
          else delete next[id];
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
    } catch {
      // storage unavailable: browser panes reopen at their first page
    }
  }, [locations]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEWS_STORAGE_KEY, JSON.stringify(views));
    } catch {
      // storage unavailable: panes come back in the terminal view
    }
  }, [views]);

  return { workspace, openIds, views, locations, ...actions };
}
