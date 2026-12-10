import React from 'react';
import { type AgentSession } from '../../../types';
import { type ChatSubmitKey } from '../../../utils/chatEvents';
import type { AgentRowAction } from '../AgentList';
import { type StatusTask } from './ChatThreads';
interface ChatPaneProps {
    /** Terminal pane whose agent this view shows; input is typed into its PTY */
    pane: AgentSession;
    /** Listed session behind the pane (state, prompts); the pane itself for a background job */
    agent?: AgentSession;
    /** Transcript the view reads; null until the server lists the pane's session */
    sessionId: string | null;
    active: boolean;
    /** The pane's tab is on screen; a hidden UI view fetches nothing */
    visible?: boolean;
    focused: boolean;
    submitKey: ChatSubmitKey;
    /** Thinking and tool calls inline in the transcript (else only in the work panel) */
    showSteps: boolean;
    onToggleSteps: () => void;
    /** Threads also as a tab row over the chat (setting); else only the list and its controls */
    threadTabs?: boolean;
    /** The plan in the conversation (setting); else in the side panel when the pane has the room */
    planInChat?: boolean;
    /** Shells, monitors and sub-agents in the conversation (setting); else in the side panel */
    backgroundInChat?: boolean;
    onFocus: () => void;
    /** Closes the pane, exactly like closing its terminal */
    onClose: () => void;
    onMaximize?: () => void;
    /** Back to the terminal view of the same process */
    onShowTerminal: () => void;
    headerProps?: React.HTMLAttributes<HTMLDivElement>;
    /** Host buttons before the pane's own actions (`host.renderPaneActions`) */
    hostActions?: (compact: boolean) => React.ReactNode;
    /** Tokens in the agent's context (`AgentContext.contextTokens`); Handoff + Reset shows above the threshold */
    contextTokens?: number | null;
    /** Context size above which the header offers Handoff + Reset */
    handoffResetTokens?: number;
    /** Host view over the chat body (`host.renderPaneView`) */
    paneView?: React.ReactNode;
    /** Closes that host view through the host (`host.closePaneView`), so its toggle follows */
    onClosePaneView?: () => void;
    /**
     * Counts the user's explicit asks to see this pane's question (a click on its Needs-you row, the
     * N key): each one opens the tab that owns the question, also after a manual choice of tab
     */
    revealSeq?: number;
    /**
     * Details of one report task from the host (`host.renderPaneView` with `statusTask`), shown in
     * the maximised threads panel; null when the host has no Status view
     */
    renderStatus?: (task: StatusTask, onClose: () => void) => React.ReactNode;
    /** Linked PRs, issues and running servers (same items as a terminal pane's header) */
    meta?: React.ReactNode;
    /**
     * The row's context-menu actions: a failed agent's card offers the ones that help after a failure
     * (respawn, open a terminal in its folder). Absent: only the log
     */
    rowActions?: AgentRowAction[];
}
/**
 * UI view of an agent pane (#189): renders the agent's transcript and types into the pane's
 * terminal. The terminal process is the agent; this view never starts or stops a process.
 */
export declare const ChatPane: React.FC<ChatPaneProps>;
export {};
