export declare const REDACTED_KEY = "[Schl\u00FCssel entfernt]";
export declare const DISPATCH_DRAFT_SCOPE = "dispatch";
export declare function redactPromptKeys(text: string): string;
export declare function readPrompts(scope: string): string[];
export declare function forgetPrompt(scope: string, text?: string): boolean;
type BackupResult = 'saved' | 'evicted' | 'failed' | 'contains-key';
export declare function rememberPrompt(scope: string, text: string, replace?: string, onEvicted?: () => void): boolean;
export declare function backupBeforeRestore(scope: string, drafts: string[]): BackupResult;
export declare function removesPromptText(before: string, after: string): boolean;
export type PromptEdit = {
    inputType?: string;
    composing?: boolean;
    replacesPrompt?: boolean;
    restored?: boolean;
};
export interface PromptEditTracker {
    compositionStart?: string;
    compositionReplaced?: boolean;
    scope?: string;
    current?: string;
    longest?: string;
    checkpoints?: string[];
}
/** Record a prompt at its boundary or at a bulk deletion, irrespective of typing speed. */
export declare function trackPromptEdit(tracker: PromptEditTracker, scope: string, before: string, after: string, edit?: PromptEdit, onEvicted?: () => void): boolean;
export {};
