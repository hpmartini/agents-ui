import React from 'react';
import type { ChatBlock, ChatMessage } from '../../../utils/chatEvents';
interface ChatActivityProps {
    chatId: string;
    messages: ChatMessage[];
    sub: Record<string, ChatBlock[]>;
    busy: boolean;
    /** Ids of background tasks that reported their end (ChatState.endedTasks) */
    endedTasks?: string[];
    /** The plan here; false: it stands in the other place (side panel or conversation) */
    showPlan?: boolean;
    /** The shells, monitors and sub-agents here; false: in the other place */
    showWork?: boolean;
    /** As sections of the pane's side panel instead of the strip above the input (no turn row) */
    side?: boolean;
}
/**
 * Plan with checkmarks, the pills of the background work, the running turn: above the input, or
 * (`side`) as sections of the pane's side panel
 */
export declare const ChatActivity: React.NamedExoticComponent<ChatActivityProps>;
export {};
