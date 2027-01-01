export interface PeekReply {
    text: string;
    /** Sent without hearing back: it may have arrived */
    open: string | null;
}
export declare function readPeekReply(id: string): PeekReply;
export declare function writePeekReply(id: string, change: Partial<PeekReply>): void;
export declare function usePeekReply(id: string): PeekReply;
/**
 * Whether a failed send may still have arrived: no answer at all (network error), or a proxy or
 * server that gave up waiting. Any other HTTP status is the server's refusal.
 */
export declare function deliveryUnknown(error: unknown): boolean;
