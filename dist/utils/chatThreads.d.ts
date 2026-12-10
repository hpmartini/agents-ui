/**
 * Reply quotes and threads of an orchestrator chat. A thread is a slice of the same session: its
 * messages start with the thread's tag (`[Thread: <Project> · <Task>]`), the orchestrator starts
 * its answer with the same tag, and messages of linked workers (`orkumo send`) join it. Anything
 * unclear stays in the main chat; nothing is guessed. Pure: the chat pane routes on every render.
 */
import { type ChatAnswer, type ChatItem } from './chatEvents';
/** Thread as the host stores it (Orkumo: `/api/orchestrator/threads`) */
export interface ChatThread {
    id: string;
    /** Written in front of every message of the thread; fixed when the thread is created */
    tag: string;
    name: {
        project: string;
        task: string;
    };
    /** ms */
    createdAt: number;
    /** ms; answers and worker messages after it count as unread */
    readAt: number;
    /** Workers whose `orkumo send` messages join the thread (task refs, sessions in its repo) */
    agents: string[];
    closed: boolean;
    /** Key of the answer the thread was opened on */
    parentKey?: string | null;
    /** Repo or monorepo subfolder of the bound project */
    repo?: string | null;
    /** From the bound status task (title, note, description, refs); null without binding */
    summary?: string | null;
    /** Bound status task, null for a thread opened on an answer */
    binding?: {
        project: string;
        task: string;
    } | null;
    /**
     * Command marks (`at`: ms, host clock): a command goes out without the tag, so each mark gives
     * the thread the first prompt at or after it that is the command
     */
    commands?: {
        at: number;
        command: string;
    }[];
    /** Renamed by the user in the UI: never named automatically again */
    renamed?: boolean;
    /** The most pressing state of the thread's agents (the host's `displayState`), null: none known */
    agentState?: string | null;
    /**
     * The request that opened the thread (the host fills it): its text, when, and who sent it
     * (`user`: Hape, `agent`: another agent)
     */
    origin?: {
        text: string;
        at: number;
        agentId?: string | null;
        from: 'user' | 'agent';
        /**
         * Routing key (`entryKey`) of the transcript message that carries the request, when the host
         * found it there: the origin card stands in for that message
         */
        entryKey?: string;
    } | null;
    /** The host named the thread itself (the user did not): it names it again after a rename */
    autoName?: boolean;
    /**
     * The user made it (the composer's create): it stays in the strip before its first prompt;
     * `topic`: the host's topic layer opened it for a topic
     */
    createdBy?: 'user' | 'topic';
    /** Topic id: the same string is the Postfach `--thema` and the handoff file name */
    slug?: string;
    /** Postfach messages sent with this topic (`--thema <slug>`), oldest first */
    mail?: ChatThreadMail[];
    /** Path of the topic's handoff file when it exists */
    handoff?: string | null;
}
/** A Postfach message of a topic thread */
export interface ChatThreadMail {
    id: number;
    /** ISO time */
    ts: string;
    from: string;
    type: string;
    text: string;
}
/**
 * Where a message stands in the host's topic layer: `pending` (the model judges it), `auto`
 * (moved without a click), `suggested`, `kept`, `unassigned` (the model failed: it stayed),
 * `fixed` (the user's word)
 */
export type ChatTopicStatus = 'pending' | 'auto' | 'suggested' | 'kept' | 'unassigned' | 'fixed';
/** Where a suggestion points: an existing thread or a new topic */
export type ChatTopicTarget = {
    thread: string;
} | {
    newTopic: {
        slug: string;
        name: string;
    };
};
export interface ChatTopicEntry {
    status: ChatTopicStatus;
    /** Thread id or 'main' */
    thread: string;
    confidence?: number;
    suggest?: ChatTopicTarget;
}
/** A split (messages of `thread` belong elsewhere) or a merge (`thread` into `into`) */
export type ChatTopicSuggestion = {
    id: string;
    kind: 'split';
    thread: string;
    keys: string[];
    to: ChatTopicTarget;
    confidence: number;
} | {
    id: string;
    kind: 'merge';
    thread: string;
    into: string;
    confidence: number;
};
/** The host's topic layer (Orkumo: `topics` of `/api/orchestrator/threads`) */
export interface ChatTopics {
    /** By entry key (`entryKey`) */
    entries: Record<string, ChatTopicEntry>;
    suggestions: ChatTopicSuggestion[];
    /** The last step one click takes back (after it: the step before); null: none */
    lastOp?: ChatTopicStep | null;
}
/** A topic step the user took (assign, split, merge): what one click takes back */
export interface ChatTopicStep {
    id: string;
    kind: 'assign' | 'split' | 'merge';
    /** Thread id or 'main' */
    to: string;
}
/** The orchestrator's tidy-up layer over the transcript (`orkumo thread move/merge`) */
export interface ChatThreadOverrides {
    /** Entry key (`entryKey`) → thread id, or 'main' */
    entries: Record<string, string>;
    /** Merged source thread id → target thread id; sources are hidden */
    merged: Record<string, string>;
}
/** Routing key of an item: its transcript key without the history page prefixes `h<before>:` */
export declare const entryKey: (item: {
    key: string;
}) => string;
/** Final thread of `id` along the merge chain; an unknown target (or a cycle) keeps `id` */
export declare function threadTarget(id: string, threads: ChatThread[], overrides?: ChatThreadOverrides): string;
/** Threads the panel lists: merged sources are gone */
export declare const visibleThreads: (threads: ChatThread[], overrides?: ChatThreadOverrides) => ChatThread[];
/** Shown name: "Project · Task", Markdown stripped, a doubled part once */
export declare function threadTitle(name: {
    project: string;
    task: string;
}): string;
/** Where a thread starts in the main chat: "N replies in thread …" */
export interface ChatThreadMarker {
    kind: 'thread';
    key: string;
    threadId: string;
    count: number;
}
export declare const threadTag: (name: {
    project: string;
    task: string;
}) => string;
/**
 * The command a thread message starts with (`/status-report`), else null; only a command of the
 * chat's list (`/tmp ist voll` is text). The CLI runs a command only as the first word: it goes
 * out without the tag line and its turn finds the thread by a mark
 */
