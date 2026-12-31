/**
 * A chat stream that reconnects replays its history (`ChatHandlers.onOpen`). The view keeps showing
 * what it has: the replay is folded aside and merged here in one step. A message that is already
 * shown keeps its key and object, so its row neither remounts nor renders again; only what is new
 * is added. Clearing the log and filling it event by event rebuilt every row and ran the log from
 * its top to its end on each reconnect.
 */
import type { ChatHistoryPage } from '../transport';
import { type ChatState } from './chatEvents';
/** The host names the end of a replay: on its `devorbit_page` (`replay: true`), then this event */
export declare const REPLAY_END = "devorbit_replayed";
/** The replay's own promise that `REPLAY_END` follows (older hosts: absent) */
export declare const announcesEnd: (event: unknown) => boolean;
export declare const endsReplay: (event: unknown) => boolean;
export declare const foldEvents: (state: ChatState, events: readonly unknown[]) => ChatState;
export declare const foldReplay: (events: readonly unknown[]) => ChatState;
/**
 * `shown` brought up to `replay` (the last turns of the same session). Older turns loaded before
 * stay in front. null when the two have no message in common: nothing to line them up by.
 * `sameView`: the server view is the one `shown` came from, so its cursor for older pages holds;
 * another view (server restart) counts anew and `prependNew` drops what is loaded already.
 */
export declare function mergeReplay(shown: ChatState, replay: ChatState, sameView: boolean): ChatState | null;
/** The part of an older page that is not loaded yet: it ends where the loaded messages start */
export declare function prependNew(state: ChatState, page: ChatHistoryPage): ChatState;
