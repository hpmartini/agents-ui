import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, ChevronRight, Clock, FolderGit2, Inbox, Layers, Loader2, MessageCircleQuestion, MessageSquare, MessagesSquare, MoreHorizontal, Pencil, Plus, Quote, PanelLeft, RotateCcw, Search, Undo2, X, } from 'lucide-react';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { entryKey, hhmm, itemTime, noAnswerSince, stripTag, threadNeed, threadTitle, unreadCount, } from '../../../utils/chatThreads';
import { relativeTime } from '../../../utils/chatHistory';
import { clampMenuPosition } from '../../../utils/menuPosition';
import { isMac } from '../../../utils/platform';
import { ChatItemView, ChatTagsContext, UserMessage } from './ChatMessages';
import { TopicChip } from './ChatTopics';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-blue-400';
const smallBtn = `inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-gray-400 hover:bg-gray-800 hover:text-white ${focusRing}`;
// Threads made elsewhere (Instruct on a status card) and report changes show up within this
const POLL_MS = 15_000;
// On screen: a thread opened or a tidy-up done by the orchestrator's CLI shows within this (AC-6: 3 s)
const LIVE_POLL_MS = 2_000;
/** Threads of the pane's session from the host; `orchestrator` null: no threads for it */
export function useChatThreads(session, active = false) {
    const api = useTransport().threads;
    const [list, setList] = useState(null);
    // an unchanged poll keeps the list: routing and the open thread's log stay as they are
    const keep = useCallback((next) => setList((l) => {
        // a reply without `orchestrator` (undo) must not take the panel away; null does
        const orchestrator = next.orchestrator === undefined ? (l?.orchestrator ?? null) : next.orchestrator;
        const full = { ...next, orchestrator };
        return l && JSON.stringify(l) === JSON.stringify(full) ? l : full;
    }), []);
    const [status, setStatus] = useState('loading');
    // no orchestrator: nothing to poll for
    const noThreads = useRef(false);
    // the session shown now: an answer for the one before (tab switch) is dropped
    const current = useRef(session);
    current.current = session;
    const load = useCallback((quiet = false) => {
        if (!api || !session || noThreads.current)
            return;
        if (!quiet)
            setStatus('loading');
        api
            .fetchThreads(session)
            .then((l) => {
            if (current.current !== session)
                return;
            noThreads.current = !l.orchestrator;
            keep(l);
            setStatus('ready');
        })
            // the last list stays known: the panel shows the error and recovers on the next poll
            .catch(() => current.current === session && setStatus('error'));
    }, [api, session, keep]);
    useEffect(() => {
        noThreads.current = false;
        setList(null);
        if (!api || !session)
            return;
        load();
    }, [api, session, load]);
    useEffect(() => {
        if (!api || !session)
            return;
        const t = window.setInterval(() => load(true), active ? LIVE_POLL_MS : POLL_MS);
        return () => window.clearInterval(t);
    }, [api, session, load, active]);
    const put = useCallback((thread) => setList((l) => l
        ? {
            ...l,
            threads: l.threads.some((t) => t.id === thread.id)
                ? l.threads.map((t) => (t.id === thread.id ? thread : t))
                : [...l.threads, thread],
        }
        : l), []);
    const create = useCallback(async (body) => {
        if (!api || !session)
            throw new Error('no threads');
        const thread = await api.createThread(session, body);
        if (current.current === session)
            put(thread);
        return thread;
    }, [api, session, put]);
    const update = useCallback(async (id, patch) => {
        if (!api || !session)
            return;
        const thread = await api.updateThread(session, id, patch);
        if (current.current === session)
            put(thread);
    }, [api, session, put]);
    const undoApi = api?.undoTidy;
    const undoTidy = useCallback(async () => {
        if (!undoApi || !session)
            return;
        const l = await undoApi(session);
        // an undo answered after a tab switch belongs to the session before
        if (current.current === session)
            keep(l);
    }, [undoApi, session, keep]);
    // topic steps: the list after the step replaces ours; the host's last step is what "Undo"
    // takes back (after a reload too); closing the note hides only that step
    const [hiddenStep, setHiddenStep] = useState(null);
    useEffect(() => setHiddenStep(null), [session]);
    const lastOp = list?.topics?.lastOp ?? null;
    const step = lastOp && lastOp.id !== hiddenStep ? lastOp : null;
    const clearStep = useCallback(() => setHiddenStep(lastOp?.id ?? null), [lastOp]);
    const assignApi = api?.assignTopic;
    const suggestionApi = api?.topicSuggestion;
    const undoStepApi = api?.undoTopicStep;
    const topicStep = useCallback(async (run) => {
        if (!session)
            return;
        const r = await run(session);
        if (current.current !== session)
            return;
        const { op: _op, ...l } = r;
        keep(l);
    }, [session, keep]);
    const assignTopic = useCallback((key, to) => topicStep((s) => assignApi(s, key, to)), [assignApi, topicStep]);
    const answerSuggestion = useCallback((id, action) => topicStep((s) => suggestionApi(s, id, action)), [suggestionApi, topicStep]);
    const undoStep = useCallback((id) => topicStep((s) => undoStepApi(s, id)), [undoStepApi, topicStep]);
    // only a known orchestrator chat gets the tabs: other panes never flash them while loading
    const enabled = !!list?.orchestrator;
    return {
        enabled,
        /** The routing is known: the first list is in (or there is no host list to wait for) */
        settled: !api || !session || list !== null,
        status,
        threads: list?.threads ?? [],
        tasks: list?.tasks ?? [],
        overrides: list?.overrides,
        canUndo: !!list?.canUndo,
        /** undefined: the host cannot undo a tidy-up */
        undoTidy: undoApi ? undoTidy : undefined,
        reload: load,
        create,
        update,
        /** The host's topic layer; undefined: no topics (no chips, no suggestions) */
        topics: assignApi && list?.topics ? list.topics : undefined,
        assignTopic: assignApi ? assignTopic : undefined,
        answerSuggestion: suggestionApi ? answerSuggestion : undefined,
        /** The host's last topic step (until undone, replaced or closed) */
        step,
        clearStep,
        undoStep: undoStepApi ? undoStep : undefined,
    };
}
const threadName = (t) => threadTitle(t.name);
/**
 * A typed thread name: "Project · Task" sets both parts, a name without " · " is the task and
 * keeps the project. null for an empty name (cancel)
 */
