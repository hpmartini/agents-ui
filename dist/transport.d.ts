/**
 * The contract between the agents view and whatever runs the agents. The view only ever talks to
 * an `AgentsTransport`. `agents`, `settings` and `pty` are required; every other group is a
 * capability: without it, the view hides what depends on it (no placeholders).
 *
 * Method names and signatures are those of Orkumo's `services/agentsApi.ts`, so Orkumo's
 * transport is those functions, grouped. Errors are thrown as `Error`, with the HTTP status as
 * `status` where there is one (`TransportError`).
 */
import type { ChatThread, ChatThreadOverrides } from './utils/chatThreads';
import type { AgentContext, AgentDispatchRequest, AgentDispatchResult, AgentHarness, AgentLogs, AgentNotification, AgentOrphanServer, AgentPastSession, AgentRemoveResult, AgentRepo, AgentServerStats, AgentSession, AgentSlashCommand, AgentSubagent, AgentViewSettings, AgentsResponse, AgentCacheInfo } from './types';
import type { HarnessModel } from './utils/modelMatrix';
import type { StoredAttachment } from './utils/composer';
import type { UsageLimits } from './components/UsageView/types';
export interface TransportError extends Error {
    status?: number;
}
/** A session the server started in an agent pane (quick window, orchestrator) */
export interface QuickAgent {
    paneId: string;
    harness: AgentHarness;
    sessionId: string;
    cwd: string;
}
export interface AgentsHandlers {
    onSessions: (sessions: AgentSession[]) => void;
    onNotify?: (notification: AgentNotification) => void;
    /**
     * The list could not be loaded or the stream failed; `status`: the HTTP status where there is
     * one. Before any list arrived the view shows it in place of the list: 401/403 no access, 5xx
     * service down, else load failed (with a retry).
     */
    onError?: (message: string, status?: number) => void;
    onConnectionChange?: (connected: boolean) => void;
    /**
     * The server changed the view settings on its own (it moved an orchestrator mark or role along
     * with its pane to a new session id): refetch them, a copy kept open is stale
     */
    onSettingsChanged?: () => void;
}
/** Terminal of a session the server runs: `claude attach <id>` */
export interface PtyAttachRequest {
    id: string;
    cwd: string;
    cols: number;
    rows: number;
    /**
     * The pane comes back on its own after a lost connection: an agent stopped meanwhile must not
     * start again, answer `{type:'exit',exitCode:null,stopped:true}` then
     */
    reconnect?: boolean;
}
/**
 * A terminal the server starts from scratch for a client-side session: an interactive harness,
 * `--session-id`, `--resume`, `--continue`, `--cloud` (the session's `ptyArgs`)
 */
export interface PtySpawnRequest {
    /** Id of the client-side session (names the PTY session; the instance it runs on, #220) */
    id: string;
    cwd: string;
    cols: number;
    rows: number;
    command: AgentHarness;
    args: string[];
    /** As in `PtyAttachRequest` */
    reconnect?: boolean;
}
/** A plain shell in `cwd` (the server's default shell) */
export interface PtyShellRequest {
    cwd: string;
    cols: number;
    rows: number;
    /** The shell pane's id, never reused: a host that keeps shells running reattaches by it */
    id?: string;
}
/**
 * The PTY socket speaks Orkumo's protocol: client → `{type:'input',data}`,
 * `{type:'resize',cols,rows}`; server → `{type:'output',data}`,
 * `{type:'connected',pid,cwd,shell?,reattached?}`, `{type:'exit',exitCode,stopped?}` (`stopped`: ended on purpose, not reattached), `{type:'error',message}`.
 * A host without WebSockets returns an object with the same surface.
 */
