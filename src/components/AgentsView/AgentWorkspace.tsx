import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tabSessionLabel } from '../../utils/sessionCopies';
import { Group, Panel, Separator, type Layout } from 'react-resizable-panels';
import { prunePaneMemory } from './Chat/paneMemory';
import { readSplitSizes, writeSplitSizes } from '../../utils/splitSizes';
import {
  X,
  Columns2,
  Rows2,
  LayoutGrid,
  Bot,
  Maximize2,
  SquareTerminal,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  LayoutPanelLeft,
  Plus,
  SquareDashed,
} from 'lucide-react';
import { SplitPicker, type SplitChoice } from './SplitPicker';
import { usePopover } from './PullRequestsPanel';
import { registerPaneBrowser } from '../../utils/links';
import type { AgentContext, AgentSession } from '../../types';
import {
  stateGlyph,
  transcriptId,
  sessionHarness,
  UI_VIEW_HARNESSES,
} from '../../utils/agentSessions';
import { useHost, useTransport } from '../../host';
import { useLabels } from '../../labels';
import type { PaneView } from '../../hooks/useAgentWorkspace';
import {
  AGENT_TAB_MIME,
  browserUrl,
  dropZone,
  prunedRoot,
  shellCwd,
  insertPosition,
  stepIndices,
  hiddenTabIds,
  isEmptyPane,
  isLocalPane,
  paneViewKey,
  stripScroll,
  tabTitle,
  type DropZone,
  type InsertPosition,
  type PaneLayout,
  type SplitNode,
  type Workspace,
  type WorkspaceTab,
} from '../../utils/agentWorkspace';
import { BtwCapture } from './BtwCapture';
import { PartBoundary } from './PartBoundary';
import { AgentTerminal } from './AgentTerminal';
import { ChatPane } from './Chat/ChatPane';
import type { AgentRowAction } from './AgentList';
import type { ChatSubmitKey } from '../../utils/chatEvents';
import type { FocusZone } from '../../hooks/useAgentFocusZone';
import { inModalDialog } from '../../utils/modalDialog';

interface AgentWorkspaceProps {
  sessions: AgentSession[];
  workspace: Workspace;
  onActivateTab: (tabId: string) => void;
  onFocusPane: (sessionId: string) => void;
  onClosePane: (sessionId: string) => void;
  onCloseTab: (tabId: string) => void;
  onMoveTab: (tabId: string, targetId: string, position: InsertPosition) => void;
  onSplit: (sessionId: string, targetId: string, zone: DropZone) => void;
  onDetach: (sessionId: string) => void;
  onSetLayout: (tabId: string, layout: PaneLayout) => void;
  /** Absent: panes offer no peek */
  onPeek?: (sessionId: string) => void;
  /** Cmd/Ctrl-click on a terminal link: show it in a browser pane next to `fromId` */
  onOpenLink?: (fromId: string, url: string) => void;
  /** Where keyboard focus is; only the active pane of the visible tab can show as focused */
  focusZone: FocusZone;
  /** Extra header content per pane (linked PRs, issues, processes) */
  renderPaneMeta?: (session: AgentSession) => React.ReactNode;
  /** Host buttons in a pane's header (`host.renderPaneActions`) */
  renderPaneActions?: (session: AgentSession, compact: boolean) => React.ReactNode;
  /** Context per listed session id: its `contextTokens` gate Handoff + Reset in the pane headers */
  contexts?: Record<string, AgentContext>;
  /** Context size above which a pane offers Handoff + Reset (`AgentViewSettings.handoffResetTokens`) */
  handoffResetTokens?: number;
  /**
   * Host view in place of a pane's body (`host.renderPaneView`); null: the pane as usual. With
   * `status`: one report task's details for the maximised threads panel of a UI view
   */
  renderPaneView?: (
    session: AgentSession,
    status?: { statusTask: { project: string; task: string }; onClose: () => void }
  ) => React.ReactNode;
  /** Closes the host view of a pane (`host.closePaneView`) */
  closePaneView?: (session: AgentSession) => void;
  /** The user asked to see the question of this pane: a click on its row or the N key */
  reveal?: { paneId: string; seq: number } | null;
  /** UI views (#189): key that sends a message */
  chatSubmitKey?: ChatSubmitKey;
  chatShowSteps?: boolean;
  /** `AgentViewSettings.threadTabs` */
  threadTabs?: boolean;
  /** `AgentViewSettings.planInChat` */
  planInChat?: boolean;
  /** `AgentViewSettings.backgroundInChat` */
  backgroundInChat?: boolean;
  onToggleChatSteps?: () => void;
  /** Panes shown in the UI view; the rest show their terminal */
  views?: Record<string, PaneView>;
  /** Switches a pane between terminal and UI view; its process is untouched */
  onSetView?: (sessionId: string, view: PaneView) => void;
  /**
   * Own content for a pane (Chats mode: a conversation reader); null keeps the default. Such a
   * pane never gets a terminal, so no process starts for it.
   */
  renderCustomPane?: (session: AgentSession, pane: CustomPaneProps) => React.ReactNode | null;
  /** Context-menu actions of a row: a failed agent's pane offers its respawn and terminal */
  rowActions?: (session: AgentSession) => AgentRowAction[];
  /** Shown while no tab is open */
  emptyState?: React.ReactNode;
  /** Host element for the tab strip (Orkumo's title bar); absent: the strip stands over the panes */
  stripOutlet?: HTMLElement | null;
  /** What a tab of three or more panes counts ("3 chats"); agents by default */
  paneNoun?: string;
  /** A choice in an empty split; without it empty splits only offer to close */
  onPickSplit?: (emptyId: string, choice: SplitChoice) => void;
  /** Sessions the empty split lists: attachable rail rows */
  pickerSessions?: AgentSession[];
  /** The view can start agents (the empty split offers "New agent") */
  canSpawn?: boolean;
  /** "+" at the end of the tab strip: a new, empty browser tab */
  onNewBrowserTab?: () => void;
  /** Current page per browser pane (`useAgentWorkspace().locations`) */
  locations?: Record<string, string>;
  onBrowserLocation?: (paneId: string, url: string) => void;
}

