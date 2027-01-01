/**
 * What a chat pane's UI view holds that is not on the server: its unsent drafts (one per target)
 * and the open thread tab, written on every change. A pane's ChatPane remounts with a change of the
 * split tree (the next one mounts before the old one unmounts); it starts from this.
 * The mounted pane also saves a copy in IndexedDB by session.
 */
import type { ChatQuote } from './ChatMessages';
import type { ChatState } from '../../../utils/chatEvents';
import type { LogPlace } from '../../../hooks/useFollowLog';

export interface PaneDraft {
  text: string;
  images: File[];
  quote: ChatQuote | null;
}

export interface PaneMemory extends PaneDraft {
  /** A failed read is not permission to replace the durable attachments. */
  mediaReadFailed?: boolean;
  /** null = the main chat, a thread id, or the new-thread draft */
  activeTab: string | null;
  /** drafts of the other targets, by draft key */
  drafts: Map<string, PaneDraft>;
}

const memory = new Map<string, { scope: string; draft: PaneMemory }>();
// the reader's place in a pane's logs (main, a thread), by pane id and log
const places = new Map<string, LogPlace>();
const placeKey = (paneId: string, log: string) => `${paneId}\n${log}`;

/** Where the reader was in a log of a pane, null at its end */
export function panePlaceOf(paneId: string, log: string): LogPlace | null {
  return places.get(placeKey(paneId, log)) ?? null;
}

export function keepPanePlace(paneId: string, log: string, place: LogPlace | null): void {
  if (place) places.set(placeKey(paneId, log), place);
  else places.delete(placeKey(paneId, log));
}

/** The log a pane's UI view shows, and the session and server view it came from */
export interface PaneLog {
  sessionId: string | null;
  chatId: string | null;
  state: ChatState;
}
const logs = new Map<string, PaneLog>();

/** The log a pane's previous UI view left behind: its next one shows it at once */
export function paneLogOf(paneId: string, sessionId: string | null): PaneLog | null {
  const kept = logs.get(paneId);
  return kept && sessionId && kept.sessionId === sessionId && kept.state.messages.length
    ? kept
    : null;
}

export function keepPaneLog(paneId: string, log: PaneLog): void {
  logs.set(paneId, log);
}

/** The memory a pane left behind (read while its next UI view mounts) */
export function paneMemoryOf(paneId: string, scope: string): PaneMemory | null {
  const kept = memory.get(paneId);
  return kept?.scope === scope ? kept.draft : null;
}

/** Closed panes: only the panes still open keep their memory */
export function prunePaneMemory(open: readonly string[]): void {
  for (const id of memory.keys()) if (!open.includes(id)) memory.delete(id);
  for (const id of logs.keys()) if (!open.includes(id)) logs.delete(id);
  for (const key of places.keys()) if (!open.includes(key.split('\n')[0])) places.delete(key);
}

export function keepPaneMemory(paneId: string, scope: string, draft: PaneMemory): void {
  memory.set(paneId, { scope, draft });
}

/** Tests: panes of one id in several tests are not one pane */
export function forgetAllPaneMemory(): void {
  memory.clear();
  places.clear();
  logs.clear();
}
