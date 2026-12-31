import React from 'react';
export { DISPATCH_DRAFT_SCOPE, rememberPrompt, removesPromptText } from '../utils/promptVersions';
export declare function usePromptRecovery(scope: string, inputRef: React.RefObject<HTMLTextAreaElement | null>, restore: (text: string) => void, disabled?: boolean, currentDrafts?: () => string[]): {
    handleKeyDown: (event: React.KeyboardEvent) => boolean;
    control: React.JSX.Element;
    setUnavailable: React.Dispatch<React.SetStateAction<boolean>>;
    replacedSelection: () => boolean;
    markEvicted: () => void;
};