export declare function threadCommand(body: string, commands: {
    name: string;
}[]): string | null;
/**
 * Message text without the tags of `tags` (every thread of the session, merged and closed ones
 * too: after a merge or a move a message keeps its source's tag, shown in another thread or the
 * main chat): a leading one, and lines that are only one (one answer to prompts of several
 * threads opens each part with one). Other text that looks like a tag stays, and nothing inside
 * a fenced code block goes (an unclosed fence, e.g. while streaming, runs to the end)
 */
export declare function stripTag(text: string, tags: ReadonlySet<string>): string;
export declare const hhmm: (ms: number) => string;
/** First lines of a quoted text, cut with an ellipsis */
export declare function quoteExcerpt(text: string): string;
/** Sent in front of a reply: `Re your reply from 09:32: "…"` (no time when the transcript has none) */
export declare const quoteHeader: (ts: number | undefined, text: string) => string;
/** A sent reply split back into the quote and the user's text; null for a plain prompt */
export declare function parseQuote(text: string): {
    time: string | null;
    quote: string;
    body: string;
} | null;
/** The text an answer shows (its text blocks) */
export declare const answerText: (a: ChatAnswer) => string;
export declare const itemTime: (item: ChatItem) => number | undefined;
/**
 * The id of an agent without its harness prefix: `omp-<uuid>` and `<uuid>` name the same agent,
 * so a lookup that compares one form against the other finds nothing
 */
export declare const agentKey: (id: string) => string;
/** Thread of one chat item, null when it stays in the main chat */
export declare function threadOf(item: ChatItem, threads: ChatThread[]): string | null;
/**
 * Commands threads sent while the agent works: Claude Code logs their enqueue without the text, so
 * each empty queue entry stands for one of the newest marks no logged prompt has claimed yet; the
 * rest are main-chat commands, shown as `command` so nothing typed disappears
 */
export declare function queuedCommands(items: ChatItem[], threads: ChatThread[], placeholders: number, 
/** What a placeholder no mark claims shows in the main chat: a main `/command` waiting */
command: string): string[];
/**
 * Splits the chat: thread items go to their thread, the main chat keeps the rest plus one marker
 * per thread (after the answer it was opened on, else where its first message was). An answer of
 * tool steps only follows the item before it; a command sent from a thread goes there by its mark
 */
export declare function routeThreads(items: ChatItem[], threads: ChatThread[], 
/** The items are the whole history (no older page left to load) */
complete?: boolean, 
/** ms of the newest prompt before the loaded items (host's `devorbit_page`), if known */
olderTs?: number, 
/** The orchestrator's tidy-up layer: decides before every other rule */
overrides?: ChatThreadOverrides): {
    main: (ChatItem | ChatThreadMarker)[];
    byThread: Map<string, ChatItem[]>;
    /** The thread every item belongs to (null = main), also an answer that shows no bubble */
    threadOfItem: Map<ChatItem, string | null>;
};
/** Answers and worker messages of a thread after `readAt`; own prompts never count */
export declare const unreadCount: (items: ChatItem[], readAt: number, tags?: ReadonlySet<string>) => number;
/**
 * The time of the newest own message of a thread that no answer follows: the orchestrator asked
 * and nobody answered. A message of another agent is no own message; a prompt that is not sent
 * yet asks nothing. Null when every own message has an answer after it.
 */
export declare function noAnswerSince(items: ChatItem[], tags?: ReadonlySet<string>): number | null;
/** What a thread needs from the user: the first that applies */
export type ThreadNeed = 'question' | 'queued' | 'working' | 'no-answer' | 'unread';
/**
 * What a thread needs from the user: a question first, then the queued messages, then the working
 * turn, then an own message no answer follows, then an answer that was not read yet
 */
export declare function threadNeed(input: {
    /** The thread asks a question (a card with choices) */
    questionHere: boolean;
    /** A turn of the thread runs right now */
    workingHere: boolean;
    /** The messages of the thread */
    items: ChatItem[];
    /** ms of the last read; without it nothing is unread */
    readAt?: number | null;
    /** How many messages wait in the queue */
    queued: number;
    /** The tags of the session's threads: a reply of a tag alone is none */
    tags?: ReadonlySet<string>;
}): ThreadNeed | null;
/**
 * The threads the tabs show: the open ones, minus the ones the host named and nobody used (no
 * message, no request, no agent, not opened from an answer, no held message, not the open tab).
 * The order of the list stays.
 */
export declare function visibleThreadTabs(threads: ChatThread[], byThread: Map<string, ChatItem[]>, keep?: {
    /** The thread of the open tab (after merges) */
    active?: string | null;
    /** Held messages by thread id */
    held?: Map<string, unknown[]>;
}): ChatThread[];
/**
 * The held messages of every tab, resolved like the delivered message: the sender header
 * (`[from agent … via orkumo send]`) comes first and the thread tag after it; a bound sender's
 * message without a tag goes to its thread; merged threads route to the one that survives. The
 * rest goes to the main chat.
 */
export declare function heldByThread<T extends {
    text: string;
    createdAt?: string;
}>(held: T[], threads: ChatThread[], overrides?: ChatThreadOverrides): Map<string, T[]>;
