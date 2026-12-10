/**
 * Reply quotes and threads of an orchestrator chat. A thread is a slice of the same session: its
 * messages start with the thread's tag (`[Thread: <Project> · <Task>]`), the orchestrator starts
 * its answer with the same tag, and messages of linked workers (`orkumo send`) join it. Anything
 * unclear stays in the main chat; nothing is guessed. Pure: the chat pane routes on every render.
 */
import { agentMessage, type ChatAnswer, type ChatItem } from './chatEvents';
import { leadingCommand } from './chatComposer';

/** Thread as the host stores it (Orkumo: `/api/orchestrator/threads`) */
export interface ChatThread {
  id: string;
  /** Written in front of every message of the thread; fixed when the thread is created */
  tag: string;
  name: { project: string; task: string };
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
  binding?: { project: string; task: string } | null;
  /**
   * Command marks (`at`: ms, host clock): a command goes out without the tag, so each mark gives
   * the thread the first prompt at or after it that is the command
   */
  commands?: { at: number; command: string }[];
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
export type ChatTopicTarget = { thread: string } | { newTopic: { slug: string; name: string } };

export interface ChatTopicEntry {
  status: ChatTopicStatus;
  /** Thread id or 'main' */
  thread: string;
  confidence?: number;
  suggest?: ChatTopicTarget;
}

/** A split (messages of `thread` belong elsewhere) or a merge (`thread` into `into`) */
export type ChatTopicSuggestion =
  | {
      id: string;
      kind: 'split';
      thread: string;
      keys: string[];
      to: ChatTopicTarget;
      confidence: number;
    }
  | { id: string; kind: 'merge'; thread: string; into: string; confidence: number };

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
export const entryKey = (item: { key: string }) => item.key.replace(/^(?:h\d+:)+/, '');

/** Final thread of `id` along the merge chain; an unknown target (or a cycle) keeps `id` */
export function threadTarget(
  id: string,
  threads: ChatThread[],
  overrides?: ChatThreadOverrides
): string {
  const merged = overrides?.merged ?? {};
  const seen = new Set<string>();
  let to = id;
  while (merged[to] && !seen.has(to)) {
    seen.add(to);
    to = merged[to];
  }
  return to !== id && threads.some((t) => t.id === to) ? to : id;
}

/** Threads the panel lists: merged sources are gone */
export const visibleThreads = (threads: ChatThread[], overrides?: ChatThreadOverrides) =>
  overrides ? threads.filter((t) => threadTarget(t.id, threads, overrides) === t.id) : threads;

/** Markdown left in old stored names (`**`, backticks, leading "- " or "#") */
const plainName = (s: string) =>
  s
    .replace(/\*\*|`/g, '')
    .replace(/^\s*(?:[-*]\s+|#+\s*)+/, '')
    .trim();

/** Shown name: "Project · Task", Markdown stripped, a doubled part once */
export function threadTitle(name: { project: string; task: string }): string {
  const parts = [plainName(name.project), plainName(name.task)].filter(Boolean);
  return [...new Set(parts)].join(' · ');
}

/** Where a thread starts in the main chat: "N replies in thread …" */
export interface ChatThreadMarker {
  kind: 'thread';
  key: string;
  threadId: string;
  count: number;
}

const TAG_START = '[Thread: ';

export const threadTag = (name: { project: string; task: string }) =>
  `${TAG_START}${name.project} · ${name.task}]`;

/** The marked command, also as the CLI logs it with its plugin prefix (`/retro` → `/x:retro`) */
const sameCommand = (logged: string, marked: string) =>
  logged === marked || logged.endsWith(`:${marked.slice(1)}`);

/**
 * The command a thread message starts with (`/status-report`), else null; only a command of the
 * chat's list (`/tmp ist voll` is text). The CLI runs a command only as the first word: it goes
 * out without the tag line and its turn finds the thread by a mark
 */
export function threadCommand(body: string, commands: { name: string }[]): string | null {
  const command = leadingCommand(body.trim())?.command;
  if (!command) return null;
  return commands.some(
    (c) => sameCommand(command, `/${c.name}`) || sameCommand(`/${c.name}`, command)
  )
    ? command
    : null;
}

const FENCE_RE = /^\s*(`{3,}|~{3,})/;