export function parseThreadName(text, was) {
    const value = text.replace(/\s+/g, ' ').trim();
    if (!value)
        return null;
    const at = value.indexOf(' · ');
    const project = at > 0 ? value.slice(0, at).trim() : '';
    const task = at > 0 ? value.slice(at + 3).trim() : '';
    return project && task ? { project, task } : { project: was.project, task: value };
}
/** Inline name field: Enter or leaving the field saves, Esc cancels; null = nothing to save */
const RenameField = ({ thread, onDone }) => {
    const t = useLabels().terminal;
    // Enter and Esc unmount the field, whose blur must not save a second time
    const done = useRef(false);
    const finish = (text) => {
        if (done.current)
            return;
        done.current = true;
        // the field shows the cleaned name: leaving it unchanged saves nothing
        const shown = threadName(thread);
        const name = text === null ? null : parseThreadName(text, thread.name);
        onDone(name && threadTitle(name) !== shown ? name : null);
    };
    return (_jsx("input", { autoFocus: true, defaultValue: threadName(thread), "aria-label": t.threadNameField, title: t.threadNameField, "data-thread-rename": thread.id, onFocus: (e) => e.currentTarget.select(), onKeyDown: (e) => {
            if (e.nativeEvent.isComposing)
                return;
            if (e.key === 'Enter') {
                e.preventDefault();
                finish(e.currentTarget.value);
            }
            else if (e.key === 'Escape') {
                e.preventDefault();
                finish(null);
            }
        }, onBlur: (e) => finish(e.currentTarget.value), className: "min-w-0 flex-1 rounded border border-blue-400/60 bg-gray-900 px-1.5 py-0.5 text-sm text-gray-100 outline-none" }));
};
/** The last message of a thread, else its creation (ms) */
const lastTime = (thread, items) => {
    for (let i = items.length - 1; i >= 0; i--) {
        const ts = itemTime(items[i]);
        if (ts !== undefined)
            return ts;
    }
    return thread.createdAt;
};
/**
 * The state of one thread's tab: what it needs from the user, how long its own message waits
 * without an answer, and how many messages the user has not read.
 */
export function threadTabState(input) {
    const { thread, items, questionHere, workingHere, queued, tags } = input;
    return {
        thread,
        need: threadNeed({ questionHere, workingHere, items, readAt: thread.readAt, queued, tags }),
        noAnswerAt: noAnswerSince(items, tags),
        unread: unreadCount(items, thread.readAt, tags),
        lastAt: lastTime(thread, items),
    };
}
/** What the user waits for first: a question, then the queue, then the missing answer */
const NEED_RANK = {
    question: 0,
    queued: 1,
    'no-answer': 2,
    working: 3,
    unread: 4,
};
/**
 * The tabs in the order they ask for attention: what waits for the user first, the rest in the
 * order they were created.
 */
export function sortThreadTabs(tabs) {
    return [...tabs].sort((a, b) => {
        const ra = a.need === null ? NEED_RANK.unread + 1 : NEED_RANK[a.need];
        const rb = b.need === null ? NEED_RANK.unread + 1 : NEED_RANK[b.need];
        if (ra !== rb)
            return ra - rb;
        return a.thread.createdAt - b.thread.createdAt;
    });
}
const minutesSince = (at) => Math.max(0, Math.floor((Date.now() - at) / 60_000));
/** Whole minutes since `at` (ms), counted on; 0 without a time */
function useMinutesSince(at) {
    const [minutes, setMinutes] = useState(() => (at === null ? 0 : minutesSince(at)));
    useEffect(() => {
        if (at === null)
            return;
        const tick = () => setMinutes(minutesSince(at));
        tick();
        const id = window.setInterval(tick, 60_000);
        return () => window.clearInterval(id);
    }, [at]);
    return minutes;
}
/** The thread list failed to load: in words, with its retry (tab row, or above the chat without it) */
export const ThreadsFailed = ({ onRetry }) => {
    const t = useLabels().terminal;
    return (_jsxs("div", { role: "alert", "data-threads-status": true, className: "m-2 rounded-md border border-red-500/30 bg-red-500/10 p-2.5 text-xs", children: [_jsx("div", { className: "font-medium text-red-200", children: t.threadsFailed }), _jsx("div", { className: "mt-0.5 text-red-200/70", children: t.threadsFailedHint }), _jsxs("button", { type: "button", onClick: onRetry, className: `${smallBtn} mt-1.5 -ml-1.5 text-red-200`, children: [_jsx(RotateCcw, { size: 11, "aria-hidden": true }), t.tryAgain] })] }));
};
/** Under the newest own message of a thread that no answer follows */
const NoAnswerNote = ({ at }) => {
    const t = useLabels().terminal;
    const minutes = useMinutesSince(at);
    return (_jsxs("div", { "data-no-answer": true, className: "-mt-2 mb-3 flex items-center justify-end gap-1 text-[11px] text-amber-300", children: [_jsx(Clock, { size: 11, "aria-hidden": true }), " ", t.noAnswerYet(minutes)] }));
};
/**
 * The state of a tab: its word, its spinner, its dot. The minutes of a waiting answer tick in
 * this tab alone, so the pane does not redraw every minute.
 */
