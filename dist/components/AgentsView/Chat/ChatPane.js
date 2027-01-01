import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, } from 'react';
import { ArrowLeft, ChevronRight, Cpu, FolderOpen, History, Layers, ListTree, Maximize2, MessageSquare, MessagesSquare, RefreshCw, Send, Square, SquareTerminal, X, TriangleAlert, } from 'lucide-react';
import { DEFAULT_AGENT_VIEW_SETTINGS, } from '../../../types';
import { groupAnswers, initialChatState, initialPrompts, pendingPrompts, prependHistory, agentMessage, } from '../../../utils/chatEvents';
import { attachableFiles, promptWithAttachments } from '../../../utils/composer';
import { canStoreDraftFiles, claimDraftSend, peekDraftText, readDraftMedia, readDraftText, adoptDraftText, readLocalDraft, saveDraftText, writeDraftMedia, } from '../../../utils/localDrafts';
import { rememberPrompt } from '../../../utils/promptVersions';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { PaneMenu } from '../PaneMenu';
import { canHandoffReset, HandoffResetButton, HandoffResetDialog, HandoffResetNotice, useHandoffReset, } from '../HandoffResetControl';
import { ImageAttachments, imageDropHandlers } from '../../ImageAttachments';
import { ChatFileContext } from './ChatMarkdown';
import { ChatArtifactsButton, ChatArtifactsModal, artifactRefreshKey, useChatArtifacts, } from './ChatArtifacts';
import { ChatBtwButton, useBtwEntries } from './ChatBtw';
import { onBtwTabRequest } from '../../../utils/btwEvents';
import { ChatComposer } from './ChatComposer';
import { ChatIdContext, ChatItemView, ChatRepliesContext, ChatTagsContext, } from './ChatMessages';
import { DRAFT_THREAD, QuoteChip, ThreadLog, ThreadTabs, sortThreadTabs, ThreadList, ThreadsFailed, useThreadLayout, isThreadKey, threadTabState, useChatThreads, } from './ChatThreads';
import { answerText, entryKey, heldByThread, noAnswerSince, threadTarget, visibleThreads, visibleThreadTabs, itemTime, parseQuote, quoteHeader, stripTag, queuedCommands, routeThreads, threadCommand, threadTitle, } from '../../../utils/chatThreads';
import { keepPaneLog, keepPaneMemory, keepPanePlace, paneLogOf, paneMemoryOf, panePlaceOf, } from './paneMemory';
import { announcesEnd, endsReplay, foldEvents, foldReplay, mergeReplay, prependNew, } from '../../../utils/chatReplay';
import { useFollowLog } from '../../../hooks/useFollowLog';
import { ChatActivity } from './ChatActivity';
import { ChatStatusLine } from './ChatStatusLine';
import { QuestionCard } from './QuestionCard';
import { ModelEffortPicker } from '../ModelEffortPicker';
import { switchCommands } from '../../../utils/modelMatrix';
import { splitImages } from '../../../utils/chatComposer';
import { composerMaxHeight } from './composerMax';
import { closeBtwOverlay, useBtwPane } from './useBtwPane';
import { openAskSelects } from '../../../utils/ompAskForm';
import { chatAgentState, chatPills, chatPlan, endedIds } from '../../../utils/chatActivity';
import { extractNumberedChoices, screenPrompt } from '../../../utils/agentInput';
import { dialogKeys, parseAgentDialog } from '../../../utils/agentDialog';
import { harnessLabel, sessionHarness, stateGlyph } from '../../../utils/agentSessions';
import { paneActiveTab, paneScreen, paneBtwOverlay, panePromptInput, paneSuggestion, takePaneSuggestion, pressKeys, reattachPane, typeIntoPane, usePaneConnected, usePaneStartFailure, } from '../AgentTerminal';
/** Sessions whose view shows only the user's prompts (answers hidden) */
const PROMPTS_ONLY_KEY = 'devOrbitChatPromptsOnly';
function readPromptsOnly() {
    try {
        const list = JSON.parse(localStorage.getItem(PROMPTS_ONLY_KEY) ?? '[]');
        return Array.isArray(list) ? list.filter((v) => typeof v === 'string') : [];
    }
    catch {
        return [];
    }
}
/** Answers hidden or shown for session `sessionId`, remembered per session */
function usePromptsOnly(sessionId) {
    const [list, setList] = useState(readPromptsOnly);
    const on = !!sessionId && list.includes(sessionId);
    const toggle = useCallback(() => {
        if (!sessionId)
            return;
        const current = readPromptsOnly(); // another pane may have changed it
        const next = current.includes(sessionId)
            ? current.filter((id) => id !== sessionId)
            : [...current, sessionId].slice(-200);
        setList(next);
        try {
            localStorage.setItem(PROMPTS_ONLY_KEY, JSON.stringify(next));
        }
        catch {
            // stays for this page only
        }
    }, [sessionId]);
    return [on, toggle];
}
/** How often the screen of an agent that asks something is read for its question */
const PROMPT_POLL_MS = 1000;
/** Screen lines read for a question: a two-question dialog with descriptions takes ~30 */
const PROMPT_LINES = 60;
/** A sent answer keeps its card locked this long when the screen does not move on (keys lost) */
const SENT_LOCK_MS = 5000;
/** Claude Code's ghost-text suggestion in pane `paneId`'s input line, read while `active` */
function usePaneSuggestion(paneId, active) {
    const [suggestion, setSuggestion] = useState(null);
    useEffect(() => {
        if (!active)
            return;
        const read = () => {
            const next = paneSuggestion(paneId);
            setSuggestion((prev) => prev?.text === next?.text && prev?.truncated === next?.truncated ? prev : next);
        };
        read();
        const timer = setInterval(read, PROMPT_POLL_MS);
        return () => {
            clearInterval(timer);
            setSuggestion(null);
        };
    }, [paneId, active]);
    return active ? suggestion : null;
}
/**
 * Screen tail of pane `paneId` while its agent waits on a question or permission (not in its
 * transcript), with the question tab its dialog highlights
 */
function usePanePrompt(paneId, prompting) {
    const [text, setText] = useState({ screen: '', tab: null });
    useEffect(() => {
        if (!prompting)
            return;
        const read = () => setText((was) => {
            const screen = paneScreen(paneId, PROMPT_LINES);
            const tab = paneActiveTab(paneId);
            return was.screen === screen && was.tab === tab ? was : { screen, tab };
        });
        read();
        const timer = setInterval(read, PROMPT_POLL_MS);
        return () => {
            clearInterval(timer);
            setText({ screen: '', tab: null });
        };
    }, [paneId, prompting]);
    return prompting ? text : null;
}
const reducer = (state, action) => action.type === 'reset'
    ? initialChatState
    : action.type === 'older'
        ? prependNew(state, action.page)
        : action.type === 'replayed'
            ? (mergeReplay(state, action.replay, action.sameView) ?? action.replay)
            : foldEvents(state, action.type === 'event' ? [action.event] : action.events);
/** A host that does not name the end of its replay: this much silence ends it */
const REPLAY_QUIET_MS = 250;
/** More turns than one replay passed while the stream was down: that many pages close the gap */
const GAP_PAGES = 50;
/** A page of the gap that fails is asked for again after these waits (ms) */
const GAP_RETRY_MS = [500, 1500, 4000];
/** Distance from the top (px) at which the next older page loads */
const LOAD_OLDER_PX = 400;
const NO_THREADS = [];
const NO_ITEMS = [];
function parsePaneText(raw) {
    try {
        return raw ? JSON.parse(raw) : undefined;
    }
    catch {
        return undefined;
    }
}
/** Below this pane width the header drops path, model and harness and puts its buttons on a second row, so the name stays readable */
const NARROW_PANE = 640;
/** Pane width (px) from which the thread list fits beside the chat */
const SIDE_LIST_PANE = 760;
const iconBtn = 'p-1 rounded text-gray-400 hover:text-white hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-40 shrink-0';
// A focus or active-pane change re-labels the top bar (keys, model) and can reflow the panes
// between mousedown and mouseup, swallowing the click; header buttons act without either
const keepFocus = (e) => {
    e.preventDefault();
    e.stopPropagation();
};
/** Row actions that answer a failure: restart the agent, look around in its folder */
const FAILURE_ACTIONS = ['respawn', 'terminal'];
/** Over the bottom of a log scrolled up while new content came in: back to the end, following again */
const NewMessages = ({ onClick }) => {
    const t = useLabels().terminal;
    return (
    // zero height: the log above keeps its size, so the reader's place does not move
    _jsx("div", { className: "relative h-0 shrink-0", children: _jsxs("button", { type: "button", onClick: onClick, className: "absolute bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-blue-400/40 bg-blue-600 px-3 py-1 text-xs font-medium text-white shadow-lg hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-300", children: [_jsx("span", { "aria-hidden": true, children: "\u2193 " }), t.newMessages] }) }));
};
/** First and longest wait before the transcript view is opened again after a failure */
const OPEN_RETRY_MS = 3_000;
const OPEN_RETRY_MAX_MS = 30_000;
/**
 * UI view of an agent pane (#189): renders the agent's transcript and types into the pane's
 * terminal. The terminal process is the agent; this view never starts or stops a process.
 */
