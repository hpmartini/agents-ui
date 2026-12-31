import React from 'react';
export declare const DISPATCH_DRAFT_SCOPE = "dispatch";
export declare function rememberPrompt(scope: string, text: string, replaceLatest?: string): void;
/** Whether a single edit removes any of the old text, including a selection replaced by a paste. */
export declare function removesPromptText(before: string, after: string): boolean;
export declare function usePromptRecovery(scope: string, inputRef: React.RefObject<HTMLTextAreaElement | null>, restore: (text: string) => void, disabled?: boolean): {
    handleKeyDown: (event: React.KeyboardEvent) => boolean;
    control: React.JSX.Element;
};
