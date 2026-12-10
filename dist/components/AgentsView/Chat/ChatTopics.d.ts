import React from 'react';
import { type ChatThread, type ChatTopicStep, type ChatTopics } from '../../../utils/chatThreads';
/** The host's topic layer and its actions, for the chips and bars of one chat pane */
export interface ChatTopicsValue {
    topics: ChatTopics;
    threads: ChatThread[];
    assign: (key: string, to: string | {
        name: string;
    }) => Promise<void>;
    answer: (id: string, action: 'apply' | 'dismiss') => Promise<void>;
    step: ChatTopicStep | null;
    undo?: (id: string) => Promise<void>;
    clearStep: () => void;
}
/** null: the host has no topic layer (no chips, no suggestions) */
export declare const ChatTopicsContext: React.Context<ChatTopicsValue | null>;
/**
 * The topic of one own message, under it: where the model put it (or that it is still judging,
 * or failed), and one click moves it to another thread, the main chat or a new topic
 */
export declare const TopicChip: React.FC<{
    itemKey: string;
}>;
/**
 * Split and merge suggestions of the host's topic layer for one tab (`thread`: its id or 'main');
 * nothing moves before the click, and every click can be undone
 */
export declare const TopicSuggestions: React.FC<{
    thread: string;
}>;
/** What the last topic click did, with the one click that takes it back */
export declare const TopicStepNote: React.FC;
/** The topic id of a thread (= Postfach `--thema` = handoff file) and its Postfach messages */
export declare const TopicMail: React.FC<{
    thread: ChatThread;
}>;
