/** Within this many px of its end a log follows new content */
export declare const FOLLOW_PX = 40;
/** A reader's place that outlives the log element: row key, character offset in its text, distances */
export interface LogPlace {
    key: string;
    char: number;
    dy: number;
    rowDy: number;
}
/** Where a remounted log starts (`initial`, read at its first mount) and where its place goes */
export interface LogMemory {
    initial: LogPlace | null;
    save: (place: LogPlace | null) => void;
}
/**
 * Scroll of a chat log (main and thread): at its end (≤ FOLLOW_PX) it follows new content;
 * scrolled up, the first visible row stays where the reader left it through new messages,
 * streaming, images, a smaller log and older pages in front. Only the reader's own scroll
 * (wheel, keys, scrollbar drag, touch) decides between the two, never one of the browser's.
 * `unseen`: content arrived below while scrolled up (the "New messages" button), `toEnd` goes
 * back and follows again.
 * `keep` must run after every content change (layout effect); size changes are observed here.
 * `mount` changes when a new log element mounts: it starts at its end. A hidden log (another tab)
 * comes back where it was; `replay` before a reset whose history comes again keeps the place too.
 * `memory`: a log remounted with a change of the split tree starts at the place its last element had.
 */
export declare function useFollowLog(listRef: React.RefObject<HTMLElement | null>, contentRef: React.RefObject<HTMLElement | null>, mount?: unknown, memory?: LogMemory): {
    keep: () => void;
    onScroll: () => void;
    onWheel: (e: React.WheelEvent) => void;
    toEnd: () => void;
    release: () => void;
    replay: () => void;
    unseen: boolean;
};
