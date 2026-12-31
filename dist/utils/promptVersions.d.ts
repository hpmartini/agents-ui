export declare const DISPATCH_DRAFT_SCOPE = "dispatch";
export declare function readPrompts(scope: string): string[];
export declare function forgetPrompt(scope: string, text?: string): boolean;
export declare function rememberPrompt(scope: string, text: string, replaceLatest?: string): boolean;
export declare function removesPromptText(before: string, after: string): boolean;
export type PromptEdit = {
    inputType?: string;
    composing?: boolean;
};
export interface PromptEditTracker {
    compositionStart?: string;
    lastDelete?: {
        scope: string;
        after: string;
        type: string;
        at: number;
    };
}
/** A continuous deletion checkpoints its starting text once. */
export declare function trackPromptEdit(tracker: PromptEditTracker, scope: string, before: string, after: string, edit?: PromptEdit): boolean;
