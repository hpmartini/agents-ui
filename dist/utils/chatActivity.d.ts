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
/** Reported ends plus tasks the agent stopped itself (TaskStop / KillShell send no notification) */
export declare function endedIds(messages: ChatMessage[], ended: string[]): Set<string>;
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
/** What a pill shows: its kind, its name and where it stands */
export interface ChatPill {
    /** Shell or monitor task id (the one the CLI reports) or sub-agent tool id: what the detail card opens */
    id: string;
    kind: 'shell' | 'subagent' | 'monitor';
    /** What the pill shows: the description, or the command of a shell without one */
    name: string;
    /** The whole text behind the name: the pill's title attribute */
    title: string;
    /** The description as the tool call gives it */
    description: string;
    /** running, working, done or failed */
    status: 'running' | 'working' | 'done' | 'failed';
    /** ms since it started, 0 when the transcript says nothing */
    startedAt: number;
    /** Steps so far: the tool and thinking blocks of a sub-agent */
    steps: number;
    /** The shell or monitor command */
    command: string;
    /** The sub-agent type */
    agentType: string;
    /** The tool and thinking blocks of a sub-agent, in order */
    blocks: ChatBlock[];
    /** What the work ended with, empty while it runs */
    result: string;
    /** The turn the user is in: its finished pills wait here until the next turn starts */
    current: boolean;
}
/** The word that says where a pill stands: "running", "working", "done", "failed" */
export type PillStatus = ChatPill['status'];
/** The last words of a sub-agent: its final answer */
/** Newest text of a sub-agent, '' while it has written none */
export declare function lastText(blocks: ChatBlock[]): string;
/**
 * The background work of a chat as pills: what runs, what finished. A shell is a background Bash
 * call (the id the CLI reports), a sub-agent an Agent or Task call (its tool id). A finished pill
 * stays in the row while the user is in the turn it belongs to.
 */
export declare function chatPills(messages: ChatMessage[], sub?: Record<string, ChatBlock[]>, endedTasks?: string[]): ChatPill[];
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
