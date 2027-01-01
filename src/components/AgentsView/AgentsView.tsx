import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Settings,
  Settings2,
  HelpCircle,
  RefreshCw,
  Braces,
  Cpu,
  AlertTriangle,
  Power,
  X,
  ArrowLeft,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { PaneMenu } from './PaneMenu';
import type { AgentConfigLike } from './types';
import type {
  AgentSession,
  AgentHarness,
  AgentSubagent,
  AgentRepo,
  AgentSlashCommand,
  AgentPastSession,
  AgentPrLink,
} from '../../types';
import { useAgentSessions } from '../../hooks/useAgentSessions';
import { useAgentWorkspace, type PaneView } from '../../hooks/useAgentWorkspace';
import { LOCAL_TARGETS, type AgentsTransport, type OrchestratorRole } from '../../transport';
import { useAgentContexts } from '../../hooks/useAgentContexts';
import {
  useHost,
  useTransport,
  type AgentIssues,
  type IssueDraft,
  type PaletteCommand,
} from '../../host';
import {
  useRailPreferences,
  groupNeighbour,
  isFoldedAway,
  FAVORITES_GROUP_KEY,
} from '../../hooks/useRailPreferences';
import { FOCUS_CHORD_LABEL, useAgentFocusZone } from '../../hooks/useAgentFocusZone';
import { useStoredToggle } from '../../hooks/useStoredToggle';
import { openInSystemBrowser } from '../../utils/links';
import { RailSwitch } from './RailSwitch';
import { RailOutletContext } from './railOutlet';
import { confirmDelete } from '../../utils/agentDelete';
import {
  parseDispatchInput,
  parseFilter,
  applySessionFilter,
  isUntrustedWorkspaceError,
} from '../../utils/agentInput';
import {
  agentFolder,
  groupSessions,
  railItems,
  documentTitle,
  applyQuickFilters,
  applyTextQuery,
  applyLinkFilter,
  collectLinkEntries,
  matchesQuickFilter,
  mergeServers,
  collectPullRequests,
  type PullRequestRow,
  summarizeContext,
  formatModelName,
  groupRepoSlug,
  DEFAULT_SORT,
  QUICK_FILTERS,
  SORT_OPTIONS,
  AgentQuickFilter,
  AgentSort,
  NavItem,
  SessionGroup,
  harnessLabel,
  HARNESSES,
  sessionHarness,
  withBranchPullRequests,
  sessionsWithBranchPullRequests,
  terminalResumeArgs,
  UI_VIEW_HARNESSES,
  HARNESS_MODEL_FLAG,
  isOmpStoreSession,
  withOrchestratorSessions,
  isOrchestrator,
  orchestratorKey,
  withoutOrchestrator,
  orchestratorRole,
  withoutOrchestratorRole,
  ORCHESTRATORS_GROUP_KEY,
  nextNeedsYouSession,
  groupsOf,
} from '../../utils/agentSessions';
import { AgentList, AgentRowAction } from './AgentList';
import {
  FoldButtons,
  GROUP_MODES,
  GroupingPicker,
  ProjectsSection,
  RailNavProps,
} from './ProjectsRail';
import { NewTaskButton, type NewMenuKind } from './NewTaskButton';
import { AgentSummaryBar, AgentFilterBar } from './AgentSummaryBar';
import { PullRequestsPanel } from './PullRequestsPanel';
import { PullRequestModal } from './PullRequestModal';
import { PullRequestsDataContext, type PullRequestsPageProps } from './PullRequestsPage';
import { ServersPanel, type ServerRow } from './ServersPanel';
import { TaskComposerModal } from '../CommandPalette/TaskComposerModal';
import {
  DISPATCH_DRAFT_SCOPE,
  rememberPrompt,
  trackPromptEdit,
  type PromptEdit,
  type PromptEditTracker,
} from '../../utils/promptVersions';
import {
  canStoreDraftFiles,
  readDraftMedia,
  readLocalDraft,
  writeDraftMedia,
  peekDraftText,
  readDraftText,
  saveDraftText,
} from '../../utils/localDrafts';
import { isMac } from '../../utils/platform';
import { CloudSessionBar } from './CloudSessionBar';
import { PartBoundary } from './PartBoundary';
import { PeekPanel } from './PeekPanel';
import { AgentWorkspace } from './AgentWorkspace';
import { SessionLinks } from './SessionLinks';
import { ResumePicker } from './ResumePicker';
import { CopyWarningDialog } from './CopyWarningDialog';
import { useLabels } from '../../labels';
import {
  collapseCopies,
  openPlan,
  resumeMakesCopy,
  transcriptHolder,
} from '../../utils/sessionCopies';
import { ShortcutsHelp } from './ShortcutsHelp';
import { AgentSettingsPanel } from './AgentSettingsPanel';
import {
  composerStartCwd,
  railTargetCwd,
  issueDraftToTask,
  promptWithAttachments,
  taskToIssueDraft,
  type StoredAttachment,
} from '../../utils/composer';
import { DirectoryPicker } from './DirectoryPicker';
import { GENERAL_DIRECTOR_EVENT, GeneralDirectorDialog } from './GeneralDirectorDialog';
import { RenameDialog } from './RenameDialog';
import { ConfirmDialog } from './ConfirmDialog';
import type { SplitChoice } from './SplitPicker';
import { requestBtwTab } from '../../utils/btwEvents';
import { registerWorkspaceCommands } from '../../utils/workspaceCommands';
import { inModalDialog } from '../../utils/modalDialog';
import { newUuid } from '../../utils/uuid';

/** Composer prefill (Orkumo: router state of the board's "Agent starten", chat history's "Continue") */
export interface AgentsPrefill {
  /** Text of the task */
  dispatch?: string;
  cwd?: string;
  mode?: 'task' | 'chat';
  harness?: AgentHarness;
  /** 'chats': no project, the chats folder */
  place?: 'chats';
  /** A chat to open again: its rail row, else it resumes in the chats folder */
  openChat?: { harness: AgentHarness; sessionId: string; cwd: string; title?: string };
}

/**
 * Shell-only props (Orkumo's app shell) are optional: without them the view is the bare agents
 * view (always active, no navigation, no other routes). Render it inside `AgentsProvider`.
 */
export interface AgentsViewProps {
  /**
   * Whether the agents route is shown (keyboard handling, workspace); the rail itself is always
   * live. Default true
   */
  active?: boolean;
  /** Discovered apps - offered as dispatch directories */
  apps?: AgentConfigLike[];
  /** Leave the agents view (Ctrl+C twice); without it those keys do nothing */
  onExit?: () => void;
  /** App navigation for the merged left rail (replaces the separate app sidebar) */
  nav?: RailNavProps;
  /** Make this view the visible route (palette command "New task" from another page) */
  onOpenView?: () => void;
  /** Main area of the other routes (dashboard, board, code, ...): replaces the workspace while not active */
  children?: React.ReactNode;
  /**
   * The route below lists its own items in the rail column (Chats mode): agents hidden meanwhile.
   * Also while `active`: the workspace then shows beside the route's rail column, and `children`
   * stay mounted (hidden) so the route keeps its rail items (a mode that opens agents in tabs).
   */
  railOutlet?: boolean;
  /** Host element for the agent tab strip (Orkumo's title bar); absent: over the panes */
  tabsOutlet?: HTMLElement | null;
  /**
   * Opens this agent (in its tab, or a new one) whenever the value changes and the agent is
   * listed (Orkumo: `?attach=`); pass it once or keep it in sync with onSelectedIdChange
   */
  selectedId?: string | null;
  /** The agent of the active pane changed (null: nothing open) */
  onSelectedIdChange?: (id: string | null) => void;
  /** Opens the composer (or a chat) with this; read while `active` */
  prefill?: AgentsPrefill | null;
  /** The view took `prefill` over: clear it, or it is taken again */
  onPrefillConsumed?: () => void;
  /** false protects an agent: no Stop action (default: all stoppable) */
  canStop?: (session: AgentSession) => boolean;
  /** Ask in a small dialog before stopping (default false) */
  confirmStop?: boolean;
  /** On the root element, next to `agents-ui` */
  className?: string;
}

const noop = () => {};
const NO_APPS: AgentConfigLike[] = [];
const NO_ISSUES: AgentIssues = {
  byAgent: undefined,
  workflowIssues: new Map(),
  titles: new Map(),
  workflowName: null,
};
// Stand-ins for host hooks it does not have; called as hooks, so a host must not toggle them
const noIssues = () => NO_ISSUES;
const paletteClosed = () => false;
const registerNothing: (sourceId: string, commands: PaletteCommand[]) => void = noop;
/** How long the tab of a job just started waits for a list that names it */
const STARTED_JOB_MS = 60_000;
const DISPATCH_CWD_STORAGE_KEY = 'devOrbitAgentDispatchCwd';
const SORT_STORAGE_KEY = 'devOrbitAgentSort';
const INTERACTIVE_STORAGE_KEY = 'devOrbitAgentInteractive';
/**
 * Terminal session no Orkumo pane runs (started elsewhere, often by another agent, or ended):
 * hidden in the rail unless switched on. `panes`: this view's own pane rows, never hidden.
 */
// A marked orchestrator that still runs is never hidden, wherever its terminal runs (Orkumo #370)
const ENDED = new Set<AgentSession['state']>(['done', 'failed', 'stopped']);
const isHiddenInteractive = (
  s: AgentSession,
  panes: Set<string>,
  orchestrators: readonly string[] | undefined
) =>
  s.kind === 'interactive' &&
  !s.paneId &&
  !panes.has(s.id) &&
  !(isOrchestrator(s, orchestrators) && !ENDED.has(s.state));

function loadSort(): AgentSort {
  try {
    const parsed = JSON.parse(localStorage.getItem(SORT_STORAGE_KEY) || 'null');
    if (SORT_OPTIONS.some((o) => o.key === parsed?.key) && /^(asc|desc)$/.test(parsed?.dir)) {
      return parsed;
    }
  } catch {
    // unavailable or corrupt storage: use the default
  }
  return DEFAULT_SORT;
}