export interface CustomPaneProps {
  active: boolean;
  visible: boolean;
  onFocus: () => void;
  onClose: () => void;
  /** Own tab; only while the tab holds several panes */
  onMaximize?: () => void;
  /** Drag handle for rearranging; only while the tab holds several panes */
  headerProps?: React.HTMLAttributes<HTMLDivElement>;
}

/** What is being dragged: a whole tab (moves its active session on split) or one pane */
interface DragState {
  kind: 'tab' | 'pane';
  /** tab id for tabs, session id for panes */
  id: string;
  sessionId: string;
}

interface ResolvedTab {
  tab: WorkspaceTab;
  sessions: AgentSession[];
  /** The tab's split tree without panes that have not loaded */
  root: SplitNode;
}

const LAYOUTS: { id: Exclude<PaneLayout, 'single'>; icon: React.ReactNode }[] = [
  { id: 'columns', icon: <Columns2 size={14} /> },
  { id: 'rows', icon: <Rows2 size={14} /> },
  { id: 'grid', icon: <LayoutGrid size={14} /> },
];

const ZONE_HIGHLIGHT: Record<DropZone, string> = {
  left: 'inset-y-0 left-0 w-1/2',
  right: 'inset-y-0 right-0 w-1/2',
  top: 'inset-x-0 top-0 h-1/2',
  bottom: 'inset-x-0 bottom-0 h-1/2',
};

/**
 * A split of panes whose sizes outlive remounts and reloads (utils/splitSizes). Only a laid-out
 * group saves: a hidden one (another route) would report the sizes of a zero-width box.
 */