export type PtySocket = WebSocket;
export interface ChatSummary {
    id: string;
    harness: AgentHarness;
    cwd: string;
    name: string;
    sessionId: string | null;
    model: string | null;
    running: boolean;
    startedAt: number;
}
export interface ChatStatus {
    git: {
        branch: string | null;
        untracked: number;
        changed: number;
        ahead: number;
        behind: number;
    } | null;
    /** Claude Code only: prompt cache (expiry badge) */
    cache: AgentCacheInfo | null;
    /** Tokens in the context window, for every harness that reports them */
    context: {
        tokens: number;
        window: number;
    } | null;
    limits: UsageLimits | null;
}
export interface ChatHandlers {
    onOpen: () => void;
    onEvent: (event: unknown) => void;
    onGone: () => void;
    /**
     * The stream dropped (e.g. the server restarts): until the next `onOpen` the view may be gone,
     * so nothing polls its id. Optional: a host without it never pauses
     */
    onClose?: () => void;
}
/** A page of older transcript events; `before` is the cursor of the next older page */
export interface ChatHistoryPage {
    events: unknown[];
    before: number;
    more: boolean;
    /** ms of the newest prompt before this page (older hosts: absent) */
    olderTs?: number;
}
/** A file the chat's agent created or edited, or one of omp's session documents (`local://`) */
export interface ChatArtifact {
    path: string;
    name: string;
    kind: 'file' | 'document';
    action: 'created' | 'edited';
    size: number | null;
    mtime: number | null;
    exists: boolean;
}
/** A page on claude.ai the chat's agent published (newest version), only read, or linked to */
export interface ClaudeArtifact {
    url: string;
    source: 'published' | 'read' | 'linked';
    title: string | null;
    label: string | null;
    description: string | null;
    version: number | null;
    updatedAt: number | null;
    /** local HTML source of a published page */
    file: string | null;
    /** Slides, Dashboard, Design, Document or Page */
    type: string;
}
export interface ChatArtifacts {
    files: ChatArtifact[];
    pages: ClaudeArtifact[];
}
/**
 * One `/btw` answer of a session. Claude Code shows it only as an overlay on the pane's screen
 * (not in the transcript), so the UI reads it from there: `answer` is what was on screen,
 * pages the user scrolled through included; `more` when part of it was never shown.
 */