/**
 * Message text without the tags of `tags` (every thread of the session, merged and closed ones
 * too: after a merge or a move a message keeps its source's tag, shown in another thread or the
 * main chat): a leading one, and lines that are only one (one answer to prompts of several
 * threads opens each part with one). Other text that looks like a tag stays, and nothing inside
 * a fenced code block goes (an unclosed fence, e.g. while streaming, runs to the end)
 */
export function stripTag(text: string, tags: ReadonlySet<string>): string {
  if (!tags.size) return text;
  const start = text.trimStart();
  const lead = [...tags].find((tag) => start.startsWith(tag));
  const body = lead ? start.slice(lead.length).replace(/^[ \t]*\n?/, '') : text;
  let fence: string | null = null;
  const kept: string[] = [];
  for (const line of body.split('\n')) {
    const mark = FENCE_RE.exec(line)?.[1];
    if (mark && !fence) fence = mark;
    else if (
      mark &&
      fence &&
      mark[0] === fence[0] &&
      mark.length >= fence.length &&
      !line.trim().slice(mark.length)
    )
      fence = null;
    else if (!fence && tags.has(line.trim())) continue;
    kept.push(line);
  }
  return kept.join('\n');
}

export const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const QUOTE_LINES = 3;
const QUOTE_CHARS = 280;
const QUOTE_RE = /^Re your reply(?: from (\d\d:\d\d))?: "([\s\S]*?)"\n\n/;

/** First lines of a quoted text, cut with an ellipsis */
export function quoteExcerpt(text: string): string {
  const lines = text.trim().split('\n');
  let out = lines.slice(0, QUOTE_LINES).join('\n');
  if (out.length > QUOTE_CHARS) out = out.slice(0, QUOTE_CHARS).trimEnd();
  return out.length < text.trim().length ? `${out}…` : out;
}

/** Sent in front of a reply: `Re your reply from 09:32: "…"` (no time when the transcript has none) */
export const quoteHeader = (ts: number | undefined, text: string) =>
  `Re your reply${ts === undefined ? '' : ` from ${hhmm(ts)}`}: "${quoteExcerpt(text)}"\n\n`;

/** A sent reply split back into the quote and the user's text; null for a plain prompt */
export function parseQuote(
  text: string
): { time: string | null; quote: string; body: string } | null {
  const m = QUOTE_RE.exec(text);
  return m ? { time: m[1] ?? null, quote: m[2], body: text.slice(m[0].length) } : null;
}

/** The text an answer shows (its text blocks) */
export const answerText = (a: ChatAnswer) =>
  a.parts
    .flatMap((p) => p.blocks)
    .filter((b) => b.type === 'text')
    .map((b) => (b as { text: string }).text)
    .join('\n\n');

export const itemTime = (item: ChatItem): number | undefined =>
  item.kind === 'answer' ? item.parts[0]?.ts : item.kind === 'user' ? item.ts : undefined;

const firstText = (a: ChatAnswer) => {
  for (const p of a.parts)
    for (const b of p.blocks) if (b.type === 'text' && b.text.trim()) return b.text.trimStart();
  return '';
};

/** A sender id of the header (often shortened) names this linked agent */
const MIN_ID = 8;
/**
 * The id of an agent without its harness prefix: `omp-<uuid>` and `<uuid>` name the same agent,
 * so a lookup that compares one form against the other finds nothing
 */
export const agentKey = (id: string): string => id.replace(/^omp-/, '');
/**
 * Do both ids name the same agent (either form; a shortened sender matches a prefix)? The same
 * id in both forms is the same agent, however short it is; a prefix needs enough characters
 */
const sameAgent = (linked: string, sender: string) => {
  const key = agentKey(sender);
  const other = agentKey(linked);
  return other === key || (sender.length >= MIN_ID && other.startsWith(key));
};