const SplitGroup: React.FC<{
  id: string;
  panelIds: string[];
  stacked: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ id, panelIds, stacked, style, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const panels = panelIds.join('|');
  // stored per group and panel set: a third pane split in and closed again leaves the sizes of
  // the two-pane split as they were. Read once per key: a stored layout only seeds the mount
  const key = `${id}:${panels}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for id and panelIds
  const defaultLayout = useMemo(() => readSplitSizes(key, panelIds), [key]);
  const save = useCallback(
    (layout: Layout) => {
      const el = ref.current;
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) writeSplitSizes(key, layout);
    },
    [key]
  );
  return (
    <Group
      id={id}
      elementRef={ref}
      orientation={stacked ? 'vertical' : 'horizontal'}
      className="h-full w-full"
      style={style}
      defaultLayout={defaultLayout}
      // onLayoutChange, not onLayoutChanged: hosts resolve the peer from ^4.3.3, which lacks it
      onLayoutChange={save}
    >
      {children}
    </Group>
  );
};

/** Panes narrower than this are unreadable terminals: stack them instead */
/** Narrowest pane that shows its header, chat and composer uncut: panes side by side stack below it, the split divider stops at it */
const MIN_PANE_PX = 420;
/** Stacked: header, a few log lines, composer, model chip and usage */
const MIN_PANE_HEIGHT_PX = 360;

/** Stand-in session for a browser pane, so tab strip, titles and drag treat it like any pane */
function browserSession(id: string): AgentSession | null {
  const url = browserUrl(id);
  if (url === null) return null;
  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    // keep the raw url as the name (an empty browser tab gets its title from the workspace)
  }
  return {
    id,
    sessionId: null,
    kind: 'background',
    cwd: url,
    startedAt: 0,
    name: host,
    state: null,
    pinned: false,
    order: null,
    links: [],
    displayState: 'idle',
  };
}

/** Stand-in session for an empty split or a view pane, named like the strip shows it */
function localSession(id: string, name: string, cwd = ''): AgentSession {
  return {
    id,
    sessionId: null,
    kind: 'background',
    cwd,
    startedAt: 0,
    name,
    state: null,
    pinned: false,
    order: null,
    links: [],
    displayState: 'idle',
  };
}

/** Stand-in session for a shell pane (#207): a plain shell in `cwd`, named after the folder */
function shellSession(id: string): AgentSession | null {
  const cwd = shellCwd(id);
  if (cwd === null) return null;
  return {
    id,
    sessionId: null,
    kind: 'interactive',
    cwd,
    startedAt: 0,
    name: cwd.split('/').filter(Boolean).pop() ?? cwd,
    state: null,
    pinned: false,
    order: null,
    links: [],
    displayState: 'idle',
  };
}

/** Built-in browser next to the agent terminals: the host's (`renderBrowser`; Orkumo: the Coding view's preview) */
export const BrowserPane: React.FC<{
  url: string;
  paneId?: string;
  autoFocusAddress?: boolean;
  onUrlChange?: (url: string) => void;
  active: boolean;
  onFocus: () => void;
  onClose: () => void;
  onMaximize?: () => void;
  headerProps?: React.HTMLAttributes<HTMLDivElement>;
}> = ({
  url,
  paneId,
  autoFocusAddress,
  onUrlChange,
  active,
  onFocus,
  onClose,
  onMaximize,
  headerProps,
}) => {
  const { renderBrowser } = useHost();
  const t = useLabels().terminal;
  if (!renderBrowser) return null;
  return (
    <div
      className={`h-full flex flex-col min-h-0 rounded border ${active ? 'border-blue-500/60' : 'border-gray-800'} bg-gray-900`}
      onMouseDownCapture={onFocus}
    >
      <div className="flex-1 min-h-0">
        {renderBrowser({
          url,
          paneId,
          onUrlChange,
          autoFocusAddress,
          onActivate: onFocus,
          onClose,
          closeLabel: t.closeBrowser,
          dragHandleProps: headerProps,
          actions: onMaximize && (
            <button
              onClick={onMaximize}
              className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 shrink-0"
              title={t.ownTab}
              aria-label={t.moveBrowserToOwnTab}
            >
              <Maximize2 size={14} />
            </button>
          ),
        })}
      </div>
    </div>
  );
};

/** A host view (board, issues, code, a module mode …) as a pane: a header like its siblings, the view below */
const ViewPane: React.FC<{
  name: string;
  icon?: React.ReactNode;
  active: boolean;
  onFocus: () => void;
  onClose: () => void;
  onMaximize?: () => void;
  headerProps?: React.HTMLAttributes<HTMLDivElement>;
  children: React.ReactNode;
}> = ({ name, icon, active, onFocus, onClose, onMaximize, headerProps, children }) => {
  const t = useLabels().terminal;
  const button =
    'p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';
  return (
    <div
      data-view-pane
      className={`h-full flex flex-col min-h-0 rounded border ${active ? 'border-blue-500/60' : 'border-gray-800'} bg-gray-900`}
      onMouseDownCapture={onFocus}
    >
      <div
        {...headerProps}
        className={`flex items-center gap-2 h-9 pl-2.5 pr-1 bg-gray-850 border-b border-gray-700 shrink-0 text-xs ${headerProps?.className ?? ''}`}
        title={headerProps ? t.dragPaneTitle : undefined}
      >
        <span className="shrink-0 text-gray-400" aria-hidden>
          {icon ?? <LayoutPanelLeft size={13} />}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium text-gray-200">{name}</span>
        {onMaximize && (
          <button
            type="button"
            onClick={onMaximize}
            className={button}
            title={t.ownTab}
            aria-label={t.moveViewToOwnTab}
          >
            <Maximize2 size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className={button}
          title={t.close}
          aria-label={t.closeView(name)}
        >
          <X size={14} />
        </button>
      </div>
      <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col">{children}</div>
    </div>
  );
};

const isAgentDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(AGENT_TAB_MIME);

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-inset';

/** Covers a pane while something is dragged; the pointer's nearest edge picks the split side */
const SplitOverlay: React.FC<{ onDropZone: (zone: DropZone) => void }> = ({ onDropZone }) => {
  const [zone, setZone] = useState<DropZone | null>(null);
  const zoneAt = (e: React.DragEvent) =>
    dropZone(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY);

  return (
    <div
      className="absolute inset-0 z-20"
      onDragOver={(e) => {
        if (!isAgentDrag(e)) return;
        e.preventDefault();
        setZone(zoneAt(e));
      }}
      onDragLeave={() => setZone(null)}
      onDrop={(e) => {
        if (!isAgentDrag(e)) return;
        e.preventDefault();
        setZone(null);
        onDropZone(zoneAt(e));
      }}
    >
      {zone && (
        <div
          className={`absolute ${ZONE_HIGHLIGHT[zone]} bg-blue-500/25 border border-blue-400/60 pointer-events-none`}
        />
      )}
    </div>
  );
};

/**
 * Attached agent sessions. Tabs and panes are decoupled: a tab holds one or more
 * panes (a split), and splitting moves a session into another tab instead of
 * creating a tab. Drag a tab or pane header onto a pane edge to split; drag a pane
 * header onto the empty tab strip to give it its own tab again.
 */
export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  sessions,
  workspace,
  onActivateTab,
  onFocusPane,
  onClosePane,
  onCloseTab,
  onMoveTab,
  onSplit,
  onDetach,
  onSetLayout,
  onPeek,
  onOpenLink: onOpenLinkProp,
  focusZone,
  renderPaneMeta,
  renderPaneActions,
  renderPaneView,
  closePaneView,
  reveal,
  contexts,
  handoffResetTokens,
  chatSubmitKey = 'mod+enter',
  chatShowSteps = false,
  threadTabs = false,
  planInChat = false,
  backgroundInChat = false,
  onToggleChatSteps,
  views = {},
  onSetView,
  renderCustomPane,
  emptyState,
  stripOutlet,
  paneNoun,
  rowActions,
  onPickSplit,
  pickerSessions = [],
  canSpawn = false,
  onNewBrowserTab,
  locations = {},
  onBrowserLocation,
}) => {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: InsertPosition } | null>(
    null
  );
  const [endHot, setEndHot] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const stripRef = useRef<HTMLDivElement>(null);
  const refocusId = useRef<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [bodyWidth, setBodyWidth] = useState(Infinity);
  const transport = useTransport();
  // Without a built-in browser there are no browser panes: links go to the system browser
  const { renderBrowser, views: hostViews = [], renderView } = useHost();
  const labels = useLabels();
  const t = labels.terminal;
  const onOpenLink = renderBrowser ? onOpenLinkProp : undefined;

  // Tabs whose sessions have not loaded yet stay in the stored workspace but are not shown
  const byId = new Map(sessions.map((s) => [s.id, s]));
  // (a browser pane alone is a tab of its own, #212; next to an agent it waits for the agent)
  const tabs: ResolvedTab[] = workspace.tabs
    .map((tab) => {
      const resolved = tab.panes
        .map((id) => {
          const own = byId.get(id);
          if (own) return own;
          if (isEmptyPane(id)) return localSession(id, t.emptySplit);
          const viewKey = paneViewKey(id);
          if (viewKey !== null) {
            const view = hostViews.find((v) => v.key === viewKey);
            return renderView && view ? localSession(id, view.label) : null;
          }
          const browser = renderBrowser ? browserSession(id) : null;
          if (browser) {
            const at = locations[id] ?? browserUrl(id) ?? '';
            let name = t.newBrowserTabTitle;
            try {
              if (at) name = new URL(at).host || at;
            } catch {
              name = at;
            }
            return { ...browser, name, cwd: at };
          }
          return shellSession(id);
        })
        .filter((s): s is AgentSession => !!s);
      const shown =
        resolved.length === tab.panes.length || resolved.some((s) => browserUrl(s.id) === null);
      const root = shown ? prunedRoot(tab.root, (id) => resolved.some((s) => s.id === id)) : null;
      return root && { tab, sessions: resolved, root };
    })
    .filter((t): t is ResolvedTab => !!t);
  const order = tabs.map((t) => t.tab.id);
  const activeTabId = order.includes(workspace.activeTabId ?? '')
    ? workspace.activeTabId
    : (order[0] ?? null);

  // Cmd+1 … Cmd+9: agent tab n in title bar order; capture phase so a focused terminal doesn't eat it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (inModalDialog(e.target)) return;
      const n = /^Digit([1-9])$/.exec(e.code)?.[1];
      const id = n && order[Number(n) - 1];
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      onActivateTab(id);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  });

  const noTabs = tabs.length === 0;
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    // A hidden workspace (another route, `display: none`) measures 0: it keeps its last width,
    // else every split would stack and its panes remount with their drafts, scroll and sizes
    const observer = new ResizeObserver(() => el.clientWidth > 0 && setBodyWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [noTabs]);

  const findTab = (id: string) =>
    stripRef.current?.querySelector<HTMLElement>(`[data-tab-id="${window.CSS.escape(id)}"]`);

  // Links in a UI view (plain anchors) open a split next to their pane, like terminal links
  const paneIds = useRef<string[]>([]);
  paneIds.current = workspace.tabs.flatMap((t) => t.panes);
  // panes whose UI view was shown (it stays mounted under the terminal view); a closed pane's goes
  const chatShown = useRef(new Set<string>());
  for (const id of chatShown.current)
    if (!paneIds.current.includes(id)) chatShown.current.delete(id);
  const openPanes = paneIds.current.join('|');
  useEffect(() => prunePaneMemory(openPanes.split('|')), [openPanes]);
  useEffect(() => {
    if (!onOpenLink) return;
    return registerPaneBrowser((paneId, url) => {
      if (!paneIds.current.includes(paneId)) return false;
      onOpenLink(paneId, url);
      return true;
    });
  }, [onOpenLink]);

  // Overflowing strip (Priority+): tabs that don't fit whole are hidden and listed on the right;
  // leading tabs give way only so far that the active tab is whole
  const [hiddenTabs, setHiddenTabs] = useState<string[]>([]);
  const [tabListOpen, setTabListOpen] = useState(false);
  const measureStrip = useRef<() => void>(() => {});
  measureStrip.current = () => {
    const strip = stripRef.current;
    if (!strip) return;
    const tabEls = [...strip.querySelectorAll<HTMLElement>('[data-tab-id]')].flatMap((el) =>
      el.parentElement ? [{ id: el.dataset.tabId ?? '', box: el.parentElement }] : []
    );
    for (const { box } of tabEls) box.style.display = box.style.visibility = '';
    const boxes = tabEls.map(({ id, box }) => ({
      left: box.offsetLeft,
      right: box.offsetLeft + box.offsetWidth,
      active: id === activeTabId,
    }));
    // tabs before the start leave the layout; scrolling instead stops short at the strip's end
    const start = stripScroll(boxes, strip.clientWidth);
    tabEls.forEach(({ box }, i) => {
      if (start > 0 && boxes[i].right <= start + 0.5) box.style.display = 'none';
    });
    const next = hiddenTabIds(
      strip.getBoundingClientRect(),
      tabEls.map(({ id, box }) => {
        const r = box.getBoundingClientRect();
        return { id, left: r.left, right: r.right };
      })
    );
    // set here, not in render: a tab must be visible again before it takes focus
    for (const { id, box } of tabEls) box.style.visibility = next.includes(id) ? 'hidden' : '';
    setHiddenTabs((prev) => (prev.join('|') === next.join('|') ? prev : next));
  };
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const observer = new ResizeObserver(() => measureStrip.current());
    observer.observe(strip);
    return () => observer.disconnect();
  }, [noTabs, stripOutlet]);
  // a keyboard move re-parents the tab's DOM node, which drops focus
  useLayoutEffect(() => {
    measureStrip.current();
    if (refocusId.current) findTab(refocusId.current)?.focus();
    refocusId.current = null;
  }, [activeTabId, order.join('|'), noTabs, stripOutlet]);

  const finishDrag = () => {
    setDrag(null);
    setDropTarget(null);
    setEndHot(false);
  };

  // dragend never fires when the dragged node unmounts mid-drag (session pruned); a stuck
  // drag leaves the full-size SplitOverlay over every pane.
  useEffect(() => {
    if (!drag) return;
    const stop = () => finishDrag();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stop();
    window.addEventListener('dragend', stop);
    window.addEventListener('drop', stop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('dragend', stop);
      window.removeEventListener('drop', stop);
      window.removeEventListener('keydown', onKey);
    };
  }, [drag]);
  useEffect(() => {
    if (drag && !byId.has(drag.sessionId) && !isLocalPane(drag.sessionId)) finishDrag();
  }, [drag, sessions]);

  const dragProps = (state: DragState) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(AGENT_TAB_MIME, state.id);
      e.dataTransfer.effectAllowed = 'move';
      setDrag(state);
    },
    onDragEnd: finishDrag,
  });

  /** Button variant: merge a single-pane tab into its neighbour tab as a split */
  const splitOut = (tabId: string, zone: 'right' | 'bottom') => {
    const index = order.indexOf(tabId);
    const source = tabs[index];
    const anchor = tabs[index + 1] ?? tabs[index - 1];
    if (source && anchor) onSplit(source.tab.activeSessionId, anchor.tab.activeSessionId, zone);
  };

  // "+" after the tabs: a new, empty browser tab (also the configurable shortcut of the host)
  const newBrowserTab = onNewBrowserTab && renderBrowser && (
    <button
      type="button"
      onClick={onNewBrowserTab}
      data-new-browser-tab
      className={`flex items-center justify-center h-full px-2 shrink-0 text-gray-400 hover:text-white hover:bg-gray-800 ${focusRing}`}
      title={t.newBrowserTab}
      aria-label={t.newBrowserTab}
    >
      <Plus size={14} aria-hidden />
    </button>
  );

  if (tabs.length === 0) {
    const strip =
      newBrowserTab && stripOutlet
        ? createPortal(
            <div data-agent-tab-strip className="flex items-center min-w-0 h-full">
              {newBrowserTab}
            </div>,
            stripOutlet
          )
        : null;
    if (emptyState)
      return (
        <>
          {strip}
          {emptyState}
        </>
      );
    return (
      <div className="h-full flex flex-col items-center justify-center text-gray-500 gap-3 p-8 text-center">
        {strip}
        <Bot size={40} className="text-gray-700" />
        <div className="text-sm">
          {t.noAgentAttached(<kbd className="kbd">Enter</kbd>, <kbd className="kbd">→</kbd>)}
        </div>
        <div className="text-xs text-gray-500">{t.dragTabsHint}</div>
      </div>
    );
  }

  const renderPane = (
    { tab, sessions: panes }: ResolvedTab,
    session: AgentSession,
    visible: boolean
  ) => {
    const multi = panes.length > 1;
    const url = browserUrl(session.id);
    // A harness pane started here (#195): the server row that claimed it knows its state and session
    const row = sessions.find((s) => s.paneId === session.id);
    const contextTokens = contexts?.[(row ?? session).id]?.contextTokens;
    // #220: the transcript lives on the pane's instance; the transport routes the view there by
    // pane id, so a picker on another instance changes nothing here
    const viewSessionId = transcriptId(session) ?? (row ? transcriptId(row) : null);
    const viewable =
      !!transport.chat &&
      url === null &&
      shellCwd(session.id) === null &&
      UI_VIEW_HARNESSES[sessionHarness(session)] &&
      !session.ptyArgs?.includes('--cloud');
    const chatView = viewable && views[session.id] === 'chat';
    // once shown, the UI view stays mounted under the terminal view (hidden): its draft, open
    // thread and scroll position are there again when the pane switches back
    if (chatView) chatShown.current.add(session.id);
    const chatMounted = viewable && chatShown.current.has(session.id);
    const active = session.id === tab.activeSessionId;
    const focused = visible && focusZone === 'terminal' && active;
    const dragHeader = multi
      ? {
          ...dragProps({ kind: 'pane', id: session.id, sessionId: session.id }),
          className: drag?.id === session.id ? 'opacity-50' : '',
        }
      : undefined;
    const hostActions =
      url === null && renderPaneActions
        ? (compact: boolean) => renderPaneActions(session, compact)
        : undefined;
    const paneView = url === null ? (renderPaneView?.(session) ?? null) : null;
    const viewKey = paneViewKey(session.id);
    // The tab's project: its first agent pane, else its first shell
    const projectCwd =
      panes.find((p) => !isLocalPane(p.id) && p.cwd)?.cwd ??
      panes.map((p) => shellCwd(p.id)).find((c) => c !== null) ??
      null;
    const builtin = isEmptyPane(session.id) ? (
      <SplitPicker
        projectCwd={projectCwd}
        sessions={pickerSessions}
        views={renderView ? hostViews : []}
        canSpawn={canSpawn}
        canBrowse={!!renderBrowser}
        focused={visible && active}
        onPick={(choice) => onPickSplit?.(session.id, choice)}
        onClose={() => onClosePane(session.id)}
        onFocus={() => onFocusPane(session.id)}
      />
    ) : viewKey !== null && renderView ? (
      <ViewPane
        name={session.name}
        icon={hostViews.find((v) => v.key === viewKey)?.icon}
        active={active}
        onFocus={() => onFocusPane(session.id)}
        onClose={() => onClosePane(session.id)}
        onMaximize={multi ? () => onDetach(session.id) : undefined}
        headerProps={dragHeader}
      >
        {renderView({ view: viewKey, paneId: session.id, visible })}
      </ViewPane>
    ) : null;
    const custom =
      builtin ??
      renderCustomPane?.(session, {
        active,
        visible,
        onFocus: () => onFocusPane(session.id),
        onClose: () => onClosePane(session.id),
        onMaximize: multi ? () => onDetach(session.id) : undefined,
        headerProps: dragHeader,
      });
    return (
      <div className="relative h-full min-h-0" data-pane-id={session.id}>
        {/* /btw answers live only on the screen of a Claude pane (BtwCapture) */}
        {!custom && url === null && viewSessionId && sessionHarness(session) === 'claude' && (
          <BtwCapture paneId={session.id} sessionId={viewSessionId} />
        )}
        {custom ? (
          custom
        ) : url !== null ? (
          <BrowserPane
            url={locations[session.id] ?? url}
            paneId={session.id}
            autoFocusAddress={!url && !locations[session.id] && visible && active}
            onUrlChange={onBrowserLocation && ((next) => onBrowserLocation(session.id, next))}
            active={active}
            onFocus={() => onFocusPane(session.id)}
            onClose={() => onClosePane(session.id)}
            onMaximize={multi ? () => onDetach(session.id) : undefined}
            headerProps={dragHeader}
          />
        ) : (
          // The terminal stays mounted under the UI view: its PTY is the agent
          <div className={`h-full ${chatView ? 'invisible' : ''}`} aria-hidden={chatView}>
            <PartBoundary name={labels.shell.partTerminal(session.name)}>
              <AgentTerminal
                session={session}
                visible={visible && !chatView}
                active={active && !chatView}
                focused={focused && !chatView}
                onFocus={() => onFocusPane(session.id)}
                onClose={() => onClosePane(session.id)}
                onPeek={onPeek && (() => onPeek(session.id))}
                onMaximize={multi ? () => onDetach(session.id) : undefined}
                solo={!multi}
                meta={renderPaneMeta?.(session)}
                hostActions={hostActions}
                contextTokens={contextTokens}
                handoffResetTokens={handoffResetTokens}
                paneView={chatView ? null : paneView}
                onOpenLink={onOpenLink && ((link) => onOpenLink(session.id, link))}
                onShowChat={viewable && onSetView ? () => onSetView(session.id, 'chat') : undefined}
                headerProps={
                  dragHeader && {
                    ...dragHeader,
                    title: t.dragPaneTitle,
                  }
                }
              />
            </PartBoundary>
          </div>
        )}
        {chatMounted && !custom && (
          <div className={`absolute inset-0 ${chatView ? '' : 'hidden'}`} aria-hidden={!chatView}>
            <PartBoundary
              name={labels.shell.partUiView(session.name)}
              action={
                onSetView && {
                  label: labels.terminal.terminalView,
                  onClick: () => onSetView(session.id, 'terminal'),
                }
              }
            >
              <ChatPane
                pane={session}
                agent={row ?? session}
                sessionId={viewSessionId}
                active={active && chatView}
                visible={visible && chatView}
                focused={focused && chatView}
                submitKey={chatSubmitKey}
                showSteps={chatShowSteps}
                threadTabs={threadTabs}
                planInChat={planInChat}
                backgroundInChat={backgroundInChat}
                onToggleSteps={() => onToggleChatSteps?.()}
                onFocus={() => onFocusPane(session.id)}
                onClose={() => onClosePane(session.id)}
                onMaximize={multi ? () => onDetach(session.id) : undefined}
                contextTokens={contextTokens}
                handoffResetTokens={handoffResetTokens}
                onShowTerminal={() => onSetView?.(session.id, 'terminal')}
                hostActions={hostActions}
                paneView={paneView}
                onClosePaneView={closePaneView && (() => closePaneView(session))}
                rowActions={rowActions?.(row ?? session)}
                revealSeq={reveal?.paneId === session.id ? reveal.seq : 0}
                renderStatus={
                  renderPaneView &&
                  ((statusTask, onClose) => renderPaneView(session, { statusTask, onClose }))
                }
                headerProps={dragHeader}
              />
            </PartBoundary>
          </div>
        )}
        {drag && drag.sessionId !== session.id && visible && (
          <SplitOverlay
            onDropZone={(zone) => (onSplit(drag.sessionId, session.id, zone), finishDrag())}
          />
        )}
      </div>
    );
  };

  /** One level of the split tree; `width` is the share of the body this node gets (estimate) */
  const renderNode = (
    resolved: ResolvedTab,
    node: SplitNode,
    visible: boolean,
    width: number
  ): React.ReactNode => {
    if ('pane' in node) {
      const session = resolved.sessions.find((s) => s.id === node.pane);
      return session ? renderPane(resolved, session, visible) : null;
    }
    // The stored tree stays; only the rendering stacks panes that would be too narrow
    const stacked = node.dir === 'column' || width / node.children.length < MIN_PANE_PX;
    const panelId = (child: SplitNode) => `agent-pane-${resolved.tab.id}-${child.id}`;
    // One element type whether stacked or not: a different wrapper would remount every pane
    return (
      <div className={`h-full w-full ${stacked ? 'overflow-y-auto' : ''}`}>
        <SplitGroup
          id={`agent-split-${resolved.tab.id}-${node.id}-${stacked ? 'v' : 'h'}`}
          panelIds={node.children.map(panelId)}
          stacked={stacked}
          // stacked panes keep their minimum height; a window too short for all scrolls
          style={
            stacked ? { minHeight: node.children.length * (MIN_PANE_HEIGHT_PX + 4) } : undefined
          }
        >
          {node.children.map((child, index) => (
            <React.Fragment key={child.id}>
              {index > 0 && (
                <Separator
                  className={`${stacked ? 'h-1 cursor-row-resize' : 'w-1 cursor-col-resize'} bg-gray-800 hover:bg-blue-500/50 transition-colors`}
                />
              )}
              <Panel
                id={panelId(child)}
                minSize={stacked ? MIN_PANE_HEIGHT_PX : MIN_PANE_PX}
                className="min-h-0 min-w-0"
              >
                {renderNode(
                  resolved,
                  child,
                  visible,
                  stacked ? width : width / node.children.length
                )}
              </Panel>
            </React.Fragment>
          ))}
        </SplitGroup>
      </div>
    );
  };

  const renderPanes = (resolved: ResolvedTab, visible: boolean) =>
    'pane' in resolved.root ? (
      renderNode(resolved, resolved.root, visible, bodyWidth)
    ) : (
      <div className="h-full p-1">{renderNode(resolved, resolved.root, visible, bodyWidth)}</div>
    );

  const dropOnTab = (targetId: string, position: InsertPosition) => {
    if (drag?.kind === 'tab') onMoveTab(drag.id, targetId, position);
    finishDrag();
  };

  // In the host's title bar the strip is as wide as its tabs, so the bar keeps room to drag the window
  const strip = (
    <div
      data-agent-tab-strip
      className={`flex items-center min-w-0 ${
        stripOutlet ? 'h-full' : 'bg-gray-900 border-b border-gray-800 shrink-0 h-9'
      }`}
    >
      <div
        ref={stripRef}
        role="tablist"
        aria-label={t.attachedAgents}
        className={`${stripOutlet ? 'min-w-0' : 'flex-1'} relative flex items-center overflow-hidden h-full`}
      >
        {tabs.map(({ tab, sessions: panes }) => {
          const isActive = tab.id === activeTabId;
          const lead = panes.find((s) => s.id === tab.activeSessionId) ?? panes[0];
          const needsInput = panes.some((s) => s.displayState === 'needs-input');
          const glyph = stateGlyph(
            needsInput ? 'needs-input' : lead.displayState,
            labels.shell.displayStates
          );
          const title = tabTitle(
            panes.map((s) => s.name),
            paneNoun
          );
          const indicator = dropTarget?.id === tab.id ? dropTarget.position : null;
          return (
            <div
              key={tab.id}
              {...dragProps({ kind: 'tab', id: tab.id, sessionId: tab.activeSessionId })}
              onDragOver={(e) => {
                if (!isAgentDrag(e) || drag?.kind !== 'tab') return;
                e.preventDefault();
                setDropTarget({
                  id: tab.id,
                  position: insertPosition(e.currentTarget.getBoundingClientRect(), e.clientX),
                });
              }}
              onDragLeave={() => setDropTarget((t) => (t?.id === tab.id ? null : t))}
              onDrop={(e) => {
                if (drag?.kind !== 'tab') return;
                e.preventDefault();
                dropOnTab(tab.id, indicator ?? 'before');
              }}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              className={`group relative flex items-center pl-2.5 pr-1 h-full min-w-[120px] max-w-[220px] border-r border-gray-800 shrink-0 text-xs transition-colors ${
                isActive
                  ? 'bg-gray-800 text-white'
                  : 'text-gray-400 hover:bg-gray-850 hover:text-gray-200'
              } ${drag?.kind === 'tab' && drag.id === tab.id ? 'opacity-40' : ''}`}
              title={panes.map((s) => t.tabPaneTitle(s.name, s.cwd, s.sessionId)).join('\n')}
            >
              {isActive && <div className="absolute top-0 left-0 right-0 h-0.5 bg-blue-500" />}
              {indicator && (
                <div
                  className={`absolute inset-y-1 w-0.5 rounded bg-blue-400 pointer-events-none ${
                    indicator === 'before' ? 'left-0' : 'right-0'
                  }`}
                />
              )}
              <button
                type="button"
                role="tab"
                id={`agent-tab-${tab.id}`}
                data-tab-id={tab.id}
                aria-selected={isActive}
                aria-controls={`agent-tabpanel-${tab.id}`}
                aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
                aria-label={t.tabAria(title, glyph.label, panes.length, needsInput)}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onActivateTab(tab.id)}
                onKeyDown={(e) => {
                  if (e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                    e.preventDefault();
                    const delta = e.key === 'ArrowLeft' ? -1 : 1;
                    const step = stepIndices(order, tab.id, delta);
                    if (step) {
                      refocusId.current = tab.id;
                      onMoveTab(tab.id, order[step.to], delta < 0 ? 'before' : 'after');
                      setAnnouncement(t.tabMoved(title, step.to + 1, order.length));
                    }
                    return;
                  }
                  const at = order.indexOf(tab.id);
                  const next =
                    e.key === 'ArrowLeft'
                      ? at - 1
                      : e.key === 'ArrowRight'
                        ? at + 1
                        : e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? order.length - 1
                            : -1;
                  if (next >= 0 && next < order.length && !e.altKey) {
                    e.preventDefault();
                    refocusId.current = order[next];
                    onActivateTab(order[next]);
                  }
                }}
                className={`flex items-center gap-1.5 flex-1 min-w-0 h-full text-left ${focusRing}`}
              >
                {shellCwd(lead.id) !== null ? (
                  <SquareTerminal size={12} className="text-gray-400 shrink-0" aria-hidden="true" />
                ) : browserUrl(lead.id) !== null ? (
                  <Globe size={12} className="text-gray-400 shrink-0" aria-hidden="true" />
                ) : isEmptyPane(lead.id) ? (
                  <SquareDashed size={12} className="text-gray-400 shrink-0" aria-hidden="true" />
                ) : paneViewKey(lead.id) !== null ? (
                  <LayoutPanelLeft
                    size={12}
                    className="text-gray-400 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className={`${glyph.className} ${glyph.animate ? 'animate-spin motion-reduce:animate-none' : ''}`}
                    aria-hidden="true"
                  >
                    <glyph.Icon size={11} aria-hidden="true" />
                  </span>
                )}
                {/* the name keeps its room; the session id gives way first */}
                <span className="min-w-0 flex-[1_1_auto] truncate">{title}</span>
                {/* a browser pane's id is its url, which the title already shows */}
                {!isLocalPane(lead.id) && tabSessionLabel(lead) && (
                  <span
                    className="min-w-0 shrink-[4] truncate font-mono text-[10px] text-gray-500"
                    data-testid="tab-session-id"
                  >
                    {tabSessionLabel(lead)}
                  </span>
                )}
                {panes.length > 1 && (
                  <span
                    className="px-1 rounded bg-gray-700 text-[10px] leading-4 text-gray-300 shrink-0"
                    aria-hidden="true"
                  >
                    {panes.length}
                  </span>
                )}
                {needsInput && (
                  <span
                    className="w-2 h-2 rounded-full bg-yellow-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
              <span
                className={`flex items-center shrink-0 ${
                  isActive ? '' : 'opacity-0'
                } group-hover:opacity-100 group-focus-within:opacity-100`}
              >
                {isActive && panes.length === 1 && tabs.length > 1 && (
                  <span className="hidden group-hover:flex group-focus-within:flex items-center">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        splitOut(tab.id, 'right');
                      }}
                      className={`p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 ${focusRing}`}
                      title={t.splitRightTitle}
                      aria-label={t.splitRight(title)}
                    >
                      <Columns2 size={12} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        splitOut(tab.id, 'bottom');
                      }}
                      className={`p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 ${focusRing}`}
                      title={t.splitDownTitle}
                      aria-label={t.splitDown(title)}
                    >
                      <Rows2 size={12} />
                    </button>
                  </span>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={`p-1.5 rounded hover:bg-gray-700 text-gray-400 hover:text-white ${focusRing}`}
                  aria-label={t.closeNamed(title)}
                  title={t.close}
                >
                  <X size={12} />
                </button>
              </span>
            </div>
          );
        })}
        {/* Empty strip: a tab dropped here moves to the end, a pane gets its own tab */}
        <div
          className={`flex-1 min-w-8 h-full ${endHot ? 'bg-blue-500/20' : ''}`}
          onDragOver={(e) => {
            if (!isAgentDrag(e) || !drag) return;
            e.preventDefault();
            if (drag.kind === 'tab')
              setDropTarget({ id: order[order.length - 1], position: 'after' });
            else setEndHot(true);
          }}
          onDragLeave={() => {
            setDropTarget(null);
            setEndHot(false);
          }}
          onDrop={(e) => {
            if (!drag) return;
            e.preventDefault();
            if (drag.kind === 'pane') onDetach(drag.sessionId);
            dropOnTab(order[order.length - 1], 'after');
          }}
        />
      </div>
      {newBrowserTab}
      {hiddenTabs.length > 0 && (
        <div className="relative shrink-0 h-full border-l border-gray-800">
          <button
            type="button"
            data-popover-trigger
            aria-expanded={tabListOpen}
            aria-haspopup="menu"
            onClick={() => setTabListOpen((o) => !o)}
            className={`flex items-center gap-1 h-full px-2 text-xs text-gray-300 hover:bg-gray-800 hover:text-white ${focusRing}`}
            title={t.allTabs}
            aria-label={t.allTabsHidden(hiddenTabs.length)}
          >
            <span className="tabular-nums text-[11px] text-gray-400">+{hiddenTabs.length}</span>
            <ChevronDown size={13} aria-hidden />
          </button>
          {tabListOpen && (
            <TabList
              items={tabs.map(({ tab, sessions: panes }) => ({
                id: tab.id,
                title: tabTitle(
                  panes.map((s) => s.name),
                  paneNoun
                ),
                active: tab.id === activeTabId,
                hidden: hiddenTabs.includes(tab.id),
              }))}
              onPick={(id) => {
                setTabListOpen(false);
                onActivateTab(id);
              }}
              onClose={() => setTabListOpen(false)}
            />
          )}
        </div>
      )}
      {(() => {
        const activeTab = tabs.find((t) => t.tab.id === activeTabId);
        if (!activeTab || activeTab.sessions.length < 2) return null;
        return (
          <div
            className="flex items-center gap-0.5 px-1 shrink-0"
            role="group"
            aria-label={t.paneLayout}
          >
            {LAYOUTS.map((item) => (
              <button
                key={item.id}
                onClick={() => onSetLayout(activeTab.tab.id, item.id)}
                className={`p-1.5 rounded transition-colors ${focusRing} ${
                  activeTab.tab.layout === item.id
                    ? 'bg-gray-700 text-white'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                }`}
                title={t.layout(item.id)}
                aria-label={t.layout(item.id)}
                aria-pressed={activeTab.tab.layout === item.id}
              >
                {item.icon}
              </button>
            ))}
          </div>
        );
      })()}
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col min-h-0">
      {stripOutlet ? createPortal(strip, stripOutlet) : strip}

      {/* Tab contents: every tab stays mounted so terminals keep their WebSockets */}
      <div ref={bodyRef} className="relative flex-1 min-h-0">
        {tabs.map((resolved) => {
          const { tab } = resolved;
          const visible = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tabpanel"
              id={`agent-tabpanel-${tab.id}`}
              aria-labelledby={`agent-tab-${tab.id}`}
              className={`absolute inset-0 flex-col min-h-0 ${visible ? 'flex' : 'hidden'}`}
            >
              <div className="flex-1 min-h-0">{renderPanes(resolved, visible)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Every tab of the strip, marked visible or hidden (scrolled out); a pick activates it */
const TabList: React.FC<{
  items: { id: string; title: string; active: boolean; hidden: boolean }[];
  onPick: (id: string) => void;
  onClose: () => void;
}> = ({ items, onPick, onClose }) => {
  const ref = usePopover(onClose, true);
  const t = useLabels().terminal;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="menu"
      aria-label={t.allTabs}
      className="absolute right-0 top-full z-50 mt-1 w-72 max-h-[60vh] overflow-y-auto rounded-lg border border-gray-600 bg-gray-900 py-1 shadow-2xl outline-none"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={() => onPick(item.id)}
          className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-gray-800 focus-visible:bg-gray-800 focus-visible:outline-none ${
            item.active ? 'text-white' : item.hidden ? 'text-gray-400' : 'text-gray-200'
          }`}
        >
          {item.hidden ? (
            <EyeOff size={12} aria-hidden className="shrink-0 text-gray-500" />
          ) : (
            <Eye size={12} aria-hidden className="shrink-0 text-emerald-400" />
          )}
          <span className="min-w-0 flex-1 truncate" title={item.title}>
            {item.title}
          </span>
          <span className="shrink-0 text-[10px] text-gray-500">
            {item.active ? t.tabActive : item.hidden ? t.tabHidden : t.tabVisible}
          </span>
        </button>
      ))}
    </div>
  );
};
