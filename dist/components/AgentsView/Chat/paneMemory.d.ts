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
/** Where the reader was in a log of a pane, null at its end */
export declare function panePlaceOf(paneId: string, log: string): LogPlace | null;
export declare function keepPanePlace(paneId: string, log: string, place: LogPlace | null): void;
/** The log a pane's UI view shows, and the session and server view it came from */
export interface PaneLog {
    sessionId: string | null;
    chatId: string | null;
    state: ChatState;
}
/** The log a pane's previous UI view left behind: its next one shows it at once */
export declare function paneLogOf(paneId: string, sessionId: string | null): PaneLog | null;
export declare function keepPaneLog(paneId: string, log: PaneLog): void;
/** The memory a pane left behind (read while its next UI view mounts) */
export declare function paneMemoryOf(paneId: string, scope: string): PaneMemory | null;
/** Closed panes: only the panes still open keep their memory */
export declare function prunePaneMemory(open: readonly string[]): void;
export declare function keepPaneMemory(paneId: string, scope: string, draft: PaneMemory): void;
/** Tests: panes of one id in several tests are not one pane */
export declare function forgetAllPaneMemory(): void;
