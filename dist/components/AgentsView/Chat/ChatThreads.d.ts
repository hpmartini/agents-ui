import React from 'react';
import type { ChatThreadList, ChatThreadTask } from '../../../transport';
import type { ChatItem } from '../../../utils/chatEvents';
import { type ChatThread, type ChatThreadMarker, type ThreadNeed } from '../../../utils/chatThreads';
import { type ChatQuote } from './ChatMessages';
export type ThreadsStatus = 'loading' | 'ready' | 'error';
/** Threads of the pane's session from the host; `orchestrator` null: no threads for it */
export declare function useChatThreads(session: string | null | undefined, active?: boolean): {
    enabled: boolean;
    /** The routing is known: the first list is in (or there is no host list to wait for) */
    settled: boolean;
    status: ThreadsStatus;
    threads: ChatThread[];
    tasks: ChatThreadTask[];
    overrides: import("../../../utils/chatThreads").ChatThreadOverrides | undefined;
    canUndo: boolean;
    /** undefined: the host cannot undo a tidy-up */
    undoTidy: (() => Promise<void>) | undefined;
    reload: (quiet?: boolean) => void;
    create: (body: Parameters<NonNullable<{
        fetchThreads: (session: string) => Promise<ChatThreadList>;
        createThread: (session: string, body: {
            task: {
                project: string;
                task: string;
            };
        } | {
            parentKey: string;
            answerText: string;
        } | {
            name: {
                project: string;
                task: string;
            };
            parentKey?: string;
        }) => Promise<ChatThread>;
        updateThread: (session: string, id: string, patch: {
            closed?: boolean;
            readAt?: number;
            command?: string;
            cancelCommand?: boolean;
            name?: {
                project: string;
                task: string;
            };
        }) => Promise<ChatThread>;
        undoTidy?: (session: string) => Promise<ChatThreadList>;
    } | undefined>["createThread"]>[1]) => Promise<ChatThread>;
    update: (id: string, patch: Parameters<NonNullable<{
        fetchThreads: (session: string) => Promise<ChatThreadList>;
        createThread: (session: string, body: {
            task: {
                project: string;
                task: string;
            };
        } | {
            parentKey: string;
            answerText: string;
        } | {
            name: {
                project: string;
                task: string;
            };
            parentKey?: string;
        }) => Promise<ChatThread>;
        updateThread: (session: string, id: string, patch: {
            closed?: boolean;
            readAt?: number;
            command?: string;
            cancelCommand?: boolean;
            name?: {
                project: string;
                task: string;
            };
        }) => Promise<ChatThread>;
        undoTidy?: (session: string) => Promise<ChatThreadList>;
    } | undefined>["updateThread"]>[2]) => Promise<void>;
};
type ThreadNameParts = ChatThread['name'];
/**
 * A typed thread name: "Project · Task" sets both parts, a name without " · " is the task and
 * keeps the project. null for an empty name (cancel)
 */
export declare function parseThreadName(text: string, was: ThreadNameParts): ThreadNameParts | null;
/** What a tab of a thread shows: its state and what is waiting for the user */
export interface ThreadTabState {
    thread: ChatThread;
    /** what the thread needs from the user (question, queued, no-answer, working, unread) */
    need: ThreadNeed | null;
    /** ms of the own message that no answer follows */
    noAnswerAt: number | null;
    /** answers and worker messages after readAt */
    unread: number;
}
/**
 * The state of one thread's tab: what it needs from the user, how long its own message waits
 * without an answer, and how many messages the user has not read.
 */
export declare function threadTabState(input: {
    thread: ChatThread;
    /** the messages of the thread */
    items: ChatItem[];
    /** the agent asks the user in this thread */
    questionHere: boolean;
    /** a turn of the thread runs right now */
    workingHere: boolean;
    /** messages wait in the queue of the thread */
    queued: number;
    /** the tags of the session's threads (a reply of a tag alone is none) */
    tags?: ReadonlySet<string>;
}): ThreadTabState;
/**
 * The tabs in the order they ask for attention: what waits for the user first, the rest in the
 * order they were created.
 */
export declare function sortThreadTabs(tabs: ThreadTabState[]): ThreadTabState[];
/** The actions of a thread: rename it, close it, and show its status task */
export interface ThreadMenuItems {
    onRename: () => void;
    onClose?: () => void;
    onShowStatus?: () => void;
}
/** The quote a reply will carry, above a composer */
export declare const QuoteChip: React.FC<{
    quote: ChatQuote;
    onRemove: () => void;
}>;
/** In the main chat where a thread starts: "3 replies in thread Shop · Checkout" */
export declare const ThreadMarkerRow: React.FC<{
    thread: ChatThread;
    items: ChatItem[];
    onOpen: () => void;
}>;
export type StatusTask = {
    project: string;
    task: string;
};
export declare const DRAFT_THREAD = "draft";
export interface ThreadTabsProps {
    status: ThreadsStatus;
    /** the threads that get a tab, in the order they ask for attention */
    tabs: ThreadTabState[];
    /** the closed threads (they live in the overflow menu) */
    closed: ChatThread[];
    /** the report tasks of the host (the status list of the overflow menu) */
    tasks: ChatThreadTask[];
    /** the open tab: null = the main chat */
    activeId: string | null;
    /** a thread without a task is being written (its tab is a draft) */
    draft: boolean;
    onSelect: (id: string | null) => void;
    onRetry: () => void;
    onNewTask: (task: {
        project: string;
        task: string;
    }) => void;
    onNewFree: () => void;
    onClose: (id: string, closed: boolean) => void;
    onRename: (id: string, name: ThreadNameParts) => void;
    /** a tidy-up of the orchestrator can be undone */
    canUndo?: boolean;
    /** Undo the last tidy-up; absent when the host cannot */
    onUndo?: () => void;
    /** the host shows the details of a report task */
    onShowStatus?: (task: StatusTask) => void;
    /** the agent waits for the user in the main chat */
    mainQuestion?: boolean;
}
/**
 * The tabs of an orchestrator chat: the main chat first, then one tab per thread with its state.
 * Threads that do not fit, the closed ones, the report tasks and the undo wait in the overflow
 * menu.
 */
export declare const ThreadTabs: React.FC<ThreadTabsProps>;
export interface ThreadLogProps {
    /** the items of this log: the main chat (with its thread markers) or the messages of a thread */
    items: (ChatItem | ChatThreadMarker)[];
    /** the threads the markers name */
    threads: ChatThread[];
    /** the messages of every thread (the markers count them) */
    byThread: Map<string, ChatItem[]>;
    /** a marker in the main chat opens its thread */
    onOpenThread: (threadId: string) => void;
    showSteps: boolean;
    harness: string;
    model: string | null;
    /** the answer that is written right now */
    live?: (item: ChatItem) => boolean;
    /** the request that opened the thread, above its messages */
    origin?: ChatThread['origin'];
    /** ms of the own message no answer follows: a note under it */
    noAnswerAt?: number | null;
    /** the messages the agent holds for this tab: queued bubbles at the end */
    held?: {
        id: string;
        text: string;
    }[];
}
/**
 * The log of one tab: the main chat with its thread markers, or the messages of a thread below
 * the request that opened it.
 */
export declare const ThreadLog: React.FC<ThreadLogProps>;
export {};
