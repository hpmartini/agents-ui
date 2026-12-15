/**
 * `value`, changing at most once per `ms`: the first change shows at once, later ones within the
 * gap collapse into the newest. For refetch keys that can change every few seconds in every pane.
 */
export declare function useThrottled<T>(value: T, ms: number): T;