/**
 * Does the answer carry anything to show? Its text, a tool step (the pills and steps read it), a
 * failure, or the mark of a turn that is still writing. Only a turn with none of these is dropped:
 * it would be an empty bubble (the host writes no entry for it either).
 */
const answerHasContent = (a: ChatAnswer, tags: ReadonlySet<string>) =>
  a.parts.some(
    (p) => p.streaming || p.blocks.some((b) => b?.type === 'tool' || b?.type === 'thinking')
  ) ||
  stripTag(answerText(a), tags).trim() !== '' ||
  (a.result !== null && !a.result.ok);

const NO_TAGS: ReadonlySet<string> = new Set();

/**
 * A reply the user reads: text without the routing tag (the renderer strips it), a failure, or a
 * turn still writing; tool steps and thinking alone are none
 */
const isReply = (a: ChatAnswer, tags: ReadonlySet<string>) =>
  a.parts.some((p) => p.streaming) ||
  stripTag(answerText(a), tags).trim() !== '' ||
  (a.result !== null && !a.result.ok);

/** Thread of one chat item, null when it stays in the main chat */
export function threadOf(item: ChatItem, threads: ChatThread[]): string | null {
  const byTag = (text: string) => {
    const hits = threads.filter((t) => text.startsWith(t.tag));
    return hits.length === 1 ? hits[0].id : null;
  };
  if (item.kind === 'answer') return byTag(firstText(item));
  if (item.kind !== 'user') return null;
  const sent = agentMessage(item.text);
  if (!sent) return byTag(item.text.trimStart());
  const tagged = byTag(sent.body.trimStart());
  if (tagged) return tagged;
  const sender = sent.id;
  if (!sender) return null;
  const linked = threads.filter(
    (t) =>
      !t.closed &&
      (item.ts === undefined || item.ts >= t.createdAt) &&
      t.agents.some((a) => sameAgent(a, sender))
  );
  return linked.length === 1 ? linked[0].id : null;
}

/**
 * Command prompts the threads' marks claim: a mark is one turn, so it takes the first prompt at or
 * after it that is its command, one each (a tidy-up move of it still uses the mark up: the move
 * decides where it goes). Prompts in between are skipped: Claude Code logs a
 * command typed while the agent works only when the turn ends, after prompts typed later. Only
 * while the loaded items reach back to the mark (an item before it, the host's `olderTs`: the
 * prompt before the window, or the whole history): with its turn paged out, a later identical
 * command would look first; the mark claims again once the older pages are in.
 * shortcut: a mark whose command never got logged (interrupted, queue taken back) claims the next
 * identical command from the main chat; upgrade when the host drops such marks
 */
function commandTurns(
  items: ChatItem[],
  threads: ChatThread[],
  complete: boolean,
  olderTs: number | undefined
): Map<ChatItem, string> {
  const claimed = new Map<ChatItem, string>();
  const marks = threads
    .flatMap((t) => (t.commands ?? []).map((m) => ({ ...m, id: t.id })))
    .sort((a, b) => a.at - b.at);
  const oldest = Math.min(...items.map((i) => itemTime(i) ?? Infinity));
  for (const mark of marks) {
    // strictly before: an item at the mark's time may be its own command, no proof of reach
    if (!complete && !(oldest < mark.at) && !(olderTs !== undefined && olderTs < mark.at)) continue;
    const own = items.find(
      (i) =>
        i.kind === 'user' &&
        // a queued prompt (no time yet) comes after every logged one
        (i.queued || (i.ts !== undefined && i.ts >= mark.at)) &&
        !claimed.has(i) &&
        !agentMessage(i.text) &&
        sameCommand(leadingCommand(i.text.trim())?.command ?? '', mark.command) &&
        !threadOf(i, threads)
    );
    if (own) claimed.set(own, mark.id);
  }
  return claimed;
}

/**
 * Commands threads sent while the agent works: Claude Code logs their enqueue without the text, so
 * each empty queue entry stands for one of the newest marks no logged prompt has claimed yet; the
 * rest are main-chat commands, shown as `command` so nothing typed disappears
 */
