/**
 * A chat stream that reconnects replays its history (`ChatHandlers.onOpen`). The view keeps showing
 * what it has: the replay is folded aside and merged here in one step. A message that is already
 * shown keeps its key and object, so its row neither remounts nor renders again; only what is new
 * is added. Clearing the log and filling it event by event rebuilt every row and ran the log from
 * its top to its end on each reconnect.
 */
import type { ChatHistoryPage } from '../transport';
import {
  initialChatState,
  prependHistory,
  reduceChat,
  type ChatMessage,
  type ChatState,
} from './chatEvents';

/** The host names the end of a replay: on its `devorbit_page` (`replay: true`), then this event */
export const REPLAY_END = 'devorbit_replayed';

type Json = Record<string, unknown>;
const typeOf = (event: unknown) =>
  event && typeof event === 'object' ? (event as Json).type : undefined;

/** The replay's own promise that `REPLAY_END` follows (older hosts: absent) */
export const announcesEnd = (event: unknown) =>
  typeOf(event) === 'devorbit_page' && (event as Json).replay === true;
export const endsReplay = (event: unknown) => typeOf(event) === REPLAY_END;

export const foldEvents = (state: ChatState, events: readonly unknown[]): ChatState =>
  events.reduce<ChatState>(reduceChat, state);
export const foldReplay = (events: readonly unknown[]) => foldEvents(initialChatState, events);

/** What names a message in any replay: the transcript's own id. null: only its position does */
function identity(m: ChatMessage): string | null {
  const key = m.key.replace(/^(?:h\d+:|n\d+:)+/, ''); // the page or merge that brought it
  if (m.kind === 'assistant') return /^a\d+$/.test(key) ? null : `assistant:${key}`;
  if (m.kind !== 'user') return null;
  if (!/^u\d+$/.test(key)) return `user:${key}`;
  return m.ts === undefined ? null : `user:${m.ts}:${m.text}`;
}

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Json;
  const y = b as Json;
  const keys = Object.keys(x);
  return (
    keys.length === Object.keys(y).length &&
    keys.every((k) => Object.hasOwn(y, k) && same(x[k], y[k]))
  );
}

/** Equal apart from the key and `initial` (a replay of the last turns does not know the first) */
const sameMessage = (a: ChatMessage, b: ChatMessage) =>
  same({ ...a, key: '', initial: undefined }, { ...b, key: '', initial: undefined });

const positions = (messages: readonly ChatMessage[]) => {
  const at = new Map<string, number>();
  messages.forEach((m, i) => {
    const id = identity(m);
    if (id) at.set(id, i);
  });
  return at;
};

/**
 * `shown` brought up to `replay` (the last turns of the same session). Older turns loaded before
 * stay in front. null when the two have no message in common: nothing to line them up by.
 * `sameView`: the server view is the one `shown` came from, so its cursor for older pages holds;
 * another view (server restart) counts anew and `prependNew` drops what is loaded already.
 */
export function mergeReplay(
  shown: ChatState,
  replay: ChatState,
  sameView: boolean
): ChatState | null {
  if (!shown.messages.length) return replay;
  const at = positions(shown.messages);
  const first = replay.messages.findIndex((m) => at.has(identity(m) ?? ''));
  if (first < 0) return null;
  // index in `shown` minus index in `replay`; a message found by its id corrects it
  let shift = at.get(identity(replay.messages[first])!)! - first;
  const front = shown.messages.slice(0, Math.max(0, shift));
  const used = new Set(front.map((m) => m.key));
  const messages = [
    ...front,
    ...replay.messages.map((m, i) => {
      const id = identity(m);
      const found = id === null ? undefined : at.get(id);
      if (found !== undefined) shift = found - i;
      const old = shown.messages[found ?? i + shift];
      const matches =
        old && !used.has(old.key) && old.kind === m.kind && identity(old) === id && i + shift >= 0;
      let next = m;
      if (matches) next = sameMessage(old, m) ? old : { ...m, key: old.key };
      // a key counted from the message's position may be taken by an older turn
      for (let n = 0; used.has(next.key); n++) next = { ...m, key: `n${n}:${m.key}` };
      used.add(next.key);
      return next;
    }),
  ];
  const unchanged =
    messages.length === shown.messages.length && messages.every((m, i) => m === shown.messages[i]);
  const merged: ChatState = {
    ...replay,
    messages: unchanged ? shown.messages : messages,
    sessionId: replay.sessionId ?? shown.sessionId,
    model: replay.model ?? shown.model,
    effort: replay.effort ?? shown.effort,
    filled: { ...shown.filled, ...replay.filled },
    sub: { ...shown.sub, ...replay.sub },
    commands: replay.commands.length ? replay.commands : shown.commands,
    agents: replay.agents.length ? replay.agents : shown.agents,
    endedTasks: [...new Set([...shown.endedTasks, ...replay.endedTasks])],
    older: front.length && sameView ? shown.older : replay.older,
  };
  // nothing happened meanwhile: the same state, so nothing renders
  return same(merged, shown) ? shown : merged;
}

/** The part of an older page that is not loaded yet: it ends where the loaded messages start */
export function prependNew(state: ChatState, page: ChatHistoryPage): ChatState {
  const next = prependHistory(state, page);
  const count = next.messages.length - state.messages.length;
  const at = positions(state.messages);
  const known = next.messages.slice(0, count).findIndex((m) => at.has(identity(m) ?? ''));
  if (known < 0) return next;
  return { ...next, messages: [...next.messages.slice(0, known), ...state.messages] };
}