const TabState = React.memo(function TabState({ need, noAnswerAt, unread, compact = false, }) {
    const t = useLabels().terminal;
    const minutes = useMinutesSince(noAnswerAt);
    if (compact && need === 'question')
        return _jsx(MessageCircleQuestion, { size: 13, "aria-hidden": true, className: "shrink-0 text-amber-300" });
    if (compact && need === 'queued')
        return _jsx(Inbox, { size: 12, "aria-hidden": true, className: "shrink-0 text-gray-400" });
    if (compact && need === 'no-answer')
        return (_jsxs("span", { className: "flex shrink-0 items-center gap-0.5 text-[11px] text-amber-300", children: [_jsx(Clock, { size: 11, "aria-hidden": true }), t.tabNoAnswerShort(minutes)] }));
    if (compact && need === 'working')
        return (_jsx(Loader2, { size: 12, "aria-hidden": true, className: "shrink-0 animate-spin text-blue-300 motion-reduce:animate-none" }));
    if (need === 'question')
        return _jsx("span", { className: "shrink-0 text-[11px] text-amber-300", children: t.tabWaitingForYou });
    if (need === 'queued')
        return _jsx("span", { className: "shrink-0 text-[11px] text-gray-400", children: t.tabQueued });
    if (need === 'no-answer')
        return _jsx("span", { className: "shrink-0 text-[11px] text-amber-300", children: t.tabNoAnswer(minutes) });
    if (need === 'working')
        return (_jsxs("span", { className: "flex shrink-0 items-center gap-1 text-[11px] text-blue-300", children: [_jsx(Loader2, { size: 11, "aria-hidden": true, className: "animate-spin motion-reduce:animate-none" }), t.tabWorking] }));
    if (need === 'unread' || unread > 0)
        return (_jsx("span", { "aria-label": t.tabUnread, title: t.tabUnread, className: "h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" }));
    return null;
});
const MENU_W = 180;
/** Chat pane shortcuts: Cmd+Alt (macOS) or Ctrl+Alt with N (new thread) or B (thread list) */
export const isThreadKey = (e, code) => e.code === code &&
    e.altKey &&
    !e.shiftKey &&
    (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
const threadKey = (key) => (isMac ? `⌘⌥${key}` : `Ctrl+Alt+${key}`);
const THREAD_KEYS = {
    newThread: isMac ? 'Meta+Alt+N' : 'Control+Alt+N',
    layout: isMac ? 'Meta+Alt+B' : 'Control+Alt+B',
};
/**
 * The menu of a thread: "…" beside its name (on hover, on focus and on the right mouse button).
 */
const ThreadMenu = ({ items, className = 'relative', at, onAt }) => {
    const t = useLabels().terminal;
    const box = useRef(null);
    useEffect(() => {
        if (!at)
            return;
        box.current?.querySelector('[role="menuitem"]')?.focus();
    }, [at]);
    useEffect(() => {
        if (!at)
            return;
        const away = (e) => {
            if (!box.current?.contains(e.target))
                onAt(null);
        };
        document.addEventListener('mousedown', away);
        return () => document.removeEventListener('mousedown', away);
    }, [at, onAt]);
    const item = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-gray-200 hover:bg-blue-500/20 focus:bg-blue-500/20 focus:outline-none';
    return (_jsxs("span", { ref: box, className: `shrink-0 ${className}`, onKeyDown: (e) => {
            if (e.key === 'Escape' && at) {
                e.preventDefault();
                onAt(null);
            }
        }, children: [_jsx("button", { type: "button", onClick: (e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    onAt(at
                        ? null
                        : clampMenuPosition(r.right - MENU_W, r.bottom + 4, MENU_W, 40, innerWidth, innerHeight));
                }, "aria-haspopup": "menu", "aria-expanded": !!at, "aria-label": t.threadActions, title: t.threadActions, className: `${smallBtn} bg-gray-950 px-1`, children: _jsx(MoreHorizontal, { size: 12, "aria-hidden": true }) }), at && (_jsxs("div", { role: "menu", "aria-label": t.threadActions, style: { left: at.left, top: at.top, width: MENU_W }, className: "fixed z-50 rounded-lg border border-gray-700 bg-gray-900 py-1 shadow-xl shadow-black/40", children: [_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => {
                            onAt(null);
                            items.onRename();
                        }, className: item, children: [_jsx(Pencil, { size: 12, "aria-hidden": true }), t.renameThread] }), items.onShowStatus && (_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => {
                            onAt(null);
                            items.onShowStatus?.();
                        }, className: item, children: [_jsx(Layers, { size: 12, "aria-hidden": true }), t.showInStatus] })), items.onClose && (_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => {
                            onAt(null);
                            items.onClose?.();
                        }, className: item, children: [_jsx(X, { size: 12, "aria-hidden": true }), t.closeThread] }))] }))] }));
};
/** The quote a reply will carry, above a composer */
export const QuoteChip = ({ quote, onRemove, }) => {
    const t = useLabels().terminal;
    return (_jsxs("div", { "data-quote-chip": true, className: "mb-1.5 flex max-w-full min-w-0 items-start gap-1.5 rounded-md border border-blue-400/30 bg-blue-500/10 py-1 pl-2 pr-1 text-xs text-blue-100", children: [_jsx(Quote, { size: 12, "aria-hidden": true, className: "mt-0.5 shrink-0 text-blue-300" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block text-blue-300", children: quote.ts === undefined ? t.reply : t.replyTo(hhmm(quote.ts)) }), _jsx("span", { className: "line-clamp-2 whitespace-pre-wrap text-blue-100/85", children: quote.text })] }), _jsx("button", { type: "button", "aria-label": t.removeQuote, title: t.removeQuote, onClick: onRemove, className: `shrink-0 rounded p-0.5 text-blue-300 hover:bg-blue-500/20 hover:text-white ${focusRing}`, children: _jsx(X, { size: 12, "aria-hidden": true }) })] }));
};
/** In the main chat where a thread starts: "3 replies in thread Shop · Checkout" */
export const ThreadMarkerRow = ({ thread, items, onOpen }) => {
    const t = useLabels().terminal;
    const unread = unreadCount(items, thread.readAt, React.useContext(ChatTagsContext));
    return (_jsxs("button", { type: "button", onClick: onOpen, "data-thread-marker": thread.id, className: `-mt-1 mb-3 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-gray-800/70 ${focusRing}`, children: [_jsx(MessagesSquare, { size: 13, "aria-hidden": true, className: "shrink-0 text-blue-300" }), _jsx("span", { className: "shrink-0 whitespace-nowrap font-medium text-blue-300", children: t.threadReplies(items.length) }), _jsxs("span", { className: "min-w-0 truncate text-gray-400", children: [t.inThread, " ", _jsx("span", { className: "text-gray-200", children: threadName(thread) })] }), unread > 0 && (_jsx("span", { className: "shrink-0 rounded-full bg-blue-500 px-1.5 text-[10px] font-semibold leading-4 text-white tabular-nums", children: t.unreadNew(unread) })), _jsx("span", { className: "ml-auto shrink-0 tabular-nums text-gray-500", children: hhmm(lastTime(thread, items)) })] }));
};
const NewThreadMenu = ({ tasks, onTask, onFree, onDismiss, at }) => {
    const t = useLabels().terminal;
    const menu = useRef(null);
    // The strip is one row high: the menu is as tall as the window has room for below its top
    const [maxHeight, setMaxHeight] = useState(null);
    useLayoutEffect(() => {
        const top = menu.current?.getBoundingClientRect().top ?? 0;
        setMaxHeight(Math.max(120, window.innerHeight - top - 8));
    }, []);
    useEffect(() => {
        menu.current?.querySelector('[role="menuitem"]')?.focus();
        const away = (e) => {
            if (!menu.current?.contains(e.target))
                onDismiss();
        };
        document.addEventListener('mousedown', away);
        return () => document.removeEventListener('mousedown', away);
    }, [onDismiss]);
    const projects = [...new Set(tasks.map((x) => x.project))];
    const item = 'block w-full px-3 py-1.5 text-left text-sm text-gray-200 hover:bg-blue-500/20 focus:bg-blue-500/20 focus:outline-none';
    return (_jsxs("div", { ref: menu, role: "menu", "aria-label": t.newThread, onKeyDown: (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                return onDismiss();
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')
                return;
            e.preventDefault();
            const items = [...(menu.current?.querySelectorAll('[role="menuitem"]') ?? [])];
            const i = items.indexOf(document.activeElement);
            items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        }, style: { ...(maxHeight === null ? {} : { maxHeight }), ...at }, className: `${at ? 'fixed z-50' : 'absolute right-2 top-8 z-30 max-w-[calc(100%-1rem)]'} w-72 overflow-y-auto rounded-lg border border-gray-700 bg-gray-900 py-1 shadow-xl shadow-black/40`, children: [_jsx("div", { className: "px-3 pb-1 pt-1.5 text-[11px] text-gray-500", children: tasks.length ? t.bindToTask : t.noReportTasks }), projects.map((id) => {
                const of = tasks.filter((x) => x.project === id);
                return (_jsxs("div", { children: [_jsxs("div", { className: "flex items-center gap-1.5 px-3 pt-1.5 text-[11px] font-medium text-gray-400", children: [_jsx(FolderGit2, { size: 11, "aria-hidden": true, className: "shrink-0" }), _jsx("span", { className: "shrink-0 whitespace-nowrap", children: of[0].projectName }), of[0].repo && (_jsx("span", { className: "truncate font-normal text-gray-500", children: of[0].repo }))] }), of.map((task) => (_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => onTask({ project: task.project, task: task.task }), className: item, children: [task.title, task.state && (_jsx("span", { className: "block truncate text-[11px] text-gray-500", children: task.state }))] }, task.task)))] }, id));
            }), _jsx("div", { className: "mt-1 border-t border-gray-800 pt-1", children: _jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: onFree, className: item, children: [t.threadWithoutTask, _jsx("span", { className: "block text-[11px] text-gray-500", children: t.threadWithoutTaskHint })] }) })] }));
};
/** The words of a tab's state, for its title when the strip shows a symbol */
function stateWords(state, t) {
    switch (state.need) {
        case 'question':
            return t.tabWaitingForYou;
        case 'queued':
            return t.tabQueued;
        case 'no-answer':
            return t.tabNoAnswer(state.noAnswerAt === null ? 0 : minutesSince(state.noAnswerAt));
        case 'working':
            return t.tabWorking;
        case 'unread':
            return t.tabUnread;
        default:
            return state.unread > 0 ? t.tabUnread : null;
    }
}
const WAITING_AGENT = new Set(['needs-input', 'blocked', 'failed']);
const ACTIVE_AGENT = new Set(['working', 'busy', 'loop', 'waiting']);
/**
 * A thread the host's topic layer opened that the user has not opened yet: its read mark is still
 * the one it was made with (opening it moves the mark past its creation, see `seenMark`)
 */
export const unseenTopic = (thread) => thread.createdBy === 'topic' && thread.readAt <= thread.createdAt;
/**
 * The read mark that opening `thread` sets: its latest message, and for a new topic thread at
 * least past its creation, so it counts as seen (host-stored, the same on every client)
 */
export const seenMark = (thread, latest) => Math.max(latest, unseenTopic(thread) ? thread.createdAt + 1 : 0);
/**
 * The status of a thread: a question or an agent that needs input (or is blocked) waits; a turn,
 * the queue, a missing answer, a working agent or a new topic thread nobody opened yet is active;
 * the rest is done
 */
export function threadStatus(state) {
    const agent = state.thread.agentState ?? null;
    if (state.need === 'question' || (agent && WAITING_AGENT.has(agent)))
        return 'waiting';
    if (unseenTopic(state.thread) ||
        state.need === 'working' ||
        state.need === 'queued' ||
        state.need === 'no-answer' ||
        (agent && ACTIVE_AGENT.has(agent)))
        return 'active';
    return 'done';
}
/** A thread of a started agent (its start message, or its agents alone) or a topic of the user */
export const threadKind = (thread) => thread.origin?.from === 'agent' || (!thread.origin && !thread.binding && thread.agents.length)
    ? 'agent'
    : 'topic';
/** The symbol of a thread's kind: a bot for an agent's thread, a bubble for a topic */
export const ThreadKindIcon = ({ thread, size = 12, }) => {
    const t = useLabels().terminal;
    const agent = threadKind(thread) === 'agent';
    const Icon = agent ? Bot : MessageSquare;
    return (_jsx(Icon, { size: size, role: "img", "aria-label": agent ? t.threadKindAgent : t.threadKindTopic, "data-thread-kind": agent ? 'agent' : 'topic', className: `shrink-0 ${agent ? 'text-violet-300' : 'text-blue-300'}` }));
};
const STATUS_ORDER = ['waiting', 'active', 'done'];
/** Does the thread match what the user types: its name, its summary or its first request */
const matches = (thread, query) => [threadName(thread), thread.summary ?? '', thread.origin?.text ?? ''].some((x) => x.toLowerCase().includes(query));
/**
 * Every thread of the chat, found by a live search and grouped by where it stands (waiting,
 * active, done), each with its kind, its state and its last activity; the closed ones fold away.
 * Picking one opens its tab, the one it has if it has one.
 */
export const ThreadList = ({ tabs, closed, activeId, mainQuestion = false, onSelect, onReopen, itemRole, focusSearch = false, openClosed = false, onRename, onClose, onShowStatus, }) => {
    const t = useLabels().terminal;
    const [query, setQuery] = useState('');
    const [renaming, setRenaming] = useState(null);
    const [menuAt, setMenuAt] = useState(null);
    /** an open thread's row: with the thread menu when the host can rename */
    const threadRow = (thread, rowEl) => {
        if (!onRename)
            return rowEl;
        const id = thread.id;
        if (renaming === id)
            return (_jsx("div", { className: "px-1 py-0.5", children: _jsx(RenameField, { thread: thread, onDone: (name) => {
                        setRenaming(null);
                        if (name)
                            onRename(id, name);
                    } }) }, id));
        return (_jsxs("div", { className: "group relative", onContextMenu: (e) => {
                e.preventDefault();
                setMenuAt({
                    id,
                    at: clampMenuPosition(e.clientX, e.clientY, MENU_W, 40, innerWidth, innerHeight),
                });
            }, children: [rowEl, _jsx(ThreadMenu, { items: {
                        onRename: () => setRenaming(id),
                        onClose: onClose && (() => onClose(id)),
                        onShowStatus: thread.binding && onShowStatus ? () => onShowStatus(thread.binding) : undefined,
                    }, className: "absolute right-1 top-0.5 opacity-0 focus-within:opacity-100 group-hover:opacity-100", at: menuAt?.id === id ? menuAt.at : null, onAt: (at) => setMenuAt(at ? { id, at } : null) })] }, id));
    };
    const [closedOpen, setClosedOpen] = useState(openClosed);
    const q = query.trim().toLowerCase();
    const kindWord = (x) => threadKind(x) === 'agent' ? t.threadKindAgent : t.threadKindTopic;
    const shown = q ? tabs.filter((s) => matches(s.thread, q)) : tabs;
    const shownClosed = q ? closed.filter((x) => matches(x, q)) : closed;
    const groups = STATUS_ORDER.map((status) => ({
        status,
        rows: shown.filter((s) => threadStatus(s) === status).sort((a, b) => b.lastAt - a.lastAt),
    })).filter((g) => g.rows.length);
    const heading = {
        waiting: t.threadGroupWaiting,
        active: t.threadGroupActive,
        done: t.threadGroupDone,
    };
    const tone = { waiting: 'text-amber-300', active: 'text-blue-300', done: 'text-gray-500' };
    const row = (id, label, kind, icon, state, at, onPick, dim = false) => (_jsxs("button", { type: "button", role: itemRole, tabIndex: itemRole ? -1 : undefined, "data-thread-row": id ?? 'main', "aria-label": label, "aria-description": kind, "aria-current": activeId === id ? 'true' : undefined, onMouseDown: (e) => !itemRole && e.preventDefault(), onClick: onPick, className: `flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs ${focusRing} ${activeId === id
            ? 'bg-gray-800 text-gray-100'
            : `${dim ? 'text-gray-500' : 'text-gray-300'} hover:bg-gray-800/60 hover:text-gray-100 focus:bg-gray-800/60`}`, children: [icon, _jsx("span", { className: "min-w-0 flex-1 truncate", children: label }), state, at !== null && (_jsx("span", { className: "shrink-0 text-[11px] tabular-nums text-gray-500", children: relativeTime(at, Date.now(), t.justNow) }))] }, id ?? 'main'));
    const groupHeading = (text, count, className = 'text-gray-400') => (_jsxs("div", { "data-thread-group-heading": true, className: `flex items-center gap-1.5 px-2 pb-0.5 pt-2 text-[11px] font-medium ${className}`, children: [text, _jsx("span", { className: "tabular-nums text-gray-500", children: count })] }));
    return (_jsxs("div", { "data-thread-list": true, className: "flex min-h-0 flex-col", children: [_jsx("div", { className: "shrink-0 px-2 pb-1 pt-2", children: _jsxs("label", { className: "flex items-center gap-1.5 rounded-md border border-gray-700 bg-gray-950 px-2 py-1 focus-within:border-blue-400", children: [_jsx(Search, { size: 12, "aria-hidden": true, className: "shrink-0 text-gray-500" }), _jsx("input", { type: "search", value: query, autoFocus: focusSearch, onChange: (e) => setQuery(e.target.value), onKeyDown: (e) => {
                                if (e.key === 'Escape' && query) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setQuery('');
                                }
                            }, placeholder: t.threadSearch, "aria-label": t.threadSearch, "data-thread-search": true, className: "min-w-0 flex-1 bg-transparent text-xs text-gray-200 placeholder:text-gray-500 focus:outline-none" })] }) }), _jsxs("div", { className: "min-h-0 flex-1 overflow-y-auto px-1 pb-2", children: [!q &&
                        row(null, t.tabMain, undefined, _jsx(MessagesSquare, { size: 12, "aria-hidden": true, className: "shrink-0 text-gray-400" }), mainQuestion ? _jsx(TabState, { need: "question", noAnswerAt: null, unread: 0, compact: true }) : null, null, () => onSelect(null)), groups.map((g) => (_jsxs("div", { role: "group", "aria-label": heading[g.status], "data-thread-group": g.status, children: [groupHeading(heading[g.status], g.rows.length, tone[g.status]), g.rows.map((s) => threadRow(s.thread, row(s.thread.id, threadName(s.thread), kindWord(s.thread), _jsx(ThreadKindIcon, { thread: s.thread }), _jsx(TabState, { need: s.need, noAnswerAt: s.noAnswerAt, unread: s.unread, compact: true }), s.lastAt, () => onSelect(s.thread.id))))] }, g.status))), shownClosed.length > 0 && (_jsxs("div", { role: "group", "aria-label": t.closedThreads, "data-thread-group": "closed", children: [_jsxs("button", { type: "button", "aria-expanded": closedOpen || !!q, onMouseDown: (e) => e.preventDefault(), onClick: () => setClosedOpen((o) => !o), className: `flex w-full items-center gap-1 px-2 pb-0.5 pt-2 text-[11px] font-medium text-gray-400 hover:text-gray-200 ${focusRing}`, children: [_jsx(ChevronRight, { size: 11, "aria-hidden": true, className: closedOpen || q ? 'rotate-90 transition-transform' : 'transition-transform' }), t.closedThreads, _jsx("span", { className: "tabular-nums text-gray-500", children: shownClosed.length })] }), (closedOpen || !!q) &&
                                shownClosed.map((x) => row(x.id, threadName(x), kindWord(x), _jsx(ThreadKindIcon, { thread: x }), _jsx("span", { className: "shrink-0 text-[11px] text-gray-500", children: t.reopenThread }), x.createdAt, () => onReopen(x.id), true))] })), q && !groups.length && !shownClosed.length && (_jsx("p", { role: "status", className: "px-2 py-3 text-xs text-gray-500", children: t.threadSearchNone(query.trim()) })), !q && !tabs.length && !closed.length && (_jsx("p", { role: "status", "data-threads-empty": true, className: "px-2 py-3 text-xs text-gray-500", children: t.noThreads }))] })] }));
};
const LAYOUT_KEY = 'agents-ui.threadLayout';
/** The layout the user picked last (all panes), side by default */
export function useThreadLayout() {
    const [layout, setLayout] = useState(() => {
        try {
            return localStorage.getItem(LAYOUT_KEY) === 'tabs' ? 'tabs' : 'side';
        }
        catch {
            return 'side';
        }
    });
    useEffect(() => {
        const sync = (e) => {
            if (e.key === LAYOUT_KEY)
                setLayout(e.newValue === 'tabs' ? 'tabs' : 'side');
        };
        window.addEventListener('storage', sync);
        return () => window.removeEventListener('storage', sync);
    }, []);
    const pick = useCallback((next) => {
        setLayout(next);
        try {
            localStorage.setItem(LAYOUT_KEY, next);
        }
        catch {
            // a storage that refuses (private mode) keeps the pick for this page only
        }
    }, []);
    return [layout, pick];
}
/**
 * Names of the tabs: a name two open threads share gets the time its thread started, so the tabs
 * stay apart
 */
export function tabNames(tabs) {
    const count = new Map();
    for (const s of tabs)
        count.set(threadName(s.thread), (count.get(threadName(s.thread)) ?? 0) + 1);
    return new Map(tabs.map((s) => {
        const name = threadName(s.thread);
        return [
            s.thread.id,
            (count.get(name) ?? 0) > 1 ? `${name} · ${hhmm(s.thread.createdAt)}` : name,
        ];
    }));
}
export const DRAFT_THREAD = 'draft';
/** Tabs above the log: more threads than this do not fit into the strip */
const MAX_TABS = 8;
// What a tab takes in the strip (px): with the state in words, with a symbol, Main, and the
// overflow and + buttons with the padding
const FULL_TAB_PX = 190;
const COMPACT_TAB_PX = 170;
const MAIN_TAB_PX = 64;
const STRIP_CHROME_PX = 170;
const OVERFLOW_W = 288;
const LAYOUT_BUTTON_PX = 28;
// below this the "All threads" button shows its count only
const NARROW_STRIP_PX = 640;
const NARROW_CHROME_PX = 90;
/**
 * The tabs of an orchestrator chat: the main chat first, then one tab per thread with its state.
 * Threads that do not fit, the closed ones, the report tasks and the undo wait in the overflow
 * menu.
 */
export const ThreadTabs = ({ status, tabs, closed, tasks, activeId, draft, onSelect, onRetry, onNewTask, onNewFree, onClose, onRename, canUndo, onUndo, onShowStatus, mainQuestion = false, layout = 'side', onLayout, sideShown = layout === 'side', variant = 'strip', }) => {
    const t = useLabels().terminal;
    const controls = variant === 'controls';
    // controls: the menu stands fixed under its button (a header or list head has no room below)
    const [newOpen, setNewOpen] = useState(false);
    const names = tabNames(tabs);
    // where the "All threads" popup stands: fixed to the window, sized by it (the strip is one line)
    const [overflowAt, setOverflowAt] = useState(null);
    const overflow = overflowAt !== null;
    const overflowButton = useRef(null);
    const overflowMenu = useRef(null);
    const closeOverflow = useCallback((refocus = false) => {
        setOverflowAt(null);
        if (refocus)
            overflowButton.current?.focus();
    }, []);
    useEffect(() => {
        if (!overflow)
            return;
        overflowMenu.current
            ?.querySelector('[data-thread-search], [role="menuitem"]')
            ?.focus();
        const away = (e) => {
            const target = e.target;
            if (!overflowMenu.current?.contains(target) && !overflowButton.current?.contains(target))
                closeOverflow();
        };
        const esc = (e) => {
            if (e.key !== 'Escape')
                return;
            e.preventDefault();
            closeOverflow(true);
        };
        document.addEventListener('mousedown', away);
        document.addEventListener('keydown', esc);
        return () => {
            document.removeEventListener('mousedown', away);
            document.removeEventListener('keydown', esc);
        };
    }, [overflow, closeOverflow]);
    // the strip's width decides how many tabs fit and whether their state is words or a symbol
    const stripRef = useRef(null);
    const [stripWidth, setStripWidth] = useState(0);
    useEffect(() => {
        const el = stripRef.current;
        if (!el)
            return;
        const observer = new ResizeObserver(() => setStripWidth(el.clientWidth));
        observer.observe(el);
        setStripWidth(el.clientWidth);
        return () => observer.disconnect();
    }, []);
    const [renaming, setRenaming] = useState(null);
    const [menuAt, setMenuAt] = useState(null);
    const rename = (id) => (name) => {
        setRenaming(null);
        if (name)
            onRename(id, name);
    };
    // The strip's room: all tabs with the state in words, else symbols and only as many as fit; the
    // open tab always stays. Unknown width (0): all tabs, in words
    const narrowStrip = controls || (stripWidth > 0 && stripWidth < NARROW_STRIP_PX);
    const room = Math.max(0, stripWidth -
        (narrowStrip ? NARROW_CHROME_PX : STRIP_CHROME_PX) -
        (onLayout ? LAYOUT_BUTTON_PX : 0) -
        MAIN_TAB_PX -
        (draft ? COMPACT_TAB_PX : 0));
    const compact = stripWidth > 0 && tabs.length * FULL_TAB_PX > room;
    const limit = compact
        ? Math.min(MAX_TABS, Math.max(1, Math.floor(room / COMPACT_TAB_PX)))
        : MAX_TABS;
    const openAt = tabs.findIndex((x) => x.thread.id === activeId);
    const shown = controls
        ? []
        : openAt >= limit
            ? [...tabs.slice(0, limit - 1), tabs[openAt]]
            : tabs.slice(0, limit);
    // controls beside the list: the list already shows every open thread
    const rest = controls && sideShown ? [] : tabs.filter((x) => !shown.includes(x));
    const statusAvailable = !!onShowStatus && tasks.length > 0;
    // without the list beside the chat the popup is where threads are searched
    const overflowNeeded = rest.length > 0 ||
        closed.length > 0 ||
        statusAvailable ||
        !!(canUndo && onUndo) ||
        (!sideShown && tabs.length > 0);
    const all = shown.length + rest.length + closed.length;
    const tabRefs = useRef([]);
    const move = (from, step) => {
        const count = 1 + shown.length + (draft ? 1 : 0);
        if (!count)
            return;
        const next = (from + step + count) % count;
        tabRefs.current[next]?.focus();
    };
    const tab = (id, label, state, index, selected, thread) => {
        // a narrow strip shows the state as a symbol: the words go to the name and the title
        const asking = id === 'main' && mainQuestion;
        const words = compact && state ? stateWords(state, t) : null;
        const named = words ? `${label} – ${words}` : undefined;
        return (
        // thread tabs give way (truncate) before anything scrolls; Main keeps its size
        _jsxs("div", { className: `group relative flex items-center ${thread ? 'min-w-[4.5rem] shrink' : 'shrink-0'}`, children: [renaming === id ? (_jsx("div", { className: "flex items-center gap-1 px-1", children: _jsx(RenameField, { thread: thread, onDone: rename(id) }) })) : (_jsxs("button", { type: "button", role: "tab", "aria-selected": selected, tabIndex: selected ? 0 : -1, "data-thread-tab": id, ref: (el) => {
                        tabRefs.current[index] = el;
                    }, title: named, "aria-label": named, onClick: () => onSelect(id === 'main' ? null : id), onDoubleClick: () => thread && setRenaming(id), onContextMenu: (e) => {
                        if (!thread)
                            return;
                        e.preventDefault();
                        setMenuAt({
                            thread,
                            at: clampMenuPosition(e.clientX, e.clientY, MENU_W, 40, innerWidth, innerHeight),
                        });
                    }, onKeyDown: (e) => {
                        if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            move(index, 1);
                        }
                        else if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            move(index, -1);
                        }
                    }, className: `flex min-w-0 ${compact ? 'max-w-[11rem]' : 'max-w-[16rem]'} items-center gap-1.5 rounded-t-md py-1 pl-2 ${thread ? 'pr-7' : 'pr-2'} text-xs ${focusRing} ${selected
                        ? 'border-b-2 border-blue-400 bg-gray-800/70 text-gray-100'
                        : 'text-gray-400 hover:bg-gray-800/60 hover:text-gray-200'}`, children: [thread ? (_jsx(ThreadKindIcon, { thread: thread })) : (_jsx(MessageSquare, { size: 12, "aria-hidden": true, className: "shrink-0 text-blue-300" })), _jsx("span", { className: "min-w-0 truncate", children: label }), asking && _jsx(TabState, { need: "question", noAnswerAt: null, unread: 0, compact: compact }), state && (_jsx(TabState, { need: state.need, noAnswerAt: state.noAnswerAt, unread: state.unread, compact: compact }))] })), renaming !== id && thread && (_jsx(ThreadMenu, { items: {
                        onRename: () => setRenaming(id),
                        onClose: () => onClose(id, true),
                        onShowStatus: thread.binding && onShowStatus ? () => onShowStatus(thread.binding) : undefined,
                    }, className: "absolute right-0 top-0.5 opacity-0 focus-within:opacity-100 group-hover:opacity-100", at: menuAt?.thread.id === id ? menuAt.at : null, onAt: (at) => {
                        setMenuAt(at ? { thread, at } : null);
                    } }))] }, id));
    };
    const menus = (_jsxs(_Fragment, { children: [newOpen && (_jsx(NewThreadMenu, { at: newOpen.at, tasks: tasks, onDismiss: () => setNewOpen(false), onTask: (task) => {
                    setNewOpen(false);
                    onNewTask(task);
                }, onFree: () => {
                    setNewOpen(false);
                    onNewFree();
                } })), overflowAt &&
                createPortal(_jsx("div", { className: "agents-ui", children: _jsxs("div", { ref: overflowMenu, role: "menu", "aria-label": t.allThreads(all), "data-thread-overflow-menu": true, onKeyDown: (e) => {
                            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')
                                return;
                            e.preventDefault();
                            const items = [
                                ...(overflowMenu.current?.querySelectorAll('[role="menuitem"]') ??
                                    []),
                            ];
                            const i = items.indexOf(document.activeElement);
                            items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
                        }, style: {
                            left: overflowAt.left,
                            top: overflowAt.top,
                            width: OVERFLOW_W,
                            maxHeight: overflowAt.maxHeight,
                        }, className: "fixed z-50 overflow-y-auto rounded-lg border border-gray-700 bg-gray-900 py-1 shadow-xl shadow-black/40", children: [_jsx(ThreadList, { tabs: tabs, closed: closed, activeId: activeId, mainQuestion: mainQuestion, itemRole: "menuitem", focusSearch: true, openClosed: true, onSelect: (id) => {
                                    setOverflowAt(null);
                                    onSelect(id);
                                }, onReopen: (id) => {
                                    setOverflowAt(null);
                                    onClose(id, false);
                                }, ...(controls && {
                                    onRename,
                                    onClose: (id) => onClose(id, true),
                                    onShowStatus,
                                }) }), statusAvailable && (_jsxs("div", { className: "border-t border-gray-800 py-1 text-xs", children: [_jsxs("div", { className: "flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-gray-400", children: [_jsx(Layers, { size: 11, "aria-hidden": true, className: "shrink-0" }), t.statusList] }), tasks.map((x) => (_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => {
                                            setOverflowAt(null);
                                            onShowStatus?.({ project: x.project, task: x.task });
                                        }, className: "block w-full px-3 py-1.5 text-left hover:bg-blue-500/20 focus:bg-blue-500/20 focus:outline-none", children: [_jsx("span", { className: "block truncate text-sm text-gray-200", children: x.title }), _jsxs("span", { className: "mt-0.5 block truncate text-[11px] text-gray-500", children: [x.projectName, x.state && ` · ${t.taskState(x.state)}`] })] }, `${x.project}/${x.task}`)))] })), canUndo && onUndo && (_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => {
                                    setOverflowAt(null);
                                    onUndo();
                                }, title: t.undoTidyTitle, className: "flex w-full items-center gap-2 border-t border-gray-800 px-3 py-1.5 text-left text-sm text-gray-200 hover:bg-blue-500/20 focus:bg-blue-500/20 focus:outline-none", children: [_jsx(Undo2, { size: 12, "aria-hidden": true }), t.undoTidy] }))] }) }), document.body)] }));
    const buttons = (_jsxs(_Fragment, { children: [overflowNeeded && (_jsxs("button", { type: "button", ref: overflowButton, onClick: (e) => {
                    if (overflow)
                        return closeOverflow();
                    const r = e.currentTarget.getBoundingClientRect();
                    const at = clampMenuPosition(r.right - OVERFLOW_W, r.bottom + 4, OVERFLOW_W, 40, innerWidth, innerHeight);
                    setOverflowAt({ ...at, maxHeight: Math.max(120, innerHeight - at.top - 8) });
                }, "aria-haspopup": "menu", "aria-expanded": overflow, "data-thread-overflow": true, "aria-label": narrowStrip ? t.allThreads(all) : undefined, title: narrowStrip ? t.allThreads(all) : undefined, className: `${smallBtn} shrink-0 px-1`, children: [_jsx(ChevronRight, { size: 12, "aria-hidden": true, className: "rotate-90" }), _jsx("span", { className: "whitespace-nowrap tabular-nums", children: narrowStrip ? all : t.allThreads(all) })] })), _jsx("button", { type: "button", onClick: (e) => {
                    if (newOpen)
                        return setNewOpen(false);
                    const r = e.currentTarget.getBoundingClientRect();
                    setNewOpen(controls
                        ? {
                            at: clampMenuPosition(r.right - 288, r.bottom + 4, 288, 40, innerWidth, innerHeight),
                        }
                        : {});
                }, "aria-haspopup": "menu", "aria-expanded": !!newOpen, "aria-label": t.newThread, "aria-keyshortcuts": THREAD_KEYS.newThread, title: `${t.newThread} (${threadKey('N')})`, "data-thread-new": true, className: `${smallBtn} shrink-0 px-1`, children: _jsx(Plus, { size: 12, "aria-hidden": true }) }), onLayout && (_jsx("button", { type: "button", onClick: () => onLayout(layout === 'side' ? 'tabs' : 'side'), "aria-pressed": layout === 'side', "aria-label": layout === 'side' ? t.threadLayoutTabs : t.threadLayoutSide, "aria-keyshortcuts": THREAD_KEYS.layout, title: `${layout === 'side' ? t.threadLayoutTabs : t.threadLayoutSide} (${threadKey('B')})`, "data-thread-layout": layout, className: `${smallBtn} shrink-0 px-1 ${layout === 'side' ? 'text-blue-300' : ''}`, children: _jsx(PanelLeft, { size: 12, "aria-hidden": true }) }))] }));
    if (controls)
        return (_jsxs("div", { "data-thread-controls": true, className: "flex shrink-0 items-center gap-0.5", children: [status === 'loading' && (_jsx("span", { role: "status", title: t.loadingThreads, className: "px-1 text-gray-500", children: _jsx(Loader2, { size: 12, "aria-label": t.loadingThreads, className: "animate-spin motion-reduce:animate-none" }) })), status === 'error' && (_jsx("button", { type: "button", role: "alert", "data-threads-status": true, onClick: onRetry, title: `${t.threadsFailed} ${t.threadsFailedHint}`, "aria-label": `${t.threadsFailed} ${t.tryAgain}`, className: `${smallBtn} shrink-0 px-1 text-red-300`, children: _jsx(RotateCcw, { size: 12, "aria-hidden": true }) })), buttons, menus] }));
    return (_jsxs("div", { ref: stripRef, className: "relative shrink-0 border-b border-gray-800 bg-gray-900/40", children: [status === 'loading' && (_jsxs("div", { role: "status", "data-threads-status": true, className: "flex items-center gap-2 border-b border-gray-800 px-3 py-1.5 text-xs text-gray-500", children: [_jsx(Loader2, { size: 13, "aria-hidden": true, className: "animate-spin motion-reduce:animate-none" }), t.loadingThreads] })), status === 'error' && _jsx(ThreadsFailed, { onRetry: onRetry }), _jsxs("div", { role: "tablist", "aria-label": t.threads, "data-thread-tabs": true, className: "flex min-w-0 items-center gap-1 overflow-hidden px-2 pt-1", children: [tab('main', t.tabMain, null, 0, activeId === null, null), shown.map((s, i) => tab(s.thread.id, names.get(s.thread.id) ?? threadName(s.thread), s, i + 1, activeId === s.thread.id, s.thread)), draft &&
                        tab(DRAFT_THREAD, t.newThread, null, shown.length + 1, activeId === DRAFT_THREAD, null), _jsx("span", { className: "flex-1" }), buttons] }), menus] }));
};
const excerptOf = (text) => {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > 60 ? `${flat.slice(0, 59)}…` : flat;
};
/**
 * A queued bubble of a message the agent holds, with a Withdraw button when the transport can take
 * it back and proves the owner (`messaging.canWithdrawHeld`). It hides at once; the next row refresh drops it from `held`. A refusal shows its reason
 * and the bubble stays.
 */