export interface BtwEntry {
    id: string;
    question: string;
    answer: string;
    more: boolean;
    /** first seen, ms */
    at: number;
    /** Asked, but its answer was never captured */
    missing?: true;
}
export interface OrchestratorWorkspace {
    dir: string;
    cli: string;
    /** Typed into / replied to a session that was just marked as orchestrator */
    briefing: string;
}
/** A task of the orchestrator's latest status report: what "New thread" binds to */
export interface ChatThreadTask {
    project: string;
    projectName: string;
    task: string;
    title: string;
    state?: string;
    repo: string | null;
}
/** `orchestrator: null`: the session is no orchestrator (no threads panel) */
export interface ChatThreadList {
    orchestrator: string | null;
    threads: ChatThread[];
    tasks: ChatThreadTask[];
    /** The orchestrator's tidy-up layer; absent = none */
    overrides?: ChatThreadOverrides;
    /** An undoable tidy-up action exists */
    canUndo?: boolean;
}
/** A role file `<workspace>/roles/<id>.md`; briefing assigns it to a running orchestrator */
export interface OrchestratorRole {
    id: string;
    title: string;
    briefing: string;
}
export interface OpenFileOptions {
    /** In the editor, in the window of the session's project (else the default app) */
    editor?: boolean;
    /** Show the file in the file manager instead of opening it */
    reveal?: boolean;
    line?: number;
    col?: number;
    /** Other readings of the clicked text (a path with spaces), tried before `path` in this order */
    candidates?: {
        path: string;
        line?: number;
        col?: number;
    }[];
    /** The text may be no path: the caller stays silent when nothing exists */
    guess?: boolean;
}
export type HandoffResetPhase = 'writing' | 'resetting' | 'continuing' | 'done' | 'error';
/** One Handoff + Reset of a pane (server job, in memory, one per pane) */
export interface HandoffResetJob {
    paneId: string;
    harness: string;
    cwd: string;
    phase: HandoffResetPhase;
    /** ms epoch */
    startedAt: number;
    updatedAt: number;
    oldSessionId?: string | null;
    newSessionId?: string | null;
    /** Path of the handoff file the agent wrote */
    handoffFile?: string | null;
    /** Human-readable, set when phase is 'error' */
    error?: string | null;
    /** Server bookkeeping of the handoff marker; the UI shows none of it */
    resetId?: string | null;
    markerKey?: string | null;
    keyMode?: 'pane' | 'cwd';
}
export interface AgentsTransport {
    /** Session list, start, stop */
    agents: {
        fetchAgents: (options?: {
            cwd?: string | null;
            all?: boolean;
        }) => Promise<AgentsResponse>;
        /** Pushes the session list on every change; reconnects by itself; returns unsubscribe */
        subscribeToAgents: (handlers: AgentsHandlers) => () => void;
        dispatchAgent: (body: AgentDispatchRequest) => Promise<AgentDispatchResult>;
        stopAgent: (id: string) => Promise<{
            output: string;
        }>;
    };
    /** View settings (grouping, layout, card fields, dispatch defaults, …); see `createLocalSettings` */
    settings: {
        fetchAgentViewSettings: () => Promise<AgentViewSettings>;
        /** Resolves with the full settings after the change */
        updateAgentViewSettings: (partial: Partial<AgentViewSettings>) => Promise<AgentViewSettings>;
    };
    /** Terminals */
    pty: {
        attach: (request: PtyAttachRequest) => PtySocket;
        /** Sessions started in a pane (`ptyArgs`); without it those panes show a notice, detached */
        spawn?: (request: PtySpawnRequest) => PtySocket;
        /** Plain shell panes ("Open terminal here") */
        shell?: (request: PtyShellRequest) => PtySocket;
    };
    /** Rename, pin, order, delete, respawn, raw `claude agents --json` */
    manage?: {
        renameAgent: (id: string, name: string) => Promise<{
            id: string;
            name: string;
        }>;
        pinAgent: (id: string, pinned: boolean) => Promise<{
            id: string;
            pinned: boolean;
        }>;
        reorderAgents: (ids: string[]) => Promise<{
            ids: string[];
        }>;
        removeAgent: (id: string, options?: {
            discardUnpushed?: string | null;
            forceRemoveWorktree?: string | null;
        }) => Promise<AgentRemoveResult>;
        respawnAgent: (id: string) => Promise<{
            output: string;
        }>;
        fetchAgentsRawJson: (options?: {
            cwd?: string | null;
            all?: boolean;
        }) => Promise<string>;
    };
    /** The background-agent daemon (settings panel) */
    daemon?: {
        respawnAllAgents: () => Promise<{
            output: string;
        }>;
        stopAgentDaemon: (options: {
            any?: boolean;
            keepWorkers?: boolean;
        }) => Promise<{
            output: string;
            code: number;
        }>;
    };
    /** Text to running agents: reply to a background job, type into an agent pane, end a pane */
    messaging?: {
        replyToAgent: (id: string, text: string, mode?: 'auto' | 'attach' | 'resume') => Promise<{
            delivered: boolean;
            queued?: boolean;
            mode: string;
            output?: string;
        }>;
        sendToPane: (paneId: string, text: string) => Promise<{
            delivered: boolean;
        }>;
        stopPane: (paneId: string) => Promise<{
            stopped: number;
        }>;
        /**
         * Takes a message the agent still holds (`AgentSession.held`) back. `ok: false` carries the
         * reason in `state` (`in-flight`, `already-delivered`, `not-found`, `forbidden`). Absent: the
         * held bubbles offer no Withdraw button.
         */
        withdrawHeld?: (id: string) => Promise<{
            ok: boolean;
            state: string;
        }>;
        /**
         * True only where the transport can prove to the server that the caller is the owner (the app
         * itself, not a page or a paired remote UI); the held bubbles show the Withdraw button only
         * then, so a user is never offered a button the server refuses. Absent or false: no button.
         */
        canWithdrawHeld?: boolean;
        /**
         * Handoff + Reset: the agent writes a handoff, the pane is reset (/clear, /new) and continues.
         * Rejects with a readable message (unsupported harness, a job already running). All three
         * absent: the pane offers no such action.
         */
        startHandoffReset?: (paneId: string) => Promise<HandoffResetJob>;
        /** The pane's last job (kept a while after it ended); null when there is none */
        fetchHandoffReset?: (paneId: string) => Promise<HandoffResetJob | null>;
        /** Cancels an active job (it ends in phase 'error', error 'Cancelled') */
        cancelHandoffReset?: (paneId: string) => Promise<HandoffResetJob>;
    };
    /** Repo, PRs, issues, servers, model and cache per session: PR panel, PR page, repo chips */
    contexts?: {
        /** `fresh`: wait for a recompute instead of the server's cached result */
        fetchAgentContexts: (options?: {
            fresh?: boolean;
        }) => Promise<Record<string, AgentContext>>;
    };
    /** Repos, subagents, slash commands, harnesses and their models for the composer */
    discovery?: {
        fetchAgentRepos: (cwd?: string | null) => Promise<{
            cwd: string;
            repos: AgentRepo[];
            home?: string;
            /** false: the host refuses a start in `home`, so it is no default */
            homeAllowed?: boolean;
            chats?: string;
        }>;
        fetchSubagents: (cwd?: string | null) => Promise<AgentSubagent[]>;
        fetchAgentCommands: (cwd?: string | null, harness?: 'omp') => Promise<AgentSlashCommand[]>;
        /** Non-Claude harnesses and whether their CLI is installed (null: unknown) */
        fetchHarnesses: () => Promise<{
            id: string;
            installed: boolean | null;
        }[]>;
        fetchHarnessModels: (harness: 'claude' | 'omp') => Promise<HarnessModel[]>;
    };
    /** Past sessions for `/resume` */
    history?: {
        fetchPastSessions: (options?: {
            cwd?: string | null;
            q?: string;
        }) => Promise<AgentPastSession[]>;
    };
    /** Claude cloud sessions (`--cloud` / `--teleport`) */
    cloud?: {
        openCloudSession: (target?: string) => Promise<{
            args: string[];
        }>;
    };
    /** Recent output of a session (peek panel, main agent dialog) */
    logs?: {
        fetchAgentLogs: (id: string, lines?: number) => Promise<AgentLogs>;
    };
    /** Images and files attached to prompts */
    uploads?: {
        /**
         * `session`: pane the prompt goes to; the file must be stored on that pane's instance (cluster
         * mode), not the picker's. Without one: the current target (a new agent's dispatch)
         */
        uploadAttachment: (file: File, session?: string) => Promise<StoredAttachment>;
        /** Preview URL of an uploaded image path; null for any other path */
        agentImageUrl: (path: string, chatId?: string) => string | null;
        /** File extensions the server accepts as non-image attachments (lowercase, without dot) */
        attachmentExtensions: readonly string[];
    };
    /** UI view of an agent pane: transcript stream, history paging, status, completion, shells */
    chat?: {
        /** Opens (or reuses) the transcript view of the session pane `paneId` runs */
        openTranscriptView: (paneId: string, body: {
            harness: AgentHarness;
            sessionId: string;
            cwd: string;
            name?: string;
        }) => Promise<ChatSummary>;
        /**
         * Every (re)open replays the history first, after `onOpen`; the view merges it into what it
         * shows. A host names the end: `replay: true` on the `devorbit_page` event, then a
         * `devorbit_replayed` event after the last replayed one. Without it, silence ends the replay.
         */
        subscribeToChat: (id: string, handlers: ChatHandlers) => () => void;
        /** Older turns: the page before cursor `before` */
        fetchChatHistory: (id: string, before: number) => Promise<ChatHistoryPage>;
        /** Branch, context, cache and plan limits under the input; without it that line is not shown */
        fetchChatStatus?: (id: string) => Promise<ChatStatus>;
        /** `@` file completion in the input; without it `@` lists agents only */
        fetchChatFiles?: (id: string, q: string) => Promise<string[]>;
        /** Directory completion for path arguments (`/cd <path>`); without it there is none */
        fetchChatDirs?: (id: string, q: string) => Promise<string[]>;
        /** Output of a background shell; without it a shell chip opens no output panel */
        fetchChatShell?: (id: string, shellId: string) => Promise<{
            output: string;
            updatedAt: number;
            truncated: boolean;
        }>;
        /** URL of an image in a chat's tool results (its ref comes from the server); without it no images */
        chatImageUrl?: (chatId: string, ref: string) => string;
    };
    /** Files and pages a chat produced */
    artifacts?: {
        fetchChatArtifacts: (id: string) => Promise<ChatArtifacts>;
        fetchChatArtifactContent: (id: string, path: string) => Promise<{
            path: string;
            content: string;
            size: number;
            mtime: number;
        }>;
        /** `/btw` answers of agent session `sessionId`, newest first; without it there is no BTW tab */
        fetchBtw?: (sessionId: string) => Promise<BtwEntry[]>;
        /** Saves or updates (by id) an answer read from the pane's screen */
        saveBtw?: (sessionId: string, entry: BtwEntry) => Promise<unknown>;
    };
    /** Dev servers the agents run: orphans, stop, CPU/memory */
    servers?: {
        fetchOrphanServers: () => Promise<AgentOrphanServer[]>;
        stopOrphanServer: (pid: number) => Promise<{
            stopped: number;
        }>;
        fetchServerStats: (pids: number[], signal?: AbortSignal) => Promise<AgentServerStats[]>;
    };
    /** Orchestrators and their roles */
    orchestrator?: {
        fetchOrchestratorRoles: () => Promise<{
            roles: OrchestratorRole[];
        }>;
        fetchOrchestratorWorkspace: () => Promise<OrchestratorWorkspace>;
        startOrchestrator: (role?: string) => Promise<QuickAgent>;
    };
    /**
     * Threads of an orchestrator chat (the UI view's right panel); without it the view has no
     * threads, only the reply button. `session`: the pane's listed session id
     */
    threads?: {
        fetchThreads: (session: string) => Promise<ChatThreadList>;
        createThread: (session: string, body: {
            task: {
                project: string;
                task: string;
            };
        }
        /** Opened on an answer: the host names it (agent, status task, project in `answerText`) */
         | {
            parentKey: string;
            answerText: string;
        } | {
            name: {
                project: string;
                task: string;
            };
            parentKey?: string;
        }) => Promise<ChatThread>;
        updateThread: (session: string, id: string, 
        /**
         * `command` (`/name`): marks that command sent from the thread (host time);
         * `cancelCommand` drops the latest mark; `name`: display name only, the
         * thread keeps its id and tag (routing)
         */
        patch: {
            closed?: boolean;
            readAt?: number;
            command?: string;
            cancelCommand?: boolean;
            name?: {
                project: string;
                task: string;
            };
        }) => Promise<ChatThread>;
        /** Reverts the last tidy-up action; without it the panel has no "Undo tidy-up" */
        undoTidy?: (session: string) => Promise<ChatThreadList>;
    };
    /** Opening a clicked file path on the agents' machine; resolves with what the server did */
    files?: {
        openFile: (path: string, cwd: string, options?: OpenFileOptions) => Promise<{
            action?: string;
        }>;
    };
    /** Opening a session in the native Ghostty terminal */
    ghostty?: {
        openInGhostty: (request: {
            cwd: string;
            command: string;
            args: string[];
        }) => Promise<void>;
    };
    /**
     * Several agent instances behind one view (Orkumo #220). `''` is the local one. Each session id
     * keeps the instance it was first seen on. Without this group everything is local
     * (`LOCAL_TARGETS`).
     */
    targets?: AgentTargets;
}
export interface AgentTargets {
    /** Hook: the instance picked in the view; re-renders on a switch */
    useAgentTarget: () => string;
    /** The picked instance, outside React */
    getAgentTarget: () => string;
    /** Instance session `id` runs on */
    targetOf: (id: string) => string;
    /** Binds session `id` to `target` (panes started here, stand-ins of server rows) */
    pinTarget: (id: string, target: string) => void;
}
/** A transport without `targets`: one local instance */
export declare const LOCAL_TARGETS: AgentTargets;