export function queuedCommands(
  items: ChatItem[],
  threads: ChatThread[],
  placeholders: number,
  /** What a placeholder no mark claims shows in the main chat: a main `/command` waiting */
  command: string
): string[] {
  if (!placeholders) return [];
  const marked = threads
    .flatMap((t) => t.commands ?? [])
    .filter(
      (m) =>
        !items.some(
          (i) =>
            i.kind === 'user' &&
            i.ts !== undefined &&
            i.ts >= m.at &&
            sameCommand(leadingCommand(i.text.trim())?.command ?? '', m.command)
        )
    )
    .sort((a, b) => a.at - b.at)
    .slice(-placeholders)
    .map((m) => m.command);
  return [...marked, ...Array<string>(placeholders - marked.length).fill(command)];
}

/**
 * Splits the chat: thread items go to their thread, the main chat keeps the rest plus one marker
 * per thread (after the answer it was opened on, else where its first message was). An answer of
 * tool steps only follows the item before it; a command sent from a thread goes there by its mark
 */
export function routeThreads(
  items: ChatItem[],
  threads: ChatThread[],
  /** The items are the whole history (no older page left to load) */
  complete = false,
  /** ms of the newest prompt before the loaded items (host's `devorbit_page`), if known */
  olderTs?: number,
  /** The orchestrator's tidy-up layer: decides before every other rule */
  overrides?: ChatThreadOverrides
): {
  main: (ChatItem | ChatThreadMarker)[];
  byThread: Map<string, ChatItem[]>;
  /** The thread every item belongs to (null = main), also an answer that shows no bubble */
  threadOfItem: Map<ChatItem, string | null>;
} {
  const threadOfItem = new Map<ChatItem, string | null>();
  const byThread = new Map<string, ChatItem[]>();
  const main: (ChatItem | ChatThreadMarker)[] = [];
  const markers = new Map<string, ChatThreadMarker>();
  const marker = (id: string) => {
    let m = markers.get(id);
    if (!m) {
      m = { kind: 'thread', key: `thread-${id}`, threadId: id, count: 0 };
      markers.set(id, m);
    }
    return m;
  };
  const parents = new Map(
    threads.flatMap((t) => (t.parentKey ? [[entryKey({ key: t.parentKey }), t.id] as const] : []))
  );
  const known = new Set(threads.map((t) => t.id));
  const target = (id: string | null) => id && threadTarget(id, threads, overrides);
  const commands = commandTurns(items, threads, complete, olderTs);
  const tags = new Set(threads.map((t) => t.tag));
  let prev: string | null = null;
  for (const item of items) {
    // An answer without a tag (orchestrators started before the tag rule, tool steps only) is the
    // turn of the thread message before it; a tag of its own, known or not, decides instead
    const untagged = item.kind === 'answer' && !firstText(item).startsWith(TAG_START);
    // closed threads too: closing must not move their answers back into the main chat
    // the turn of a peer message is its thread: the orchestrator answers the worker there
    const turn: string | null = prev;
    // a tidy-up move wins; one to a thread this list does not know falls back to the rules
    const moved = overrides?.entries[entryKey(item)];
    const id: string | null =
      moved === 'main'
        ? null
        : moved && known.has(moved)
          ? target(moved)
          : !threads.length
            ? null
            : commands.has(item)
              ? target(commands.get(item)!)
              : untagged
                ? (target(threadOf(item, threads)) ?? turn)
                : target(threadOf(item, threads));
    prev = id;
    threadOfItem.set(item, id);
    // an answer with nothing to show belongs to no chat (the host writes no entry for it either).
    // The turn still moves on: the answer after it keeps the thread. Tool steps and failures stay:
    // the pills and the failure mark read them (the card draws no bubble for a turn without text)
    if (item.kind === 'answer' && !answerHasContent(item, tags)) continue;
    if (id) {
      byThread.set(id, [...(byThread.get(id) ?? []), item]);
      const m = marker(id);
      if (!main.includes(m)) main.push(m);
      continue;
    }
    main.push(item);
    const opened = parents.get(entryKey(item));
    // a merged thread shows under its target's marker only
    if (opened && target(opened) === opened && !main.includes(marker(opened)))
      main.push(marker(opened));
  }
  for (const [id, m] of markers) m.count = byThread.get(id)?.length ?? 0;
  return { main, byThread, threadOfItem };
}