const HeldMessage = ({ id, text }) => {
    const messaging = useTransport().messaging;
    // the button only where the transport proves the owner (the server refuses everyone else)
    const withdrawHeld = messaging?.canWithdrawHeld ? messaging.withdrawHeld : undefined;
    const t = useLabels().terminal;
    const [hidden, setHidden] = useState(false);
    const [failure, setFailure] = useState(null);
    if (hidden)
        return null;
    const withdraw = async () => {
        if (!withdrawHeld)
            return;
        setFailure(null);
        setHidden(true);
        try {
            const result = await withdrawHeld(id);
            if (!result.ok) {
                setHidden(false);
                setFailure(t.withdrawFailed(result.state));
            }
        }
        catch (error) {
            setHidden(false);
            setFailure(error instanceof Error ? error.message : t.withdrawFailed('error'));
        }
    };
    return (_jsxs("div", { "data-held-message": id, children: [_jsx(UserMessage, { text: text, queued: true }), withdrawHeld && (_jsxs("div", { className: "-mt-2 mb-3 flex flex-col items-end gap-1", children: [_jsxs("button", { type: "button", "data-withdraw": true, onClick: () => void withdraw(), "aria-label": t.withdrawLabel(excerptOf(text)), className: "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-gray-400 hover:bg-white/10 hover:text-gray-200 focus-visible:outline-2 focus-visible:outline-blue-400", children: [_jsx(Undo2, { size: 12, "aria-hidden": true }), t.withdraw] }), failure && (_jsx("span", { role: "alert", "data-withdraw-error": true, className: "text-xs text-red-400", children: failure }))] }))] }));
};
/**
 * The log of one tab: the main chat with its thread markers, or the messages of a thread below
 * the request that opened it.
 */