export const ChatPane = (props) => {
    const { pane, sessionId } = props;
    const { targets } = useTransport();
    const prefix = [targets?.targetOf(pane.id) ?? '', sessionHarness(pane)];
    // By pane alone: its start time is the client's guess first and the server's value after a
    // reload, a draft kept under it would be gone then
    const draftScope = `chat:${JSON.stringify([...prefix, pane.id])}`;
    const timedScope = `chat:${JSON.stringify([...prefix, pane.id, pane.startedAt])}`;
    adoptDraftText(timedScope, draftScope);
    const legacyScope = sessionId ? `chat:${JSON.stringify([...prefix, sessionId])}` : draftScope;
    return (_jsx(SessionChatPane, { ...props, draftScope: draftScope, pendingScope: legacyScope, timedScope: timedScope }, draftScope));
};
const SessionChatPane = ({ pane, agent, sessionId, active, visible = true, focused, submitKey, showSteps, onToggleSteps, threadTabs = false, planInChat = false, backgroundInChat = false, onFocus, onClose, onMaximize, onShowTerminal, headerProps, hostActions, contextTokens, handoffResetTokens = DEFAULT_AGENT_VIEW_SETTINGS.handoffResetTokens, paneView = null, onClosePaneView, rowActions, revealSeq = 0, renderStatus, meta, draftScope, pendingScope, timedScope, }) => {
    // the log of this pane's previous UI view (split change): shown at once, the replay merges into it
    const [keptLog] = useState(() => paneLogOf(pane.id, sessionId));
    const [state, dispatch] = useReducer(reducer, keptLog?.state ?? initialChatState);
    const stateRef = useRef(state);
    stateRef.current = state;
    // drafts and open tab of this pane's previous UI view (Terminal view, split change): taken once
    const [kept] = useState(() => paneMemoryOf(pane.id, draftScope));
    const mediaReadFailed = useRef(kept?.mediaReadFailed ?? false);
    const [bootText] = useState(() => typeof indexedDB === 'undefined' ? undefined : parsePaneText(peekDraftText(draftScope)));
    const [draftReady, setDraftReady] = useState(() => !!kept || typeof indexedDB === 'undefined');
    const [draftStorageFailed, setDraftStorageFailed] = useState(false);
    const [draftHistoryEvicted, setDraftHistoryEvicted] = useState(false);
    const archiveDraft = useCallback((slot, text) => rememberPrompt(`${draftScope}:${slot}`, text, undefined, () => setDraftHistoryEvicted(true)), [draftScope]);
    const { chat, uploads } = useTransport();
    const labels = useLabels();
    const t = labels.terminal;
    const [chatId, setChatId] = useState(null);
    // Bumped when the server forgot the view (restart, orphan timeout): opens it again
    const [generation, setGeneration] = useState(0);
    const [text, setText] = useState(kept?.text ?? (bootText && bootText.slots[bootText.key]) ?? '');
    const [images, setImages] = useState(kept?.images ?? []);
    const [sending, setSending] = useState(false);
    const sendingRef = useRef(false);
    const resend = useRef(null);
    const [error, setError] = useState(null);
    // The transcript view could not open (e.g. a peer's relay): reason and a retry, this pane only
    const [openError, setOpenError] = useState(null);
    const openFailures = useRef(0);
    const listRef = useRef(null);
    const contentRef = useRef(null);
    const mainLog = useFollowLog(listRef, contentRef, undefined, {
        initial: panePlaceOf(pane.id, 'main'),
        save: (place) => keepPanePlace(pane.id, 'main', place),
    });
    const inputRef = useRef(null);
    const connected = usePaneConnected(pane.id);
    const startFailure = usePaneStartFailure(pane.id);
    const harness = sessionHarness(pane);
    const harnessName = harnessLabel(harness);
    // Threads of an orchestrator chat: a slice of this session, routed by tag (utils/chatThreads)
    const threads = useChatThreads(agent?.id, active);
    const handoff = useHandoffReset(pane.id, pane.name, contextTokens, handoffResetTokens, visible, canHandoffReset(pane));
    const cwdRef = useRef(pane.cwd);
    cwdRef.current = pane.cwd;
    // The server view outlives this component (split remounts, view switches): with nobody
    // watching it stops itself after the orphan timeout, so a remount never races a stop
    useEffect(() => {
        if (!sessionId || !chat)
            return;
        let cancelled = false;
        let again;
        chat
            .openTranscriptView(pane.id, { harness, sessionId, cwd: cwdRef.current, name: pane.name })
            .then((view) => {
            if (cancelled)
                return;
            openFailures.current = 0;
            setOpenError(null);
            setChatId(view.id);
        })
            .catch((e) => {
            if (cancelled)
                return;
            setOpenError(e.message);
            setChatId(null);
            // what is shown belongs to the session before
            if (openedFor.current !== sessionId)
                dispatch({ type: 'reset' });
            // most reasons pass (server busy, a peer that is away): without this the log stays empty
            const delay = Math.min(OPEN_RETRY_MS * 2 ** openFailures.current++, OPEN_RETRY_MAX_MS);
            again = setTimeout(() => setGeneration((g) => g + 1), delay);
        });
        // the shown view stays until the next one is open: the log is not emptied in between
        return () => {
            cancelled = true;
            clearTimeout(again);
        };
        // the name only labels the view, the directory only finds it: neither opens another one
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chat, pane.id, harness, sessionId, generation]);
    // the session and server view the shown log came from: a reopen of the same one replays it
    const openedFor = useRef(keptLog ? sessionId : null);
    const openedView = useRef(keptLog?.chatId ?? null);
    useEffect(() => {
        if (openedFor.current === sessionId)
            keepPaneLog(pane.id, { sessionId, chatId: openedView.current, state });
    }, [pane.id, sessionId, state]);
    // the stream is down (server restarting): the view's id may be gone, its status waits
    const [streamDown, setStreamDown] = useState(false);
    useEffect(() => {
        if (!chatId || !chat)
            return;
        // events of a running replay: folded aside, never shown one by one. null: events are live
        let replay = null;
        let quiet;
        let closed = false;
        const drop = () => {
            clearTimeout(quiet);
            replay = null;
        };
        const finish = async (run) => {
            clearTimeout(quiet);
            if (run.onto === 'empty') {
                replay = null;
                dispatch({ type: 'events', events: run.events });
                return;
            }
            const sameSession = openedFor.current === sessionId;
            const sameView = openedView.current === chatId;
            let pages = [];
            const folded = () => pages.reduce(prependHistory, foldReplay(run.events));
            let next = folded();
            const lost = () => mergeReplay(stateRef.current, next, sameView) === null;
            while (sameSession && lost() && next.older?.more && pages.length < GAP_PAGES) {
                const { before } = next.older;
                let page = await chat.fetchChatHistory(chatId, before).catch(() => null);
                for (const wait of GAP_RETRY_MS) {
                    if (page || closed || replay !== run)
                        break;
                    await new Promise((r) => setTimeout(r, wait));
                    if (closed || replay !== run)
                        break;
                    page = await chat.fetchChatHistory(chatId, before).catch(() => null);
                }
                if (closed || replay !== run)
                    return; // the stream dropped again: the next replay decides
                if (!page)
                    break;
                pages = [...pages, page];
                next = folded(); // with what arrived live meanwhile
            }
            replay = null;
            if (lost()) {
                // nothing in common: the log is another one. Its place waits for its row, or it starts at its end
                for (const log of [mainLog, threadLog])
                    (sameSession ? log.replay : log.toEnd)();
            }
            openedFor.current = sessionId ?? null;
            openedView.current = chatId;
            dispatch({ type: 'replayed', replay: next, sameView });
        };
        const unsubscribe = chat.subscribeToChat(chatId, {
            onClose: () => {
                drop();
                setStreamDown(true);
            },
            onOpen: () => {
                setStreamDown(false);
                drop();
                if (stateRef.current.messages.length) {
                    replay = { events: [], onto: 'shown', ends: false };
                    return;
                }
                mainLog.toEnd();
                threadLog.toEnd();
                openedFor.current = sessionId ?? null;
                openedView.current = chatId;
                dispatch({ type: 'reset' });
            },
            onEvent: (event) => {
                // the first replay is shown in one step too, where the host says when it ends
                if (!replay && announcesEnd(event))
                    replay = { events: [], onto: 'empty', ends: true };
                if (!replay)
                    return dispatch({ type: 'event', event });
                const run = replay;
                if (endsReplay(event))
                    return void finish(run);
                run.events.push(event);
                run.ends ||= announcesEnd(event);
                if (run.ends)
                    return clearTimeout(quiet);
                clearTimeout(quiet);
                quiet = setTimeout(() => void finish(run), REPLAY_QUIET_MS);
            },
            onGone: () => setGeneration((g) => g + 1),
        });
        return () => {
            closed = true;
            drop();
            unsubscribe();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- toEnd/replay only read refs; a new session changes chatId
    }, [chat, chatId]);
    // Older turns load page by page near the top; the view keeps its place while they go in front
    // the view whose page is on its way: one of a session shown before holds up nothing here
    const [loadingFor, setLoadingFor] = useState(null);
    const loadingOlder = loadingFor !== null && loadingFor === chatId;
    const loadingRef = useRef(null);
    const chatIdRef = useRef(chatId);
    chatIdRef.current = chatId;
    const loadOlder = useCallback(() => {
        const older = state.older;
        const el = listRef.current;
        if (!chat || !chatId || !older?.more || loadingRef.current === chatId || !el)
            return;
        // the log still shows the session before: its cursor means nothing in this one
        if (openedFor.current !== (sessionId ?? null))
            return;
        loadingRef.current = chatId;
        setLoadingFor(chatId);
        // the log keeps the reader's first message in place while the page goes in front
        const load = async (before) => {
            const page = await chat.fetchChatHistory(chatId, before);
            if (chatIdRef.current !== chatId)
                return; // another session is shown by now
            const shownNow = stateRef.current;
            dispatch({ type: 'older', page });
            // after a server restart the cursor counts anew: pages already loaded are passed over
            const adds = prependNew(shownNow, page).messages.length > shownNow.messages.length;
            if (!adds && page.more && page.before < before)
                await load(page.before);
        };
        load(older.before)
            .catch((e) => chatIdRef.current === chatId && setError(e.message))
            .finally(() => {
            if (loadingRef.current !== chatId)
                return;
            loadingRef.current = null;
            setLoadingFor(null);
        });
    }, [chat, chatId, sessionId, state.older]);
    // A short tail that does not fill the view cannot be scrolled: load on until it does
    useEffect(() => {
        const el = listRef.current;
        if (el && el.scrollHeight <= el.clientHeight + LOAD_OLDER_PX)
            loadOlder();
    }, [state.older, loadOlder]);
    useLayoutEffect(mainLog.keep, [state.messages, showSteps, mainLog.keep]);
    // Back on a hidden tab: at its end the log shows the newest, scrolled up it stays where it was
    useEffect(() => {
        if (active)
            mainLog.keep();
    }, [active, mainLog.keep]);
    // every thread's tag (merged and closed ones too): only these are hidden in message text
    const tags = useMemo(() => new Set(threads.threads.map((x) => x.tag)), [threads.threads]);
    const history = useMemo(() => state.messages
        .filter((m) => m.kind === 'user')
        .filter((m) => !agentMessage(m.text))
        // a message moved here from a thread: recalled without its tag (it would route back)
        .map((m) => splitImages(stripTag(m.text, tags)).text)
        .filter(Boolean), [state.messages, tags]);
    const turns = useMemo(() => state.messages.filter((m) => m.kind === 'result').length, [state.messages]);
    // One card per answer; regrouped per event, cards memoize on their messages
    const items = useMemo(() => groupAnswers(state.messages), [state.messages]);
    const [promptsOnly, togglePromptsOnly] = usePromptsOnly(sessionId);
    // Latest recap (Claude's away summary) stays pinned above the input instead of in the log
    const recap = useMemo(() => {
        for (let i = state.messages.length - 1; i >= 0; i--) {
            const m = state.messages[i];
            if (m.kind === 'recap')
                return m;
        }
        return null;
    }, [state.messages]);
    const threadList = threads.enabled ? threads.threads : NO_THREADS;
    const pending = useMemo(() => [
        ...pendingPrompts(state),
        ...queuedCommands(items, threadList, state.queued.filter((q) => !q.trim()).length, t.queuedCommand),
    ], [state, items, threadList, t.queuedCommand]);
    const routed = useMemo(() => 
    // queued prompts route like logged ones: a thread's goes to its thread (tag or command mark)
    routeThreads([
        ...items.filter((item) => item !== recap),
        ...pending.map((text, i) => ({
            kind: 'user',
            key: `q${i}`,
            text,
            queued: true,
        })),
    ], threadList, !state.older?.more, state.older?.olderTs, threads.overrides), [items, recap, pending, threadList, state.older, threads.overrides]);
    // merged threads of a tidy-up are gone from the list; their items went to the target
    const listed = useMemo(() => visibleThreads(threadList, threads.overrides), [threadList, threads.overrides]);
    const shown = useMemo(() => promptsOnly
        ? routed.main.filter((item) => item.kind === 'user' && !agentMessage(item.text))
        : routed.main, [routed, promptsOnly]);
    const [quote, setQuote] = useState(kept?.quote ?? null);
    const starts = useMemo(() => initialPrompts(state.messages), [state.messages]);
    const [startsOpen, setStartsOpen] = useState(false);
    // Jump to a prompt; letting go of the bottom keeps late layout from pulling the list back down
    const jumpTo = (key) => {
        const target = listRef.current?.querySelector(`[data-chat-key="${key}"]`);
        if (!target)
            return;
        mainLog.release();
        target.scrollIntoView({ block: 'start' });
        // content-visibility renders the skipped messages above late: settle, then aim again
        requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
        target.animate?.([{ backgroundColor: 'rgba(59,130,246,0.25)' }, { backgroundColor: 'transparent' }], { duration: 1200 });
    };
    const artifactKey = useMemo(() => artifactRefreshKey(state.messages, turns), [state.messages, turns]);
    const artifacts = useChatArtifacts(chatId, artifactKey);
    const [artifactsOpen, setArtifactsOpen] = useState(false);
    const [artifactsTab, setArtifactsTab] = useState('artifacts');
    const openArtifacts = (tab) => {
        setArtifactsTab(tab);
        setArtifactsOpen(true);
    };
    // /btw answers are read from Claude Code's overlay on the pane screen (BtwCapture)
    const btwSessionId = harness === 'claude' ? sessionId : null;
    const btw = useBtwEntries(btwSessionId);
    const btwPane = useBtwPane(pane.id, btwSessionId, btw?.state === 'ready' ? btw.entries : []);
    // shortcut and Cmd+P open the BTW tab of this pane (a request may predate the mount)
    useEffect(() => onBtwTabRequest(pane.id, () => {
        setArtifactsTab('btw');
        setArtifactsOpen(true);
    }), [pane.id]);
    const { busy, asking, mayAsk } = chatAgentState(agent);
    // Back to idle: an echoed prompt still unlogged was withdrawn in the TUI (a few s for the poll)
    useEffect(() => {
        if (busy)
            return;
        const t = window.setTimeout(() => dispatch({ type: 'event', event: { type: 'devorbit_sent_clear' } }), 3000);
        return () => window.clearTimeout(t);
    }, [busy]);
    // The agent's state only says it may wait; the box needs a dialog on its screen
    const panePrompt = usePanePrompt(pane.id, mayAsk);
    const screen = panePrompt?.screen ?? null;
    const suggestion = usePaneSuggestion(pane.id, harness === 'claude' && connected && !busy && !mayAsk);
    const prompt = screen ? screenPrompt(screen) : null;
    // needs input: the state says so, or a session waiting on its tasks shows a prompt
    // A dialog the parser knows becomes a card; any other prompt stays the screen excerpt below.
    // omp's box-drawn ask forms are no `screenPrompt`, the parser alone knows them.
    const dialog = useMemo(() => (prompt || harness === 'omp' ? parseAgentDialog(screen ?? '', panePrompt?.tab) : null), [prompt, harness, screen, panePrompt?.tab]);
    const prompting = asking || prompt !== null || dialog !== null;
    const dialogId = dialog ? JSON.stringify(dialog) : null;
    const [sentFor, setSentFor] = useState(null);
    useEffect(() => {
        if (!sentFor)
            return;
        const t = window.setTimeout(() => setSentFor(null), SENT_LOCK_MS);
        return () => window.clearTimeout(t);
    }, [sentFor]);
    const choices = prompt && !dialog ? extractNumberedChoices(prompt) : [];
    const notConnected = t.notConnected;
    // Model × effort of the running session: typed as its own commands, one after the other (a
    // second paste before the first Enter would land in the same line)
    const switchModel = (model, effort) => {
        if (harness !== 'claude' && harness !== 'omp')
            return;
        const [first, ...rest] = switchCommands(harness, model, effort);
        if (!first)
            return;
        if (!typeIntoPane(pane.id, first))
            return setError(notConnected);
        rest.forEach((cmd, i) => window.setTimeout(() => typeIntoPane(pane.id, cmd), 600 * (i + 1)));
    };
    const answerPrompt = (answer) => {
        setError(pressKeys(pane.id, answer) ? null : notConnected);
    };
    // Keys go to what is on the screen now: the card may be a poll old, and a click on "Yes"
    // must not approve a different command
    const answerDialog = (answer) => {
        const now = parseAgentDialog(paneScreen(pane.id, PROMPT_LINES), paneActiveTab(pane.id));
        if (!now || JSON.stringify(now) !== dialogId)
            return (setError(t.questionChanged), false);
        // keys and literal text go as separate writes, in order
        if (!dialogKeys(now, answer).every((chunk) => pressKeys(pane.id, chunk)))
            return (setError(notConnected), false);
        setError(null);
        // moving between tabs or values answers nothing: the card stays usable on the step it lands on
        if (answer.type !== 'tab' &&
            answer.type !== 'step' &&
            answer.type !== 'dropdown' &&
            answer.type !== 'dropdownTo')
            setSentFor(dialogId);
        return true;
    };
    // omp: the options of the form's dropdowns, from its ask call
    const askSelects = useMemo(() => (harness === 'omp' && dialog ? openAskSelects(state.messages) : []), [harness, dialog, state.messages]);
    // `head`: thread tag line and reply quote, in front of what the user typed. Resolves to an
    // error text, null when sent.
    const typePrompt = async (head, body, files) => {
        try {
            const stored = uploads
                ? await Promise.all(files.map((file) => uploads.uploadAttachment(file, pane.id)))
                : [];
            const prompt = head + promptWithAttachments(body, stored);
            if (btwPane.loading)
                return t.btwLoadBusy;
            // Esc would cut off a /btw answer still being written, and Claude keeps nothing of it
            if (harness === 'claude' && paneBtwOverlay(pane.id)?.pending)
                return t.btwStillAnswering;
            // An open /btw overlay would swallow the typed text: close it first (Esc only while it shows)
            if (harness === 'claude' && !(await closeBtwOverlay(pane.id)))
                return notConnected;
            if (!typeIntoPane(pane.id, prompt))
                return notConnected;
            const btwCommand = btwSessionId ? /^\/btw(?:\s+([\s\S]*))?$/.exec(prompt.trim()) : null;
            if (btwCommand) {
                if (btwCommand[1])
                    btwPane.sent(btwCommand[1]);
                openArtifacts('btw');
            }
            // Claude logs a typed prompt at once (or as queued); others only once the agent takes it.
            // Commands never show up as a user turn.
            if (harness !== 'claude' && !prompt.trimStart().startsWith('/'))
                dispatch({ type: 'event', event: { type: 'devorbit_sent', text: prompt } });
            return null;
        }
        catch (e) {
            return e instanceof Error ? e.message : t.sendingFailed;
        }
    };
    const sendPrompt = async (head, body, files) => {
        setError(null);
        const failed = await typePrompt(head, body, files);
        setError(failed);
        return failed === null;
    };
    const btwAnswering = btwPane.run?.answeredAt === null && !btwPane.run.late;
    const btwBlocked = !connected
        ? notConnected
        : prompting
            ? t.btwDialogOpen
            : btwAnswering
                ? t.btwStillAnswering
                : null;
    // the BTW tab types over the pane: text left in the terminal's input would go out with it
    const withEmptyInput = async (action) => {
        if (paneBtwOverlay(pane.id)?.pending)
            return t.btwStillAnswering;
        // an open overlay covers the input, so it can only be read once that is closed
        if (!(await closeBtwOverlay(pane.id)))
            return notConnected;
        return panePromptInput(pane.id) ? t.btwInputNotEmpty : action();
    };
    const askBtw = (question) => withEmptyInput(() => typePrompt('', `/btw ${question}`, []));
    const loadBtw = () => withEmptyInput(btwPane.load);
    // Every message leaves through here: the open tab decides whether it goes to the main chat or
    // into a thread (its tag line in front)
    const deliverPrompt = async (body, files, quoted) => {
        if (activeTab)
            return sendInThread(body, files, quoted);
        return sendPrompt(quoted ? quoteHeader(quoted.ts, quoted.text) : '', body, files);
    };
    const submit = async (body, recalled) => {
        if (sendingRef.current || !connected || (!body.trim() && (recalled || images.length === 0)))
            return false;
        sendingRef.current = true;
        setSending(true);
        // the draft this send takes (text, attachments and quote of one target): the tab may change
        // while uploads or a thread request run
        const sent = {
            text: body,
            images: recalled ? [] : images,
            quote: recalled ? null : quote,
        };
        const sentKey = latest.current.key;
        promoted.current = null;
        let finish = null;
        let delivered = false;
        try {
            try {
                const confirmed = resend.current?.key === sentKey && resend.current.body === body;
                resend.current = null;
                finish = await claimDraftSend(`${draftScope}:${sentKey}`, body, confirmed);
            }
            catch {
                setError(t.draftSendCheckFailed);
                return false;
            }
            if (!finish) {
                resend.current = { key: sentKey, body };
                setError(t.draftAlreadySent);
                return false;
            }
            delivered = await deliverPrompt(sent.text, sent.images, sent.quote);
            if (delivered) {
                await finish(true).catch(() => setError(t.draftSendCheckFailed));
                // the target the draft moved to (a new thread) holds it too
                const here = latest.current.key;
                const shown = [sentKey, promoted.current].filter((k) => k !== null);
                if (!recalled)
                    for (const key of shown)
                        clearSent(key, sent);
                if (shown.includes(here))
                    (latest.current.activeTab ? threadLog : mainLog).toEnd();
                return true;
            }
            return false;
        }
        finally {
            if (finish && !delivered)
                await finish(false).catch(() => setError(t.draftSendCheckFailed));
            sendingRef.current = false;
            setSending(false);
            inputRef.current?.focus();
        }
    };
    // The open tab: null = the main chat, a thread id, or DRAFT_THREAD (a thread without a task)
    const [activeTab, setActiveTab] = useState(kept?.activeTab ?? bootText?.tab ?? null);
    const rowRef = useRef(null);
    const [rowWidth, setRowWidth] = useState(0);
    useEffect(() => {
        const row = rowRef.current;
        if (!row)
            return;
        const observer = new ResizeObserver(() => setRowWidth(row.clientWidth));
        observer.observe(row);
        setRowWidth(row.clientWidth);
        return () => observer.disconnect();
    }, []);
    // The row width the full header needs: host buttons and thread controls can ask for more than
    // NARROW_PANE; measured while wide, forgotten on resize so a wider pane unfolds again
    const headRef = useRef(null);
    const [wideNeed, setWideNeed] = useState(0);
    useLayoutEffect(() => setWideNeed(0), [rowWidth]);
    const narrowPane = rowWidth > 0 && rowWidth < Math.max(NARROW_PANE, wideNeed);
    useLayoutEffect(() => {
        const head = headRef.current;
        if (!head || narrowPane || head.scrollWidth <= head.clientWidth + 1)
            return;
        setWideNeed(rowWidth + head.scrollWidth - head.clientWidth);
    });
    // the thread list stands beside the chat when the user wants it and the pane has the room
    const [threadLayout, setThreadLayout] = useThreadLayout();
    // The report task whose details the pane shows over its log (H-6)
    const [statusTask, setStatusTask] = useState(null);
    const hostView = paneView !== null && paneView !== false && paneView !== undefined;
    const hostViewShown = useRef(hostView);
    hostViewShown.current = hostView;
    const closeStatus = () => setStatusTask(null);
    const statusView = statusTask ? (renderStatus?.(statusTask, closeStatus) ?? null) : null;
    const statusTaskTitle = statusTask
        ? (threads.tasks.find((x) => x.project === statusTask.project && x.task === statusTask.task)
            ?.title ?? statusTask.task)
        : null;
    // the host renders a Status view at all (Orkumo with the Status module): list and buttons
    const firstTask = threads.tasks[0];
    const statusAvailable = !!firstTask &&
        !!renderStatus?.({ project: firstTask.project, task: firstTask.task }, closeStatus);
    const paneRef = useRef(null);
    // The composer is one, the drafts many: each target keeps its unsent text
    const drafts = useRef(new Map(kept?.drafts ??
        (bootText
            ? Object.entries(bootText.slots)
                .filter(([key]) => key !== bootText.key)
                .map(([key, text]) => [key, { text, images: [], quote: null }])
            : [])));
    const lastText = useRef(peekDraftText(draftScope));
    const savedMedia = useRef(undefined);
    const [draftRevision, reviseDrafts] = useReducer((revision) => revision + 1, 0);
    // what is on screen right now: a tab change that waits for a request (open a thread from an
    // answer, send) must save and restore the draft as it is then, not as it was at the click
    // (`key`: the target of the draft, a merged thread under the one it went into)
    const latest = useRef({ activeTab, key: 'main', text, images, quote });
    // the thread a send created from the new-thread draft (the draft moves there)
    const promoted = useRef(null);
    // The key of a tab's draft: a thread merged into another has the draft of its target
    const draftKeyOf = (id) => id === null || id === DRAFT_THREAD
        ? (id ?? 'main')
        : threadTarget(id, threadList, threads.overrides);
    // After a send: what the draft of `key` still holds that was sent goes (text, attachments and
    // quote each when unchanged since); an edit made meanwhile stays
    const clearSent = (key, sent) => {
        const now = latest.current;
        if (now.key === key) {
            if (now.text === sent.text)
                setText('');
            if (sent.images.length)
                setImages(now.images.filter((file) => !sent.images.includes(file)));
            if (now.quote === sent.quote)
                setQuote(null);
            return;
        }
        const left = drafts.current.get(key);
        if (!left)
            return;
        const rest = {
            text: left.text === sent.text ? '' : left.text,
            images: left.images.filter((file) => !sent.images.includes(file)),
            quote: left.quote === sent.quote ? null : left.quote,
        };
        if (rest.text || rest.images.length || rest.quote)
            drafts.current.set(key, rest);
        else
            drafts.current.delete(key);
        reviseDrafts();
    };
    const pickTab = (id) => openThreadIn(id);
    const openThreadIn = (id) => {
        // a tab the user opens uncovers itself below: the question waiting now needs nothing more
        uncoveredFor.current = questionKey;
        const now = latest.current;
        drafts.current.set(now.key, { text: now.text, images: now.images, quote: now.quote });
        // the visible draft is the only copy: a stored one would come back after it was sent
        const nextKey = draftKeyOf(id);
        const next = drafts.current.get(nextKey);
        drafts.current.delete(nextKey);
        setText(next?.text ?? '');
        setImages(next?.images ?? []);
        setQuote(next?.quote ?? null);
        setActiveTab(id);
        // a view over the thread (a report task, the host's Status view) would cover what the tab shows
        setStatusTask(null);
        // the host's own view is the host's to close: its toggle must follow
        if (hostViewShown.current)
            onClosePaneView?.();
    };
    const openId = activeTab && activeTab !== DRAFT_THREAD
        ? threadTarget(activeTab, threadList, threads.overrides)
        : activeTab;
    latest.current = { activeTab, key: draftKeyOf(activeTab), text, images, quote };
    // Kept on every change, not at unmount: a split change mounts the pane's next UI view before
    // this one unmounts, and the next one starts from it (an empty draft clears it: a sent one never
    // comes back). Thread drafts change only together with the tab, text or attachments.
    useEffect(() => {
        if (draftReady)
            return;
        let active = true;
        const opening = latest.current;
        void Promise.all([
            readDraftText(draftScope),
            readDraftMedia(draftScope)
                .then(async (value) => value ??
                (await readDraftMedia(timedScope)) ??
                (draftScope !== pendingScope ? readLocalDraft(pendingScope) : undefined))
                .catch(() => {
                if (active) {
                    mediaReadFailed.current = true;
                    setDraftStorageFailed(true);
                }
                return undefined;
            }),
        ])
            .then(([savedText, saved]) => {
            if (!active)
                return;
            lastText.current = savedText;
            const journal = parsePaneText(savedText);
            const target = journal ? journal.tab : saved ? saved.activeTab : opening.activeTab;
            const key = journal?.key ?? target ?? 'main';
            const mediaKey = saved?.activeTab ?? 'main';
            const restored = new Map(saved?.drafts);
            if (saved && (saved.text || saved.images.length || saved.quote))
                restored.set(mediaKey, saved);
            if (journal) {
                for (const [slot, draft] of restored)
                    restored.set(slot, { ...draft, text: journal.slots[slot] ?? '' });
                for (const [slot, text] of Object.entries(journal.slots)) {
                    if (!restored.has(slot))
                        restored.set(slot, { text, images: [], quote: null });
                }
            }
            const now = latest.current;
            const untouched = now.key === opening.key &&
                now.text === opening.text &&
                now.images === opening.images &&
                now.quote === opening.quote &&
                drafts.current.size ===
                    (bootText
                        ? Object.keys(bootText.slots).filter((slot) => slot !== bootText.key).length
                        : 0);
            const selected = untouched ? key : now.key;
            const draft = restored.get(selected);
            for (const [slot, stored] of restored) {
                if (slot !== selected && !drafts.current.has(slot))
                    drafts.current.set(slot, stored);
            }
            if (untouched) {
                setActiveTab(target);
                setText(draft?.text ?? now.text);
                setImages(draft?.images ?? now.images);
                setQuote(draft?.quote ?? now.quote);
            }
            else if (draft) {
                if (draft.text !== now.text && !archiveDraft(selected, draft.text)) {
                    setDraftStorageFailed(true);
                }
                if (opening.images === now.images)
                    setImages(draft.images);
                if (opening.quote === now.quote)
                    setQuote(draft.quote);
            }
            setDraftReady(true);
        })
            .catch(() => {
            if (!active)
                return;
            setDraftStorageFailed(true);
            setDraftReady(true);
        });
        return () => {
            active = false;
        };
    }, [archiveDraft, bootText, draftReady, draftScope, pendingScope, timedScope]);
    useLayoutEffect(() => {
        if (!draftReady)
            return;
        const snapshot = {
            activeTab,
            text,
            images,
            quote,
            drafts: new Map(drafts.current),
            mediaReadFailed: mediaReadFailed.current,
        };
        keepPaneMemory(pane.id, draftScope, snapshot);
        if (typeof indexedDB === 'undefined')
            return;
        const key = latest.current.key;
        const slots = new Map(snapshot.drafts);
        slots.set(key, snapshot);
        const journal = JSON.stringify({
            tab: activeTab,
            key,
            slots: Object.fromEntries(Array.from(slots)
                .filter(([, draft]) => draft.text)
                .map(([slot, draft]) => [slot, draft.text])),
        });
        const prior = lastText.current;
        if (journal !== prior) {
            lastText.current = journal;
            void saveDraftText(draftScope, journal, prior ?? '', (displaced) => {
                const previous = parsePaneText(displaced);
                if (!previous)
                    return true;
                return Object.entries(previous.slots).reduce((ok, [slot, body]) => (slots.get(slot)?.text === body || archiveDraft(slot, body)) && ok, true);
            }).then((saved) => {
                if (!saved)
                    setDraftStorageFailed(true);
            });
        }
        if (mediaReadFailed.current)
            return;
        const media = new Map();
        for (const [slot, draft] of slots) {
            if (draft.images.length || draft.quote)
                media.set(slot, { images: draft.images, quote: draft.quote, text: '' });
        }
        const last = savedMedia.current;
        if (last &&
            last.size === media.size &&
            [...media].every(([slot, draft]) => last.get(slot)?.images === draft.images && last.get(slot)?.quote === draft.quote))
            return;
        savedMedia.current = media;
        if (!canStoreDraftFiles([...media.values()].flatMap((record) => record.images))) {
            setDraftStorageFailed(true);
            return;
        }
        void writeDraftMedia(draftScope, {
            activeTab: null,
            text: '',
            images: [],
            quote: null,
            drafts: media,
        }).catch(() => {
            setDraftStorageFailed(true);
        });
    }, [
        archiveDraft,
        draftReady,
        draftScope,
        pane.id,
        activeTab,
        text,
        images,
        quote,
        draftRevision,
    ]);
    const openThread = threads.threads.find((x) => x.id === openId) ?? null;
    const openFromAnswer = async (answer) => {
        try {
            // the host names it after the agent, status task or project the answer mentions
            const made = await threads.create({
                parentKey: entryKey(answer),
                answerText: answerText(answer),
            });
            openThreadIn(made.id);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : t.threadsFailed);
        }
    };
    const sendInThread = async (body, files, sentQuote) => {
        let thread = openThread;
        if (!thread) {
            // neutral until the orchestrator names it after its project (`orkumo thread rename`)
            try {
                thread = await threads.create({ name: { project: 'Thread', task: 'Thread' } });
            }
            catch (e) {
                setError(e instanceof Error ? e.message : t.threadsFailed);
                return false;
            }
            // the user may have left the draft meanwhile: the new thread stays a tab of the strip
            if (latest.current.activeTab === DRAFT_THREAD) {
                setActiveTab(thread.id);
                promoted.current = thread.id;
            }
        }
        const quoted = sentQuote ? quoteHeader(sentQuote.ts, sentQuote.text) : '';
        const command = threadCommand(body, state.commands);
        if (!command) {
            return sendPrompt(`${thread.tag}\n${quoted}`, body, files);
        }
        // A command: marked first (host time, before it is typed), so its turn lands in the thread
        try {
            await threads.update(thread.id, { command });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : t.threadsFailed);
            return false;
        }
        const sent = await sendPrompt('', body, files);
        // a mark left behind would take the next same command of the main chat
        if (!sent)
            void threads.update(thread.id, { cancelCommand: true }).catch(() => { });
        // the CLI runs a command only as the first word: a quote is not sent with it, the chip goes
        // with the draft all the same
        return sent;
    };
    const threadParentKey = openThread?.parentKey && entryKey({ key: openThread.parentKey });
    const threadParent = threadParentKey
        ? items.find((i) => entryKey(i) === threadParentKey)
        : undefined;
    const threadItems = openThread ? (routed.byThread.get(openThread.id) ?? NO_ITEMS) : NO_ITEMS;
    const threadHistory = useMemo(() => threadItems
        .filter((i) => i.kind === 'user')
        .map((i) => {
        const text = stripTag(i.text, tags);
        return splitImages(parseQuote(text)?.body ?? text).text;
    })
        .filter(Boolean), [threadItems, tags]);
    const composerPlaceholders = useMemo(() => openThread
        ? {
            enter: t.replyPlaceholderEnter(threadTitle(openThread.name)),
            modEnter: t.replyPlaceholderModEnter(threadTitle(openThread.name)),
        }
        : activeTab === DRAFT_THREAD
            ? {
                enter: t.replyPlaceholderEnter(t.newThread),
                modEnter: t.replyPlaceholderModEnter(t.newThread),
            }
            : threads.enabled
                ? {
                    enter: t.messagePlaceholderEnter(pane.name),
                    modEnter: t.messagePlaceholderModEnter(pane.name),
                }
                : undefined, [openThread, activeTab, threads.enabled, pane.name, t]);
    // The running turn: its answer (or the working card) shows where its last item went
    const lastItem = items.at(-1);
    // (an answer of tool steps only, like omp's ask call, shows no bubble but still has its thread)
    const lastThread = (lastItem && routed.threadOfItem.get(lastItem)) || null;
    const isLive = (item) => busy && item.kind === 'answer' && item === lastItem;
    const workingCard = busy && pending.length === 0 && lastItem?.kind === 'user';
    // One owner tab for the question that waits: where the turn runs (a dialog), or the tab of the
    // last answer (a question from the answer text or a job). null = the main chat, undefined = none.
    // The card, the hint, the tab badge and the first navigation all use it.
    const question = !dialog && agent?.question ? agent.question : null;
    const lastAnswer = question ? items.filter((x) => x.kind === 'answer').at(-1) : undefined;
    const questionOwner = dialog
        ? lastThread
        : question
            ? (lastAnswer && routed.threadOfItem.get(lastAnswer)) || null
            : undefined;
    const ownerName = questionOwner === null || questionOwner === undefined
        ? null
        : threadTitle(listed.find((x) => x.id === questionOwner)?.name ?? { project: '', task: '' });
    const questionSlot = (tab) => {
        if (questionOwner === undefined)
            return null;
        if (tab === questionOwner)
            return dialog ? (_jsx("div", { className: "shrink-0 px-2 pt-1", children: _jsx(QuestionCard, { dialog: dialog, sent: sentFor === dialogId, disabled: !connected, onAnswer: answerDialog, dropdownOptions: askSelects }) })) : null;
        return (_jsxs("div", { "data-question-hint": true, role: "status", className: "mx-2 mb-1 flex shrink-0 items-center gap-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-200", children: [_jsx("span", { className: "min-w-0 truncate", children: ownerName === null ? t.waitingInMain : t.waitingInThread(ownerName) }), _jsx("span", { "aria-hidden": true, children: "\u00B7" }), _jsx("button", { type: "button", onClick: () => pickTab(questionOwner), className: "shrink-0 font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-400", children: t.openThreadAction })] }));
    };
    // A question never changes the tab by itself (no unexpected context change, the user may be
    // typing): other tabs show the hint above. On the open tab it must not stay covered by the
    // host's view or a task's details
    const questionKey = dialogId ?? agent?.question?.text ?? null;
    const uncoveredFor = useRef(null);
    useEffect(() => {
        // the threads and the transcript decide the owner: before both are in, every question looks
        // like Main's
        if (!active || !questionKey || questionOwner === undefined || !threads.settled)
            return;
        if (items.length === 0)
            return;
        if (uncoveredFor.current === questionKey || latest.current.activeTab !== questionOwner)
            return;
        uncoveredFor.current = questionKey;
        setStatusTask(null);
        if (hostViewShown.current)
            onClosePaneView?.();
        // keyed on the question only: a later view the user opens stays
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, questionKey, questionOwner, threads.settled, items.length]);
    // An explicit ask to see the question beats an earlier manual choice of tab; the draft stays
    // stored and comes back with its tab
    const revealed = useRef(revealSeq);
    useEffect(() => {
        if (revealed.current === revealSeq)
            return;
        // no question to show (or none yet): the passive rule above covers a later one
        if (questionOwner === undefined) {
            revealed.current = revealSeq;
            return;
        }
        if (questionOwner && !listed.some((x) => x.id === questionOwner && !x.closed))
            return;
        revealed.current = revealSeq;
        if (latest.current.activeTab !== questionOwner)
            openThreadIn(questionOwner);
        else {
            setStatusTask(null);
            if (hostViewShown.current)
                onClosePaneView?.();
        }
        // same reasons as the effect above
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [revealSeq, questionOwner, listed]);
    const viewTab = openId === DRAFT_THREAD ? null : (openId ?? null);
    // A stop in another tab ends the task of this one: the ends come from the whole transcript,
    // the launches and details from the tab's own messages
    const endedTasks = useMemo(() => [...endedIds(state.messages, state.endedTasks)], [state.messages, state.endedTasks]);
    // The pills above the composer belong to the tab: the messages of its items only
    const tabMessages = useMemo(() => {
        if (!threads.enabled)
            return state.messages;
        if (activeTab === DRAFT_THREAD)
            return [];
        const own = viewTab ? (routed.byThread.get(viewTab) ?? NO_ITEMS) : routed.main;
        return own.flatMap((item) => item.kind === 'thread'
            ? []
            : item.kind === 'answer'
                ? [...item.parts, ...(item.result ? [item.result] : [])]
                : [item]);
    }, [threads.enabled, state.messages, activeTab, viewTab, routed]);
    // The messages the agent holds, routed like the delivered ones (header, tag, bound sender,
    // merges): they wait in the queue of the tab the delivery will land in
    const heldByTab = useMemo(() => heldByThread(agent?.held ?? [], threadList, threads.overrides), [agent?.held, threadList, threads.overrides]);
    // The threads that get a tab: open, used (or open now, opened from an answer, holding a
    // message), and not merged into another one
    const tabThreads = useMemo(() => visibleThreadTabs(listed, routed.byThread, { active: openId, held: heldByTab }), [listed, routed.byThread, openId, heldByTab]);
    const closedThreads = useMemo(() => listed.filter((x) => x.closed), [listed]);
    // What each tab needs from the user: a question, the queue, a missing answer, the work, a new one
    const tabStates = useMemo(() => sortThreadTabs(tabThreads.map((thread) => threadTabState({
        thread,
        items: routed.byThread.get(thread.id) ?? NO_ITEMS,
        questionHere: questionOwner === thread.id,
        workingHere: busy && lastThread === thread.id,
        queued: heldByTab.get(thread.id)?.length ?? 0,
        tags,
    }))), [tabThreads, routed.byThread, questionOwner, lastThread, busy, heldByTab, tags]);
    const sideList = threads.enabled && threadLayout === 'side' && rowWidth >= SIDE_LIST_PANE;
    // The side panel also holds the agent's plan and background work (all of its threads): when the
    // pane has the room and the user has not hidden the panel; else they stay in the conversation
    const sideRoom = rowWidth >= SIDE_LIST_PANE && (!threads.enabled || threadLayout === 'side');
    const planSide = sideRoom && !planInChat;
    const workSide = sideRoom && !backgroundInChat;
    const hasPlan = useMemo(() => chatPlan(state.messages).length > 0, [state.messages]);
    const hasWork = useMemo(() => chatPills(state.messages, state.sub, state.endedTasks).length > 0, [state.messages, state.sub, state.endedTasks]);
    const sideActivity = !!chatId && ((planSide && hasPlan) || (workSide && hasWork));
    // Read what the open thread shows, while the pane is on screen
    const { update: updateThread } = threads;
    useEffect(() => {
        if (!openThread || !active)
            return;
        const latest = Math.max(0, ...threadItems.map((i) => itemTime(i) ?? 0));
        if (latest > openThread.readAt)
            void updateThread(openThread.id, { readAt: latest }).catch(() => { });
    }, [openThread, threadItems, active, updateThread]);
    // The open thread's messages may lie before the loaded tail: load pages back to its start
    const earliest = useMemo(() => {
        for (const m of state.messages)
            if ((m.kind === 'user' || m.kind === 'assistant') && m.ts)
                return m.ts;
        return undefined;
    }, [state.messages]);
    // a thread merged into the open one may start earlier
    const openStart = openThread
        ? Math.min(...threadList
            .filter((x) => threadTarget(x.id, threadList, threads.overrides) === openThread.id)
            .map((x) => x.createdAt))
        : 0;
    const needsOlder = !!openThread && !!state.older?.more && earliest !== undefined && earliest > openStart;
    useEffect(() => {
        if (needsOlder)
            loadOlder();
    }, [needsOlder, loadOlder]);
    const replies = useMemo(() => ({ reply: setQuote, openThread: threads.enabled ? openFromAnswer : undefined }), 
    // openFromAnswer reads only stable setters and the create call
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [threads.enabled, threads.create]);
    const threadListRef = useRef(null);
    const threadContentRef = useRef(null);
    // another thread, a reopened panel or back from the Status view (a new log element) starts at its end
    const threadLog = useFollowLog(threadListRef, threadContentRef, `${openId}:${!statusView}`, {
        initial: panePlaceOf(pane.id, `thread:${openId}`),
        save: (place) => keepPanePlace(pane.id, `thread:${openId}`, place),
    });
    useLayoutEffect(threadLog.keep, [threadItems, showSteps, threadLog.keep]);
    useEffect(() => {
        if (quote)
            inputRef.current?.focus();
    }, [quote]);
    // Esc, like the key in the TUI
    const stopTurn = () => {
        setError(pressKeys(pane.id, '\x1b') ? null : notConnected);
    };
    // The state word is the shared vocabulary; a dialog or question that waits beats the listed state
    const headerState = prompting || agent?.question ? 'needs-input' : (agent?.displayState ?? 'idle');
    const glyph = stateGlyph(headerState, labels.shell.displayStates);
    // Failed: why, from the row, else the last tool result that was an error
    const failure = useMemo(() => {
        if (headerState !== 'failed')
            return null;
        const fromRow = agent?.result?.trim() || agent?.detail?.trim();
        if (fromRow)
            return fromRow;
        for (let i = state.messages.length - 1; i >= 0; i--) {
            const m = state.messages[i];
            if (m.kind !== 'assistant')
                continue;
            for (let j = m.blocks.length - 1; j >= 0; j--) {
                const b = m.blocks[j];
                if (b.type === 'tool' && b.isError && b.result?.trim())
                    return b.result.trim();
            }
        }
        return '';
    }, [headerState, agent?.result, agent?.detail, state.messages]);
    // The working directory and model are not in the header: they sit in the pane menu (copy)
    const copy = (value) => void navigator.clipboard?.writeText(value);
    const projectTag = pane.cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? null;
    const detailItems = [
        {
            label: pane.cwd,
            title: t.copyPathTitle,
            icon: _jsx(FolderOpen, { size: 12 }),
            run: () => copy(pane.cwd),
        },
        ...(state.model
            ? [
                {
                    label: state.model,
                    title: t.copyModelTitle,
                    icon: _jsx(Cpu, { size: 12 }),
                    run: () => copy(state.model ?? ''),
                },
            ]
            : []),
        ...(handoff.supported ? [handoff.menuItem] : []),
    ];
    // A narrow header stays one line: its view toggles move into the ⋯ menu (as in the terminal pane)
    const narrowItems = narrowPane
        ? [
            {
                label: showSteps ? t.hideStepsTitle : t.showSteps,
                icon: _jsx(ListTree, { size: 12 }),
                run: onToggleSteps,
            },
            {
                label: promptsOnly ? t.showAnswersTitle : t.promptsOnly,
                icon: _jsx(MessagesSquare, { size: 12 }),
                run: togglePromptsOnly,
                disabled: !sessionId,
            },
            { label: t.terminalView, icon: _jsx(SquareTerminal, { size: 12 }), run: onShowTerminal },
            ...(onMaximize
                ? [{ label: t.moveToItsOwnTab, icon: _jsx(Maximize2, { size: 12 }), run: onMaximize }]
                : []),
        ]
        : [];
    // the threads' tab row (setting) or their controls in the list head / pane header
    const threadBar = (variant) => (_jsx(ThreadTabs, { status: threads.status, tabs: tabStates, closed: closedThreads, tasks: threads.tasks, activeId: openId, draft: activeTab === DRAFT_THREAD, onSelect: pickTab, onRetry: () => threads.reload(), onNewTask: (task) => threads
            .create({ task })
            .then((made) => openThreadIn(made.id))
            .catch((e) => setError(e.message)), onNewFree: () => pickTab(DRAFT_THREAD), onClose: (id, closed) => threads.update(id, { closed }).catch((e) => setError(e.message)), onRename: (id, name) => threads.update(id, { name }).catch((e) => setError(e.message)), canUndo: threads.canUndo, onUndo: threads.undoTidy && (() => threads.undoTidy?.().catch((e) => setError(e.message))), onShowStatus: statusAvailable ? setStatusTask : undefined, mainQuestion: questionOwner === null, layout: threadLayout, onLayout: setThreadLayout, sideShown: sideList, variant: variant }));
    // without the tab row and without the list beside the chat, the controls sit in the pane header
    const headerThreads = threads.enabled && !threadTabs && !sideList;
    const threadKeys = (e) => {
        if (!threads.enabled)
            return;
        if (isThreadKey(e, 'KeyN')) {
            e.preventDefault();
            pickTab(DRAFT_THREAD);
        }
        else if (isThreadKey(e, 'KeyB')) {
            e.preventDefault();
            setThreadLayout(threadLayout === 'side' ? 'tabs' : 'side');
        }
    };
    const paneDrop = draftReady &&
        uploads &&
        imageDropHandlers((files) => setImages((prev) => [...prev, ...files]), (list) => attachableFiles(list, uploads.attachmentExtensions));
    const view = (_jsxs("div", { className: `flex flex-col h-full min-h-0 bg-gray-950 border rounded-lg overflow-hidden ${focused
            ? 'border-blue-300 ring-2 ring-blue-300/70'
            : active
                ? 'border-blue-400/40'
                : 'border-gray-800'}`, onMouseDown: onFocus, onKeyDown: threadKeys, ref: paneRef, "data-agent-pane": pane.id, "data-chat-pane": true, "data-open-cwd": pane.cwd, "data-pane-active": active, ...(paneDrop && {
            onDragOver: paneDrop.onDragOver,
            onPaste: paneDrop.onPaste,
            // a file let go elsewhere on the panel is dropped, not opened by the window
            onDrop: paneDrop.onDrop,
        }), children: [_jsxs("div", { ...headerProps, ref: headRef, className: `flex flex-nowrap items-center gap-x-1.5 h-8 px-2 border-b text-xs shrink-0 bg-gray-900 border-gray-800 ${headerProps?.draggable ? 'cursor-grab active:cursor-grabbing' : ''} ${headerProps?.className ?? ''}`, children: [_jsx(MessageSquare, { size: 13, "aria-hidden": true, className: "text-blue-300 shrink-0" }), _jsx("span", { className: `font-medium text-gray-200 truncate ${narrowPane ? 'min-w-0' : 'min-w-[9rem]'}`, title: pane.name, children: pane.name }), harness !== 'claude' && !narrowPane && (_jsx("span", { className: "shrink-0 px-1 rounded border border-gray-700 text-[10px] text-gray-400", children: harnessName })), projectTag && !narrowPane && (_jsx("span", { className: "shrink-0 max-w-[10rem] truncate px-1 rounded border border-gray-700 text-[10px] text-gray-400", title: pane.cwd, "data-open-path": pane.cwd, "data-project-tag": true, children: projectTag })), connected ? (_jsxs("span", { className: `shrink-0 flex items-center gap-1 ${glyph.className}`, "data-pane-state": headerState, title: narrowPane ? glyph.label : undefined, children: [_jsx(glyph.Icon, { size: 12, "aria-hidden": true, className: glyph.animate ? 'animate-spin motion-reduce:animate-none' : '' }), _jsx("span", { className: narrowPane ? 'sr-only' : '', children: glyph.label })] })) : (_jsx("span", { className: "shrink-0 text-amber-300", children: t.statusDisconnected })), !connected && (_jsxs("button", { type: "button", onClick: () => {
                            setError(null);
                            if (!reattachPane(pane.id))
                                setError(t.noTerminalToReattach);
                        }, className: "shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] text-amber-100 bg-amber-500/15 border border-amber-400/40 hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-blue-400", title: t.reattachTitle, children: [_jsx(RefreshCw, { size: 11, "aria-hidden": true }), t.reattach] })), meta && (_jsx("div", { className: "flex items-center gap-x-2 min-w-0 overflow-hidden text-[11px] text-gray-400", children: meta })), _jsx("span", { className: "flex-1" }), headerThreads && threadBar('controls'), _jsx(HandoffResetButton, { control: handoff, compact: narrowPane, onMouseDown: keepFocus }), hostActions?.(narrowPane), !narrowPane && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", onClick: onToggleSteps, onMouseDown: keepFocus, className: `${iconBtn} ${showSteps ? 'text-blue-300' : ''}`, title: showSteps ? t.hideStepsTitle : t.showStepsTitle, "aria-label": t.showSteps, "aria-pressed": showSteps, children: _jsx(ListTree, { size: 13 }) }), _jsx("button", { type: "button", onClick: togglePromptsOnly, onMouseDown: keepFocus, disabled: !sessionId, className: `${iconBtn} ${promptsOnly ? 'text-blue-300' : ''}`, title: promptsOnly ? t.showAnswersTitle : t.promptsOnlyTitle, "aria-label": t.promptsOnly, "aria-pressed": promptsOnly, children: _jsx(MessagesSquare, { size: 13 }) })] })), busy && connected && (_jsx("button", { type: "button", onClick: stopTurn, onMouseDown: keepFocus, className: iconBtn, title: t.stopTurnTitle, "aria-label": t.stopTurn, children: _jsx(Square, { size: 13 }) })), !narrowPane && (_jsx(_Fragment, { children: _jsx("button", { type: "button", onClick: onShowTerminal, onMouseDown: keepFocus, className: iconBtn, title: t.terminalViewTitle, "aria-label": t.terminalView, children: _jsx(SquareTerminal, { size: 14 }) }) })), _jsx(PaneMenu, { items: [...narrowItems, ...detailItems], buttonClassName: iconBtn, onButtonMouseDown: keepFocus, iconSize: 13 }), onMaximize && !narrowPane && (_jsx("button", { type: "button", onClick: onMaximize, onMouseDown: keepFocus, className: iconBtn, title: t.ownTab, "aria-label": t.moveToItsOwnTab, children: _jsx(Maximize2, { size: 13 }) })), _jsx("button", { type: "button", onClick: onClose, onMouseDown: keepFocus, className: iconBtn, title: t.closeAgentTitle, "aria-label": t.closeNamed(pane.name), children: _jsx(X, { size: 14 }) })] }), _jsx(HandoffResetNotice, { control: handoff }), _jsx(HandoffResetDialog, { control: handoff }), threads.enabled && threadTabs && threadBar('strip'), threads.enabled && !threadTabs && threads.status === 'error' && (_jsx(ThreadsFailed, { onRetry: () => threads.reload() })), _jsxs("div", { ref: rowRef, className: "flex flex-1 min-h-0", children: [(sideList || sideActivity) && (_jsxs("div", { "data-side-panel": true, className: "flex w-60 shrink-0 flex-col border-r border-gray-800 bg-gray-900/40", children: [sideList && (_jsxs("nav", { "aria-label": t.threads, "data-thread-side": true, className: "flex min-h-0 flex-1 flex-col", children: [!threadTabs && (_jsxs("div", { "data-thread-head": true, className: "flex h-8 shrink-0 items-center gap-1 border-b border-gray-800 pl-3 pr-1 text-xs", children: [_jsx("span", { className: "min-w-0 flex-1 truncate font-medium text-gray-300", children: t.threads }), threadBar('controls')] })), _jsx(ThreadList, { tabs: tabStates, closed: closedThreads, activeId: activeTab === DRAFT_THREAD ? DRAFT_THREAD : openId, mainQuestion: questionOwner === null, onSelect: pickTab, onReopen: (id) => threads
                                            .update(id, { closed: false })
                                            .then(() => openThreadIn(id))
                                            .catch((e) => setError(e.message)), ...(!threadTabs && {
                                            onRename: (id, name) => threads.update(id, { name }).catch((e) => setError(e.message)),
                                            onClose: (id) => threads.update(id, { closed: true }).catch((e) => setError(e.message)),
                                            onShowStatus: statusAvailable ? setStatusTask : undefined,
                                        }) })] })), sideActivity && chatId && (_jsx("div", { className: `flex min-h-0 flex-col ${sideList ? 'max-h-[50%] shrink-0 border-t border-gray-800' : 'flex-1'}`, children: _jsx(ChatActivity, { side: true, chatId: chatId, messages: state.messages, sub: state.sub, busy: false, endedTasks: endedTasks, showPlan: planSide, showWork: workSide }) }))] })), _jsxs("div", { className: "relative flex-1 min-w-0 min-h-0 flex flex-col", children: [hostView && !statusTask && (_jsx("div", { "data-pane-view": true, className: "absolute inset-0 z-30 flex flex-col bg-gray-950", children: paneView })), statusView && (_jsxs("div", { "data-pane-status": true, className: "absolute inset-0 z-40 flex flex-col bg-gray-950", onKeyDown: (e) => {
                                    // a host view that took its Esc (its own back) leaves it alone
                                    if (e.key !== 'Escape' || e.defaultPrevented)
                                        return;
                                    e.preventDefault();
                                    closeStatus();
                                }, children: [_jsxs("div", { className: "flex h-8 shrink-0 items-center gap-1.5 border-b border-gray-800 px-2 text-xs", children: [_jsx("button", { type: "button", onClick: closeStatus, "aria-label": t.backToThread, title: t.backToThread, className: "rounded px-1 text-gray-400 hover:bg-gray-800 hover:text-gray-200 focus-visible:outline-2 focus-visible:outline-blue-400", children: _jsx(ArrowLeft, { size: 12, "aria-hidden": true }) }), _jsx(Layers, { size: 12, "aria-hidden": true, className: "shrink-0 text-blue-300" }), _jsx("span", { className: "min-w-0 truncate font-medium text-gray-200", children: statusTaskTitle ? t.statusOf(statusTaskTitle) : t.statusList })] }), _jsx("div", { className: "flex min-h-0 flex-1 flex-col", children: statusView })] })), _jsxs("div", { "data-thread-panel": "main", className: `relative flex-1 min-w-0 min-h-0 flex flex-col ${activeTab ? 'hidden' : ''}`, children: [starts.length > 0 && (_jsxs("div", { className: "shrink-0 border-b border-gray-800 bg-gray-900/60 text-xs", children: [_jsxs("button", { type: "button", onClick: () => setStartsOpen((o) => !o), className: "flex w-full items-center gap-1 px-3 py-1 text-gray-400 hover:text-gray-200", "aria-expanded": startsOpen, "data-chat-starts": true, children: [_jsx(ChevronRight, { size: 12, "aria-hidden": true, className: `transition-transform ${startsOpen ? 'rotate-90' : ''}` }), t.startPrompts(starts.length), _jsx("span", { className: "text-gray-600", children: t.startPromptsHint })] }), startsOpen && (_jsx("ol", { className: "max-h-40 overflow-y-auto pb-1", children: starts.map((m, i) => (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => jumpTo(m.key), className: "block w-full truncate px-3 py-0.5 pl-7 text-left text-gray-300 hover:bg-gray-800 hover:text-white", title: m.text, children: [_jsxs("span", { className: "mr-1.5 text-gray-600", children: [i + 1, "."] }), splitImages(m.text).text || m.text] }) }, m.key))) }))] })), _jsx("div", { ref: listRef, role: "log", "aria-label": t.chatLog(pane.name), className: "flex-1 min-h-0 overflow-y-auto [overflow-anchor:none] px-3 sm:px-4 py-2", onWheel: mainLog.onWheel, onScroll: (e) => {
                                            mainLog.onScroll();
                                            if (e.currentTarget.scrollTop < LOAD_OLDER_PX)
                                                loadOlder();
                                        }, children: _jsxs("div", { ref: contentRef, children: [state.older?.more && (_jsx("div", { className: "flex justify-center py-2", role: "status", children: loadingOlder ? (_jsx("span", { className: "text-xs text-gray-500", children: t.loadingEarlier })) : (_jsx("button", { type: "button", onClick: loadOlder, className: "text-xs text-gray-400 hover:text-gray-200 underline-offset-2 hover:underline", children: t.loadEarlier })) })), state.messages.length === 0 && (_jsx("div", { className: "h-full flex items-center justify-center text-sm text-gray-500", children: startFailure
                                                        ? t.startFailed(harnessName, startFailure)
                                                        : sessionId
                                                            ? t.emptyChat(harnessName, !!uploads)
                                                            : t.waitingForSession(harnessName) })), _jsxs(ChatFileContext.Provider, { value: pane.cwd, children: [_jsx(ChatRepliesContext.Provider, { value: replies, children: _jsx(ThreadLog, { items: shown, threads: listed, byThread: routed.byThread, onOpenThread: openThreadIn, showSteps: showSteps, harness: harnessName, model: state.model, live: isLive, held: heldByTab.get('main') }) }), workingCard && !promptsOnly && !lastThread && (_jsx(ChatItemView, { item: null, showSteps: showSteps, live: true, harness: harnessName, model: state.model }))] })] }) }), mainLog.unseen && _jsx(NewMessages, { onClick: mainLog.toEnd }), questionSlot(null)] }), activeTab && (_jsxs("div", { "data-thread-panel": openId ?? DRAFT_THREAD, className: "relative flex min-h-0 min-w-0 flex-1 flex-col", children: [_jsx("div", { ref: threadListRef, role: "log", "aria-label": openThread ? threadTitle(openThread.name) : t.threads, className: "min-h-20 flex-1 overflow-y-auto [overflow-anchor:none] px-3 py-1 sm:px-4", onScroll: threadLog.onScroll, onWheel: threadLog.onWheel, children: _jsxs("div", { ref: threadContentRef, children: [needsOlder && (_jsx("div", { role: "status", className: "py-2 text-center text-xs text-gray-500", children: t.loadingThreadHistory })), threadParent && (_jsx("div", { className: "opacity-70", "data-thread-parent": true, children: _jsx(ChatItemView, { item: threadParent, showSteps: false, harness: harnessName, model: state.model }) })), _jsx(ChatFileContext.Provider, { value: pane.cwd, children: _jsxs(ChatRepliesContext.Provider, { value: replies, children: [_jsx(ThreadLog, { items: threadItems, threads: listed, byThread: routed.byThread, onOpenThread: openThreadIn, showSteps: showSteps, harness: harnessName, model: state.model, live: isLive, origin: openThread?.origin, noAnswerAt: noAnswerSince(threadItems, tags), held: openId ? heldByTab.get(openId) : undefined }), workingCard && openThread && lastThread === openThread.id && (_jsx(ChatItemView, { item: null, showSteps: showSteps, live: true, harness: harnessName, model: state.model }))] }) }), openThread && threadItems.length === 0 && !threadParent && (_jsx("p", { className: "py-3 text-xs text-gray-500", children: t.firstThreadMessage(openThread.tag) })), !openThread && (_jsx("p", { className: "py-3 text-xs text-gray-500", children: t.threadWithoutTaskHint }))] }) }), threadLog.unseen && _jsx(NewMessages, { onClick: threadLog.toEnd }), questionSlot(openId), openThread?.binding && (_jsx("div", { className: "shrink-0 px-2 pb-1 text-[11px] text-gray-500", children: _jsx("span", { className: "truncate", children: t.boundTo(openThread.repo ?? null) }) }))] })), _jsxs("div", { className: "shrink-0 border-t border-gray-800 p-2", children: [failure !== null && (_jsxs("section", { role: "alert", "aria-label": glyph.label, "data-failure-card": true, className: "mb-2 flex gap-2 rounded-md border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm", children: [_jsx(TriangleAlert, { size: 14, "aria-hidden": true, className: "mt-0.5 shrink-0 text-red-300" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "text-xs font-medium text-red-200", children: glyph.label }), failure && (_jsx("p", { className: "mt-0.5 max-h-32 max-w-[60ch] overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] text-gray-200", children: failure })), _jsxs("div", { className: "mt-2 flex flex-wrap gap-1.5", children: [FAILURE_ACTIONS.flatMap((id) => rowActions?.find((a) => a.id === id) ?? []).map((a) => (_jsx("button", { type: "button", disabled: a.disabled, onClick: a.onSelect, className: "rounded border border-red-400/40 bg-gray-900 px-2 py-1 text-xs text-gray-100 hover:bg-red-500/20 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50", children: a.label }, a.id))), _jsx("button", { type: "button", onClick: onShowTerminal, className: "rounded border border-red-400/40 bg-gray-900 px-2 py-1 text-xs text-gray-100 hover:bg-red-500/20 focus-visible:outline-2 focus-visible:outline-blue-400", children: t.showLog })] })] })] })), recap && (_jsxs("section", { "aria-label": t.recap, "data-chat-recap": true, className: "mb-2 flex gap-2 rounded-md border border-gray-700/70 bg-gray-900/70 px-3 py-2 text-sm text-gray-300", children: [_jsx(History, { size: 14, "aria-hidden": true, className: "mt-0.5 shrink-0 text-gray-500" }), _jsxs("p", { className: "max-h-24 min-w-0 overflow-y-auto whitespace-pre-wrap", children: [_jsx("span", { className: "text-gray-500", children: t.recapPrefix }), recap.text] })] })), prompt !== null && !dialog && (_jsxs("div", { role: "status", className: "mb-2 rounded-md border border-amber-400/40 bg-amber-500/10 p-2", children: [_jsx("div", { className: "text-xs font-medium text-amber-200", children: t.agentAskingPrompt }), _jsx("pre", { className: "mt-1 max-h-48 overflow-auto whitespace-pre-wrap text-xs text-gray-200 font-mono", children: prompt }), choices.length > 0 && (_jsx("div", { className: "mt-2 flex flex-wrap gap-1.5", children: choices.map((c) => (_jsxs("button", { type: "button", disabled: !connected, onClick: () => answerPrompt(String(c.number)), className: "rounded border border-amber-400/40 bg-gray-900 px-2 py-1 text-xs text-gray-100 hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50", children: [c.number, ". ", c.label] }, c.number))) }))] })), question && questionOwner === viewTab && activeTab !== DRAFT_THREAD && (_jsxs("button", { type: "button", "data-question-banner": true, onClick: () => inputRef.current?.focus(), className: "mb-2 flex w-full items-start gap-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1.5 text-left text-xs text-amber-100 hover:bg-amber-500/15 focus-visible:outline-2 focus-visible:outline-blue-400", children: [_jsx(MessageSquare, { size: 13, "aria-hidden": true, className: "mt-0.5 shrink-0 text-amber-300" }), _jsx("span", { className: "min-w-0 flex-1 whitespace-pre-wrap", children: question.text }), question.source === 'prose' && (_jsx("span", { className: "shrink-0 text-gray-500", children: t.fromAnswerText }))] })), chatId && (_jsx(ChatActivity, { chatId: chatId, messages: tabMessages, sub: state.sub, busy: busy, endedTasks: endedTasks, showPlan: !planSide, showWork: !workSide })), openError && (_jsxs("div", { role: "alert", className: "mb-1 flex items-center gap-2 text-xs text-red-300", children: [_jsx("span", { className: "min-w-0", children: t.uiViewFailed(openError) }), _jsx("button", { type: "button", onClick: () => (setOpenError(null), setGeneration((g) => g + 1)), className: "shrink-0 rounded border border-red-400/40 px-2 py-0.5 text-red-200 hover:bg-red-500/10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-red-300", children: t.tryAgain })] })), error && (_jsx("div", { role: "alert", className: "mb-1 text-xs text-red-300", children: error })), quote && _jsx(QuoteChip, { quote: quote, onRemove: () => setQuote(null) }), threads.enabled && (_jsxs("div", { "data-composer-target": true, className: "mb-1 truncate text-[11px] text-gray-500", children: [t.toTarget, ' ', _jsx("strong", { className: "font-semibold text-gray-300", children: openThread
                                                    ? threadTitle(openThread.name)
                                                    : activeTab === DRAFT_THREAD
                                                        ? t.newThread
                                                        : t.tabMain })] })), draftStorageFailed && (_jsx("p", { role: "status", className: "text-xs text-amber-300", children: t.draftStorageFailed })), draftHistoryEvicted && (_jsx("p", { role: "status", className: "text-xs text-amber-300", children: t.promptHistoryEvicted })), _jsx(ChatComposer, { chatId: chatId, value: text, onChange: (next) => {
                                            resend.current = null;
                                            setText(next);
                                        }, onSubmit: submit, recoveryScope: `${draftScope}:${latest.current.key}`, submitButton: _jsxs("button", { type: "submit", disabled: sending || !connected || !draftReady, className: "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50", "aria-label": t.sendMessage, children: [_jsx(Send, { size: 13, "aria-hidden": true }), _jsx("span", { className: "hidden sm:inline", children: t.send })] }), onStop: stopTurn, busy: busy, disabled: !connected, submitKey: submitKey, history: activeTab ? threadHistory : history, placeholders: composerPlaceholders, commands: state.commands, agents: state.agents, suggestion: suggestion?.text, suggestionCut: suggestion?.truncated, takeSuggestion: () => takePaneSuggestion(pane.id), inputRef: inputRef, pinMax: composerMaxHeight }), uploads && (_jsx(ImageAttachments, { images: images, onChange: setImages, disabled: sending || !connected || !draftReady, files: uploads.attachmentExtensions }))] })] })] }), chatId && (_jsxs("div", { "data-chat-footer": true, 
                // under the main chat and the threads panel; empty until the status loads
                className: "hidden shrink-0 items-end gap-3 border-t border-gray-800 px-2 pb-2 has-[button]:flex has-[[data-chat-status]]:flex", children: [_jsx("div", { className: "flex-1 min-w-0", children: _jsx(ChatStatusLine, { chatId: chatId, turns: turns, visible: active, paused: streamDown, picker: (harness === 'claude' || harness === 'omp') && (_jsx(ModelEffortPicker, { harness: harness, model: "", effort: "", keepLabel: t.keepCurrent, currentModel: state.model, currentEffort: state.effort, placement: "up", disabled: busy || !connected, onPick: switchModel, title: busy
                                    ? t.switchModelBusy
                                    : t.switchModel(harness === 'omp' ? '/switch, /effort' : '/model, /effort') })) }) }), _jsx("div", { className: "mt-2", children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(ChatArtifactsButton, { artifacts: artifacts, onOpen: () => openArtifacts('artifacts') }), _jsx(ChatBtwButton, { btw: btw, onOpen: () => openArtifacts('btw') })] }) })] })), artifactsOpen && (chatId || btw) && (_jsx(ChatArtifactsModal, { chatId: chatId, cwd: pane.cwd, title: pane.name, artifacts: artifacts, btwSessionId: btwSessionId, btwPane: btwSessionId
                    ? {
                        run: btwPane.run,
                        loading: btwPane.loading,
                        blocked: btwBlocked,
                        ask: askBtw,
                        load: loadBtw,
                    }
                    : undefined, tab: artifactsTab, onTab: setArtifactsTab, onClose: () => setArtifactsOpen(false) }))] }));
    // tool results load their images from this chat
    return (_jsx(ChatIdContext.Provider, { value: chatId, children: _jsx(ChatTagsContext.Provider, { value: tags, children: view }) }));
};