/** Answers and worker messages of a thread after `readAt`; own prompts never count */
export const unreadCount = (items: ChatItem[], readAt: number, tags = NO_TAGS) =>
  items.filter(
    (i) =>
      ((i.kind === 'answer' && isReply(i, tags)) || (i.kind === 'user' && agentMessage(i.text))) &&
      (itemTime(i) ?? 0) > readAt
  ).length;

/**
 * The time of the newest own message of a thread that no answer follows: the orchestrator asked
 * and nobody answered. A message of another agent is no own message; a prompt that is not sent
 * yet asks nothing. Null when every own message has an answer after it.
 */
export function noAnswerSince(items: ChatItem[], tags = NO_TAGS): number | null {
  let asked = -1;
  let askedAt: number | null = null;
  let answered = -1;
  items.forEach((item, i) => {
    if (item.kind === 'answer' && isReply(item, tags)) answered = i;
    else if (item.kind === 'user' && !agentMessage(item.text) && item.ts !== undefined) {
      asked = i;
      askedAt = item.ts;
    }
  });
  return asked > answered ? askedAt : null;
}

/** What a thread needs from the user: the first that applies */
export type ThreadNeed = 'question' | 'queued' | 'working' | 'no-answer' | 'unread';

/**
 * What a thread needs from the user: a question first, then the queued messages, then the working
 * turn, then an own message no answer follows, then an answer that was not read yet
 */
export function threadNeed(input: {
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
}): ThreadNeed | null {
  if (input.questionHere) return 'question';
  if (input.queued > 0) return 'queued';
  // a running turn of the thread means the own message is being answered
  if (input.workingHere) return 'working';
  if (noAnswerSince(input.items, input.tags) !== null) return 'no-answer';
  const readAt = input.readAt;
  if (readAt === undefined || readAt === null) return null;
  const unread = input.items.some(
    (item) =>
      item.kind === 'answer' && isReply(item, input.tags ?? NO_TAGS) && (itemTime(item) ?? 0) > readAt
  );
  return unread ? 'unread' : null;
}

/**
 * The threads the tabs show: the open ones, minus the ones the host named and nobody used (no
 * message, no request, no agent, not opened from an answer, no held message, not the open tab).
 * The order of the list stays.
 */
export function visibleThreadTabs(
  threads: ChatThread[],
  byThread: Map<string, ChatItem[]>,
  keep?: {
    /** The thread of the open tab (after merges) */
    active?: string | null;
    /** Held messages by thread id */
    held?: Map<string, unknown[]>;
  }
): ChatThread[] {
  return threads.filter(
    (t) =>
      !t.closed &&
      !(
        t.autoName === true &&
        !byThread.get(t.id)?.length &&
        !t.origin?.text &&
        !t.agents.length &&
        !t.parentKey &&
        t.createdBy !== 'user' &&
        keep?.active !== t.id &&
        !keep?.held?.get(t.id)?.length
      )
  );
}

/**
 * The held messages of every tab, resolved like the delivered message: the sender header
 * (`[from agent … via orkumo send]`) comes first and the thread tag after it; a bound sender's
 * message without a tag goes to its thread; merged threads route to the one that survives. The
 * rest goes to the main chat.
 */
export function heldByThread<T extends { text: string; createdAt?: string }>(
  held: T[],
  threads: ChatThread[],
  overrides?: ChatThreadOverrides
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  held.forEach((message, i) => {
    const at = message.createdAt ? Date.parse(message.createdAt) : NaN;
    const found = threadOf(
      { kind: 'user', key: `held-${i}`, text: message.text, ...(Number.isNaN(at) ? {} : { ts: at }) },
      threads
    );
    const id = found ? threadTarget(found, threads, overrides) : 'main';
    map.set(id, [...(map.get(id) ?? []), message]);
  });
  return map;
}