export const ThreadLog = ({ items, threads, byThread, onOpenThread, showSteps, harness, model, live, origin, noAnswerAt = null, held, }) => {
    const t = useLabels().terminal;
    const [expanded, setExpanded] = useState(false);
    const tags = React.useContext(ChatTagsContext);
    // the message that carries the origin request is the card above: by the host's key, else the
    // first message when it says the same
    const first = items[0];
    const duplicate = !origin
        ? undefined
        : origin.entryKey
            ? items.find((x) => x.kind !== 'thread' && entryKey(x) === origin.entryKey)
            : first?.kind === 'user' && stripTag(first.text, tags).trim() === origin.text.trim()
                ? first
                : undefined;
    const noAnswerItem = noAnswerAt === null
        ? undefined
        : items.filter((x) => x.kind === 'user' && x.ts === noAnswerAt).at(-1);
    return (_jsxs(_Fragment, { children: [origin && (_jsxs("div", { "data-thread-origin": true, className: "mb-2 rounded-md border border-gray-800 bg-gray-900/60 p-2", children: [_jsx("div", { className: `whitespace-pre-wrap text-xs text-gray-300 ${expanded ? '' : 'line-clamp-3'}`, children: origin.text }), _jsx("button", { type: "button", onClick: () => setExpanded((e) => !e), className: `${smallBtn} mt-1`, children: expanded ? t.showLess : t.showMore })] })), items.map((item) => {
                if (item.kind === 'thread') {
                    const thread = threads.find((x) => x.id === item.threadId);
                    return thread ? (_jsx(ThreadMarkerRow, { thread: thread, items: byThread.get(thread.id) ?? [], onOpen: () => onOpenThread(thread.id) }, item.key)) : null;
                }
                return (
                // content-visibility keeps long chats (hundreds of messages) cheap to scroll
                _jsxs("div", { "data-chat-key": item.key, className: "[content-visibility:auto] [contain-intrinsic-size:auto_60px]", children: [item !== duplicate && (_jsx(ChatItemView, { item: item, showSteps: showSteps, live: live?.(item) ?? false, harness: harness, model: model })), item.kind === 'user' && _jsx(TopicChip, { itemKey: item.key }), noAnswerAt !== null && item.kind === 'user' && item === noAnswerItem && (_jsx(NoAnswerNote, { at: noAnswerAt }))] }, item.key));
            }), held?.map((message) => (_jsx(HeldMessage, { id: message.id, text: message.text }, message.id)))] }));
};
