/**
 * What a chat is doing, derived from its messages (#189 follow-up): the plan (TaskCreate /
 * TaskUpdate / TodoWrite), background shells, sub-agents and the steps of the running turn.
 */
import type { ChatBlock, ChatMessage } from './chatEvents';
import type { AgentSession } from '../types';
export interface PlanItem {
    id: string;
    subject: string;
    status: 'pending' | 'in_progress' | 'completed';
}
/** Latest plan state; TaskCreate ids come from the result ("Task #3 created"), else in order */
export declare function chatPlan(messages: ChatMessage[]): PlanItem[];
export interface ChatShell {
    id: string;
    command: string;
    description: string;
}
/** Background shells still running: started by Bash `run_in_background`, no end reported yet */
export declare function chatShells(messages: ChatMessage[], ended?: string[]): ChatShell[];
export interface ChatSubagent {
    toolId: string;
    type: string;
    description: string;
    done: boolean;
    isError: boolean;
}
export declare function chatSubagents(messages: ChatMessage[], ended?: string[]): ChatSubagent[];
/**
 * Thinking + tool blocks of the current turn. A turn may start without a user message in view
 * (hand-back, task notification, `orkumo send`), so it starts after the last user message, result
 * or final answer (an assistant message without tools ends its turn; the last one may still stream).
 */
export declare function turnSteps(messages: ChatMessage[]): ChatBlock[];
/**
 * Busy and questions come from the agent's state: a prompt is on its screen, not in its transcript.
 * `busy` only while a turn runs (`working`). `waiting` (own background tasks after the turn) is no
 * question by itself, but its screen may still hold a dialog (`mayAsk`); `asking` is a question
 * the state reports (`needs-input` with `status: waiting`).
 */
export declare function chatAgentState(agent: AgentSession | null | undefined): {
    busy: boolean;
    asking: boolean;
    mayAsk: boolean;
};
