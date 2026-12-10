// The view and what a host needs to run it. Every module is also importable on its own path
// (`@hpmartini/agents-ui/utils/agentSessions`, …), as Orkumo does for its other pages.
export {
  AgentsView,
  isNewTaskKey,
  type AgentsPrefill,
  type AgentsViewProps,
} from './components/AgentsView/AgentsView';
export { MAIN_AGENT_EVENT } from './components/AgentsView/MainAgentDialog';
export {
  AgentsProvider,
  useHost,
  useTransport,
  type AgentIssues,
  type AgentsHost,
  type BrowserPaneProps,
  type HostView,
  type IssueCreateProps,
  type IssueDraft,
  type Notifier,
  type PaletteCommand,
  type PaletteScope,
  type ToastOptions,
} from './host';
export type * from './transport';
export { createLocalSettings } from './settings';
export { de, en, useLabels, type LabelOverrides, type Labels, type Locale } from './labels';
export {
  createMockTransport,
  type MockTransport,
  type MockTransportOptions,
} from './transports/mock';
export { DEFAULT_TERMINAL_FONT, refreshTerminalTheme } from './components/AgentsView/AgentTerminal';
export { configureLinks, type LinkPlatform } from './utils/links';
export {
  registerWorkspaceCommands,
  runWorkspaceCommand,
  type WorkspaceCommand,
} from './utils/workspaceCommands';
export { ResizeHandle, clampWidth, useStoredWidth, type ResizeHandleProps } from './ResizeHandle';
export type {
  AgentDisplayState,
  AgentHarness,
  AgentHeldMessage,
  AgentQuestion,
  AgentSession,
  AgentViewSettings,
} from './types';
export type {
  ChatThread,
  ChatThreadMail,
  ChatThreadMarker,
  ChatTopicEntry,
  ChatTopics,
  ChatTopicStep,
  ChatTopicSuggestion,
} from './utils/chatThreads';
export {
  CHOICE_PILL_MAX,
  CHOICE_SEARCH_THRESHOLD,
  Choice,
  choiceMode,
  type ChoiceMode,
  type ChoiceOption,
  type ChoiceProps,
} from './components/Choice';