function isEditableTarget(target: EventTarget | null): target is HTMLElement {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

function isInsideTerminal(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.closest?.('.xterm');
}

/** New task: Cmd+N on macOS (also in a terminal), Ctrl+N elsewhere outside a terminal (the shell's there) */
export function isNewTaskKey(e: KeyboardEvent): boolean {
  if (e.code !== 'KeyN' || e.altKey || e.shiftKey) return false;
  return isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey && !isInsideTerminal(e.target);
}

/**
 * The next agent that needs you: the plain N key (#rd-rail). It stays out of text fields, selects,
 * editable elements and terminals, where the key types.
 */
export function isNextNeedsYouKey(e: KeyboardEvent): boolean {
  if (e.key !== 'n' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  const el = e.target as HTMLElement | null;
  if (!el) return true;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return false;
  if (el.isContentEditable === true) return false;
  const editable = el.getAttribute('contenteditable');
  if (editable === '' || editable === 'true') return false;
  return !isInsideTerminal(el);
}

/**
 * Hands a briefing to a running agent: replied to a background job, typed into a pane; false
 * when it runs outside Orkumo and cannot be reached, or the transport cannot message agents
 */
async function briefSession(
  messaging: AgentsTransport['messaging'],
  session: AgentSession,
  text: string
): Promise<boolean> {
  if (!messaging) return false;
  if (session.kind === 'background') {
    await messaging.replyToAgent(session.id, text);
    return true;
  }
  const pane =
    session.kind === 'interactive'
      ? session.paneId || (sessionHarness(session) !== 'claude' ? session.id : null)
      : null;
  if (!pane) return false;
  await messaging.sendToPane(pane, text);
  return true;
}

/**
 * Browser counterpart of `claude agents`: session list, dispatch input, peek panel
 * and attached sessions in tabs / tiles.
 */
export const AgentsView: React.FC<AgentsViewProps> = ({
  active = true,
  apps = NO_APPS,
  onExit,
  nav,
  onOpenView = noop,
  children,
  railOutlet = false,
  tabsOutlet,
  selectedId,
  onSelectedIdChange,
  prefill: prefillProp,
  onPrefillConsumed,
  canStop,
  confirmStop = false,
  className = '',
}) => {
  const host = useHost();
  const labels = useLabels();
  const t = labels.shell;
  const {
    toast,
    openCode,
    openBoard,
    openMode,
    openPulls,
    openProjectSettings,
    fetchRepoPath,
    renderIssueModal,
    renderIssueCreate,
    onQuickPrompt,
    onQuickChat,
    onAttention,
  } = host;
  const transport = useTransport();
  const {
    agents: agentsApi,
    manage,
    messaging,
    orchestrator,
    discovery,
    cloud,
    uploads,
    history,
  } = transport;
  const targets = transport.targets ?? LOCAL_TARGETS;
  // The transport can start a terminal session itself (`pty.spawn`): interactive claude, other
  // harnesses, `--resume` in a terminal, cloud sessions, agent and chat starts that attach. Without
  // it (MAPLE) the view only dispatches Claude Code in the background.
  const canSpawn = !!transport.pty.spawn;
  // Peek and the main agent dialog (a peek) read the session's recent output
  const peekAvailable = !!transport.logs;
  const canShell = !!transport.pty.shell;
  const paletteOpen = (host.usePaletteOpen ?? paletteClosed)();
  const {
    sessions: listed,
    listTarget,
    daemon,
    userSettings,
    cliInstalled,
    capabilities,
    settings,
    updateSettings,
    loading,
    error,
    errorStatus,
    received,
    connected,
    counts,
    lastCompleted,
    refresh,
  } = useAgentSessions({ active: true });
  const contexts = useAgentContexts(true, listed);
  // Every harness gets the PRs of its branch, not only Claude jobs that report links
  const sessions = useMemo(
    () => sessionsWithBranchPullRequests(listed, contexts),
    [listed, contexts]
  );

  const [input, setInputState] = useState(() =>
    typeof indexedDB === 'undefined' ? '' : (peekDraftText(DISPATCH_DRAFT_SCOPE) ?? '')
  );
  const currentInput = useRef(input);
  const inputEdited = useRef(false);
  const inputEdit = useRef<PromptEditTracker>({});
  const [dispatchStorageFailed, setDispatchStorageFailed] = useState(false);
  const [dispatchHistoryEvicted, setDispatchHistoryEvicted] = useState(false);
  const archiveDispatchDraft = useCallback(
    (text: string) =>
      rememberPrompt(DISPATCH_DRAFT_SCOPE, text, undefined, () => setDispatchHistoryEvicted(true)),
    []
  );
  const setInput = useCallback(
    (next: string, edit: PromptEdit | 'sent' = {}) => {
      inputEdited.current = true;
      const previous = currentInput.current;
      if (edit === 'sent' || edit.restored) inputEdit.current = {};
      else if (
        !trackPromptEdit(inputEdit.current, DISPATCH_DRAFT_SCOPE, previous, next, edit, () =>
          setDispatchHistoryEvicted(true)
        )
      )
        setDispatchStorageFailed(true);
      currentInput.current = next;
      if (typeof indexedDB !== 'undefined' && previous !== next) {
        void saveDraftText(DISPATCH_DRAFT_SCOPE, next, previous, archiveDispatchDraft).then(
          (saved) => {
            if (!saved) setDispatchStorageFailed(true);
          }
        );
      }
      setInputState(next);
    },
    [archiveDispatchDraft]
  );
  const [hint, setHint] = useState<{ text: string; tone: 'info' | 'error' | 'success' } | null>(
    null
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  // Issue pill clicked: issue as modal over the agents view (#104)
  const [issueModalKey, setIssueModalKey] = useState<string | null>(null);
  const {
    workspace,
    openIds: openIdSet,
    attach: attachPane,
    closePane,
    prune: pruneMissing,
    views: paneViews,
    setView: setPaneView,
    locations: browserLocations,
    ...workspaceActions
  } = useAgentWorkspace();
  // Empty split waiting for the agent its "New agent" choice starts (filled on the next attach)
  const splitTargetRef = useRef<string | null>(null);
  const { openShell } = workspaceActions;
  const [expandedCompleted, setExpandedCompleted] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  // chat: the picked session opens in the UI view (#189)
  const [resumePicker, setResumePicker] = useState<{
    open: boolean;
    query: string;
    chat?: boolean;
  }>({
    open: false,
    query: '',
  });
  const [composerOpen, setComposerOpen] = useState(false);
  const composerOpenRef = useRef(false);
  composerOpenRef.current = composerOpen;
  /** Text the composer was closed with: selected on reopening, so typing replaces it */
  const composerLeftover = useRef('');
  // 'agent' = New agent (#105): interactive session in composerCwd, attached right away
  // 'chat' = New chat (#189): the same agent, shown in the UI view
  const [composerMode, setComposerMode] = useState<'task' | 'agent' | 'chat'>('task');
  // Directory handed over on open (a group's "New agent here") and one picked in the composer; a
  // pick outlives switching between Task, Agent and Chat, a new open starts from the defaults
  const [openCwd, setOpenCwd] = useState<string | null>(null);
  const [pickedCwd, setPickedCwd] = useState<string | null>(null);
  // Harness of the next agent (#195), preset from the default on every open
  // null follows the default harness, also when the settings arrive after the composer opened
  const [pickedHarness, setComposerHarness] = useState<AgentHarness | null>(null);
  // Other harnesses only run in a terminal this view starts
  const composerHarness = canSpawn ? (pickedHarness ?? settings.dispatch.harness) : 'claude';
  const [harnessInstalled, setHarnessInstalled] = useState<Record<string, boolean | null>>({});
  useEffect(() => {
    discovery
      ?.fetchHarnesses()
      .then((list) => setHarnessInstalled(Object.fromEntries(list.map((h) => [h.id, h.installed]))))
      .catch(() => {});
  }, [discovery]);
  const [composerImages, setComposerImages] = useState<File[]>([]);
  const dispatchMediaReadFailed = useRef(false);
  const [dispatchDraftReady, setDispatchDraftReady] = useState(
    () => typeof indexedDB === 'undefined'
  );
  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    let active = true;
    void Promise.all([
      readDraftText(DISPATCH_DRAFT_SCOPE),
      readDraftMedia<{ text?: string; images: File[] }>(DISPATCH_DRAFT_SCOPE)
        .then(
          (media) =>
            media ?? readLocalDraft<{ text?: string; images: File[] }>(DISPATCH_DRAFT_SCOPE)
        )
        .catch(() => {
          if (active) {
            dispatchMediaReadFailed.current = true;
            setDispatchStorageFailed(true);
          }
          return undefined;
        }),
    ])
      .then(([saved, draft]) => {
        if (!active) return;
        let savedText = saved ?? draft?.text ?? '';
        try {
          if (saved === undefined && draft?.text === undefined)
            savedText = localStorage.getItem('agents-ui:dispatch-text') ?? '';
        } catch {
          // Use the IndexedDB snapshot when localStorage is unavailable.
        }
        if (!inputEdited.current) {
          currentInput.current = savedText;
          setInputState(savedText);
          if (saved === undefined && savedText) {
            void saveDraftText(DISPATCH_DRAFT_SCOPE, savedText, '', archiveDispatchDraft).then(
              (ok) => {
                if (!ok) setDispatchStorageFailed(true);
              }
            );
          }
        } else if (savedText && savedText !== currentInput.current) {
          if (!archiveDispatchDraft(savedText)) setDispatchStorageFailed(true);
        }
        if (draft) {
          setComposerImages((images) => [...draft.images, ...images]);
        }
        setDispatchDraftReady(true);
      })
      .catch(() => {
        if (!active) return;
        setDispatchStorageFailed(true);
        setDispatchDraftReady(true);
      });
    return () => {
      active = false;
    };
  }, [archiveDispatchDraft]);
  useLayoutEffect(() => {
    if (!dispatchDraftReady || dispatchMediaReadFailed.current || typeof indexedDB === 'undefined')
      return;
    if (!canStoreDraftFiles(composerImages)) {
      setDispatchStorageFailed(true);
      return;
    }
    void writeDraftMedia(DISPATCH_DRAFT_SCOPE, { images: composerImages }).catch(() =>
      setDispatchStorageFailed(true)
    );
  }, [composerImages, dispatchDraftReady]);
  // Model of the next agent or chat (#19 AK-2); '' = the default (settings.dispatch.model)
  const [composerModel, setComposerModel] = useState('');
  // Effort picked in the model × effort matrix, '' = default
  const [composerEffort, setComposerEffort] = useState('');
  // New agent "Orchestrator": Remote Control on (Claude app); workers start without
  const [composerOrchestrator, setComposerOrchestrator] = useState(false);
  const [homeDir, setHomeDir] = useState<string | null>(null);
  const [homeAllowed, setHomeAllowed] = useState(true);
  // Where chats without a project run (#19 AK-1): `<data>/chats` of the agent target; `discovered`
  // once the discovery data is in (an older host has no chats folder)
  const [chatsDir, setChatsDir] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [pickDirOpen, setPickDirOpen] = useState(false);
  /** Main agent dialog (#252): opened from the title bar or the palette in every view */
  const [mainAgentOpen, setMainAgentOpen] = useState(false);
  useEffect(() => {
    if (!peekAvailable) return;
    const open = () => setMainAgentOpen(true);
    window.addEventListener(GENERAL_DIRECTOR_EVENT, open);
    return () => window.removeEventListener(GENERAL_DIRECTOR_EVENT, open);
  }, [peekAvailable]);
  /** Directory picker for a new fixed project (#253) */
  const [pickFixedOpen, setPickFixedOpen] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [subagents, setSubagents] = useState<AgentSubagent[]>([]);
  const [repos, setRepos] = useState<AgentRepo[]>([]);
  const [commands, setCommands] = useState<AgentSlashCommand[]>([]);
  // omp's own `/` list (skills, file commands) for the composer, fetched per start directory
  const [ompCommands, setOmpCommands] = useState<AgentSlashCommand[]>([]);
  const [defaultCwd, setDefaultCwd] = useState<string | null>(null);
  // Cloud/remote PTY tabs live client-side only (not in the `claude agents` list)
  const [cloudSessions, setCloudSessions] = useState<AgentSession[]>([]);
  // Jobs this view just started: a list fetched before does not name them yet, so this row stands in
  // for the job's pane and keeps its tab until a list does (or STARTED_JOB_MS passed)
  const [startedJobs, setStartedJobs] = useState<AgentSession[]>([]);
  useEffect(() => {
    if (startedJobs.length === 0) return;
    const listed = new Set(sessions.map((s) => s.id));
    const drop = () =>
      setStartedJobs((prev) => {
        const next = prev.filter(
          (s) => !listed.has(s.id) && Date.now() - s.startedAt < STARTED_JOB_MS
        );
        return next.length === prev.length ? prev : next;
      });
    drop();
    const oldest = Math.min(...startedJobs.map((s) => s.startedAt));
    const timer = setTimeout(drop, Math.max(0, oldest + STARTED_JOB_MS - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [startedJobs, sessions]);
  // #220: panes opened on another instance stay renderable (and unpruned) after the picker
  // switches; `seen` keeps the last known copy of every session
  const agentTarget = targets.useAgentTarget();
  const [seen, setSeen] = useState<ReadonlyMap<string, AgentSession>>(new Map());
  useEffect(() => {
    setSeen((prev) => {
      const next = new Map(prev);
      sessions.forEach((s) => next.set(s.id, s));
      return next;
    });
  }, [sessions]);
  const foreignPanes = useMemo(
    () => [...seen.values()].filter((s) => targets.targetOf(s.id) !== agentTarget),
    [seen, agentTarget, targets]
  );
  const [dispatchCwd, setDispatchCwd] = useState<string | null>(() =>
    localStorage.getItem(DISPATCH_CWD_STORAGE_KEY)
  );
  const [now, setNow] = useState(Date.now());
  // Terminal sessions no Orkumo pane runs (often started by other agents) crowd the rail: hidden until switched on
  const [showInteractive, toggleInteractive] = useStoredToggle(INTERACTIVE_STORAGE_KEY);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const ctrlCRef = useRef<number>(0);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------
  // Derived data
  // ---------------------------------------------------------------------

  const filter = useMemo(() => parseFilter(input), [input]);
  // Harness agents (#195) started here are listed from this view's state until the server lists
  // their session (omp: from its session store, matched to the pane that runs it)
  const listedSessions = useMemo(() => {
    const claimed = new Set(sessions.map((s) => s.paneId).filter(Boolean));
    const listed = new Set(sessions.map((s) => s.id));
    return [
      ...sessions,
      ...startedJobs.filter((s) => !listed.has(s.id)),
      ...cloudSessions.filter((s) => sessionHarness(s) !== 'claude' && !claimed.has(s.id)),
    ];
  }, [sessions, cloudSessions, startedJobs]);
  // After a reload the client rows of panes are gone while their agents still run (closing or
  // reloading only detaches): the server rows that name a pane stand in for it, so it reattaches
  const paneStandIns = useMemo(() => {
    const known = new Set(cloudSessions.map((s) => s.id));
    return sessions.flatMap((s): AgentSession[] => {
      if ((s.kind !== 'interactive' && s.kind !== 'app') || !s.paneId || known.has(s.paneId))
        return [];
      targets.pinTarget(s.paneId, targets.targetOf(s.id));
      return [
        {
          ...s,
          id: s.paneId,
          paneId: null,
          // an app session in a pane stands in as the pane's terminal
          kind: 'interactive',
          app: undefined,
          // only used if the agent ended meanwhile: the pane then resumes its session
          ptyArgs: s.ptyArgs ?? (s.sessionId ? ['--resume', s.sessionId] : []),
        },
      ];
    });
  }, [sessions, cloudSessions, targets]);
  const visibleSessions = useMemo(
    () => applySessionFilter(listedSessions, filter),
    [listedSessions, filter]
  );
  const railRef = useRef<HTMLDivElement>(null);
  // Rail column handed to `children` while `railOutlet` (RailOutletContext), with or without workspace
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const outletShown = railOutlet;
  // Side panel (agents rail or a route's outlet) hidden from md up, like VS Code's sidebar
  const [railCollapsed, toggleRail] = useStoredToggle('orkumo.railCollapsed');
  const viewRef = useRef<HTMLDivElement>(null);
  // The wide rail needs a wide column, not a wide window: a host's side panel takes its share too
  const [main, setMain] = useState<HTMLDivElement | null>(null);
  const [wideRail, setWideRail] = useState(() => window.innerWidth >= 1280);
  useLayoutEffect(() => {
    if (!main) return;
    const measure = () => {
      if (main.clientWidth > 0) setWideRail(main.clientWidth >= 1200);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(main);
    return () => observer.disconnect();
  }, [main]);
  const railWidth = wideRail ? 'md:w-[440px]' : 'md:w-[340px]';
  // Cmd+B on macOS, Ctrl+B elsewhere outside a terminal (Ctrl+B belongs to the shell there).
  // A host without an app shell (activity bar) keeps Cmd+B for itself outside this view.
  const appShell = !!host.renderActivityBar;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyB' || e.altKey || e.shiftKey) return;
      if (isMac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return;
      if (inModalDialog(e.target)) return;
      if (!isMac && e.target instanceof HTMLElement && e.target.closest('.xterm')) return;
      if (!appShell && !(e.target instanceof Node && viewRef.current?.contains(e.target))) return;
      e.preventDefault();
      e.stopPropagation();
      toggleRail();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [toggleRail, appShell]);
  const { zone: focusZone, focusZone: moveFocus } = useAgentFocusZone(active, railRef);
  const servers = useMemo(
    () => new Map(sessions.map((s) => [s.id, mergeServers(s, apps, contexts[s.id])])),
    [sessions, apps, contexts]
  );
  // Agent -> board issue chips from the host's board; none without it
  const {
    byAgent: issuesByAgent,
    workflowIssues,
    titles: issueTitles,
    workflowName,
  } = (host.useIssues ?? noIssues)(sessions);
  const lookup = useMemo(
    () => ({ contexts, servers, workflowIssues, workflowName, now }),
    [contexts, servers, workflowIssues, workflowName, now]
  );
  const [panel, setPanel] = useState<'prs' | 'servers' | null>(null);
  useEffect(() => {
    if (!active) setPanel(null);
  }, [active]);
  const [prRepo, setPrRepo] = useState<string | null>(null);
  // PR pill -> exactly that session's PR(s); the overview opens from the summary bar
  const [prModal, setPrModal] = useState<AgentPrLink[] | null>(null);
  const pullRows = useMemo(() => collectPullRequests(sessions, contexts), [sessions, contexts]);
  const serverRows = useMemo(() => {
    const seen = new Set<number>();
    const rows: ServerRow[] = [];
    for (const s of sessions) {
      for (const server of servers.get(s.id) || []) {
        if (!server.running || seen.has(server.port)) continue;
        seen.add(server.port);
        rows.push({ server, agentId: s.id, agentName: s.name });
      }
    }
    return rows.sort((a, b) => a.server.port - b.server.port);
  }, [sessions, servers]);
  const [sort, setSortState] = useState<AgentSort>(loadSort);
  const setSort = useCallback((next: AgentSort) => {
    setSortState(next);
    try {
      localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // sort stays in memory only
    }
  }, []);
  const [quickFilters, setQuickFilters] = useState<Set<AgentQuickFilter>>(() => new Set());
  const toggleQuickFilter = useCallback((key: AgentQuickFilter) => {
    setQuickFilters((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  const [linkFilter, setLinkFilter] = useState<Set<string>>(() => new Set());
  const toggleLinkFilter = useCallback((key: string) => {
    setLinkFilter((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  const [textQuery, setTextQuery] = useState('');
  const filterActive = quickFilters.size > 0 || linkFilter.size > 0 || !!textQuery.trim();
  const linkEntries = useMemo(
    () => collectLinkEntries(visibleSessions, issuesByAgent, lookup, issueTitles),
    [visibleSessions, issuesByAgent, lookup, issueTitles]
  );
  // One row per agent; terminal sessions no Orkumo pane runs only when switched on
  const agentRows = useMemo(() => collapseCopies(visibleSessions), [visibleSessions]);
  const paneRowIds = useMemo(() => new Set(cloudSessions.map((s) => s.id)), [cloudSessions]);
  const railSessions = useMemo(
    () =>
      showInteractive
        ? agentRows
        : agentRows.filter((s) => !isHiddenInteractive(s, paneRowIds, settings.orchestrators)),
    [agentRows, showInteractive, paneRowIds, settings.orchestrators]
  );
  const interactiveCount = useMemo(
    () =>
      agentRows.filter((s) => isHiddenInteractive(s, paneRowIds, settings.orchestrators)).length,
    [agentRows, paneRowIds, settings.orchestrators]
  );
  const shownSessions = useMemo(
    () =>
      applyTextQuery(
        applyQuickFilters(
          applyLinkFilter(railSessions, linkFilter, issuesByAgent, lookup),
          quickFilters,
          lookup
        ),
        textQuery,
        issuesByAgent,
        lookup,
        issueTitles
      ),
    [railSessions, linkFilter, issuesByAgent, quickFilters, lookup, textQuery, issueTitles]
  );
  const chipCounts = useMemo(() => {
    const result = {} as Record<AgentQuickFilter, number>;
    for (const { key } of QUICK_FILTERS) {
      result[key] = sessions.filter((s) => matchesQuickFilter(key, s, lookup)).length;
    }
    return result;
  }, [sessions, lookup]);
  const totals = useMemo(() => summarizeContext(sessions, lookup), [sessions, lookup]);
  // An active quick filter must not hide its matches inside collapsed groups
  const rail = useRailPreferences(settings.grouping);
  const {
    arrange,
    toggleCollapsed,
    moveGroup,
    moveSession,
    toggleFavoriteGroup,
    toggleFavoriteSession,
    favoriteGroups,
  } = rail;
  const collapsed = useMemo(
    () => (filterActive ? new Set<string>() : rail.collapsed),
    [rail.collapsed, filterActive]
  );
  const groups = useMemo(() => {
    const arranged = arrange(
      groupSessions(shownSessions, settings.grouping, {
        // Filtering for Completed means the user wants all of them, not "… N more"
        expandedCompleted: expandedCompleted || quickFilters.has('completed'),
        sort,
        lookup,
        apps,
        // A filter asks for agents: empty fixed projects would only be in the way
        fixedProjects: filterActive ? [] : rail.fixedProjects,
      }),
      sort.key === 'manual'
    );
    // Every grouping pins orchestrators above everything, favorites included (the state
    // grouping too: its triage tag stays on the row)
    const withOrchestrators = withOrchestratorSessions(arranged, settings.orchestrators);
    // Built-in groups carry their `en` title: the locale's replaces it
    return withOrchestrators.map((g) =>
      t.groupTitles[g.key] ? { ...g, title: t.groupTitles[g.key] } : g
    );
  }, [
    shownSessions,
    filterActive,
    settings.grouping,
    settings.orchestrators,
    expandedCompleted,
    quickFilters,
    sort,
    lookup,
    apps,
    arrange,
    rail.fixedProjects,
    t,
  ]);
  // Session of the active workspace tab: marked and revealed in the rail
  const activeSessionId = useMemo(() => {
    const id = workspace.tabs.find((t) => t.id === workspace.activeTabId)?.activeSessionId;
    // A harness pane started here is represented by the server row that claimed it (#195)
    return (id && sessions.find((s) => s.id === id || s.paneId === id)?.id) || null;
  }, [workspace.tabs, workspace.activeTabId, sessions]);
  const appsById = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);
  const items = useMemo(
    () => railItems(groups, collapsed, settings.grouping),
    [groups, collapsed, settings.grouping]
  );

  const itemKey = (item: NavItem): string =>
    item.type === 'group'
      ? `group:${item.group.key}`
      : item.type === 'more'
        ? `more:${item.group.key}`
        : item.session.id;

  const selectedIndex = useMemo(() => {
    const index = items.findIndex((item) => itemKey(item) === selectedKey);
    if (index >= 0) return index;
    const firstSession = items.findIndex((item) => item.type === 'session');
    return firstSession >= 0 ? firstSession : items.length > 0 ? 0 : -1;
  }, [items, selectedKey]);
  const selectedItem: NavItem | null = selectedIndex >= 0 ? items[selectedIndex] : null;
  const selectedSession = selectedItem?.type === 'session' ? selectedItem.session : null;
  const peekSession = peekId ? (sessions.find((s) => s.id === peekId) ?? null) : null;

  // Item that was selected when a directory was chosen explicitly: that choice beats the selection's cwd until the selection changes
  const [cwdPick, setCwdPick] = useState<{ for: string | null } | null>(null);
  const selectedItemKey = selectedItem ? itemKey(selectedItem) : null;
  const pickDispatchCwd = useCallback(
    (cwd: string | null) => {
      setDispatchCwd(cwd);
      setCwdPick({ for: selectedItemKey });
    },
    [selectedItemKey]
  );

  // The state grouping has no directory in its group headers: the first agent names the start (#rd-rail)
  const firstRailSession = items.find((item) => item.type === 'session');
  const firstSessionCwd =
    firstRailSession?.type === 'session' ? firstRailSession.session.cwd : null;
  const pickedForSelection = cwdPick !== null && cwdPick.for === selectedItemKey;
  const targetCwd: string | null = useMemo(
    () =>
      railTargetCwd({
        selected: selectedItem,
        pickedForSelection,
        dispatchCwd,
        firstSessionCwd,
        stateGrouping: settings.grouping === 'state',
        scopeCwd: settings.scopeCwd,
        defaultCwd,
      }),
    [
      settings.grouping,
      firstSessionCwd,
      selectedItem,
      pickedForSelection,
      dispatchCwd,
      settings.scopeCwd,
      defaultCwd,
    ]
  );

  // Start directory of new tasks (settings `taskCwd`, `~` = home); unset: the rail selection decides
  const taskCwd = settings.taskCwd?.replace(/^~(?=\/|$)/, homeDir ?? '~') || null;
  const openComposer = useCallback(
    (mode: 'task' | 'agent' | 'chat', cwd: string | null = null) => {
      // Agent and chat start a session and attach it right away: a terminal this view starts
      setComposerMode(canSpawn ? mode : 'task');
      setOpenCwd(cwd);
      setPickedCwd(null);
      setComposerHarness(null);
      setComposerModel('');
      setComposerEffort('');
      setComposerOrchestrator(false);
      setComposerOpen(true);
      // A prefill replaced the text meanwhile: that one is meant to be continued
      if (currentInput.current && currentInput.current === composerLeftover.current)
        requestAnimationFrame(() => inputRef.current?.select());
    },
    [canSpawn]
  );
  // Quick window (#251): its prompt opens the chat composer here, ready to send, without a project
  useEffect(
    () =>
      canSpawn
        ? onQuickPrompt?.((text) => {
            onOpenView();
            setInput(text);
            openComposer('chat', chatsDir);
          })
        : undefined,
    [canSpawn, onQuickPrompt, onOpenView, openComposer, chatsDir, setInput]
  );
  // What the composer shows is what every start path uses
  const composerCwd = composerStartCwd(composerMode, {
    picked: pickedCwd,
    opened: openCwd,
    taskCwd,
    targetCwd,
    homeDir: homeAllowed ? homeDir : targetCwd,
  });

  useEffect(() => {
    if (!discovery || !composerOpen || composerHarness !== 'omp' || !composerCwd) return;
    let cancelled = false;
    discovery
      .fetchAgentCommands(composerCwd, 'omp')
      .then((list) => !cancelled && setOmpCommands(list))
      .catch(() => !cancelled && setOmpCommands([]));
    return () => {
      cancelled = true;
    };
  }, [discovery, composerOpen, composerHarness, composerCwd]);

  // GitHub repos of the known sessions
  const issueRepos = useMemo(
    () =>
      [...new Set(Object.values(contexts).map((c) => c.repo?.slug))].filter(
        (slug): slug is string => !!slug
      ),
    [contexts]
  );
  const selectedRepo =
    selectedItem?.type === 'group'
      ? groupRepoSlug(selectedItem.group, contexts)
      : selectedItem?.type === 'session'
        ? contexts[selectedItem.session.id]?.repo?.slug || null
        : null;
  // repo null: the host picks one (Orkumo: the repo used last)
  const openIssueDialog = useCallback((repo: string | null) => setIssueDialog({ repo }), []);

  const directoryChoices = useMemo(() => {
    const seen = new Map<string, { name: string; path: string; source: string }>();
    for (const repo of repos) seen.set(repo.path, repo);
    for (const app of apps)
      if (!seen.has(app.path))
        seen.set(app.path, { name: app.name, path: app.path, source: 'app' });
    for (const session of sessions)
      if (!seen.has(session.cwd))
        seen.set(session.cwd, {
          name: session.cwd.split('/').pop() || session.cwd,
          path: session.cwd,
          source: 'session',
        });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [repos, apps, sessions]);

  // ---------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------

  useEffect(() => {
    if (dispatchCwd) localStorage.setItem(DISPATCH_CWD_STORAGE_KEY, dispatchCwd);
    else localStorage.removeItem(DISPATCH_CWD_STORAGE_KEY);
  }, [dispatchCwd]);

  // Tick for ages
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(interval);
  }, []);

  // Window title, through the host
  useEffect(() => {
    if (!active || !onAttention) return;
    onAttention(documentTitle(counts.awaitingInput, t.documentTitle));
    return () => onAttention(null);
  }, [active, counts.awaitingInput, onAttention, t]);

  // Discovery data (subagents, repos, slash commands) follows the scope
  useEffect(() => {
    if (!active) return;
    // Nothing to wait for without discovery (no chats folder will come)
    if (!discovery) {
      setDiscovered(true);
      return;
    }
    let cancelled = false;
    const scope = settings.scopeCwd;
    Promise.all([
      discovery.fetchSubagents(scope).catch(() => []),
      discovery.fetchAgentRepos(scope).catch(() => ({
        cwd: null,
        repos: [],
        home: undefined,
        homeAllowed: undefined,
        chats: undefined,
      })),
      discovery.fetchAgentCommands(scope).catch(() => []),
    ]).then(([agentsList, repoData, commandList]) => {
      if (cancelled) return;
      setSubagents(agentsList);
      setRepos(repoData.repos);
      setDefaultCwd(repoData.cwd);
      if (repoData.home) setHomeDir(repoData.home);
      setHomeAllowed(repoData.homeAllowed !== false);
      if (repoData.chats) setChatsDir(repoData.chats);
      setDiscovered(true);
      setCommands(commandList);
    });
    return () => {
      cancelled = true;
    };
  }, [active, discovery, settings.scopeCwd, sessions.length]);

  // Drop tabs for sessions that no longer exist; right after a switch `sessions` still holds the
  // previous instance's list for one render, so only a list of the picked target counts
  const listIsCurrent = listTarget === agentTarget;
  useEffect(() => {
    if (loading || !listIsCurrent || sessions.length === 0) return;
    pruneMissing(
      new Set(
        [...sessions, ...startedJobs, ...cloudSessions, ...paneStandIns, ...foreignPanes].map(
          (s) => s.id
        )
      )
    );
  }, [
    sessions,
    startedJobs,
    cloudSessions,
    paneStandIns,
    foreignPanes,
    loading,
    listIsCurrent,
    pruneMissing,
  ]);

  // Forget open row details of removed sessions; a scoped (--cwd) or failed list is incomplete
  const { pruneExpandedSessions } = rail;
  useEffect(() => {
    if (loading || !listIsCurrent || error || settings.scopeCwd || sessions.length === 0) return;
    pruneExpandedSessions([...sessions, ...cloudSessions].map((s) => s.id));
  }, [
    sessions,
    cloudSessions,
    loading,
    listIsCurrent,
    error,
    settings.scopeCwd,
    pruneExpandedSessions,
  ]);

  const clearErrorHint = useCallback(
    () => setHint((now) => (now?.tone === 'error' ? null : now)),
    []
  );
  const showHint = useCallback(
    (text: string, tone: 'info' | 'error' | 'success' = 'info', ttl = 4000) => {
      setHint({ text, tone });
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      // In the open composer an error stays until the user goes on: gone after seconds, the dialog
      // would look as if nothing had been sent
      if (tone === 'error' && composerOpenRef.current) return;
      hintTimerRef.current = setTimeout(() => setHint(null), ttl);
    },
    []
  );

  // ---------------------------------------------------------------------
  // Workspace (tabs)
  // ---------------------------------------------------------------------

  // Small screens show either the session list or the workspace; attaching switches to the workspace
  const [narrowWorkspace, setNarrowWorkspace] = useState(false);
  const attach = useCallback(
    (id: string) => {
      const slot = splitTargetRef.current;
      splitTargetRef.current = null;
      if (slot && openIdSet.has(slot)) workspaceActions.fillEmpty(slot, id);
      else attachPane(id);
      setSelectedKey(id);
      setNarrowWorkspace(true);
      // From board/code/module modes/dashboard: the tab only shows on the agents route
      if (!active) onOpenView();
    },
    [attachPane, active, onOpenView, openIdSet, workspaceActions]
  );
  // Quick window (#251) handing over its agent pane: opened here once the session list names the
  // pane (its stand-in), which reattaches to the same process
  const [quickPane, setQuickPane] = useState<string | null>(null);
  useEffect(
    () =>
      canSpawn
        ? onQuickChat?.((paneId) => {
            onOpenView();
            setQuickPane(paneId);
          })
        : undefined,
    [canSpawn, onQuickChat, onOpenView]
  );
  const quickPaneListed = !!quickPane && paneStandIns.some((s) => s.id === quickPane);
  useEffect(() => {
    if (!quickPane) return;
    if (quickPaneListed) {
      setQuickPane(null);
      attach(quickPane);
      return;
    }
    const timer = setTimeout(() => {
      setQuickPane(null);
      showHint(t.quickAgentMissing, 'error');
    }, 20000);
    return () => clearTimeout(timer);
  }, [quickPane, quickPaneListed, attach, showHint, t]);

  // "New orchestrator": the server starts the default harness as an agent pane in the
  // orchestrator workspace; it is marked right away and opened once the list names its pane
  const [orchestratorPane, setOrchestratorPane] = useState<string | null>(null);
  const [startingOrchestrator, setStartingOrchestrator] = useState(false);
  const orchestratorPaneListed =
    !!orchestratorPane && paneStandIns.some((s) => s.id === orchestratorPane);
  useEffect(() => {
    if (!orchestratorPane) return;
    if (orchestratorPaneListed) {
      setOrchestratorPane(null);
      attach(orchestratorPane);
      return;
    }
    const timer = setTimeout(() => {
      setOrchestratorPane(null);
      showHint(t.orchestratorNotListed, 'error');
    }, 30000);
    return () => clearTimeout(timer);
  }, [orchestratorPane, orchestratorPaneListed, attach, showHint, t]);
  // Roles (<workspace>/roles/*.md): loaded on mount and whenever the "New" menu opens
  const [orchestratorRoles, setOrchestratorRoles] = useState<OrchestratorRole[]>([]);
  const loadOrchestratorRoles = useCallback(() => {
    orchestrator?.fetchOrchestratorRoles().then(
      (r) => setOrchestratorRoles(r.roles),
      () => setOrchestratorRoles([])
    );
  }, [orchestrator]);
  useEffect(loadOrchestratorRoles, [loadOrchestratorRoles]);
  const newOrchestrator = useCallback(
    async (role?: string) => {
      if (!orchestrator || startingOrchestrator) return;
      setStartingOrchestrator(true);
      showHint(t.startingOrchestrator(role), 'info');
      try {
        const agent = await orchestrator.startOrchestrator(role);
        // from the settings as they are now: the server marked the pane meanwhile and the page
        // refetched them (the start awaited above)
        await updateSettings((latest) => ({
          orchestrators: [...latest.orchestrators, agent.sessionId],
          ...(role
            ? { orchestratorRoles: { ...latest.orchestratorRoles, [agent.sessionId]: role } }
            : {}),
        }));
        setOrchestratorPane(agent.paneId);
        refresh();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        showHint(t.orchestratorFailed(message), 'error', 8000);
      } finally {
        setStartingOrchestrator(false);
      }
    },
    [
      orchestrator,
      startingOrchestrator,
      showHint,
      t,
      updateSettings,
      settings.orchestrators,
      settings.orchestratorRoles,
      refresh,
    ]
  );

  // PR "Code": agents on the PR's head branch sit in its worktree; else the repo's checkout
  const openPrCode = useMemo(
    () =>
      openCode &&
      (async ({ pr, agents }: PullRequestRow) => {
        const folder =
          agents.map((a) => agentFolder(a, contexts[a.id])).find(Boolean) ??
          (await (fetchRepoPath?.(pr.repoSlug) ?? Promise.resolve(null)).catch(() => null));
        if (folder) openCode(folder);
        else toast.error(t.noLocalCheckout(pr.repoSlug));
      }),
    [contexts, openCode, fetchRepoPath, toast, t]
  );
  // Read by the host's /pulls route (ConnectedPullRequestsPage)
  const pullsData = useMemo<PullRequestsPageProps>(
    () => ({
      rows: pullRows,
      sessions,
      contexts,
      onSelectAgent: attach,
      onOpenCode: openPrCode,
    }),
    [pullRows, sessions, contexts, attach, openPrCode]
  );
  // New issue dialog; repo null = the user picks one of `issueRepos`
  const [issueDialog, setIssueDialog] = useState<{
    repo: string | null;
    draft?: IssueDraft;
  } | null>(null);
  // selectedId (Orkumo: `/agents?attach=<jobId>`, e.g. from the board): open the agent once per
  // new value, as soon as it is listed. Until it is active nothing is reported, so a host syncing
  // both does not get the stored layout's agent back
  const appliedSelection = useRef<string | null | undefined>(undefined);
  const awaiting = useRef<string | null>(null);
  if (selectedId && selectedId !== appliedSelection.current && selectedId !== awaiting.current)
    awaiting.current = selectedId;
  const reportSelection = useRef(onSelectedIdChange);
  reportSelection.current = onSelectedIdChange;
  const lastReported = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    const pending = awaiting.current;
    if (pending) {
      const row = sessions.find((s) => s.id === pending);
      if (row && (!row.app || row.paneId) && pending !== activeSessionId) return;
      // not listed (or a claude.ai session): it never becomes active, stop waiting for it
      awaiting.current = null;
      if (!row) showHint(t.agentNotFound(pending), 'error');
    }
    if (lastReported.current === undefined && activeSessionId === null) {
      lastReported.current = null;
      return;
    }
    if (activeSessionId === lastReported.current) return;
    lastReported.current = activeSessionId;
    reportSelection.current?.(activeSessionId);
  }, [activeSessionId, loading, sessions, showHint, t]);

  // Board "Agent starten" / chat history "Continue" and "New chat" (#280, #19): composer prefill
  // from the host (Orkumo: router state, which external links cannot set). `place: 'chats'` = no
  // project, the chats folder; `openChat` = an Orkumo chat of /chats to open again
  const prefill = active ? (prefillProp ?? null) : null;
  useEffect(() => {
    if (typeof prefill?.dispatch !== 'string') return;
    // the chats folder comes with the discovery data: wait for it
    if (prefill.place === 'chats' && !chatsDir && !discovered) return;
    setInput(prefill.dispatch);
    if (prefill.place === 'chats') openComposer('chat', chatsDir);
    else {
      if (typeof prefill.cwd === 'string' && prefill.cwd) pickDispatchCwd(prefill.cwd);
      openComposer(prefill.mode === 'chat' ? 'chat' : 'task');
    }
    // After openComposer, which resets the pick; sending checks that the harness is installed
    const harness = HARNESSES.find((h) => h.id === prefill.harness)?.id;
    if (harness) setComposerHarness(harness);
    onPrefillConsumed?.();
  }, [prefill, onPrefillConsumed, openComposer, pickDispatchCwd, chatsDir, discovered, setInput]);

  const openCloud = useCallback(
    async (target?: string) => {
      if (!cloud) return;
      const { args } = await cloud.openCloudSession(target);
      const id = `cloud-${Date.now()}`;
      const session: AgentSession = {
        id,
        sessionId: null,
        kind: 'interactive',
        cwd: targetCwd || '',
        startedAt: Date.now(),
        name: target ? `Cloud ${target.slice(-8)}` : t.cloudSessions,
        state: null,
        ptyArgs: args,
        pinned: false,
        order: null,
        links: [],
        displayState: 'idle',
      };
      targets.pinTarget(id, targets.getAgentTarget());
      setCloudSessions((prev) => [...prev, session]);
      attach(id);
    },
    [cloud, targetCwd, attach, targets, t]
  );

  /**
   * A pane whose agent ended (Stop, Delete): gone from the workspace and from the rail. Closing a
   * pane or tab only detaches (the server keeps an agent PTY running) and its row reopens it.
   */
  const dropPane = useCallback(
    (id: string) => {
      setCloudSessions((prev) => prev.filter((s) => s.id !== id));
      closePane(id);
    },
    [closePane]
  );

  // ---------------------------------------------------------------------
  // Session actions
  // ---------------------------------------------------------------------

  const togglePeek = useCallback((session: AgentSession | null) => {
    if (!session) return;
    setPeekId((current) => (current === session.id ? null : session.id));
    setSelectedKey(session.id);
  }, []);

  const allPanes = useMemo(() => {
    const listed = new Set(sessions.map((s) => s.id));
    return [
      ...sessions,
      ...startedJobs.filter((s) => !listed.has(s.id)),
      ...cloudSessions,
      ...paneStandIns,
      ...foreignPanes,
    ];
  }, [sessions, startedJobs, cloudSessions, paneStandIns, foreignPanes]);

  // A session an open pane runs is a row of its own (`omp-<uuid>`, a Claude terminal, a resumed
  // transcript) while the pane keeps its pane id: the rail treats the row as open and a click
  // switches to that pane, the same pane opening it would focus
  const paneOfRow = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sessions) {
      const plan = openPlan(s, allPanes, openIdSet);
      if (plan.type === 'focus' && plan.paneId !== s.id) map.set(s.id, plan.paneId);
    }
    return map;
  }, [sessions, allPanes, openIdSet]);
  const railOpenIds = useMemo(
    () => new Set([...openIdSet, ...paneOfRow.keys()]),
    [openIdSet, paneOfRow]
  );

  // Host shortcuts (Cmd+D, Cmd+Shift+D, new browser tab): split the focused pane into an empty one
  const activePaneId =
    workspace.tabs.find((t) => t.id === workspace.activeTabId)?.activeSessionId ?? null;
  const activeTabId = workspace.activeTabId;
  const commandState = useRef({
    activePaneId,
    activeTabId,
    active,
    workspaceActions,
    onOpenView,
    allPanes,
    setPaneView,
  });
  commandState.current = {
    activePaneId,
    activeTabId,
    active,
    workspaceActions,
    onOpenView,
    allPanes,
    setPaneView,
  };
  useEffect(
    () =>
      registerWorkspaceCommands((command) => {
        const {
          activePaneId: paneId,
          activeTabId: tabId,
          active: shown,
          workspaceActions: ws,
          onOpenView: open,
          allPanes: panes,
          setPaneView: setView,
        } = commandState.current;
        if (command.type === 'btw') {
          // /btw answers exist only for Claude panes (captured from its overlay)
          const pane = paneId ? panes.find((s) => s.id === paneId) : undefined;
          if (!paneId || !pane || sessionHarness(pane) !== 'claude') return;
          setView(paneId, 'chat');
          requestBtwTab(paneId);
          if (!shown) open();
          return;
        }
        if (command.type === 'close-tab') {
          // only the tab the user sees; on another mode Cmd+W does nothing
          if (shown && tabId) ws.closeTab(tabId);
          return;
        }
        if (command.type === 'browser-tab') ws.openBrowserTab(command.url);
        else if (command.view) ws.splitView(command.view, command.zone);
        else ws.splitEmpty(paneId, command.zone);
        if (!shown) open();
        // the new pane takes the keyboard (its picker field or address bar focuses itself)
        moveFocus('terminal');
      }),
    [moveFocus]
  );
  const pickSplit = useCallback(
    (emptyId: string, choice: SplitChoice) => {
      if (choice.kind === 'session')
        workspaceActions.fillEmpty(emptyId, paneOfRow.get(choice.id) ?? choice.id);
      else if (choice.kind === 'view') workspaceActions.fillView(emptyId, choice.key);
      else if (choice.kind === 'browser') workspaceActions.fillBrowser(emptyId);
      else {
        splitTargetRef.current = emptyId;
        openComposer('agent', choice.cwd);
      }
    },
    [workspaceActions, paneOfRow, openComposer]
  );
  // Sessions the empty split lists: the rail's attachable rows (a finished turn still has its PTY)
  const pickerSessions = useMemo(
    () => listedSessions.filter((s) => s.displayState !== 'stopped'),
    [listedSessions]
  );

  // Single click on an already attached agent: switch to its tab/pane and put the cursor in the terminal
  const focusOpen = useCallback(
    (id: string) => {
      attach(paneOfRow.get(id) ?? id);
      setSelectedKey(id);
      requestAnimationFrame(() => moveFocus('terminal'));
    },
    [attach, moveFocus, paneOfRow]
  );

  const toggleGroup = useCallback(
    (group: SessionGroup) => {
      // Quick filters force all groups open, so a toggle would change nothing visible
      if (filterActive) showHint(t.clearFiltersToCollapse, 'info');
      else toggleCollapsed(group.key);
    },
    [toggleCollapsed, filterActive, showHint, t]
  );

  /** The view a newly opened pane of `session` starts in: the UI view if preferred and readable */
  const preferredView = useCallback(
    (session: AgentSession): PaneView =>
      settings.agentOpenView === 'chat' &&
      UI_VIEW_HARNESSES[sessionHarness(session)] &&
      !session.ptyArgs?.includes('--cloud')
        ? 'chat'
        : 'terminal',
    [settings.agentOpenView]
  );

  /** Attaches pane `id` in `view`; a pane that is already open keeps the view it shows */
  const attachIn = useCallback(
    (id: string, view: PaneView) => {
      if (!openIdSet.has(id)) setPaneView(id, view);
      attach(id);
    },
    [openIdSet, setPaneView, attach]
  );

  // selectedId (above): opens in the view a rail click would use
  useEffect(() => {
    if (!selectedId) {
      appliedSelection.current = selectedId;
      return;
    }
    if (selectedId === appliedSelection.current || loading) return;
    const target = sessions.find((s) => s.id === selectedId);
    if (!target) return;
    appliedSelection.current = selectedId;
    if (target.app && !target.paneId) openInSystemBrowser(target.app.url);
    else if (selectedId !== activeSessionId) attachIn(selectedId, preferredView(target));
  }, [selectedId, loading, sessions, activeSessionId, attachIn, preferredView]);

  /**
   * Opens an interactive PTY in `cwd`: `claude` (for ~ and folders whose trust prompt is pending)
   * or another harness (#195), which gets `ptyArgs` as is. `view`: how the pane shows it.
   */
  const openInteractiveClaude = useCallback(
    (
      cwd: string,
      name: string,
      ptyArgs: string[] = [],
      command: AgentHarness = 'claude',
      target = targets.getAgentTarget(),
      view: PaneView = 'terminal'
    ) => {
      const id = `interactive-${Date.now()}`;
      // A known session id lets the UI view read this terminal's transcript
      if (command === 'claude' && ptyArgs.length === 0) ptyArgs = ['--session-id', newUuid()];
      targets.pinTarget(id, target);
      setCloudSessions((prev) => [
        ...prev,
        {
          id,
          sessionId: null,
          kind: 'interactive',
          cwd,
          startedAt: Date.now(),
          name,
          state: null,
          ptyArgs,
          ...(command !== 'claude' && { ptyCommand: command }),
          pinned: false,
          order: null,
          links: [],
          displayState: 'idle',
        },
      ]);
      setComposerOpen(false);
      attachIn(id, view);
    },
    [attachIn, targets]
  );

  /**
   * Resume that starts a new process on a held transcript: ask first (#236). `handover` = the
   * caller stops the holder before it resumes.
   */
  const [pendingCopy, setPendingCopy] = useState<{
    holder: AgentSession;
    run: () => void;
    handover: boolean;
  } | null>(null);
  const guardCopy = useCallback(
    (holder: AgentSession | null, run: () => void, handover = false) => {
      if (holder) setPendingCopy({ holder, run, handover });
      else run();
    },
    []
  );

  /**
   * Opens a rail session the way its kind needs (rail Enter / double-click, peek's open button),
   * in the preferred view ("Open agents in": UI view or terminal). Either view is the same process.
   */
  // The pane may sit on another tab than its question: opening the session by hand (rail click,
  // Enter, the N key) is the user's ask to see it
  const [reveal, setReveal] = useState<{ paneId: string; seq: number } | null>(null);
  const openSession = useCallback(
    (session: AgentSession) => {
      const plan = openPlan(session, allPanes, openIdSet, targets);
      if (plan.type === 'focus' || plan.type === 'reattach' || plan.type === 'attach') {
        const paneId = plan.type === 'attach' ? session.id : plan.paneId;
        setReveal((r) => ({ paneId, seq: (r?.seq ?? 0) + 1 }));
      }
      // A Claude app session runs on claude.ai: a resume here would fork it (#236)
      if (plan.type === 'app') return plan.url ? openInSystemBrowser(plan.url) : undefined;
      const view = preferredView(session);
      if (plan.type === 'attach') {
        // A harness session running in another terminal: omp has no attach, so taking it over
        // ends that process and resumes the session here (a second process would write in parallel)
        const elsewhere = session.ptyArgs && session.pid != null && !session.paneId;
        if (!elsewhere) return attachIn(session.id, view);
        if (!canSpawn) return showHint(t.interactiveOwnTerminal, 'info');
        return guardCopy(
          session,
          () =>
            void agentsApi.stopAgent(session.id).then(
              () => attachIn(session.id, view),
              (err) => showHint(t.takeoverFailed(err.message), 'error', 6000)
            ),
          true
        );
      }
      if (plan.type === 'focus') return focusOpen(plan.paneId);
      // Its agent still runs detached in that pane's PTY: reopening reattaches, never a second one
      if (plan.type === 'reattach') return attachIn(plan.paneId, view);
      // Interactive and remote-control sessions keep their transcript locally: continue it here
      const { sessionId } = plan;
      if (sessionId && canSpawn)
        guardCopy(resumeMakesCopy(session) ? session : null, () =>
          openInteractiveClaude(
            session.cwd,
            session.name,
            ['--resume', sessionId],
            'claude',
            undefined,
            view
          )
        );
      else showHint(t.interactiveOwnTerminal, 'info');
    },
    [
      agentsApi,
      canSpawn,
      targets,
      attachIn,
      showHint,
      t,
      openInteractiveClaude,
      preferredView,
      allPanes,
      openIdSet,
      focusOpen,
      guardCopy,
    ]
  );

  const activateItem = useCallback(
    (item: NavItem | null) => {
      if (!item) return;
      if (item.type === 'group') return toggleGroup(item.group);
      if (item.type === 'more') return setExpandedCompleted(true);
      openSession(item.session);
    },
    [toggleGroup, openSession]
  );

  const doDispatch = useCallback(
    async (
      extra: {
        prompt?: string;
        exec?: string;
        resume?: string;
        agent?: string | null;
        cwd?: string | null;
        name?: string | null;
        idle?: boolean;
        model?: string;
        effort?: string;
        profile?: 'orchestrator';
      },
      attachAfter = false,
      view: PaneView = 'terminal'
    ) => {
      const cwd = extra.cwd || targetCwd;
      if (!cwd) {
        showHint(t.pickDirectory, 'error');
        return;
      }
      clearErrorHint();
      setDispatching(true);
      try {
        const result = await agentsApi.dispatchAgent({
          ...settings.dispatch,
          ...extra,
          agent: extra.agent === undefined ? settings.dispatch.agent : extra.agent,
          cwd,
        });
        // marked like "New orchestrator": rail group, badge, and its resume keeps Remote Control
        if (extra.profile === 'orchestrator')
          await updateSettings((latest) => ({
            orchestrators: [...latest.orchestrators, result.id],
          }));
        setInput('', 'sent');
        setComposerImages([]);
        setComposerOpen(false);
        setHighlightedId(result.id);
        setSelectedKey(result.id);
        showHint(
          result.alreadyRunning
            ? t.startedCopy(result.id)
            : t.startedNamed(result.name || result.id),
          'success'
        );
        refresh();
        if (attachAfter && canSpawn) {
          const row: AgentSession = {
            id: result.id,
            // lets the UI view read the resumed transcript at once
            sessionId: extra.resume ?? null,
            kind: 'background',
            cwd,
            name: result.name || result.id,
            startedAt: Date.now(),
            state: 'working',
            pinned: false,
            order: null,
            links: [],
            displayState: 'working',
          };
          setStartedJobs((prev) => [...prev.filter((s) => s.id !== row.id), row]);
          attachIn(result.id, view);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : t.dispatchFailed;
        if (canSpawn && isUntrustedWorkspaceError(message)) {
          // Input stays in the composer so the user can retry once the folder is trusted
          openInteractiveClaude(cwd, `claude · ${cwd.split(/[\\/]/).filter(Boolean).pop() || cwd}`);
          showHint(t.folderNotTrusted, 'info', 10000);
          return;
        }
        showHint(message, 'error', 6000);
      } finally {
        setDispatching(false);
      }
    },
    [
      agentsApi,
      targetCwd,
      settings.dispatch,
      settings.orchestrators,
      updateSettings,
      showHint,
      clearErrorHint,
      refresh,
      attachIn,
      openInteractiveClaude,
      t,
      canSpawn,
      setInput,
    ]
  );

  const handleCommand = useCallback(
    async (command: string, args: string, raw: string, attachAfter: boolean) => {
      switch (command) {
        case 'resume': {
          const looksLikeId = /^[a-f0-9-]{8,}$/i.test(args);
          if (looksLikeId) {
            guardCopy(transcriptHolder(sessions, args), () => {
              void doDispatch({ resume: args }, attachAfter);
            });
          } else if (history) {
            setResumePicker({ open: true, query: args });
          } else showHint(t.giveSessionId, 'error');
          return;
        }
        case 'model': {
          const model = !args || args === 'default' ? null : args;
          await updateSettings({ dispatch: { ...settings.dispatch, model } });
          setInput('', 'sent');
          setComposerOpen(false);
          showHint(t.dispatchModel(model), 'success');
          return;
        }
        case 'effort': {
          const effort = !args || args === 'default' ? null : args;
          await updateSettings({ dispatch: { ...settings.dispatch, effort } });
          setInput('', 'sent');
          setComposerOpen(false);
          showHint(t.dispatchEffort(effort), 'success');
          return;
        }
        case 'bg':
        case 'background':
        case 'fork':
          showHint(t.commandInsideSession(command), 'info');
          return;
        default:
          // Skills / custom commands are sent as the prompt
          await doDispatch({ prompt: raw.trim() }, attachAfter);
      }
    },
    [
      doDispatch,
      updateSettings,
      settings.dispatch,
      showHint,
      guardCopy,
      sessions,
      history,
      t,
      setInput,
    ]
  );

  /** Stores the composer attachments on the server; null when an upload failed (hint shown) */
  const uploadComposerImages = useCallback(async (): Promise<StoredAttachment[] | null> => {
    if (composerImages.length === 0 || !uploads) return [];
    setDispatching(true);
    try {
      return await Promise.all(composerImages.map((file) => uploads.uploadAttachment(file)));
    } catch (err) {
      showHint(err instanceof Error ? err.message : t.uploadFailed, 'error', 6000);
      return null;
    } finally {
      setDispatching(false);
    }
  }, [composerImages, showHint, uploads, t]);

  const handleSubmit = useCallback(
    async ({ attach: attachAfter }: { attach: boolean }) => {
      // New chat (#189) starts the same agent as New agent, only shown in the UI view
      const chat = composerMode === 'chat';
      const view: PaneView = chat && UI_VIEW_HARNESSES[composerHarness] ? 'chat' : 'terminal';
      if (chat) {
        const harness = composerHarness;
        if (harnessInstalled[harness] === false) {
          showHint(t.harnessNotInstalled(harnessLabel(harness)), 'error');
          return;
        }
        if (!composerCwd) {
          showHint(t.pickProjectDirectory, 'error');
          return;
        }
        const cwd = composerCwd;
        const name = `${harness} · ${cwd.split('/').filter(Boolean).pop() || cwd}`;
        // `/resume [id]` and `/continue` pick up an earlier session; anything else is the first message
        const resume = input.trim().match(/^\/resume(?:\s+(\S+))?$/);
        if (resume) {
          if (resume[1]) {
            const id = resume[1];
            guardCopy(transcriptHolder(sessions, id), () => {
              if (harness === 'claude') void doDispatch({ resume: id, cwd }, true, view);
              else
                openInteractiveClaude(
                  cwd,
                  name,
                  terminalResumeArgs(harness, id),
                  harness,
                  undefined,
                  view
                );
            });
          } else if (harness === 'claude') setResumePicker({ open: true, query: '', chat: true });
          else showHint(t.harnessGiveSessionId(harnessLabel(harness)), 'error');
          return;
        }
        if (input.trim() === '/continue') {
          if (harness === 'claude')
            openInteractiveClaude(cwd, name, ['--continue'], 'claude', undefined, view);
          else showHint(t.continueClaudeOnly, 'error');
          return;
        }
        if (view === 'terminal') showHint(t.harnessNoUiView(harnessLabel(harness)), 'info');
      }
      if (composerHarness !== 'claude') {
        // Other harnesses (#195) run interactively in a terminal pane; the server checks the args
        const cwd = composerCwd;
        if (!cwd) {
          showHint(t.pickProjectDirectory, 'error');
          return;
        }
        if (harnessInstalled[composerHarness] === false) {
          showHint(t.harnessNotInstalled(harnessLabel(composerHarness)), 'error');
          return;
        }
        const stored = await uploadComposerImages();
        if (!stored) return;
        const prompt = promptWithAttachments(input, stored).trim();
        if (prompt && composerHarness === 'opencode') {
          showHint(t.openCodeNoPrompt, 'error', 8000);
          return;
        }
        // A model picked for this agent or chat (#19 AK-2) goes as `--model` where the CLI takes it
        const model = composerModel.trim();
        openInteractiveClaude(
          cwd,
          `${composerHarness} · ${cwd.split('/').filter(Boolean).pop() || cwd}`,
          [
            ...(model && HARNESS_MODEL_FLAG[composerHarness] ? ['--model', model] : []),
            ...(composerEffort && composerHarness === 'omp' ? ['--thinking', composerEffort] : []),
            ...(prompt ? ['--', prompt] : []),
          ],
          composerHarness,
          undefined,
          view
        );
        setInput('', 'sent');
        setComposerImages([]);
        return;
      }
      if (composerMode === 'agent' || chat) {
        const orchestrator = composerMode === 'agent' && composerOrchestrator;
        // The CLI refuses `--bg` in ~ (trusted one session at a time): run it interactively there
        if (homeDir && composerCwd === homeDir) {
          if (input.trim() || composerImages.length > 0) {
            showHint(t.homeInteractiveOnly, 'error', 8000);
            return;
          }
          if (orchestrator) {
            const sessionId = newUuid();
            await updateSettings((latest) => ({
              orchestrators: [...latest.orchestrators, sessionId],
            }));
            openInteractiveClaude(
              homeDir,
              'home-orchestrator',
              ['--session-id', sessionId, '--remote-control', 'home-orchestrator'],
              'claude',
              undefined,
              view
            );
          } else openInteractiveClaude(homeDir, 'claude · ~', [], 'claude', undefined, view);
          return;
        }
        const stored = await uploadComposerImages();
        if (!stored) return;
        const prompt = promptWithAttachments(input, stored);
        const folder = composerCwd?.split(/[\\/]/).filter(Boolean).pop() || 'agent';
        await doDispatch(
          {
            prompt: prompt || undefined,
            idle: true,
            cwd: composerCwd,
            // '' keeps the default: settings.dispatch.model / .effort
            ...(composerModel.trim() && { model: composerModel.trim() }),
            ...(composerEffort && { effort: composerEffort }),
            ...(orchestrator && { profile: 'orchestrator', name: `${folder}-orchestrator` }),
          },
          true,
          view
        );
        return;
      }
      const parsed = parseDispatchInput(input, { subagents, repos });
      switch (parsed.kind) {
        case 'empty':
          showHint(t.describeTask, 'error');
          return;
        case 'filter':
          // The list filter follows `input`; keep it and let the user see the narrowed list
          setComposerOpen(false);
          return;
        case 'select-pr': {
          const match = sessions.find((s) =>
            s.links.some((l) =>
              parsed.url
                ? l.href === parsed.url
                : parsed.number !== null && l.number === parsed.number
            )
          );
          if (!match) {
            showHint(t.noSessionOnPr, 'error');
            return;
          }
          setSelectedKey(match.id);
          setInput('');
          setComposerOpen(false);
          if (attachAfter) attach(match.id);
          return;
        }
        case 'too-short':
          showHint(t.tooShort, 'error');
          return;
        case 'command':
          await handleCommand(parsed.command, parsed.args, parsed.raw, attachAfter);
          return;
        case 'exec':
          await doDispatch({ exec: parsed.command }, attachAfter);
          return;
        case 'dispatch': {
          const stored = await uploadComposerImages();
          if (!stored) return;
          await doDispatch(
            {
              prompt: promptWithAttachments(parsed.prompt, stored),
              agent: parsed.agent ?? undefined,
              cwd: parsed.repo?.path || composerCwd || undefined,
              ...(composerModel.trim() && { model: composerModel.trim() }),
              ...(composerEffort && { effort: composerEffort }),
            },
            attachAfter
          );
          return;
        }
      }
    },
    [
      guardCopy,
      composerMode,
      composerCwd,
      composerHarness,
      composerModel,
      composerEffort,
      composerOrchestrator,
      settings.orchestrators,
      updateSettings,
      harnessInstalled,
      homeDir,
      composerImages.length,
      uploadComposerImages,
      input,
      setInput,
      subagents,
      repos,
      sessions,
      showHint,
      t,
      attach,
      handleCommand,
      doDispatch,
      openInteractiveClaude,
    ]
  );

  // /chats "Open in Agents" (#19 AK-4): an Orkumo chat opens like its rail row, else it resumes
  // in the chats folder the way `/resume <id>` does in the chat composer
  // Once per router state: the navigation that clears it is a transition, so renders the opening
  // causes can still see it
  const openedChat = useRef<unknown>(null);
  useEffect(() => {
    const chat = prefill?.openChat as
      { harness?: unknown; sessionId?: unknown; cwd?: unknown; title?: unknown } | undefined;
    if (!chat || typeof chat !== 'object' || loading || openedChat.current === chat) return;
    openedChat.current = chat;
    onPrefillConsumed?.();
    const harness = HARNESSES.find((h) => h.id === chat.harness)?.id;
    const id = typeof chat.sessionId === 'string' ? chat.sessionId : '';
    const cwd = typeof chat.cwd === 'string' ? chat.cwd : '';
    if (!harness || !id || !cwd) return;
    const row = sessions.find((s) => s.sessionId === id);
    if (row) return openSession(row);
    const view: PaneView = UI_VIEW_HARNESSES[harness] ? 'chat' : 'terminal';
    const name = typeof chat.title === 'string' && chat.title ? chat.title.slice(0, 80) : harness;
    guardCopy(transcriptHolder(sessions, id), () => {
      if (harness === 'claude') void doDispatch({ resume: id, cwd }, true, view);
      else if (canSpawn)
        openInteractiveClaude(cwd, name, terminalResumeArgs(harness, id), harness, undefined, view);
    });
  }, [
    prefill,
    loading,
    sessions,
    onPrefillConsumed,
    openSession,
    guardCopy,
    doDispatch,
    openInteractiveClaude,
    canSpawn,
  ]);

  const [renaming, setRenaming] = useState<AgentSession | null>(null);
  const handleRename = useCallback(
    async (session: AgentSession, name: string) => {
      setRenaming(null);
      if (!manage) return;
      try {
        await manage.renameAgent(session.id, name);
        refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t.renameFailed);
      }
    },
    [manage, refresh, toast, t]
  );

  const handlePin = useCallback(
    async (session: AgentSession) => {
      if (!manage || session.kind !== 'background') return;
      try {
        await manage.pinAgent(session.id, !session.pinned);
        showHint(session.pinned ? t.unpinned : t.pinnedHint, 'success');
        refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t.pinFailed);
      }
    },
    [manage, refresh, showHint, toast, t]
  );

  const removeSession = useCallback(
    async (
      session: AgentSession,
      options: { discardUnpushed?: string | null; forceRemoveWorktree?: string | null } = {}
    ) => {
      if (!manage) return;
      try {
        const result = await manage.removeAgent(session.id, options);
        if (!result.removed) {
          if (
            result.hints?.discardUnpushed &&
            window.confirm(t.discardUnpushedConfirm(result.message))
          ) {
            return removeSession(session, { discardUnpushed: result.hints.discardUnpushed });
          }
          if (
            result.hints?.forceRemoveWorktree &&
            window.confirm(t.forceRemoveWorktreeConfirm(result.message))
          ) {
            return removeSession(session, {
              forceRemoveWorktree: result.hints.forceRemoveWorktree,
            });
          }
          toast.error(result.message, { duration: 8000 });
          return;
        }
        toast.success(t.deleted(session.name));
        dropPane(session.paneId ?? session.id);
        if (peekId === session.id) setPeekId(null);
        refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t.deleteFailed);
      }
    },
    [manage, dropPane, peekId, refresh, toast, t]
  );

  const deleteSession = useCallback(
    (session: AgentSession) =>
      confirmDelete(session.name, () => removeSession(session), undefined, t.confirmDeleteSession),
    [removeSession, t]
  );

  const handleStopOrDelete = useCallback(
    async (item: NavItem | null) => {
      if (!item || !manage) return;
      if (item.type === 'group') {
        const list = [...item.group.sessions, ...item.group.hidden].filter(
          (s) => s.kind === 'background' || isOmpStoreSession(s)
        );
        if (list.length === 0) return;
        if (!window.confirm(t.deleteAllInGroup(list.length, item.group.title))) return;
        for (const session of list) await removeSession(session);
        return;
      }
      if (item.type !== 'session') return;
      if (item.session.kind !== 'background' && !isOmpStoreSession(item.session)) return;
      await deleteSession(item.session);
    },
    [manage, deleteSession, removeSession, t]
  );

  const handleReorder = useCallback(
    async (direction: 'up' | 'down') => {
      if (selectedItem?.type === 'group') {
        // Same rule as the group menu: orchestrators and favorites stay blocks of their own
        const key: string = selectedItem.group.key;
        const keys = items.flatMap((i) =>
          i.type === 'group' &&
          (i.group.key as string) !== FAVORITES_GROUP_KEY &&
          i.group.key !== ORCHESTRATORS_GROUP_KEY
            ? [i.group.key as string]
            : []
        );
        const target =
          key !== 'all' &&
          groupNeighbour(keys, [...favoriteGroups], key, direction === 'up' ? -1 : 1);
        if (target) moveGroup(key, target, keys);
        return;
      }
      if (!selectedItem || selectedItem.type !== 'session') return;
      const group = selectedItem.group;
      const ids = group.sessions.map((s) => s.id);
      const index = ids.indexOf(selectedItem.session.id);
      const target = direction === 'up' ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= ids.length) return;
      if (sort.key === 'manual') {
        moveSession(
          group.key,
          ids[index],
          ids[target],
          ids,
          group.hidden.map((s) => s.id)
        );
        return;
      }
      if (!manage) return;
      [ids[index], ids[target]] = [ids[target], ids[index]];
      try {
        await manage.reorderAgents(ids);
        refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t.reorderFailed);
      }
    },
    [
      manage,
      selectedItem,
      items,
      favoriteGroups,
      moveGroup,
      moveSession,
      sort.key,
      refresh,
      toast,
      t,
    ]
  );

  const handleReply = useCallback(
    async (session: AgentSession, text: string) => {
      if (!messaging) return;
      await messaging.replyToAgent(session.id, text);
      refresh();
    },
    [messaging, refresh]
  );

  const toggleGrouping = useCallback(() => {
    updateSettings({
      grouping: GROUP_MODES[(GROUP_MODES.indexOf(settings.grouping) + 1) % GROUP_MODES.length],
    });
  }, [settings.grouping, updateSettings]);

  const copyJson = useCallback(async () => {
    if (!manage) return;
    try {
      const json = await manage.fetchAgentsRawJson({ cwd: settings.scopeCwd, all: true });
      await navigator.clipboard.writeText(json);
      toast.success(t.jsonCopied);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.copyFailed);
    }
  }, [manage, settings.scopeCwd, toast, t]);

  const attachNth = useCallback(
    (n: number) => {
      let pool: AgentSession[];
      if ((settings.grouping === 'directory' || settings.grouping === 'project') && selectedItem) {
        pool = selectedItem.group.sessions;
      } else {
        pool = items
          .filter((i): i is Extract<NavItem, { type: 'session' }> => i.type === 'session')
          .map((i) => i.session);
      }
      const session = pool.filter((s) => s.kind === 'background')[n - 1];
      if (session) attach(session.id);
    },
    [settings.grouping, selectedItem, items, attach]
  );

  const moveSelection = useCallback(
    (direction: 'up' | 'down') => {
      const keys = items.map(itemKey);
      if (keys.length === 0) return;
      const at = selectedIndex;
      const next = direction === 'up' ? Math.max(0, at - 1) : Math.min(keys.length - 1, at + 1);
      setSelectedKey(keys[next]);
    },
    [items, selectedIndex]
  );

  // ---------------------------------------------------------------------
  // Keyboard shortcuts
  // ---------------------------------------------------------------------

  // canStop false hides Stop; confirmStop asks first in a small dialog (`run` stops)
  const stoppable = useCallback((s: AgentSession) => canStop?.(s) ?? true, [canStop]);
  const [confirmingStop, setConfirmingStop] = useState<{
    session: AgentSession;
    run: () => void;
  } | null>(null);

  // The next agent that needs you: the plain N key opens it like a click on its row (#rd-rail)
  const focusNextNeedsYou = useCallback(() => {
    const next = nextNeedsYouSession(items, selectedSession?.id ?? null);
    if (!next) return;
    // a collapsed group hides its row: open it, the selection must be seen
    const group = groupsOf(items).find((g) => g.sessions.includes(next) || g.hidden.includes(next));
    if (group && collapsed.has(group.key)) toggleCollapsed(group.key);
    setSelectedKey(next.id);
    openSession(next);
  }, [items, selectedSession, setSelectedKey, openSession, collapsed, toggleCollapsed]);

  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      const modalOpen =
        showSettings ||
        showHelp ||
        resumePicker.open ||
        editorOpen ||
        pickDirOpen ||
        composerOpen ||
        paletteOpen ||
        confirmingStop !== null ||
        panel !== null;
      if (modalOpen || inModalDialog(e.target)) return;
      if (isNewTaskKey(e)) {
        e.preventDefault();
        openComposer('task');
        return;
      }
      if (isInsideTerminal(e.target)) return;
      const target = e.target as HTMLElement | null;
      // The next agent that needs you: the plain N key (#rd-rail)
      if (isNextNeedsYouKey(e)) {
        e.preventDefault();
        focusNextNeedsYou();
        return;
      }
      // Explicit type: an inferred alias would narrow `target` to never below
      const inOtherInput: boolean = isEditableTarget(target);
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey && !e.metaKey && !e.altKey;

      // Global (also inside text inputs)
      if (ctrl && key === 's' && !e.shiftKey) {
        e.preventDefault();
        toggleGrouping();
        return;
      }
      if ((ctrl && key === 't' && !e.shiftKey) || (e.altKey && !e.ctrlKey && key === 'p')) {
        e.preventDefault();
        if (selectedSession) handlePin(selectedSession);
        return;
      }
      if (ctrl && key === 'r' && !e.shiftKey) {
        e.preventDefault();
        if (selectedSession?.kind === 'background') setRenaming(selectedSession);
        return;
      }
      if (ctrl && key === 'g' && !e.shiftKey) {
        e.preventDefault();
        setEditorOpen(true);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code)) {
        e.preventDefault();
        attachNth(Number(e.code.slice(5)));
        return;
      }
      if (inOtherInput) return; // peek reply / rename inputs handle their own keys

      if (ctrl && key === 'x' && !e.shiftKey) {
        e.preventDefault();
        handleStopOrDelete(selectedItem);
        return;
      }
      if (ctrl && key === 'c' && onExit) {
        e.preventDefault();
        const nowMs = Date.now();
        if (nowMs - ctrlCRef.current < 1200) {
          ctrlCRef.current = 0;
          onExit();
        } else {
          ctrlCRef.current = nowMs;
          showHint(t.ctrlCAgain, 'info', 1200);
        }
        return;
      }
      if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !ctrl) {
        e.preventDefault();
        handleReorder(e.key === 'ArrowUp' ? 'up' : 'down');
        return;
      }
      if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShowHelp(true);
        return;
      }

      // A row button (chevron, title) focused by click or Tab must not swallow ↑/↓ (#164).
      // Focus moves to the rail so Space/Enter then act on the new selection, not the old button.
      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !e.altKey &&
        !ctrl &&
        !e.metaKey &&
        target?.closest('[role="listbox"] button:not([aria-haspopup])') &&
        railRef.current?.contains(target)
      ) {
        e.preventDefault();
        railRef.current.focus();
        moveSelection(e.key === 'ArrowUp' ? 'up' : 'down');
        return;
      }

      // Rail, tab strip and popover controls (Choice popups too) keep their own keys
      if (
        target?.closest(
          'button, a, [role="dialog"], [role="tab"], [role="tablist"], [role="menu"], [data-choice]'
        )
      )
        return;

      // List / body context
      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          moveSelection('up');
          break;
        case 'ArrowDown':
          e.preventDefault();
          moveSelection('down');
          break;
        case 'Enter':
        case 'ArrowRight':
          e.preventDefault();
          activateItem(selectedItem);
          break;
        case ' ':
          e.preventDefault();
          if (selectedItem?.type === 'group') toggleGroup(selectedItem.group);
          else if (peekAvailable) togglePeek(selectedSession);
          break;
        case 'Escape':
          if (peekId) setPeekId(null);
          break;
        case 'F': // Shift+F: plain F is the app-wide "open favorites" shortcut
          if (e.ctrlKey || e.metaKey || e.altKey || !selectedItem) break;
          if (selectedItem.type === 'group') {
            const key: string = selectedItem.group.key;
            if (key !== FAVORITES_GROUP_KEY && key !== ORCHESTRATORS_GROUP_KEY && key !== 'all')
              toggleFavoriteGroup(key);
          } else if (selectedItem.type === 'session') {
            toggleFavoriteSession(selectedItem.session.id);
          }
          e.preventDefault();
          break;
        default:
          break;
      }
    };
    document.addEventListener('keydown', handler, { capture: true });
    return () => document.removeEventListener('keydown', handler, { capture: true });
  }, [
    openComposer,
    setInput,
    active,
    showSettings,
    showHelp,
    resumePicker.open,
    editorOpen,
    pickDirOpen,
    composerOpen,
    paletteOpen,
    confirmingStop,
    panel,
    selectedItem,
    selectedSession,
    peekId,
    toggleGrouping,
    handlePin,
    attachNth,
    handleStopOrDelete,
    handleReorder,
    toggleFavoriteGroup,
    toggleFavoriteSession,
    focusNextNeedsYou,
    moveSelection,
    activateItem,
    toggleGroup,
    togglePeek,
    peekAvailable,
    attach,
    onExit,
    showHint,
    t,
  ]);

  // ---------------------------------------------------------------------
  // Row / group menus
  // ---------------------------------------------------------------------

  // Marking types a short briefing into the agent (pane) or replies it (background job), so it
  // takes up the role without being restarted in the orchestrator workspace
  const toggleOrchestrator = useCallback(
    async (session: AgentSession) => {
      if (!orchestrator) return;
      if (isOrchestrator(session, settings.orchestrators)) {
        await updateSettings((latest) => ({
          orchestrators: withoutOrchestrator(latest.orchestrators, session),
          orchestratorRoles: withoutOrchestratorRole(latest.orchestratorRoles, session),
        }));
        return;
      }
      await updateSettings((latest) => ({
        orchestrators: [...latest.orchestrators, orchestratorKey(session)],
      }));
      try {
        const { briefing, dir } = await orchestrator.fetchOrchestratorWorkspace();
        if (!(await briefSession(messaging, session, briefing))) {
          showHint(t.markedOutside(dir), 'info', 8000);
          return;
        }
        toast.success(t.markedBriefed);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        toast.error(t.markedBriefingFailed(message));
      }
    },
    [
      orchestrator,
      messaging,
      settings.orchestrators,
      settings.orchestratorRoles,
      updateSettings,
      showHint,
      t,
      toast,
    ]
  );

  // Same delivery as the mark: the role briefing is typed into the pane or replied to the job
  const assignRole = useCallback(
    async (session: AgentSession, role: OrchestratorRole) => {
      await updateSettings((latest) => ({
        orchestratorRoles: {
          ...withoutOrchestratorRole(latest.orchestratorRoles, session),
          [orchestratorKey(session)]: role.id,
        },
      }));
      try {
        if (await briefSession(messaging, session, role.briefing))
          toast.success(t.roleAssigned(role.id));
        else showHint(t.roleAssignedOutside(role.id), 'info', 8000);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        toast.error(t.roleBriefingFailed(message));
      }
    },
    [messaging, settings.orchestratorRoles, updateSettings, showHint, toast, t]
  );

  const scopedModes = useMemo(
    () => (openMode ? (nav?.modes?.filter((m) => m.scoped) ?? []) : []),
    [nav?.modes, openMode]
  );
  const rowActions = useCallback(
    (session: AgentSession): AgentRowAction[] => {
      const bg = session.kind === 'background';
      const alive = session.state === 'working' || session.state === 'blocked';
      // An omp session from omp's store (#195) runs wherever its pid is, maybe in another terminal:
      // the server ends that process, then the pane that ran it here (its id is `paneId`) closes
      const omp = isOmpStoreSession(session);
      // An agent running in a pane of ours, maybe detached (pane closed): Stop ends that pane's PTY
      const heldPane =
        !omp && (session.kind === 'interactive' || session.kind === 'app')
          ? session.paneId ||
            (session.kind === 'interactive' && sessionHarness(session) !== 'claude'
              ? session.id
              : null)
          : null;
      const appUrl = session.app?.url;
      const stop = () => {
        if (heldPane && messaging)
          return void messaging
            .stopPane(heldPane)
            .then(() => {
              dropPane(heldPane);
              refresh();
            })
            .catch((err) => toast.error(err.message));
        agentsApi
          .stopAgent(session.id)
          .then(() => {
            if (omp && session.paneId) dropPane(session.paneId);
            refresh();
          })
          .catch((err) => toast.error(err.message));
      };
      return [
        { id: 'attach', label: t.attachInTab, disabled: !bg, onSelect: () => attach(session.id) },
        ...(appUrl
          ? [
              {
                id: 'claude-app',
                label: t.openOnClaudeAi,
                onSelect: () => openInSystemBrowser(appUrl),
              },
            ]
          : []),
        ...(peekAvailable
          ? [{ id: 'peek', label: t.peekReply, onSelect: () => togglePeek(session) }]
          : []),
        ...(openCode
          ? [
              {
                id: 'code',
                label: t.openInCode,
                disabled: !agentFolder(session, contexts[session.id]),
                onSelect: () => {
                  const folder = agentFolder(session, contexts[session.id]);
                  if (folder) openCode(folder);
                },
              },
            ]
          : []),
        ...(canShell
          ? [
              {
                // #207: plain shell in the agent's folder (worktree); a peer agent's folder is on its host (#220)
                id: 'terminal',
                label: t.openTerminalHere,
                disabled:
                  targets.targetOf(session.id) !== '' ||
                  !agentFolder(session, contexts[session.id]),
                onSelect: () => {
                  const folder = agentFolder(session, contexts[session.id]);
                  if (folder && targets.targetOf(session.id) === '') openShell(folder);
                },
              },
            ]
          : []),
        ...(openBoard
          ? [
              {
                id: 'board',
                label: t.showOnBoard,
                disabled: !contexts[session.id]?.repo?.slug,
                onSelect: () => {
                  const slug = contexts[session.id]?.repo?.slug;
                  if (slug) openBoard(slug, session.id);
                },
              },
            ]
          : []),
        ...scopedModes.map((m) => ({
          id: `mode:${m.id}`,
          label: t.showMode(m.label),
          icon: m.icon,
          // Only agents the workflow provider started have something to show in a scoped mode; one
          // that is linked through its pull request alone would end in an empty view
          disabled: !contexts[session.id]?.repo?.slug || !workflowIssues.has(session.id),
          onSelect: () => {
            const slug = contexts[session.id]?.repo?.slug;
            if (slug) openMode?.(m.id, slug, session.id);
          },
        })),
        ...(manage
          ? [
              {
                id: 'pin',
                label: session.pinned ? t.unpin : t.pin,
                disabled: !bg,
                onSelect: () => handlePin(session),
              },
              {
                id: 'rename',
                label: t.rename,
                disabled: !bg,
                onSelect: () => setRenaming(session),
              },
            ]
          : []),
        // A pane's agent is ended through the pane: needs messaging
        ...(stoppable(session) && (!heldPane || messaging)
          ? [
              {
                id: 'stop',
                label: t.stop,
                disabled: omp ? session.pid == null : !heldPane && (!bg || !alive),
                onSelect: () => (confirmStop ? setConfirmingStop({ session, run: stop }) : stop()),
              },
            ]
          : []),
        ...(manage
          ? [
              {
                id: 'respawn',
                label: t.respawn,
                disabled: !bg,
                onSelect: () =>
                  manage
                    .respawnAgent(session.id)
                    .then(refresh)
                    .catch((err) => toast.error(err.message)),
              },
            ]
          : []),
        ...(orchestrator
          ? [
              {
                id: 'orchestrator',
                label: isOrchestrator(session, settings.orchestrators)
                  ? t.unmarkOrchestrator
                  : t.markOrchestrator,
                disabled: session.kind === 'app' && !session.paneId,
                onSelect: () => void toggleOrchestrator(session),
              },
            ]
          : []),
        ...(isOrchestrator(session, settings.orchestrators) ? orchestratorRoles : []).map((r) => ({
          id: `role:${r.id}`,
          label: t.roleNamed(r.id),
          icon: Network,
          disabled: orchestratorRole(session, settings.orchestratorRoles) === r.id,
          onSelect: () => void assignRole(session, r),
        })),
        {
          id: 'copy-id',
          label: t.copySessionId,
          onSelect: () => {
            navigator.clipboard?.writeText(session.sessionId || session.id);
            toast.success(t.copied);
          },
        },
        ...(manage
          ? [
              {
                id: 'delete',
                label: t.delete,
                danger: true,
                disabled: !bg && !omp,
                onSelect: () => deleteSession(session),
              },
            ]
          : []),
      ];
    },
    [
      agentsApi,
      manage,
      messaging,
      orchestrator,
      targets,
      toast,
      t,
      peekAvailable,
      canShell,
      openCode,
      openBoard,
      openMode,
      stoppable,
      confirmStop,
      attach,
      dropPane,
      togglePeek,
      handlePin,
      refresh,
      deleteSession,
      contexts,
      workflowIssues,
      openShell,
      scopedModes,
      settings.orchestrators,
      settings.orchestratorRoles,
      toggleOrchestrator,
      orchestratorRoles,
      assignRole,
    ]
  );

  const openProject = nav?.onOpenProject;
  // What host.renderPaneActions/renderPaneView get: a pane started here resolves to its row
  const paneInfo = (pane: AgentSession) => {
    const x = sessions.find((s) => s.paneId === pane.id) ?? pane;
    return {
      paneId: pane.id,
      session: x,
      orchestrator: isOrchestrator(x, settings.orchestrators),
      role: orchestratorRole(x, settings.orchestratorRoles),
    };
  };
  const groupActions = useCallback(
    (group: SessionGroup): AgentRowAction[] => [
      {
        id: 'toggle',
        label: collapsed.has(group.key) ? t.expand : t.collapse,
        onSelect: () => toggleGroup(group),
      },
      ...(group.appId
        ? [
            ...(openProject
              ? [
                  {
                    id: 'open-project',
                    label: t.openProject,
                    onSelect: () => openProject(group.appId!),
                  },
                ]
              : []),
            ...(openProjectSettings
              ? [
                  {
                    id: 'project-settings',
                    label: t.projectSettings,
                    onSelect: () => openProjectSettings(group.appId!),
                  },
                ]
              : []),
          ]
        : []),
      ...(group.cwd && settings.grouping === 'project'
        ? [
            {
              id: 'fixed-project',
              label: group.fixed ? t.removeFixedProject : t.keepFixedProject,
              // Several stored directories can mean this project (worktree, subfolder of an app)
              onSelect: () =>
                (group.fixed
                  ? rail.fixedProjects.filter(
                      (dir) =>
                        groupSessions([], 'project', { apps, fixedProjects: [dir] })[0]?.key ===
                        group.key
                    )
                  : [group.cwd!]
                ).forEach(rail.toggleFixedProject),
            },
          ]
        : []),
      ...(group.cwd
        ? [
            ...(openCode
              ? [{ id: 'view-code', label: t.viewCode, onSelect: () => openCode(group.cwd!) }]
              : []),
            ...(canShell
              ? [
                  {
                    id: 'open-terminal',
                    label: t.openTerminalHere,
                    onSelect: () => openShell(group.cwd!),
                  },
                ]
              : []),
          ]
        : []),
      ...(groupRepoSlug(group, contexts)
        ? [
            ...(openBoard
              ? [
                  {
                    id: 'view-board',
                    label: t.viewBoard,
                    onSelect: () => openBoard(groupRepoSlug(group, contexts)!),
                  },
                ]
              : []),
            ...scopedModes.map((m) => ({
              id: `mode:${m.id}`,
              label: t.viewMode(m.label),
              icon: m.icon,
              onSelect: () => openMode?.(m.id, groupRepoSlug(group, contexts)!),
            })),
          ]
        : []),
      ...(renderIssueCreate
        ? [
            {
              id: 'new-issue',
              label: groupRepoSlug(group, contexts) ? t.newIssue : t.newIssueNoRepo,
              disabled: !groupRepoSlug(group, contexts),
              onSelect: () => openIssueDialog(groupRepoSlug(group, contexts)),
            },
          ]
        : []),
      ...(group.cwd
        ? [
            {
              id: 'dispatch-here',
              label: t.dispatchHere,
              onSelect: () => pickDispatchCwd(group.cwd || null),
            },
            // A new agent attaches right away: a terminal this view starts
            ...(canSpawn
              ? [
                  {
                    id: 'new-agent',
                    label: t.newAgentHere,
                    onSelect: () => openComposer('agent', group.cwd || null),
                  },
                ]
              : []),
          ]
        : []),
      ...(manage
        ? [
            {
              id: 'delete-all',
              label: t.deleteAllInGroupAction,
              danger: true,
              onSelect: () => handleStopOrDelete({ type: 'group', group }),
            },
          ]
        : []),
    ],
    [
      collapsed,
      t,
      canSpawn,
      toggleGroup,
      settings.grouping,
      rail.fixedProjects,
      rail.toggleFixedProject,
      apps,
      handleStopOrDelete,
      openProject,
      openProjectSettings,
      openCode,
      openBoard,
      openMode,
      renderIssueCreate,
      manage,
      canShell,
      contexts,
      openIssueDialog,
      openComposer,
      openShell,
      scopedModes,
    ]
  );

  // ---------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------

  const disabled = settings.disabled;
  // The rail stays visible on other routes; its keyboard focus marks only count on /agents
  const railFocused = active && focusZone === 'rail';
  // ---------------------------------------------------------------------
  // Command palette entries
  // ---------------------------------------------------------------------

  const collapseAllGroups = useCallback(
    () => rail.collapseAll([FAVORITES_GROUP_KEY, ...groups.map((g) => g.key)]),
    [rail.collapseAll, groups]
  );
  const expandAllGroups = useCallback(() => rail.expandAll(), [rail.expandAll]);
  // Filter row toggles: their state follows what the rail shows
  const groupsCollapsed = useMemo(() => {
    const keys = items.flatMap((item) => (item.type === 'group' ? [item.group.key] : []));
    return keys.length > 0 && keys.every((key) => rail.collapsed.has(key));
  }, [items, rail.collapsed]);
  const cardsExpanded = useMemo(
    () => shownSessions.some((s) => rail.expandedSessions.has(s.id)),
    [shownSessions, rail.expandedSessions]
  );

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const newTask: PaletteCommand = {
      id: 'agents.new-task',
      title: t.newAgentTask,
      group: t.paletteGroups.agents,
      scope: 'command',
      keywords: 'dispatch compose prompt session create',
      shortcut: 'N',
      run: () => {
        onOpenView();
        openComposer('task');
      },
      runWithText: (text) => {
        onOpenView();
        setInput(text);
        openComposer('task');
      },
    };
    const mainAgent: PaletteCommand[] = peekAvailable
      ? [
          {
            id: 'agents.general-director',
            title: t.generalDirector,
            group: t.paletteGroups.agents,
            scope: 'command',
            keywords: 'orchestrator main chef hauptagent',
            run: () => setMainAgentOpen(true),
          },
        ]
      : [];
    // The rest acts on the visible view only; the task composer and the main agent work from every page
    if (!active) return [newTask, ...mainAgent];

    const cmd = (
      id: string,
      title: string,
      group: string,
      run: () => void,
      extra: Partial<PaletteCommand> = {}
    ): PaletteCommand => ({ id: `agents.${id}`, title, group, scope: 'command', run, ...extra });

    const list: PaletteCommand[] = [newTask, ...mainAgent];
    // A fixed project is one of the host's projects
    if (apps.length > 0)
      list.push(
        cmd(
          'fixed-project.add',
          t.addFixedProject,
          t.paletteGroups.rail,
          () => setPickFixedOpen(true),
          {
            keywords: 'projekt festlegen pflegen pin directory',
          }
        )
      );
    if (selectedSession) {
      for (const action of rowActions(selectedSession)) {
        if (action.disabled) continue;
        list.push(
          cmd(
            `selected.${action.id}`,
            `${action.label}: ${selectedSession.name}`,
            t.paletteGroups.selected,
            action.onSelect
          )
        );
      }
    }
    for (const mode of ['project', 'state', 'directory', 'none'] as const) {
      if (mode === settings.grouping) continue;
      list.push(
        cmd(`group.${mode}`, t.groupByCommand(mode), t.paletteGroups.rail, () =>
          updateSettings({ grouping: mode })
        )
      );
    }
    for (const option of SORT_OPTIONS) {
      list.push(
        cmd(
          `sort.${option.key}`,
          t.sortByCommand(t.sortOptions[option.key]),
          t.paletteGroups.rail,
          () => setSort({ key: option.key, dir: option.dir })
        )
      );
    }
    for (const filterOption of QUICK_FILTERS) {
      const on = quickFilters.has(filterOption.key);
      list.push(
        cmd(
          `filter.${filterOption.key}`,
          t.filterCommand(on, t.quickFilters[filterOption.key].label),
          t.paletteGroups.rail,
          () => toggleQuickFilter(filterOption.key),
          { keywords: t.quickFilters[filterOption.key].title }
        )
      );
    }
    // A quick filter keeps every group open, like the disabled header buttons
    if (!filterActive) {
      list.push(
        cmd('groups.collapse', t.collapseAllGroups, t.paletteGroups.rail, collapseAllGroups),
        cmd('groups.expand', t.expandAllGroups, t.paletteGroups.rail, expandAllGroups)
      );
    }
    if (filterActive || filter) {
      list.push(
        cmd('filter.clear', t.clearFilters, t.paletteGroups.rail, () => {
          setQuickFilters(new Set());
          setLinkFilter(new Set());
          setTextQuery('');
          setInput('');
        })
      );
    }
    const activeTab = workspace.tabs.find((t) => t.id === workspace.activeTabId);
    if (activeTab && activeTab.panes.length > 1) {
      for (const layout of ['columns', 'rows', 'grid'] as const) {
        if (layout === activeTab.layout) continue;
        list.push(
          cmd(`layout.${layout}`, t.splitLayout(layout), t.paletteGroups.workspace, () =>
            workspaceActions.setLayout(activeTab.id, layout)
          )
        );
      }
    }
    if (activeTab) {
      list.push(
        cmd('tab.close', t.closeTab, t.paletteGroups.workspace, () =>
          workspaceActions.closeTab(activeTab.id)
        )
      );
    }
    if (transport.contexts)
      list.push(
        cmd('panel.prs', t.showPullRequestsCommand, t.paletteGroups.panels, () => {
          setPrRepo(null);
          setPanel('prs');
        })
      );
    if (openPulls)
      list.push(
        cmd('panel.prs-full', t.openPullsFullCommand, t.paletteGroups.panels, () => openPulls())
      );
    if (transport.contexts)
      list.push(
        cmd('panel.servers', t.showServersCommand, t.paletteGroups.panels, () =>
          setPanel('servers')
        )
      );
    list.push(
      cmd('settings', t.settingsCommand, t.paletteGroups.agents, () => setShowSettings(true)),
      cmd('shortcuts', t.shortcutsCommand, t.paletteGroups.agents, () => setShowHelp(true), {
        shortcut: '?',
      }),
      cmd('refresh', t.refreshCommand, t.paletteGroups.agents, refresh),
      cmd(
        'interactive',
        showInteractive ? t.hideInteractive : t.showInteractive,
        t.paletteGroups.agents,
        toggleInteractive
      )
    );
    if (manage) list.push(cmd('copy-json', t.copyJsonCommand, t.paletteGroups.agents, copyJson));
    if (onExit) list.push(cmd('exit', t.leaveView, t.paletteGroups.agents, onExit));
    for (const session of sessions) {
      list.push({
        id: `agent.${session.id}`,
        title: session.name,
        group: session.cwd.split('/').pop() || 'Agent',
        scope: 'agent',
        keywords: session.state ?? undefined,
        run: () =>
          session.kind === 'background' ? attach(session.id) : setSelectedKey(session.id),
      });
    }
    return list;
  }, [
    openComposer,
    t,
    active,
    apps.length,
    peekAvailable,
    transport.contexts,
    manage,
    onOpenView,
    onExit,
    selectedSession,
    rowActions,
    settings.grouping,
    updateSettings,
    setSort,
    quickFilters,
    filterActive,
    filter,
    toggleQuickFilter,
    collapseAllGroups,
    expandAllGroups,
    workspace.tabs,
    workspace.activeTabId,
    workspaceActions,
    refresh,
    copyJson,
    sessions,
    attach,
    openPulls,
    showInteractive,
    toggleInteractive,
  ]);
  (host.useRegisterCommands ?? registerNothing)('agents', paletteCommands);

  // New kinds the host cannot create: issues (no issue dialog), orchestrators, chats (no UI view),
  // agents and chats without a terminal this view starts
  const hiddenKinds = useMemo<NewMenuKind[]>(
    () => [
      ...(renderIssueCreate ? [] : (['issue'] as const)),
      ...(orchestrator ? [] : (['orchestrator'] as const)),
      ...(canSpawn ? [] : (['agent'] as const)),
      ...(transport.chat && canSpawn ? [] : (['chat'] as const)),
    ],
    [renderIssueCreate, orchestrator, transport.chat, canSpawn]
  );

  const defaultModel = settings.dispatch.model || userSettings?.model || 'default';
  // Model of the open agent; the dispatch default only stands in when it is unknown
  const activeModel = formatModelName(activeSessionId ? contexts[activeSessionId]?.model : null);
  const modelLabel =
    activeModel ??
    (defaultModel === 'default' ? t.modelDefault : t.modelDefaultNamed(defaultModel));
  const modelTitle = activeModel ? t.modelOfOpenAgent : t.dispatchModelTitle;

  // Other routes keep their main area when the agent view cannot show its rail
  if ((disabled || cliInstalled === false) && !active) {
    return <div className={`h-full relative agents-ui ${className}`}>{children}</div>;
  }

  if (disabled) {
    return (
      <div
        className={`h-full flex flex-col items-center justify-center gap-4 text-gray-400 agents-ui ${className}`}
      >
        <Power size={32} className="text-gray-500" />
        <div>{t.viewTurnedOff}</div>
        <button
          onClick={() => updateSettings({ disabled: false })}
          className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-sm"
        >
          {t.turnOnAgain}
        </button>
      </div>
    );
  }

  if (cliInstalled === false) {
    return (
      <div
        className={`h-full flex flex-col items-center justify-center gap-3 text-gray-400 p-8 text-center agents-ui ${className}`}
      >
        <AlertTriangle size={32} className="text-yellow-500" />
        <div className="text-gray-200 font-medium">{t.cliNotFound}</div>
        <div className="text-sm">
          {t.cliInstall[0]}
          <code className="text-blue-300">claude</code>
          {t.cliInstall[1]}
        </div>
        <pre className="text-xs bg-gray-950 border border-gray-800 rounded p-3">
          npm install -g @anthropic-ai/claude-code
        </pre>
        <button
          onClick={refresh}
          className="px-3 py-1.5 rounded bg-gray-800 hover:bg-gray-700 hover:text-white text-sm text-gray-200"
        >
          {t.checkAgain}
        </button>
      </div>
    );
  }

  return (
    <div
      ref={viewRef}
      className={`h-full flex min-h-0 bg-gray-900 text-gray-100 agents-ui ${className}`}
      data-agents-view
    >
      {/* Activity bar, like VS Code: modes on top, settings at the bottom */}
      {host.renderActivityBar && (
        <nav
          aria-label={t.activityBar}
          className={`${active ? 'flex' : 'hidden md:flex'} w-12 shrink-0 flex-col py-1 border-r border-gray-800 bg-gray-950`}
        >
          {host.renderActivityBar({ onToggleRail: toggleRail })}
          {nav && (
            <button
              onClick={nav.onOpenSettings}
              className="mt-auto flex items-center justify-center h-11 text-gray-500 hover:text-gray-200 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cursor"
              title={t.settings}
              aria-label={t.settings}
            >
              <Settings size={20} strokeWidth={1.75} aria-hidden />
            </button>
          )}
        </nav>
      )}
      <div ref={setMain} className="flex-1 min-w-0 flex flex-col min-h-0">
        {/* Header; small screens show it on /agents only, other routes have the app header */}
        <div
          className={`relative ${active ? 'flex' : 'hidden md:flex'} flex-nowrap items-center gap-x-3 px-4 h-10 border-b border-gray-800 shrink-0`}
        >
          {/* Without an activity bar the agent list needs its own switch (from md up; below
            md the list and the workspace take turns) */}
          {!appShell && (
            <button
              type="button"
              onClick={toggleRail}
              aria-pressed={!railCollapsed}
              className="hidden md:inline-flex p-1 -m-1 rounded text-gray-400 hover:text-white hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor"
              title={`${railCollapsed ? t.showAgentList : t.hideAgentList} (${isMac ? '⌘B' : 'Ctrl+B'})`}
              aria-label={t.agentListToggle}
            >
              {railCollapsed ? (
                <PanelLeftOpen size={18} aria-hidden />
              ) : (
                <PanelLeftClose size={18} aria-hidden />
              )}
            </button>
          )}
          <NewTaskButton
            onNew={(kind, role) =>
              kind === 'issue'
                ? openIssueDialog(selectedRepo)
                : kind === 'orchestrator'
                  ? void newOrchestrator(role)
                  : openComposer(kind)
            }
            roles={orchestratorRoles}
            onOpenMenu={loadOrchestratorRoles}
            hidden={hiddenKinds}
          />
          {host.headerSlot && (
            <div className="shrink-0 flex items-center whitespace-nowrap">{host.headerSlot}</div>
          )}
          <div className="flex-1 min-w-0 flex items-center">
            <AgentSummaryBar
              counts={{
                ...counts,
                completed: chipCounts.completed,
                cacheExpiring: chipCounts['cache-expiring'],
              }}
              openPrs={totals.openPrs}
              runningServers={totals.runningServers}
              daemon={daemon}
              justCompleted={
                lastCompleted && Date.now() - lastCompleted.at < 5000 ? lastCompleted.count : 0
              }
              active={quickFilters}
              onToggle={toggleQuickFilter}
              panel={panel}
              onOpenPrs={
                transport.contexts
                  ? () => {
                      setPrRepo(null);
                      setPanel((p) => (p === 'prs' ? null : 'prs'));
                    }
                  : undefined
              }
              onOpenServers={
                transport.contexts
                  ? () => setPanel((p) => (p === 'servers' ? null : 'servers'))
                  : undefined
              }
            />
          </div>
          {panel === 'prs' && (
            <PullRequestsPanel
              rows={pullRows}
              sessions={sessions}
              contexts={contexts}
              repoFilter={prRepo}
              onClearRepo={() => setPrRepo(null)}
              onSelectAgent={attach}
              onOpenCode={openPrCode}
              onMaximize={openPulls && (() => openPulls(prRepo))}
              onClose={() => setPanel(null)}
            />
          )}
          {panel === 'servers' && (
            <PartBoundary name={t.partServers}>
              <ServersPanel
                rows={serverRows}
                onSelectAgent={attach}
                onClose={() => setPanel(null)}
              />
            </PartBoundary>
          )}
          {/* The focus zone shows as the ring around rail or pane; its words only where room is plenty,
              below that screen readers still hear them */}
          <div
            className={`${active ? 'sr-only 2xl:not-sr-only 2xl:flex' : 'hidden'} shrink-0 items-center gap-1.5 text-[11px] text-gray-300`}
            role="status"
            title={t.focusSwitchTitle}
          >
            <span
              className={`px-1.5 py-0.5 rounded font-medium whitespace-nowrap ${
                focusZone === 'terminal' ? 'bg-blue-300 text-gray-950' : 'bg-gray-700 text-gray-100'
              }`}
            >
              {t.focusZones[focusZone === 'terminal' || focusZone === 'rail' ? focusZone : 'page']}
            </span>
            <kbd className="kbd">{FOCUS_CHORD_LABEL}</kbd>
            <span className="text-gray-400">{t.switches}</span>
          </div>
          <div className="hidden 2xl:flex shrink-0 items-center gap-3 text-[11px] text-gray-500 font-mono">
            <span title={modelTitle}>
              {t.modelPrefix} {modelLabel}
              <span className="sr-only"> ({modelTitle})</span>
            </span>
            {settings.dispatch.effort && (
              <span title={t.effortTitle}>
                {t.effortPrefix} {settings.dispatch.effort}
              </span>
            )}
            {settings.dispatch.permissionMode && <span>{settings.dispatch.permissionMode}</span>}
            {settings.scopeCwd && <span title={t.scopeTitle}>cwd {settings.scopeCwd}</span>}
          </div>
          {/* warnings stay in sight at every width */}
          {settings.dispatch.skipPermissions && (
            <span className="shrink-0 text-[11px] font-mono text-orange-400">
              {t.bypassPermissions}
            </span>
          )}
          {!connected && (
            <span className="shrink-0 text-[11px] text-yellow-500">{t.reconnecting}</span>
          )}
          {loading && (
            <RefreshCw
              size={13}
              aria-hidden
              className="shrink-0 animate-spin motion-reduce:animate-none text-gray-500"
            />
          )}
          {/* Rare actions and the dispatch defaults (below 2xl) live in one menu */}
          <PaneMenu
            label={t.moreActions}
            buttonClassName="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cursor"
            iconSize={15}
            items={[
              {
                label: [
                  `${t.modelPrefix} ${modelLabel}`,
                  settings.dispatch.effort && `${t.effortPrefix} ${settings.dispatch.effort}`,
                  settings.dispatch.permissionMode,
                  settings.scopeCwd && `cwd ${settings.scopeCwd}`,
                ]
                  .filter(Boolean)
                  .join(' · '),
                title: modelTitle,
                icon: <Cpu size={12} />,
                run: () => setShowSettings(true),
              },
              {
                label: t.settingsTitle,
                icon: <Settings2 size={12} />,
                run: () => setShowSettings(true),
              },
              {
                label: t.shortcutsTitle,
                icon: <HelpCircle size={12} />,
                run: () => setShowHelp(true),
              },
              { label: t.refresh, icon: <RefreshCw size={12} />, run: refresh },
              ...(manage
                ? [{ label: t.copyJsonTitle, icon: <Braces size={12} />, run: copyJson }]
                : []),
            ]}
          />
        </div>

        {/* Before any list arrived the rail shows the error in place of the list */}
        {error && received && (
          <div className="px-4 py-1.5 text-xs text-red-300 bg-red-900/20 border-b border-red-900/40 flex items-center gap-2">
            <AlertTriangle size={12} /> {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 flex min-h-0">
          {outletShown && (
            <div
              ref={setOutlet}
              data-rail-outlet
              data-collapsed={railCollapsed || undefined}
              className={`hidden ${railCollapsed ? '' : 'md:flex'} ${railWidth} shrink-0 flex-col min-h-0 border-r border-gray-800 bg-gray-950/40`}
            />
          )}
          {/* Session list + dispatch input; hidden, not unmounted, while a route uses the outlet */}
          <div
            ref={railRef}
            tabIndex={-1}
            data-focus-zone="rail"
            data-rail-focused={railFocused}
            // On small screens the rail is the agents page; other routes show their main area instead
            data-collapsed={railCollapsed || undefined}
            className={`${outletShown ? 'hidden' : active && !narrowWorkspace ? `flex ${railCollapsed ? 'md:hidden' : ''}` : `hidden ${railCollapsed ? '' : 'md:flex'}`} w-full ${railWidth} shrink-0 flex-col min-h-0 border-r border-gray-800 bg-gray-950/40 outline-none relative`}
          >
            {/* Overlay, not a ring: the cards inside would paint over an inset shadow */}
            {railFocused && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 border-2 border-blue-300/80"
              />
            )}
            <AgentFilterBar
              leading={
                <GroupingPicker
                  grouping={settings.grouping}
                  onGrouping={(grouping) => updateSettings({ grouping })}
                />
              }
              trailing={
                <FoldButtons
                  groupsCollapsed={groupsCollapsed}
                  onGroups={(collapse) => (collapse ? collapseAllGroups() : expandAllGroups())}
                  groupsDisabled={filterActive}
                  cardsExpanded={cardsExpanded}
                  onCards={(expand) =>
                    rail.setSessionsExpanded(
                      shownSessions.map((s) => s.id),
                      expand
                    )
                  }
                  cardsDisabled={shownSessions.length === 0}
                />
              }
              sort={sort}
              onSort={setSort}
              active={quickFilters}
              onToggle={toggleQuickFilter}
              chipCounts={chipCounts}
              shown={shownSessions.length}
              total={sessions.length}
              filtered={filterActive || !!filter}
              onClear={() => {
                setQuickFilters(new Set());
                setLinkFilter(new Set());
                setTextQuery('');
                if (filter) setInput('');
              }}
              linkEntries={linkEntries}
              linkSelected={linkFilter}
              onToggleLink={toggleLinkFilter}
              query={textQuery}
              onQuery={setTextQuery}
            />
            {error && !received ? (
              <ListError message={error} status={errorStatus} onRetry={refresh} />
            ) : loading && sessions.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-sm text-gray-500">
                <RefreshCw size={14} className="animate-spin mr-2" /> {t.loadingSessions}
              </div>
            ) : (
              <PartBoundary name={t.partList}>
                <AgentList
                  railFocused={railFocused}
                  items={items}
                  selectedIndex={selectedIndex}
                  onSelectIndex={(index) => setSelectedKey(itemKey(items[index]))}
                  onActivate={activateItem}
                  onTogglePeek={peekAvailable ? togglePeek : undefined}
                  peekId={peekId}
                  openIds={railOpenIds}
                  onFocusOpen={focusOpen}
                  now={now}
                  grouping={settings.grouping}
                  cardDensity={settings.cardDensity}
                  cardFields={settings.cardFields}
                  lookup={lookup}
                  contexts={contexts}
                  servers={servers}
                  filtered={filterActive || !!filter}
                  onOpenPr={setPrModal}
                  rowActions={rowActions}
                  groupActions={groupActions}
                  highlightedId={highlightedId}
                  collapsedKeys={collapsed}
                  activeSessionId={activeSessionId}
                  onRevealActive={(id) => {
                    rail.revealSession(groups, id);
                    if (isFoldedAway(groups, id)) setExpandedCompleted(true);
                  }}
                  onToggleGroup={toggleCollapsed}
                  favoriteGroupKeys={rail.favoriteGroups}
                  favoriteSessionIds={rail.favoriteSessions}
                  expandedSessionIds={rail.expandedSessions}
                  onToggleExpanded={rail.toggleExpandedSession}
                  onToggleFavoriteGroup={rail.toggleFavoriteGroup}
                  onToggleFavoriteSession={rail.toggleFavoriteSession}
                  onMoveGroup={rail.moveGroup}
                  onMoveSession={sort.key === 'manual' ? rail.moveSession : undefined}
                  appsById={appsById}
                  nav={nav}
                  issuesByAgent={issuesByAgent}
                  onOpenIssue={renderIssueModal ? setIssueModalKey : undefined}
                  orchestratorIds={settings.orchestrators}
                  orchestratorRoles={settings.orchestratorRoles}
                  top={
                    settings.grouping === 'state' && nav ? (
                      <ProjectsSection apps={apps} nav={nav} filtered={filterActive || !!filter} />
                    ) : undefined
                  }
                />
              </PartBoundary>
            )}
            {filter && (
              <div className="px-3 py-1 text-[11px] text-blue-300 bg-blue-900/20 border-t border-blue-900/40 flex items-center gap-2">
                {t.filterActive(visibleSessions.length, sessions.length)}
                <button
                  onClick={() => setInput('')}
                  className="ml-auto hover:text-white"
                  aria-label={t.clearFilter}
                >
                  <X size={11} />
                </button>
              </div>
            )}
            <RailSwitch
              id="interactive-sessions-label"
              label={t.interactiveSessions}
              hint={
                interactiveCount > 0
                  ? t.interactiveCount(interactiveCount, showInteractive)
                  : t.interactiveNotRunning
              }
              checked={showInteractive}
              onToggle={toggleInteractive}
            />
            {cloud && canSpawn && <CloudSessionBar onOpen={openCloud} />}
            {/* Feedback for actions started outside the composer (the composer shows its own) */}
            <div role="status" aria-live="polite">
              {!composerOpen && (hint || dispatching) && (
                <p
                  className={`px-3 py-2 text-xs border-t border-gray-700 ${
                    hint?.tone === 'error'
                      ? 'text-red-300'
                      : hint?.tone === 'success'
                        ? 'text-emerald-300'
                        : 'text-gray-200'
                  }`}
                >
                  {hint?.text || t.dispatching}
                </p>
              )}
            </div>
          </div>

          {/* Main area of the other routes; the workspace below stays mounted so terminals survive */}
          <div className={active ? 'hidden' : 'flex-1 min-w-0 min-h-0 relative'}>
            <PullRequestsDataContext.Provider value={pullsData}>
              <RailOutletContext.Provider value={outletShown ? outlet : null}>
                <PartBoundary name={t.partView}>{children}</PartBoundary>
              </RailOutletContext.Provider>
            </PullRequestsDataContext.Provider>
          </div>

          {/* Workspace */}
          <div
            className={`flex-1 min-w-0 min-h-0 ${active ? (narrowWorkspace ? 'flex flex-col' : 'hidden md:flex') : 'hidden'} md:flex-row overflow-hidden`}
          >
            <button
              type="button"
              onClick={() => setNarrowWorkspace(false)}
              className="md:hidden flex items-center gap-1.5 px-3 py-2 text-sm text-blue-300 border-b border-gray-800 shrink-0"
            >
              <ArrowLeft size={16} aria-hidden /> Agents
            </button>
            <div className="flex-1 min-w-0 min-h-0">
              {/* view panes (Pull Requests) read the PR data like the route does */}
              <PullRequestsDataContext.Provider value={pullsData}>
                <PartBoundary name={t.partWorkspace}>
                  <AgentWorkspace
                    rowActions={rowActions}
                    sessions={allPanes}
                    workspace={workspace}
                    stripOutlet={tabsOutlet}
                    // a tab picked in the title bar from another route brings the agents back
                    onActivateTab={(id) => {
                      workspaceActions.activateTab(id);
                      if (!active) onOpenView?.();
                    }}
                    onFocusPane={workspaceActions.focusPane}
                    onClosePane={closePane}
                    onCloseTab={workspaceActions.closeTab}
                    contexts={contexts}
                    handoffResetTokens={settings.handoffResetTokens}
                    chatSubmitKey={settings.chatSubmitKey}
                    chatShowSteps={settings.chatShowSteps}
                    threadTabs={settings.threadTabs}
                    planInChat={settings.planInChat}
                    backgroundInChat={settings.backgroundInChat}
                    onToggleChatSteps={() =>
                      updateSettings({ chatShowSteps: !settings.chatShowSteps })
                    }
                    views={paneViews}
                    onSetView={setPaneView}
                    onMoveTab={workspaceActions.moveTab}
                    onSplit={workspaceActions.split}
                    onDetach={workspaceActions.detach}
                    onOpenLink={workspaceActions.openBrowser}
                    onPickSplit={pickSplit}
                    pickerSessions={pickerSessions}
                    canSpawn={canSpawn}
                    onNewBrowserTab={() => {
                      workspaceActions.openBrowserTab();
                      if (!active) onOpenView();
                    }}
                    locations={browserLocations}
                    onBrowserLocation={workspaceActions.setLocation}
                    onSetLayout={workspaceActions.setLayout}
                    onPeek={!peekAvailable ? undefined : (sid) => setPeekId(sid)}
                    focusZone={focusZone}
                    renderPaneMeta={(pane) => {
                      // A harness pane started here is represented by the server row that
                      // claimed it (#195); a chat by itself (its context comes from the server)
                      const x = sessions.find((s) => s.paneId === pane.id) ?? pane;
                      return (
                        <SessionLinks
                          session={withBranchPullRequests(x, contexts[x.id])}
                          ctx={contexts[x.id]}
                          servers={(servers.get(x.id) || []).filter((srv) => srv.running)}
                          issueKeys={issuesByAgent?.get(x.id) || []}
                          onOpenIssue={renderIssueModal ? setIssueModalKey : undefined}
                          onOpenPr={setPrModal}
                        />
                      );
                    }}
                    renderPaneActions={
                      host.renderPaneActions &&
                      ((pane, compact) => host.renderPaneActions?.({ ...paneInfo(pane), compact }))
                    }
                    reveal={reveal}
                    closePaneView={
                      host.closePaneView && ((pane) => host.closePaneView?.(paneInfo(pane)))
                    }
                    renderPaneView={
                      host.renderPaneView &&
                      ((pane, status) => host.renderPaneView?.({ ...paneInfo(pane), ...status }))
                    }
                  />
                </PartBoundary>
              </PullRequestsDataContext.Provider>
            </div>
            {peekSession && (
              <div className="w-[400px] xl:w-[460px] shrink-0 min-h-0">
                <PartBoundary name={t.partPeek}>
                  <PeekPanel
                    session={peekSession}
                    onClose={() => setPeekId(null)}
                    onAttach={() => openSession(peekSession)}
                    onReply={(text) => handleReply(peekSession, text)}
                  />
                </PartBoundary>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Peek on small screens */}
      {peekSession && (
        <div className="md:hidden fixed inset-0 z-40 bg-gray-950">
          <PartBoundary name={t.partPeek}>
            <PeekPanel
              session={peekSession}
              onClose={() => setPeekId(null)}
              onAttach={() => openSession(peekSession)}
              onReply={(text) => handleReply(peekSession, text)}
            />
          </PartBoundary>
        </div>
      )}

      {mainAgentOpen && (
        <GeneralDirectorDialog
          sessions={sessions}
          target={settings.generalDirector}
          onClose={() => setMainAgentOpen(false)}
          onReply={handleReply}
        />
      )}

      {/* Modals */}
      <ShortcutsHelp open={showHelp} onClose={() => setShowHelp(false)} />
      {issueModalKey &&
        renderIssueModal?.({
          issueKey: issueModalKey,
          sessions,
          onClose: () => setIssueModalKey(null),
        })}
      {prModal && (
        <PullRequestModal
          links={prModal}
          rows={pullRows}
          contexts={contexts}
          onSelectAgent={attach}
          onOpenCode={openPrCode}
          onOpenOverview={
            transport.contexts
              ? () => {
                  setPrRepo(null);
                  setPanel('prs');
                }
              : undefined
          }
          onClose={() => setPrModal(null)}
        />
      )}
      {issueDialog &&
        renderIssueCreate?.({
          repo: issueDialog.repo,
          repos: issueRepos,
          draft: issueDialog.draft,
          onKindChange: (kind, draft) => {
            setIssueDialog(null);
            setInput(issueDraftToTask(draft));
            setComposerImages(draft.images);
            openComposer(kind);
          },
          onClose: () => setIssueDialog(null),
        })}
      <AgentSettingsPanel
        open={showSettings}
        onClose={() => setShowSettings(false)}
        settings={settings}
        onUpdate={updateSettings}
        userSettings={userSettings}
        daemon={daemon}
        repos={directoryChoices as AgentRepo[]}
        capabilities={capabilities}
        onRefresh={refresh}
      />
      <TaskComposerModal
        open={composerOpen}
        onClose={() => {
          splitTargetRef.current = null;
          composerLeftover.current = input;
          clearErrorHint();
          setComposerOpen(false);
        }}
        value={input}
        onChange={(text) => {
          clearErrorHint();
          setInput(text);
        }}
        onSubmit={handleSubmit}
        onOpenEditor={() => setEditorOpen(true)}
        onPickDirectory={() => setPickDirOpen(true)}
        targetCwd={composerCwd}
        variant={composerMode}
        onKindChange={(kind) => {
          // Switching tabs keeps directory, harness and model as they are
          if (kind !== 'issue') return setComposerMode(kind);
          // The text moves into the issue dialog, so it is not left behind in the composer
          setComposerOpen(false);
          setIssueDialog({
            repo: selectedRepo,
            draft: { ...taskToIssueDraft(input), images: composerImages },
          });
          setInput('');
          setComposerImages([]);
        }}
        hiddenKinds={hiddenKinds}
        canAttach={canSpawn}
        // Other harnesses only run in a terminal this view starts: no picker without one
        harness={canSpawn ? composerHarness : undefined}
        onHarnessChange={(harness) => {
          setComposerHarness(harness);
          // model names differ per CLI: a new harness starts from its default
          setComposerModel('');
          setComposerEffort('');
        }}
        harnessInstalled={harnessInstalled}
        model={composerModel}
        onModelChange={setComposerModel}
        effort={composerEffort}
        onEffortChange={setComposerEffort}
        orchestrator={composerOrchestrator}
        onOrchestratorChange={setComposerOrchestrator}
        defaultModel={composerHarness === 'claude' ? settings.dispatch.model || null : null}
        images={composerImages}
        onImagesChange={setComposerImages}
        hint={
          hint?.text ||
          (dispatching
            ? t.dispatching
            : dispatchStorageFailed
              ? labels.terminal.draftStorageFailed
              : dispatchHistoryEvicted
                ? labels.terminal.promptHistoryEvicted
                : null)
        }
        hintTone={hint?.tone ?? (dispatchStorageFailed ? 'error' : undefined)}
        disabled={dispatching}
        subagents={subagents}
        repos={repos}
        commands={
          composerHarness === 'omp' ? ompCommands : composerHarness === 'claude' ? commands : []
        }
        inputRef={inputRef}
      />
      {pendingCopy && (
        <CopyWarningDialog
          holder={pendingCopy.holder}
          handover={pendingCopy.handover}
          onClose={() => setPendingCopy(null)}
          onConfirm={() => {
            setPendingCopy(null);
            pendingCopy.run();
          }}
        />
      )}
      {confirmingStop && (
        <ConfirmDialog
          title={t.stopAgentTitle}
          body={t.stopAgentBody(confirmingStop.session.name)}
          confirm={t.stop}
          onCancel={() => setConfirmingStop(null)}
          onConfirm={() => {
            setConfirmingStop(null);
            confirmingStop.run();
          }}
        />
      )}
      <ResumePicker
        open={resumePicker.open}
        initialQuery={resumePicker.query}
        cwd={targetCwd}
        onClose={() => setResumePicker({ open: false, query: '' })}
        onResume={(past: AgentPastSession) => {
          setResumePicker({ open: false, query: '' });
          guardCopy(transcriptHolder(sessions, past.sessionId), () => {
            if (resumePicker.chat)
              void doDispatch(
                { resume: past.sessionId, cwd: past.cwd || composerCwd },
                true,
                'chat'
              );
            else doDispatch({ resume: past.sessionId, cwd: past.cwd || targetCwd });
          });
        }}
      />
      {renaming && (
        <RenameDialog
          name={renaming.name}
          onCancel={() => setRenaming(null)}
          onRename={(name) => void handleRename(renaming, name)}
        />
      )}
      {editorOpen && (
        <PromptEditor
          value={input}
          onCancel={() => setEditorOpen(false)}
          onSave={(text) => {
            setInput(text);
            setEditorOpen(false);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
        />
      )}
      {pickFixedOpen && (
        <DirectoryPicker
          // A fixed project is a project: no free paths, no plain directories
          choices={apps.map((a) => ({ name: a.name, path: a.path, source: 'project' }))}
          current={null}
          home={homeDir}
          label={t.fixedProjectPicker}
          allowPath={false}
          onCancel={() => setPickFixedOpen(false)}
          onPick={(path) => {
            if (!rail.fixedProjects.includes(path)) rail.toggleFixedProject(path);
            if (settings.grouping !== 'project') updateSettings({ grouping: 'project' });
            setPickFixedOpen(false);
          }}
        />
      )}
      {pickDirOpen && (
        <DirectoryPicker
          choices={
            composerMode === 'agent' && homeDir && homeAllowed
              ? [{ name: t.homeChoice, path: homeDir, source: 'home' }, ...directoryChoices]
              : composerMode === 'chat' && chatsDir
                ? [{ name: t.chatsChoice, path: chatsDir, source: 'chats' }, ...directoryChoices]
                : directoryChoices
          }
          current={composerCwd}
          home={homeDir}
          onCancel={() => setPickDirOpen(false)}
          onPick={(path) => {
            setPickedCwd(path);
            if (composerMode === 'task') pickDispatchCwd(path);
            setPickDirOpen(false);
            inputRef.current?.focus();
          }}
        />
      )}
    </div>
  );
};

/** The list failed before any arrived: why, the transport's message, and a retry */
const ListError: React.FC<{ message: string; status: number | null; onRetry: () => void }> = ({
  message,
  status,
  onRetry,
}) => {
  const t = useLabels().shell;
  return (
    <div role="alert" className="flex gap-2 p-4 text-xs">
      <AlertTriangle size={14} className="text-red-400 shrink-0 mt-px" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="text-gray-100">
          {status === 401 || status === 403
            ? t.listNoAccess
            : status !== null && status >= 500
              ? t.listUnavailable
              : t.listFailed}
        </div>
        {message && <div className="text-gray-500 font-mono break-words mt-0.5">{message}</div>}
        <button
          onClick={onRetry}
          className="mt-2 flex items-center gap-1 px-2 py-1 rounded border border-gray-700 text-gray-200 hover:bg-gray-800"
        >
          <RefreshCw size={11} aria-hidden /> {t.tryAgain}
        </button>
      </div>
    </div>
  );
};

/** Ctrl+G: larger prompt editor (browser stand-in for $VISUAL / $EDITOR) */
const PromptEditor: React.FC<{
  value: string;
  onCancel: () => void;
  onSave: (text: string) => void;
}> = ({ value, onCancel, onSave }) => {
  const t = useLabels().shell;
  const [text, setText] = useState(value);
  return (
    <div
      className="fixed inset-0 z-[95] bg-black/60 flex items-center justify-center p-4"
      // a click beside the editor takes the text along: only Cancel and Escape drop it
      onClick={() => onSave(text)}
      role="dialog"
      aria-modal="true"
      aria-label={t.editPromptTitle}
    >
      <div
        className="w-full max-w-3xl bg-gray-900 border border-gray-700 rounded-xl shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-2 border-b border-gray-800 text-sm font-medium">
          {t.editPromptTitle}
        </div>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onCancel();
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSave(text);
          }}
          className="flex-1 min-h-[40vh] bg-gray-950 text-sm text-gray-100 font-mono p-4 outline-none resize-y"
          spellCheck={false}
        />
        <div className="flex items-center justify-end gap-2 px-4 py-2 border-t border-gray-800 text-sm">
          <span className="text-xs text-gray-500 mr-auto">{t.editPromptKeys}</span>
          <button
            onClick={onCancel}
            className="px-3 py-1.5 rounded text-gray-300 hover:bg-gray-800"
          >
            {t.cancel}
          </button>
          <button
            onClick={() => onSave(text)}
            className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white"
          >
            {t.usePrompt}
          </button>
        </div>
      </div>
    </div>
  );
};
