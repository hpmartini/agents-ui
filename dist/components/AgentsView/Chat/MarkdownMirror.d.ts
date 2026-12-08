import React from 'react';
/**
 * The composer's Markdown, rendered under its textarea: the field keeps the text, caret,
 * selection, IME and every key (its text is transparent), this layer shows the same characters
 * at the same places, styled. What is sent stays the typed text.
 */
export declare const MarkdownMirror: React.FC<{
    value: string;
    inputRef: React.RefObject<HTMLTextAreaElement | null>;
    disabled: boolean;
}>;
