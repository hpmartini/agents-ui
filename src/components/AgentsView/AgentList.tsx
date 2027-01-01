import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampMenuPosition } from '../../utils/menuPosition';
import {
  AppWindow,
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  CircleDot,
  CircleStop,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FolderOpen,
  GitBranch,
  GitBranchPlus,
  Kanban,
  MessageSquarePlus,
  MoreHorizontal,
  Network,
  Pencil,
  Pin,
  RotateCcw,
  Send,
  Settings,
  Smartphone,
  SquareTerminal,
  Star,
  Timer,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import type {
  AgentSession,
  AgentGrouping,
  AgentContext,
  AgentCardDensity,
  AgentCardElement,
  AgentHarness,
  AgentCardFields,
  AgentPrLink,
} from '../../types';
import { DEFAULT_AGENT_CARD_FIELDS } from '../../types';
import {
  AgentServer,
  NavItem,
  SessionGroup,
  SessionLookup,
  stateGlyph,
  statusLineText,
  sessionAgeMs,
  formatAge,
  dirName,
  displayRepo,
  cardSlots,
  parseWorkflowName,
  workflowIssue,
  sessionHarness,
  harnessLabel,
  appOriginLabel,
  isOrchestrator,
  orchestratorRole,
  ORCHESTRATORS_GROUP_KEY,
  isNeedsYou,
  railTotals,
} from '../../utils/agentSessions';
import { FAVORITES_GROUP_KEY, groupNeighbour } from '../../hooks/useRailPreferences';
import type { AgentConfigLike } from './types';
import { RailNavProps } from './ProjectsRail';
import { IssuePill, PrPill, ServerLinks, SubagentsBadge } from './SessionLinks';
import { CacheBadge } from './CacheBadge';
import { cacheCountdown, isCacheWarning } from '../../utils/agentCache';
import { useLabels } from '../../labels';

/** Harness badge colours (#195): Claude stays quiet, the others stand out */
const HARNESS_BADGE: Record<AgentHarness, string> = {
  claude: 'border-gray-600 text-gray-300',
  omp: 'border-fuchsia-500/60 text-fuchsia-200',
  opencode: 'border-sky-500/60 text-sky-200',
  codex: 'border-emerald-500/60 text-emerald-200',
  pi: 'border-amber-500/60 text-amber-200',
};

/** Synthetic sections at the top (orchestrators, favorites): not reorderable, no project actions */
const SYNTHETIC_GROUPS = new Set<string>([ORCHESTRATORS_GROUP_KEY, FAVORITES_GROUP_KEY]);

/** Drag payload of a group header (separate from the workspace tab drag) */
export const RAIL_GROUP_MIME = 'application/x-devorbit-rail-group';

/** Drag payload of an agent row in manual sort mode (#299) */
export const RAIL_SESSION_MIME = 'application/x-devorbit-rail-session';

export interface AgentRowAction {
  id: string;
  label: string;
  /** Overrides the context-menu icon picked by id (MENU_ICONS), e.g. for module modes */
  icon?: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface AgentListProps {
  items: NavItem[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onActivate: (item: NavItem) => void;
  /** Without it (no peek in this host) the rows have no Peek button */
  onTogglePeek?: (session: AgentSession) => void;
  peekId: string | null;
  openIds: Set<string>;
  /** Single click on a session that is already attached: jump into its terminal */
  onFocusOpen?: (id: string) => void;
  now: number;
  grouping: AgentGrouping;
  cardDensity?: AgentCardDensity;
  /** Which card slot each detail element sits in (#159) */
  cardFields?: AgentCardFields;
  /** workflow links, to tell workflow agents from hand-started ones */
  lookup?: SessionLookup;
  /** Repo / issue / sub-agent data per session id (may be empty while loading) */
  contexts: Record<string, AgentContext | undefined>;
  /** Matched Orkumo dev servers per session id */
  servers: Map<string, AgentServer[]>;
  /** Filters hide everything: show a different empty state */
  filtered?: boolean;
  /** Row PR chip opens the PR panel, filtered to that repo ("owner/repo") */
  onOpenPr?: (links: AgentPrLink[]) => void;
  rowActions: (session: AgentSession) => AgentRowAction[];
  groupActions: (group: SessionGroup) => AgentRowAction[];
  /** Session that was just backgrounded/dispatched (rendered bold) */
  highlightedId?: string | null;
  /** Keys of collapsed groups (chevron state) */
  collapsedKeys: Set<string>;
  /** Scrolls together with the list (the rail has a single scroller) */
  top?: React.ReactNode;
  /** Rendered after the session cards, inside the same scroller (remote devices) */
  bottom?: React.ReactNode;
  /** Project grouping: app lookup and navigation for the cluster headers */
  appsById?: Map<string, AgentConfigLike>;
  nav?: RailNavProps;
  /** Keyboard focus is in the rail: selection is solid, otherwise hollow (focus is in a terminal) */
  railFocused?: boolean;
  /** Session open in the workspace: gets a marker, its group is revealed and the row scrolled in */
  activeSessionId?: string | null;
  /** Called when the active session's row is not rendered (group collapsed) so the owner can expand it */
  onRevealActive?: (sessionId: string) => void;
  /** Single click on a group header; falls back to onActivate */
  onToggleGroup?: (key: string) => void;
  favoriteGroupKeys?: Set<string>;
  favoriteSessionIds?: Set<string>;
  /** Rows whose details (PRs, issues, servers) are open */
  expandedSessionIds?: Set<string>;
  /** Chevron on the card's left: open or close its details */
  onToggleExpanded?: (id: string) => void;
  onToggleFavoriteGroup?: (key: string) => void;
  onToggleFavoriteSession?: (id: string) => void;
  /** Drag-and-drop / menu reorder: move `key` to the position of `targetKey` among `visibleKeys` */
  onMoveGroup?: (key: string, targetKey: string, visibleKeys: string[]) => void;
  /** Set only with the "Manual" sort: drag-and-drop / Alt+Up/Down moves an agent inside its group */
  onMoveSession?: (
    groupKey: string,
    id: string,
    targetId: string,
    visibleIds: string[],
    hiddenIds: string[]
  ) => void;
  /** Board issue keys ("owner/name#12") per session id, derived from the GitHub project */
  issuesByAgent?: Map<string, string[]>;
  onOpenIssue?: (issueKey: string) => void;
  /** `agentView.orchestrators`: marked sessions get the Orchestrator badge */
  orchestratorIds?: readonly string[];
  /** `agentView.orchestratorRoles`: the badge names the role */
  orchestratorRoles?: Readonly<Record<string, string>>;
}

/** Selected row/header: filled while the rail has focus, outline only while it does not */
export const selectedClass = (focused: boolean) =>
  focused
    ? 'bg-sel text-white [&_.text-gray-300]:text-gray-100 [&_.text-gray-400]:text-gray-200 [&_.text-gray-500]:text-gray-200 [&_.text-gray-500]:text-gray-200 [&_.text-emerald-400]:text-emerald-200 [&_.text-yellow-400]:text-yellow-200 [&_.text-blue-300]:text-blue-100 [&_.text-sky-300]:text-sky-100'
    : 'bg-transparent text-white ring-2 ring-inset ring-cursor';

/** Name and path of a linked worktree for tooltips; `word` is the locale's "worktree" */
const worktreeTitle = (repo: NonNullable<AgentContext['repo']>, word: string) =>
  `${word}${repo.worktreeName ? ` ${repo.worktreeName}` : ''}${repo.worktreePath ? `\n${repo.worktreePath}` : ''}`;

/** Star toggle: hidden until the parent `group` is hovered or focused (always on touch), always visible when set */
const FavoriteButton: React.FC<{
  active: boolean;
  label: string;
  onToggle: () => void;
  alwaysVisible?: boolean;
}> = ({ active, label, onToggle, alwaysVisible }) => (
  <button
    onClick={(e) => {
      e.stopPropagation();
      onToggle();
    }}
    aria-pressed={active}
    aria-label={label}
    title={label}
    className={`shrink-0 flex items-center justify-center min-h-8 min-w-8 rounded hover:bg-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor ${
      active || alwaysVisible
        ? 'opacity-100'
        : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'
    } ${active ? 'text-amber-400' : 'text-gray-400 hover:text-white'}`}
  >
    <Star size={11} className={active ? 'fill-current' : ''} />
  </button>
);

/** Context-menu icon per action id (row and group menus share ids where they mean the same) */
const MENU_ICONS: Record<string, LucideIcon> = {
  favorite: Star,
  attach: AppWindow,
  'claude-app': ExternalLink,
  peek: Eye,
  code: Code2,
  'view-code': Code2,
  terminal: SquareTerminal,
  'open-terminal': SquareTerminal,
  board: Kanban,
  'view-board': Kanban,
  pin: Pin,
  rename: Pencil,
  stop: CircleStop,
  respawn: RotateCcw,
  orchestrator: Network,
  'copy-id': Copy,
  delete: Trash2,
  'delete-all': Trash2,
  toggle: ChevronsDownUp,
  'move-up': ArrowUp,
  'move-down': ArrowDown,
  'open-project': FolderOpen,
  'project-settings': Settings,
  'fixed-project': Bookmark,
  'new-issue': CircleDot,
  'dispatch-here': Send,
  'new-agent': MessageSquarePlus,
};

/** Context-menu sections in display order: view, open, organize, create, run, delete */
const MENU_SECTIONS: string[][] = [
  ['toggle', 'move-up', 'move-down'],
  [
    'open-project',
    'attach',
    'claude-app',
    'peek',
    'code',
    'view-code',
    'terminal',
    'open-terminal',
    'board',
    'view-board',
    'mode:',
  ],
  [
    'favorite',
    'pin',
    'rename',
    'orchestrator',
    'role:',
    'fixed-project',
    'project-settings',
    'copy-id',
  ],
  ['new-issue', 'dispatch-here', 'new-agent'],
  ['stop', 'respawn'],
  ['delete', 'delete-all'],
];
const sectionOf = (id: string) => {
  const at = MENU_SECTIONS.findIndex((ids) =>
    ids.some((known) => (known.endsWith(':') ? id.startsWith(known) : id === known))
  );
  return at < 0 ? MENU_SECTIONS.length : at;
};

/** Menu actions split into their sections (in order, empty ones left out); unknown ids come last */
export function menuSections(actions: AgentRowAction[]): AgentRowAction[][] {
  const out: AgentRowAction[][] = [];
  for (const action of actions) (out[sectionOf(action.id)] ??= []).push(action);
  return out.filter(Boolean);
}

/** Hover button for one menu action (same entry as in the context menu); takes no room until hovered, keyboard uses the menu */
const ActionButton: React.FC<{
  action?: AgentRowAction;
  icon: React.ReactNode;
  className?: string;
}> = ({ action, icon, className = 'p-0.5' }) =>
  action && !action.disabled ? (
    <button
      onClick={(e) => {
        e.stopPropagation();
        action.onSelect();
      }}
      className={`shrink-0 rounded text-gray-400 hover:text-white hover:bg-gray-700 hidden group-hover:flex [@media(hover:none)]:flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor ${className}`}
      title={action.label}
      aria-label={action.label}
    >
      {icon}
    </button>
  ) : null;

/**
 * Session list with group headers, keyboard selection and per-row menus.
 */
export const AgentList: React.FC<AgentListProps> = ({
  items,
  selectedIndex,
  onSelectIndex,
  onActivate,
  onTogglePeek,
  peekId,
  openIds,
  onFocusOpen,
  now,
  grouping,
  cardDensity = 'comfortable',
  cardFields = DEFAULT_AGENT_CARD_FIELDS,
  lookup,
  contexts,
  servers,
  filtered,
  onOpenPr,
  rowActions,
  groupActions,
  highlightedId,
  collapsedKeys,
  top,
  bottom,
  appsById,
  nav,
  railFocused = true,
  activeSessionId,
  onRevealActive,
  onToggleGroup,
  favoriteGroupKeys,
  favoriteSessionIds,
  expandedSessionIds,
  onToggleExpanded,
  onToggleFavoriteGroup,
  onToggleFavoriteSession,
  onMoveGroup,
  onMoveSession,
  issuesByAgent,
  onOpenIssue,
  orchestratorIds,
  orchestratorRoles,
}) => {
  const t = useLabels().shell;
  // One card per group (its header plus rows); ungrouped items form a single card
  const clusters = items.reduce<number[][]>((acc, item, i) => {
    if (item.type === 'group' || acc.length === 0) acc.push([]);
    acc[acc.length - 1].push(i);
    return acc;
  }, []);
  const listRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  // Card selected by a click: only a keyboard-moved selection gets the cursor ring
  const [clickedId, setClickedId] = useState<string | null>(null);
  const selectedItem = items[selectedIndex];
  const selectedId = selectedItem?.type === 'session' ? selectedItem.session.id : null;
  useEffect(() => {
    // Keyboard moved the selection: forget the click so the ring shows
    if (selectedId !== clickedId) setClickedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a selection change counts
  }, [selectedId]);
  const comfortable = cardDensity === 'comfortable';
  // The triage rail shows the orchestrator tag on the state line, not beside the name
  const triage = grouping === 'state';
  // The rail header counts the agents of the rail and those that need you (#rd-rail): from the
  // groups, so the flat list and collapsed groups count as well
  const { total: railCount, needsYou: needsYouCount } = railTotals(items);

  // Keep the selected row in view
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-nav-index="${selectedIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  // Reveal the workspace's active session once per change; never moves focus
  const revealed = useRef<{
    last: string | null;
    scrolled: string | null;
    requested: string | null;
  }>({ last: null, scrolled: null, requested: null });
  useEffect(() => {
    const state = revealed.current;
    if (!activeSessionId) {
      state.last = state.scrolled = state.requested = null;
      return;
    }
    // A different session became active: it may be hidden again even if it was revealed before
    if (state.last !== activeSessionId) {
      state.last = activeSessionId;
      state.requested = null;
    }
    const row = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[data-session-id]') ?? []
    ).find((el) => el.dataset.sessionId === activeSessionId);
    if (row) {
      // Seen once: a row that goes later was folded away by the user and stays so
      state.requested = activeSessionId;
      if (state.scrolled !== activeSessionId) {
        state.scrolled = activeSessionId;
        row.scrollIntoView({ block: 'nearest' });
      }
    } else if (state.requested !== activeSessionId) {
      // Row is hidden in a collapsed group: ask for expansion, the next items render finds it
      state.requested = activeSessionId;
      onRevealActive?.(activeSessionId);
    }
  }, [activeSessionId, items, onRevealActive]);

  // Group drag-and-drop: `drag` is the group being dragged, `dropKey` the hovered target
  const [drag, setDrag] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const groupKeys = items.filter((i) => i.type === 'group').map((i) => i.group.key as string);
  const reorderableKeys = groupKeys.filter((k) => !SYNTHETIC_GROUPS.has(k));
  const isFavGroup = (key: string) => !!favoriteGroupKeys?.has(key);
  const canReorder = (key: string) =>
    !!onMoveGroup && !SYNTHETIC_GROUPS.has(key) && key !== 'all' && reorderableKeys.length > 1;
  // Favorites sort first, so a group only moves within its own favorite/other block
  const canDropOn = (target: string) =>
    !!drag && drag !== target && canReorder(target) && isFavGroup(drag) === isFavGroup(target);
  const neighbour = (key: string, dir: -1 | 1) =>
    groupNeighbour(reorderableKeys, [...(favoriteGroupKeys ?? [])], key, dir);
  const endDrag = () => {
    setDrag(null);
    setDropKey(null);
  };

  // Agent drag-and-drop (manual sort): an agent only moves inside its own group
  const [dragAgent, setDragAgent] = useState<{ id: string; group: string } | null>(null);
  const [dropAgent, setDropAgent] = useState<string | null>(null);
  const endAgentDrag = () => {
    setDragAgent(null);
    setDropAgent(null);
  };
  const moveAgent = (group: SessionGroup, id: string, targetId: string) =>
    onMoveSession?.(
      group.key as string,
      id,
      targetId,
      group.sessions.map((s) => s.id),
      group.hidden.map((s) => s.id)
    );

  // After a keyboard move the selection stays on the moved group, not on its old index
  const followGroup = useRef<string | null>(null);
  useEffect(() => {
    const key = followGroup.current;
    if (!key) return;
    const at = items.findIndex((i) => i.type === 'group' && i.group.key === key);
    if (at >= 0 && at !== selectedIndex) onSelectIndex(at);
    followGroup.current = null;
  }, [items, selectedIndex, onSelectIndex]);

  const menuRef = useRef<HTMLDivElement>(null);
  const menuByKeyboard = useRef(false);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => {
      // Arrow keys are handled by the menu itself
      if (e.key === 'Escape' || e.key === 'Tab') setMenu(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  // Place the menu from its measured size before paint, so it never overflows the window (#192)
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!menu || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const { left, top } = clampMenuPosition(
      menu.x,
      menu.y,
      width,
      height,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [menu]);

  // Keyboard-opened menu takes focus; closing hands it back to the rail
  useEffect(() => {
    if (!menu) return;
    if (menuByKeyboard.current) {
      menuRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
      const rail = listRef.current?.closest<HTMLElement>('[data-focus-zone="rail"]');
      return () => {
        menuByKeyboard.current = false;
        rail?.focus();
      };
    }
  }, [menu]);

  const openMenu = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectIndex(index);
    menuByKeyboard.current = false;
    setMenu({ index, x: e.clientX, y: e.clientY });
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []
    );
    if (buttons.length === 0) return;
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? buttons.length - 1
          : (at + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  // ContextMenu / Shift+F10 open the menu for the selected row; Alt+Up/Down moves the selected group.
  // Capture phase: these chords must not reach the rail's own arrow-key navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const rail = listRef.current?.closest('[data-focus-zone="rail"]');
      if (!rail || !(e.target instanceof Node) || !rail.contains(e.target)) return;
      if (menu) return;
      const opensMenu = e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);
      const item = items[selectedIndex];
      if (opensMenu && item) {
        e.preventDefault();
        e.stopPropagation();
        const row = listRef.current?.querySelector<HTMLElement>(
          `[data-nav-index="${selectedIndex}"]`
        );
        const rect = row?.getBoundingClientRect();
        menuByKeyboard.current = true;
        setMenu({
          index: selectedIndex,
          x: (rect?.left ?? 0) + 24,
          y: (rect?.top ?? 0) + (rect?.height ?? 0) / 2,
        });
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (item?.type === 'session' && onMoveSession) {
          const ids = item.group.sessions.map((s) => s.id);
          const at = ids.indexOf(item.session.id);
          const target = ids[at + (e.key === 'ArrowUp' ? -1 : 1)];
          e.preventDefault();
          e.stopPropagation();
          if (target) moveAgent(item.group, item.session.id, target);
          return;
        }
        if (item?.type !== 'group') return;
        const key: string = item.group.key;
        const target = canReorder(key) ? neighbour(key, e.key === 'ArrowUp' ? -1 : 1) : null;
        e.preventDefault();
        e.stopPropagation();
        if (target) {
          followGroup.current = key;
          onMoveGroup?.(key, target, reorderableKeys);
        }
      }
    };
    document.addEventListener('keydown', onKey, { capture: true });
    return () => document.removeEventListener('keydown', onKey, { capture: true });
  });

  const menuItem = menu ? items[menu.index] : null;
  const favoriteAction = (isFav: boolean, toggle: (() => void) | undefined): AgentRowAction[] =>
    toggle
      ? [
          {
            id: 'favorite',
            label: t.favoriteToggle(isFav),
            onSelect: toggle,
          },
        ]
      : [];
  const groupMenuActions = (group: SessionGroup): AgentRowAction[] => {
    const key: string = group.key;
    // The synthetic Orchestrators / Favorites sections only collapse
    if (SYNTHETIC_GROUPS.has(key)) return groupActions(group).filter((a) => a.id === 'toggle');
    const [toggle, ...rest] = groupActions(group);
    const up = neighbour(key, -1);
    const down = neighbour(key, 1);
    return [
      toggle,
      ...favoriteAction(
        isFavGroup(key),
        onToggleFavoriteGroup && (() => onToggleFavoriteGroup(key))
      ),
      ...(canReorder(key)
        ? [
            {
              id: 'move-up',
              label: t.moveUp,
              disabled: !up,
              onSelect: () => up && onMoveGroup?.(key, up, reorderableKeys),
            },
            {
              id: 'move-down',
              label: t.moveDown,
              disabled: !down,
              onSelect: () => down && onMoveGroup?.(key, down, reorderableKeys),
            },
          ]
        : []),
      ...rest,
    ];
  };
  const menuActions: AgentRowAction[] =
    menuItem?.type === 'session'
      ? [
          ...favoriteAction(
            !!favoriteSessionIds?.has(menuItem.session.id),
            onToggleFavoriteSession && (() => onToggleFavoriteSession(menuItem.session.id))
          ),
          ...rowActions(menuItem.session),
        ]
      : menuItem?.type === 'group'
        ? groupMenuActions(menuItem.group)
        : [];

  return (
    <div ref={listRef} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 thin-scrollbar">
      {/* Rail header: the agents of the rail and the key that jumps to the next one that needs you */}
      <div className="flex items-center gap-2 px-3 pt-2 pb-1 text-xs">
        <span className="font-semibold text-gray-200">{t.railHeading}</span>
        <span className="tabular-nums text-gray-500">{railCount}</span>
        {needsYouCount > 0 && (
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-gray-500">
            <kbd className="kbd">N</kbd>
            {t.railNextNeedsYou}
          </span>
        )}
      </div>
      {top}
      <div className="p-2 space-y-2" role="listbox" aria-label={t.agentSessions}>
        {items.length === 0 && (
          <div className="px-4 py-8 text-sm text-gray-400 text-center">
            {filtered ? (
              t.noFilterMatch
            ) : (
              <>
                {t.noSessions[0]}
                <kbd className="kbd">Ctrl/Cmd+P</kbd>
                {t.noSessions[1]}
              </>
            )}
          </div>
        )}
        {clusters.map((cluster, clusterIndex) => {
          // Drop indicator: a line in the gap where the dragged group lands (it takes the target's slot)
          const head = items[cluster[0]];
          const headKey = head?.type === 'group' ? (head.group.key as string) : null;
          const prevHead = clusterIndex > 0 ? items[clusters[clusterIndex - 1][0]] : null;
          const isFavCluster = (key: string | null) =>
            key !== null && (SYNTHETIC_GROUPS.has(key) || isFavGroup(key));
          // Favourites sort first; a rule marks where the rest begins
          const afterFavorites =
            prevHead?.type === 'group' &&
            isFavCluster(prevHead.group.key as string) &&
            !isFavCluster(headKey);
          const dropLine =
            drag && headKey !== null && dropKey === headKey
              ? reorderableKeys.indexOf(drag) < reorderableKeys.indexOf(headKey)
                ? 'bottom'
                : 'top'
              : null;
          return (
            <div
              key={`card-${cluster[0]}`}
              role="presentation"
              className={`relative ${afterFavorites ? 'pt-5' : ''}`}
            >
              {afterFavorites && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1.5 inset-x-10 h-px bg-gradient-to-r from-transparent via-gray-500/50 to-transparent"
                />
              )}
              {dropLine && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded-full bg-blue-300 ${
                    dropLine === 'top' ? '-top-[5px]' : '-bottom-[5px]'
                  }`}
                />
              )}
              {/* No overflow-hidden: hover details float out of the card (#159); children round instead */}
              <div className="rounded-lg border border-gray-700 bg-gray-850 [&>*:first-child]:rounded-t-lg [&>*:last-child]:rounded-b-lg">
                {cluster.map((index) => {
                  const item = items[index];
                  const selected = index === selectedIndex;
                  if (item.type === 'group') {
                    const count = item.group.sessions.length + item.group.hidden.length;
                    const collapsed = collapsedKeys.has(item.group.key);
                    const groupKey: string = item.group.key;
                    const isFavSection = groupKey === FAVORITES_GROUP_KEY;
                    const isOrchSection = groupKey === ORCHESTRATORS_GROUP_KEY;
                    // Same for every agent of a project, so shown once here
                    const groupIssues =
                      (grouping === 'project' || grouping === 'directory') &&
                      !isFavSection &&
                      !isOrchSection
                        ? item.group.sessions
                            .map((s) => contexts[s.id]?.issues)
                            .find((i) => i && i.open > 0) || null
                        : null;
                    const groupFav = isFavGroup(groupKey);
                    const groupSessions = [...item.group.sessions, ...item.group.hidden];
                    const attachedCount = groupSessions.filter((s) => openIds.has(s.id)).length;
                    const groupHasActive =
                      !!activeSessionId && groupSessions.some((s) => s.id === activeSessionId);
                    const groupCacheWarning = groupSessions.some((s) =>
                      isCacheWarning(contexts[s.id]?.cache, now)
                    );
                    const app = item.group.appId ? appsById?.get(item.group.appId) : undefined;
                    return (
                      <div
                        key={`group-${item.group.key}`}
                        data-nav-index={index}
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          onSelectIndex(index);
                          if (onToggleGroup) onToggleGroup(item.group.key);
                          else onActivate(item);
                        }}
                        onContextMenu={(e) => openMenu(index, e)}
                        draggable={canReorder(groupKey)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(RAIL_GROUP_MIME, groupKey);
                          e.dataTransfer.effectAllowed = 'move';
                          setDrag(groupKey);
                        }}
                        onDragOver={(e) => {
                          if (!canDropOn(groupKey)) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          setDropKey(groupKey);
                        }}
                        onDragLeave={() => setDropKey((k) => (k === groupKey ? null : k))}
                        onDrop={(e) => {
                          if (!drag || !canDropOn(groupKey)) return;
                          e.preventDefault();
                          onMoveGroup?.(drag, groupKey, reorderableKeys);
                          endDrag();
                        }}
                        onDragEnd={endDrag}
                        className={`group flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer select-none ${groupCacheWarning ? 'border-l-2 border-l-amber-400 ' : ''}${drag === groupKey ? 'opacity-50 ' : ''}${
                          selected
                            ? selectedClass(railFocused)
                            : `bg-gray-800 text-gray-300 hover:text-white ${collapsed ? '' : 'border-b border-gray-700'}`
                        }`}
                        title={grouping === 'directory' ? item.group.title : item.group.cwd}
                      >
                        <button
                          aria-expanded={!collapsed}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectIndex(index);
                            if (onToggleGroup) onToggleGroup(item.group.key);
                            else onActivate(item);
                          }}
                          className="p-1 -m-1 text-gray-400 hover:text-white rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor"
                          aria-label={t.toggleGroup(collapsed, item.group.title)}
                        >
                          {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                        </button>
                        {app && nav ? (
                          <>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                nav.onOpenProject(app.id);
                              }}
                              className="truncate min-w-0 text-sm font-medium text-gray-100 hover:text-white hover:underline"
                              title={`${t.openNamed(app.name)}\n${app.path}`}
                            >
                              {item.group.title}
                            </button>
                          </>
                        ) : (
                          <span className="truncate min-w-0">
                            {grouping === 'directory'
                              ? dirName(item.group.title)
                              : item.group.title}
                          </span>
                        )}
                        <span className="shrink-0 rounded-full bg-gray-900/60 px-1.5 text-[11px] font-normal tabular-nums text-gray-300">
                          {count}
                        </span>
                        {attachedCount > 0 && (
                          <span
                            className={`shrink-0 ${groupHasActive ? 'text-blue-300' : 'text-blue-300/60'}`}
                            title={t.groupAttached(attachedCount, groupHasActive)}
                          >
                            <SquareTerminal size={12} aria-hidden="true" />
                            <span className="sr-only">{t.attachedCount(attachedCount)}</span>
                          </span>
                        )}
                        {groupCacheWarning && (
                          <span className="shrink-0 text-amber-300" title={t.groupCacheWarning}>
                            <Timer size={12} aria-hidden="true" />
                            <span className="sr-only">{t.cacheExpiringCount}</span>
                          </span>
                        )}
                        <span className="flex-1" />
                        {groupIssues && (
                          <a
                            href={groupIssues.url || undefined}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="shrink-0 flex items-center gap-1 text-[11px] font-normal text-gray-400 hover:text-white tabular-nums"
                            title={t.openIssuesInRepo(groupIssues.open)}
                          >
                            <CircleDot size={11} />
                            {groupIssues.open}
                          </a>
                        )}
                        {isOrchSection ? (
                          <Network
                            size={11}
                            className="shrink-0 text-indigo-300"
                            aria-label={t.groupTitles.orchestrators}
                          />
                        ) : isFavSection || groupFav ? (
                          <Star
                            size={11}
                            className="shrink-0 fill-amber-400 text-amber-400"
                            aria-label={t.favorite}
                          />
                        ) : null}
                        {!isFavSection && !isOrchSection && (
                          // Project actions (code, board, new issue, favorite, …) live in the group menu
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              const r = e.currentTarget.getBoundingClientRect();
                              onSelectIndex(index);
                              menuByKeyboard.current = e.detail === 0;
                              setMenu({ index, x: r.left, y: r.bottom + 2 });
                            }}
                            aria-haspopup="menu"
                            aria-expanded={menu?.index === index}
                            className="shrink-0 p-0.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor"
                            title={t.projectActions}
                            aria-label={t.actionsFor(item.group.title)}
                          >
                            <MoreHorizontal size={12} />
                          </button>
                        )}
                      </div>
                    );
                  }
                  if (item.type === 'more') {
                    return (
                      <div
                        key={`more-${item.group.key}`}
                        data-nav-index={index}
                        role="option"
                        aria-selected={selected}
                        onClick={() => onSelectIndex(index)}
                        onDoubleClick={() => onActivate(item)}
                        className={`px-6 py-1.5 text-xs cursor-pointer ${selected ? selectedClass(railFocused) : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}
                      >
                        {t.moreCount(item.count)}
                      </div>
                    );
                  }
                  const { session } = item;
                  const glyph = stateGlyph(session.displayState, t.displayStates);
                  const age = formatAge(sessionAgeMs(session, now), t.ageUnits);
                  const isPeeking = peekId === session.id;
                  const isOpen = openIds.has(session.id);
                  const isActive = activeSessionId === session.id;
                  const isFav = !!favoriteSessionIds?.has(session.id);
                  const ctx = contexts[session.id];
                  const repo = displayRepo(session, ctx);
                  // Stopped Orkumo apps only carry their configured port: not worth a row entry
                  const sessionServers = (servers.get(session.id) || []).filter((s) => s.running);
                  const issueKeys = (onOpenIssue && issuesByAgent?.get(session.id)) || [];
                  const workflow = workflowIssue(session, lookup, issueKeys);
                  const displayName =
                    parseWorkflowName(session.name, lookup?.workflowName)?.title || session.name;
                  // Project groups already name the repo in their header
                  const showProject =
                    grouping !== 'project' || SYNTHETIC_GROUPS.has(item.group.key as string);
                  const cacheWarning = isCacheWarning(ctx?.cache, now);
                  const actions = rowActions(session);
                  // The line under the state: what the agent does now (#rd-rail)
                  const statusText = statusLineText(session, t);
                  const harness = sessionHarness(session);
                  const appOrigin = appOriginLabel(session);
                  const nodes: Record<AgentCardElement, React.ReactNode> = {
                    harness: appOrigin ? (
                      <span
                        className="shrink-0 flex items-center gap-0.5 leading-4 px-1 rounded border text-[10px] font-medium border-violet-400/60 text-violet-200"
                        title={t.appSessionTitle(appOrigin)}
                        aria-label={t.appSessionLabel(appOrigin)}
                      >
                        <Smartphone size={9} aria-hidden />
                        {appOrigin}
                      </span>
                    ) : (
                      <span
                        className={`shrink-0 leading-4 px-1 rounded border text-[10px] font-medium ${HARNESS_BADGE[harness]}`}
                        title={t.runsWith(harnessLabel(harness))}
                        aria-label={t.harnessLabel(harnessLabel(harness))}
                      >
                        {harnessLabel(harness)}
                      </span>
                    ),
                    issue:
                      workflow &&
                      (workflow.key && onOpenIssue ? (
                        <IssuePill
                          issueKey={workflow.key}
                          repoSlug={workflow.key.slice(0, workflow.key.lastIndexOf('#'))}
                          onOpen={onOpenIssue}
                        />
                      ) : (
                        <span
                          className="shrink-0 font-mono leading-4 px-1 rounded border border-gray-600 text-gray-300"
                          title={t.issueNumber(workflow.number)}
                        >
                          #{workflow.number}
                        </span>
                      )),
                    pr: session.links.length > 0 && (
                      <PrPill session={session} onOpenPr={onOpenPr} />
                    ),
                    project: showProject && repo && (
                      <span
                        className="shrink-0 max-w-[45%] truncate leading-4 px-1 rounded border border-gray-600 text-gray-300"
                        title={repo.slug || repo.name}
                      >
                        {repo.name}
                      </span>
                    ),
                    branch: repo?.branch && (
                      <span
                        className="flex items-center gap-1 min-w-0"
                        title={[
                          repo.slug || repo.name,
                          t.branchNamed(repo.branch),
                          repo.isWorktree ? worktreeTitle(repo, t.worktree) : null,
                        ]
                          .filter(Boolean)
                          .join('\n')}
                      >
                        {repo.isWorktree ? (
                          <GitBranchPlus size={10} className="shrink-0 text-sky-300" />
                        ) : (
                          <GitBranch size={10} className="shrink-0 text-gray-500" />
                        )}
                        <span className="truncate min-w-0 text-gray-300">{repo.branch}</span>
                        {repo.isWorktree && (
                          <span
                            className="shrink-0 rounded border border-sky-300/40 px-1 text-[11px] leading-4 text-sky-300"
                            title={`Git ${worktreeTitle(repo, t.worktree)}`}
                          >
                            {t.worktree}
                          </span>
                        )}
                      </span>
                    ),
                    git: repo && (repo.dirty || repo.ahead > 0 || repo.behind > 0) && (
                      <span
                        className="flex items-center gap-1 shrink-0 text-gray-500 tabular-nums"
                        title={[
                          repo.dirty ? t.uncommittedChanges : null,
                          repo.ahead ? t.aheadOfUpstream(repo.ahead) : null,
                          repo.behind ? t.behindUpstream(repo.behind) : null,
                        ]
                          .filter(Boolean)
                          .join('\n')}
                      >
                        {repo.dirty && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-amber-400"
                            aria-label={t.uncommittedChangesLabel}
                          />
                        )}
                        {repo.ahead > 0 && (
                          <span className="flex items-center">
                            <ArrowUp size={9} />
                            {repo.ahead}
                          </span>
                        )}
                        {repo.behind > 0 && (
                          <span className="flex items-center">
                            <ArrowDown size={9} />
                            {repo.behind}
                          </span>
                        )}
                      </span>
                    ),
                    metrics: ctx?.cache && !cacheCountdown(ctx.cache, now).expired && (
                      <CacheBadge cache={ctx.cache} />
                    ),
                    status: statusText ? (
                      <span
                        className="min-w-0 line-clamp-2 [overflow-wrap:anywhere]"
                        title={statusText}
                      >
                        {statusText}
                      </span>
                    ) : null,
                    links: issueKeys
                      .filter((key) => key !== workflow?.key)
                      .map((key) => (
                        <IssuePill
                          key={key}
                          issueKey={key}
                          repoSlug={ctx?.repo?.slug}
                          onOpen={onOpenIssue}
                        />
                      )),
                    servers: sessionServers.length > 0 && (
                      <ServerLinks session={session} servers={sessionServers} />
                    ),
                    subagents: (ctx?.subagents.running || 0) > 0 && <SubagentsBadge ctx={ctx} />,
                  };
                  const slot = cardSlots(cardFields, nodes, (node, key) => (
                    <React.Fragment key={key}>{node}</React.Fragment>
                  ));
                  // Compact: row 3 joins row 2; the state line comes first (#rd-rail)
                  const row2 = comfortable ? slot.row2 : [...slot.row2, ...slot.row3];
                  const row3 = comfortable ? [...slot.row4, ...slot.row3] : slot.row4;
                  const hasDetails = slot.details.length > 0;
                  // Details open only via the chevron on the left
                  const expanded = hasDetails && !!expandedSessionIds?.has(session.id);
                  return (
                    <div
                      key={session.id}
                      data-nav-index={index}
                      data-session-id={session.id}
                      role="option"
                      aria-selected={selected}
                      aria-current={isActive || undefined}
                      // a double-click opens the agent; without this it also selects a word of the card
                      onMouseDown={(e) => e.detail > 1 && e.preventDefault()}
                      onClick={(e) => {
                        setClickedId(session.id);
                        onSelectIndex(index);
                        // an agent that waits for you: one click gets you to the question; the
                        // second click of a double-click is part of the same gesture
                        if (isNeedsYou(session)) {
                          if (e.detail <= 1) onActivate(item);
                        } else if (isOpen) onFocusOpen?.(session.id);
                      }}
                      onDoubleClick={() => {
                        if (!isNeedsYou(session)) onActivate(item);
                      }}
                      onContextMenu={(e) => openMenu(index, e)}
                      draggable={onMoveSession && item.group.sessions.length > 1 ? true : undefined}
                      onDragStart={(e) => {
                        if (!onMoveSession) return;
                        e.dataTransfer.setData(RAIL_SESSION_MIME, session.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDragAgent({ id: session.id, group: item.group.key as string });
                      }}
                      onDragOver={(e) => {
                        if (!dragAgent || dragAgent.group !== item.group.key) return;
                        if (dragAgent.id === session.id) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDropAgent(session.id);
                      }}
                      onDragLeave={() => setDropAgent((k) => (k === session.id ? null : k))}
                      onDrop={(e) => {
                        if (!dragAgent || dragAgent.group !== item.group.key) return;
                        e.preventDefault();
                        moveAgent(item.group, dragAgent.id, session.id);
                        endAgentDrag();
                      }}
                      onDragEnd={endAgentDrag}
                      className={`group relative flex items-start gap-2 px-3 ${comfortable ? 'py-2.5' : 'py-1.5'} text-sm cursor-pointer border-t border-gray-700/60 first:border-t-0 text-gray-300 hover:bg-gray-800 ${
                        dragAgent?.id === session.id ? 'opacity-50 ' : ''
                      }${dropAgent === session.id ? 'shadow-[inset_0_2px_0_0_#60a5fa] ' : ''}${
                        // #210: shown in the workspace = strong, attached in a tab = medium (left bar), a click alone = nothing
                        isActive
                          ? 'outline outline-2 -outline-offset-2 outline-blue-400 bg-blue-400/15 text-white'
                          : isOpen
                            ? 'bg-blue-400/10 shadow-[inset_3px_0_0_0_#60a5fa]'
                            : ''
                      } ${
                        // Only a keyboard-moved selection needs a cursor, else arrow-key navigation is blind
                        selected && railFocused && clickedId !== session.id
                          ? // the open card's 2px outline covers the ring's outer 2px
                            `ring-inset ring-cursor ${isActive ? 'ring-[3px]' : 'ring-1'}`
                          : isPeeking
                            ? 'ring-1 ring-inset ring-blue-300/50'
                            : cacheWarning
                              ? 'ring-1 ring-inset ring-amber-400/70 bg-amber-400/5'
                              : ''
                      }`}
                      title={`${session.name}\n${session.id} · ${session.cwd}${session.waitingFor ? t.waitingForSuffix(session.waitingFor) : ''}`}
                    >
                      {hasDetails ? (
                        <button
                          aria-expanded={expanded}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleExpanded?.(session.id);
                          }}
                          onDoubleClick={(e) => e.stopPropagation()}
                          className="shrink-0 w-4 h-5 -mx-1 flex items-center justify-center text-gray-400 hover:text-white rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor"
                          aria-label={t.toggleDetailsOf(expanded, session.name)}
                          title={expanded ? t.hideDetails : t.showDetails}
                        >
                          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>
                      ) : (
                        <span className="shrink-0 w-4 -mx-1" aria-hidden="true" />
                      )}
                      <div className="flex-1 min-w-0">
                        {/* Wraps instead of truncating: a short title keeps its badges beside it, a long
                            one fills its own lines and the badges move below */}
                        <div className="flex flex-wrap items-center gap-x-1.5 min-w-0 leading-5">
                          <span
                            className={`min-w-0 [overflow-wrap:anywhere] ${highlightedId === session.id ? 'font-bold' : 'font-medium'}`}
                          >
                            {displayName}
                          </span>
                          {!triage && isOrchestrator(session, orchestratorIds) && (
                            <span
                              className="shrink-0 flex items-center gap-0.5 leading-4 px-1 rounded border text-[10px] font-medium text-indigo-200 border-indigo-400/60 bg-indigo-400/10"
                              title={t.orchestratorBadgeTitle}
                              data-testid="orchestrator-badge"
                            >
                              <Network size={9} aria-hidden />
                              {orchestratorRole(session, orchestratorRoles) ?? t.orchestrator}
                            </span>
                          )}
                          {slot.title.length > 0 && (
                            <span className="flex items-center gap-1 shrink-0 text-[11px] text-gray-400">
                              {slot.title}
                            </span>
                          )}
                          {session.copies && session.copies.length > 0 && (
                            <span
                              className="shrink-0 leading-4 px-1 rounded border text-[10px] font-medium text-amber-200 border-amber-400/60 bg-amber-400/10"
                              title={`${t.copiesTitle}\n${session.copies
                                .map((c) => `${c.id} · ${c.sessionId ?? ''}`)
                                .join('\n')}`}
                              data-testid="copy-badge"
                            >
                              {t.copiesCount(session.copies.length)}
                            </span>
                          )}
                          {session.pinned && <Pin size={10} className="text-blue-300 shrink-0" />}
                          {isOpen && (
                            <span
                              className="shrink-0 text-blue-300"
                              title={isActive ? t.attachedActive : t.attachedInTab}
                            >
                              <SquareTerminal size={11} aria-hidden="true" />
                              <span className="sr-only">
                                {isActive ? t.activeSr : t.attachedSr}
                              </span>
                            </span>
                          )}
                          {session.loop && (
                            <span className="text-[11px] text-blue-300">{t.loop}</span>
                          )}
                          <span className="flex-1" />
                          <span className="text-xs text-gray-500 font-mono shrink-0" title={t.age}>
                            {age}
                          </span>
                        </div>
                        {/* Second line: the state with its word, the project and the pills (#rd-rail) */}
                        <div
                          className={`flex items-center gap-1.5 h-5 text-[11px] min-w-0 overflow-hidden ${comfortable ? 'mt-1' : 'mt-0.5'}`}
                        >
                          <span
                            className={`shrink-0 flex items-center gap-1 font-medium ${glyph.className}`}
                            title={glyph.label}
                          >
                            <glyph.Icon
                              size={11}
                              className={
                                glyph.animate ? 'animate-spin motion-reduce:animate-none' : ''
                              }
                              aria-hidden="true"
                            />
                            {glyph.label}
                          </span>
                          {slot.left}
                          {triage && isOrchestrator(session, orchestratorIds) && (
                            <span
                              className="shrink-0 flex items-center gap-0.5 leading-4 px-1 rounded border text-[10px] font-medium text-indigo-200 border-indigo-400/60 bg-indigo-400/10"
                              title={t.orchestratorBadgeTitle}
                              data-testid="orchestrator-badge"
                            >
                              <Network size={9} aria-hidden />
                              {orchestratorRole(session, orchestratorRoles) ?? t.orchestrator}
                            </span>
                          )}
                          {row2}
                          {session.held && session.held.length > 0 && (
                            <span
                              className="shrink-0 rounded border border-dashed border-gray-600 px-1 leading-4 text-[10px] text-gray-400"
                              title={t.statusQueued(session.held.length)}
                            >
                              {t.statusQueued(session.held.length)}
                            </span>
                          )}
                        </div>
                        {row3.length > 0 && (
                          <div className="mt-1 flex items-start gap-1.5 text-xs text-gray-400 min-w-0">
                            {row3}
                          </div>
                        )}
                        {expanded && (
                          <div
                            data-card-details
                            className={`flex flex-wrap items-center gap-x-3 text-[11px] text-gray-400 ${
                              comfortable
                                ? 'mt-2 pt-2 gap-y-1.5 border-t border-gray-700/60'
                                : 'mt-1.5 gap-y-1'
                            }`}
                          >
                            {slot.details}
                          </div>
                        )}
                      </div>
                      <div className="relative flex flex-col items-center shrink-0">
                        {onTogglePeek && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePeek(session);
                            }}
                            className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor"
                            title={t.peekTitle}
                            aria-label={t.peek}
                          >
                            <MoreHorizontal size={12} />
                          </button>
                        )}
                        {/* Hover strip beside Peek: a column would grow the card on hover (#159) */}
                        <div className="absolute right-full top-0 flex rounded bg-gray-800 [@media(hover:none)]:static [@media(hover:none)]:flex-col [@media(hover:none)]:bg-transparent">
                          <ActionButton
                            action={actions.find((a) => a.id === 'board')}
                            icon={<Kanban size={12} />}
                            className="p-1.5"
                          />
                          {nav?.modes?.map((m) => {
                            const Icon = m.icon;
                            return (
                              <ActionButton
                                key={m.id}
                                action={actions.find((a) => a.id === `mode:${m.id}`)}
                                icon={<Icon size={12} />}
                                className="p-1.5"
                              />
                            );
                          })}
                        </div>
                        {onToggleFavoriteSession && (
                          <FavoriteButton
                            active={isFav}
                            alwaysVisible={isActive}
                            label={t.favoriteSessionToggle(isFav, session.name)}
                            onToggle={() => onToggleFavoriteSession(session.id)}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {bottom}

      {menu && menuActions.length > 0 && (
        <div
          className="fixed z-50 w-max min-w-[10rem] max-w-[16rem] max-h-[calc(100vh-16px)] overflow-y-auto thin-scrollbar bg-gray-800 border border-gray-600 rounded-lg shadow-xl py-1 text-sm"
          role="menu"
          ref={menuRef}
          onKeyDown={onMenuKeyDown}
          style={{ left: menu.x, top: menu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {menuSections(menuActions).map((section, i) => [
            i > 0 && (
              <div key={`sep-${i}`} role="separator" className="my-1 border-t border-gray-700/70" />
            ),
            ...section.map((action) => {
              const Icon = action.icon ?? MENU_ICONS[action.id];
              return (
                <button
                  key={action.id}
                  disabled={action.disabled}
                  onClick={() => {
                    setMenu(null);
                    action.onSelect();
                  }}
                  role="menuitem"
                  title={action.label}
                  className={`group/item flex w-full items-center gap-2.5 text-left px-3 py-1.5 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed ${
                    action.danger ? 'text-red-300' : 'text-gray-200'
                  }`}
                >
                  {Icon ? (
                    <Icon
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden
                      className={`shrink-0 ${action.danger ? '' : 'text-gray-400 group-hover/item:text-gray-200'}`}
                    />
                  ) : (
                    <span aria-hidden className="w-3.5 shrink-0" />
                  )}
                  <span className="truncate">{action.label}</span>
                </button>
              );
            }),
          ])}
        </div>
      )}
    </div>
  );
};
