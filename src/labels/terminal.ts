/** Texts of the terminal components; `en` is Orkumo's wording verbatim, `de` the German one */
import { createElement, Fragment, type ReactNode } from 'react';
import { formatMinutes } from '../utils/agentSessions';
import { shellDe } from './shell';

/** 182000 -> "182k"; below 1000 as is */
const tokenCount = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

type Layout = 'columns' | 'rows' | 'grid';
type SuggestionKind = 'command' | 'agent' | 'file' | 'dir';
type PageSource = 'published' | 'linked' | 'read';

export interface TerminalLabels {
  // shared
  close: string;
  closeNamed: (name: string) => string;
  closeAgentTitle: string;
  ownTab: string;
  moveToItsOwnTab: string;
  reattach: string;
  send: string;
  copy: string;
  copied: string;
  loading: string;

  // AgentTerminal
  openInGhosttyFailed: (message: string) => string;
  noShells: string;
  noSpawn: string;
  cwdNotFound: (cwd: string) => string;
  shellStarted: (shell: string, cwd: string, pid: string) => string;
  reattachedPrefix: string;
  ptyExit: (shell: boolean, exitCode: string) => string;
  wsError: string;
  moveToOwnTab: string;
  restart: string;
  restartTitle: string;
  peek: string;
  peekTitle: string;
  uiView: string;
  uiViewTitle: string;
  detach: string;
  detachTitle: string;
  openInGhostty: string;
  connected: string;
  disconnected: string;
  typingHere: string;
  active: string;
  paneActions: string;
  handoffReset: string;
  handoffResetMenuTitle: string;
  /** Title of the button above the threshold: the context and the limit, both in tokens */
  handoffResetContext: (tokens: number, limit: number) => string;
  handoffResetPhases: { writing: string; resetting: string; continuing: string; done: string };
  handoffResetFailed: string;
  handoffResetStartFailed: string;
  handoffResetCancelFailed: string;
  handoffResetLost: string;
  handoffResetUnreachable: string;
  handoffResetRetry: string;
  handoffResetDismiss: string;
  handoffResetCancel: string;
  handoffResetConfirmTitle: (name: string) => string;
  handoffResetConfirmBody: string;
  closeShellTitle: string;
  detachedNotice: string;

  // AgentWorkspace
  layout: (layout: Layout) => string;
  closeBrowser: string;
  moveBrowserToOwnTab: string;
  // Empty split (SplitPicker), view panes, new browser tab
  emptySplit: string;
  splitPickerLabel: string;
  splitPickerSearch: string;
  splitPickerAgent: string;
  splitPickerSessions: string;
  splitPickerViews: string;
  splitPickerNone: string;
  newAgentIn: (project: string) => string;
  newAgentAnywhere: string;
  browserView: string;
  closeEmptySplit: string;
  closeView: (name: string) => string;
  moveViewToOwnTab: string;
  newBrowserTab: string;
  newBrowserTabTitle: string;
  noAgentAttached: (enter: ReactNode, arrow: ReactNode) => ReactNode;
  dragTabsHint: string;
  dragPaneTitle: string;
  attachedAgents: string;
  tabPaneTitle: (name: string, cwd: string, sessionId: string | null) => string;
  tabAria: (title: string, state: string, panes: number, needsInput: boolean) => string;
  tabMoved: (title: string, position: number, total: number) => string;
  splitRightTitle: string;
  splitRight: (title: string) => string;
  splitDownTitle: string;
  splitDown: (title: string) => string;
  allTabs: string;
  allTabsHidden: (hidden: number) => string;
  paneLayout: string;
  tabActive: string;
  tabHidden: string;
  tabVisible: string;

  // ChatActivity
  stepStarting: string;
  stepThinking: string;
  noOutputYet: string;
  updatedAt: (time: string) => string;
  plan: string;
  /** Side panel section of the shells, monitors and sub-agents */
  background: string;
  backgroundRunning: (count: number) => string;
  planDone: string;
  planInProgress: string;
  planOpen: string;
  backgroundShell: (command: string) => string;
  subAgent: (type: string, description: string) => string;
  chipsMore: (count: number) => string;
  chipsLess: string;
  agentsDone: (count: number) => string;
  noSubagentOutput: string;
  stepCount: (count: number) => string;

  // ChatArtifacts
  artifactsButtonTitle: string;
  artifactCount: (count: number) => string;
  fileCount: (count: number) => string;
  groupDocuments: string;
  groupCreated: string;
  groupEdited: string;
  fileGone: string;
  previewFailed: string;
  loadingPreview: string;
  openElsewhere: string;
  emptyFile: string;
  pageSource: (source: PageSource) => string;
  factType: string;
  factStatus: string;
  factVersion: string;
  factUpdated: string;
  factLabel: string;
  factDescription: string;
  factSource: string;
  factUrl: string;
  claudeArtifact: (type: string) => string;
  artifactVersion: (version: number) => string;
  openOnClaude: string;
  noLocalSource: string;
  openSource: string;
  copyUrl: string;
  sourceNotWritten: (canOpen: boolean) => string;
  sectionClaudeArtifacts: string;
  sectionFiles: string;
  sessionDocument: string;
  deleted: string;
  artifacts: string;
  countsFrom: (counts: string, title: string) => string;
  closeEsc: string;
  noArtifacts: string;
  btwTab: string;
  btwButtonTitle: string;
  btwCount: (count: number) => string;
  btwTruncated: string;
  btwTruncatedNote: string;
  btwEmpty: string;
  btwLoadFailed: string;
  btwStillAnswering: string;
  btwRunning: string;
  btwRunLate: string;
  btwAskLabel: string;
  btwAskPlaceholder: string;
  btwAsk: string;
  btwDialogOpen: string;
  btwInputNotEmpty: string;
  btwLoadTerminal: string;
  btwLoadTerminalTitle: string;
  btwLoadProgress: (done: number, total: number) => string;
  btwLoadBusy: string;
  btwLoadNone: string;
  btwMissing: string;
  btwMissingNote: string;
  nothingToPreview: string;
  openInVsCode: string;
  revealInFinder: string;
  copyPath: string;

  // ChatComposer
  composerDisconnected: string;
  composerPlaceholderEnter: string;
  restorePrompt: string;
  noPromptVersions: string;
  deletePromptVersion: string;
  clearPromptHistory: string;
  draftStorageFailed: string;
  restoreBackupFailed: string;
  restoreContainsKey: string;
  promptHistoryEvicted: string;
  draftAlreadySent: string;
  draftSendCheckFailed: string;
  composerPlaceholderModEnter: string;
  commands: string;
  filesAndAgents: string;
  suggestionKind: (kind: SuggestionKind) => string;
  arguments: string;
  noDescription: string;
  pickerHintDir: string;
  pickerHint: string;
  message: string;

  // ChatMarkdown
  modClickOpen: (mod: string) => string;
  openInVsCodeMod: (mod: string) => string;
  imagePlaceholder: (alt: string | undefined) => string;
  taskDone: string;
  taskOpen: string;

  // ChatMessages
  openImage: string;
  toolResultImage: string;
  toolRunning: string;
  toolError: string;
  diffLines: (count: number) => string;
  noOutput: string;
  thinking: string;
  thinkingHidden: string;
  unknownAgent: string;
  messageFrom: string;
  withdraw: string;
  withdrawLabel: (excerpt: string) => string;
  withdrawFailed: (state: string) => string;
  openAgent: (id: string) => string;
  attachedImage: string;
  imageRef: (path: string) => string;
  queuedNote: string;
  /** A main-chat `/command` queued while busy (the CLI logs it without its text) */
  queuedCommand: string;
  resultDone: string;
  resultInterrupted: string;
  resultError: (subtype: string) => string;
  working: string;
  answerFrom: (harness: string) => string;
  answerStepsTitle: string;
  answerSteps: (count: number) => string;
  copyAnswer: string;
  recapInline: string;
  /** Divider between contexts of a chat: `/clear`, compaction, next session; time as hh:mm */
  contextDivider: (reason: 'clear' | 'compact' | 'switch', time: string | null) => string;

  // Reply and threads (orchestrator chats)
  reply: string;
  replyToSelection: string;
  replyTo: (time: string) => string;
  removeQuote: string;
  openThread: string;
  threads: string;
  newThread: string;
  bindToTask: string;
  threadWithoutTask: string;
  threadWithoutTaskHint: string;
  noReportTasks: string;
  threadReplies: (count: number) => string;
  inThread: string;
  unreadNew: (count: number) => string;
  loadingThreads: string;
  threadsFailed: string;
  threadsFailedHint: string;
  tryAgain: string;
  uiViewFailed: (reason: string) => string;
  closeThread: string;
  renameThread: string;
  threadActions: string;
  threadNameField: string;
  reopenThread: string;
  closedThreads: string;
  /** The report tasks in the overflow menu of the tabs, and their details */
  statusList: string;
  statusOf: (title: string) => string;
  taskState: (state: string) => string;
  showInStatus: string;
  backToThread: string;
  firstThreadMessage: (tag: string) => string;
  boundTo: (repo: string | null) => string;
  undoTidy: string;
  undoTidyTitle: string;
  /** Button over a log scrolled up while new content came in */
  newMessages: string;
  loadingThreadHistory: string;

  // ChatPane
  notConnected: string;
  questionChanged: string;
  // QuestionCard: omp form dropdown (the screen shows its value, not its list)
  dropdownPrevious: string;
  dropdownNext: string;
  dropdownUse: string;
  dropdownNote: string;
  sendingFailed: string;
  noTerminalToReattach: string;
  statusDisconnected: string;
  reattachTitle: string;
  hideStepsTitle: string;
  showStepsTitle: string;
  showSteps: string;
  showAnswersTitle: string;
  promptsOnlyTitle: string;
  promptsOnly: string;
  stopTurnTitle: string;
  stopTurn: string;
  terminalViewTitle: string;
  terminalView: string;
  /** Failure card: the terminal view holds the log of what ran */
  showLog: string;
  startPrompts: (count: number) => string;
  startPromptsHint: string;
  chatLog: (name: string) => string;
  loadingEarlier: string;
  loadEarlier: string;
  emptyChat: (harness: string, uploads: boolean) => string;
  waitingForSession: (harness: string) => string;
  startFailed: (harness: string, exitCode: string) => string;
  recap: string;
  recapPrefix: string;
  agentAskingPrompt: string;
  sendMessage: string;
  switchModelBusy: string;
  switchModel: (commands: string) => string;
  keepCurrent: string;

  // ChatStatusLine
  gitTitle: (untracked: number, changed: number, ahead: number, behind: number) => string;
  context: string;
  contextFill: string;
  cacheColdTitle: string;
  cacheCold: string;
  limitFiveHours: string;
  limitWeek: string;
  today: string;

  // QuestionCard
  permissionRequest: string;
  agentQuestion: string;
  permission: string;
  agentAsking: string;
  answerSent: string;
  typed: (text: string) => string;
  otherAnswer: string;
  reason: string;
  denyWithReason: string;
  submit: string;
  /** A multi select's button on a question tab before the last */
  next: string;
  questionTabs: string;
  /** The question tabs' last step, where Submit sends all answers */
  reviewTab: string;

  // ImageAttachments
  removeAttachment: (name: string, index: number) => string;
  imageAlt: (index: number) => string;
  attachFilesTitle: string;
  attachImagesTitle: string;
  attach: string;
  addImage: string;

  // LimitBar, formatResetIn
  limitUnknown: string;
  limitUsed: (label: string) => string;
  reset: string;
  resetDone: string;
  resetNow: string;
  resetInDays: (days: number, hours: number) => string;
  resetInHours: (hours: number, minutes: number) => string;
  resetInMinutes: (minutes: number) => string;

  // useOpenFile, relativeTime
  launchableRevealed: (path: string) => string;
  openFileFailed: (message: string) => string;
  filesNotAvailable: string;
  linkBlocked: (url: string) => string;
  justNow: string;

  // rd-threads: thread tabs + composer target
  tabMain: string;
  tabWaitingForYou: string;
  tabQueued: string;
  tabNoAnswer: (minutes: number) => string;
  tabNoAnswerShort: (minutes: number) => string;
  tabWorking: string;
  tabUnread: string;
  allThreads: (count: number) => string;
  threadSearch: string;
  threadSearchNone: (query: string) => string;
  noThreads: string;
  threadGroupWaiting: string;
  threadGroupActive: string;
  threadGroupDone: string;
  threadKindAgent: string;
  threadKindTopic: string;
  threadLayoutSide: string;
  threadLayoutTabs: string;
  toTarget: string;
  messagePlaceholderEnter: (agent: string) => string;
  messagePlaceholderModEnter: (agent: string) => string;
  replyPlaceholderEnter: (thread: string) => string;
  replyPlaceholderModEnter: (thread: string) => string;
  waitingInThread: (thread: string) => string;
  waitingInMain: string;
  openThreadAction: string;
  fromAnswerText: string;
  noAnswerYet: (minutes: number) => string;
  copyPathTitle: string;
  copyModelTitle: string;
  showMore: string;
  showLess: string;

  // rd-pills: activity pills + detail card
  pillShell: string;
  pillMonitor: string;
  pillSubagent: string;
  pillRunning: string;
  pillWorking: string;
  pillDone: string;
  pillFailed: string;
  pillStep: (count: number) => string;
  pillElapsed: (ms: number) => string;
  pillCommand: string;
  pillType: string;
  pillStarted: string;
  pillDuration: string;
  pillSteps: string;
  pillResult: string;
  pillOutput: string;

  // rd-width: reading width
}

export const terminalEn: TerminalLabels = {
  // shared
  close: 'Close',
  closeNamed: (name) => `Close ${name}`,
  closeAgentTitle: 'Close (the agent keeps running)',
  ownTab: 'Own tab',
  moveToItsOwnTab: 'Move to its own tab',
  reattach: 'Reattach',
  send: 'Send',
  copy: 'Copy',
  copied: 'Copied',
  loading: 'Loading…',

  // AgentTerminal
  openInGhosttyFailed: (message) => `Open in Ghostty failed: ${message}`,
  noShells: 'This host cannot open shells',
  noSpawn: 'This host cannot start terminals',
  cwdNotFound: (cwd) => `${cwd} not found`,
  shellStarted: (shell, cwd, pid) => `${shell} in ${cwd} (PID ${pid})`,
  reattachedPrefix: 'reattached: ',
  ptyExit: (shell, exitCode) => `${shell ? 'shell exited' : 'detached'} (exit code ${exitCode})`,
  wsError: 'WebSocket connection error',
  moveToOwnTab: 'Move to own tab',
  restart: 'Restart',
  restartTitle: 'Start a new shell in this directory',
  peek: 'Peek',
  peekTitle: 'Peek (recent output)',
  uiView: 'UI view',
  uiViewTitle: 'Show this agent in the UI view (same process, it keeps running)',
  detach: 'Detach',
  detachTitle: 'Detach (Ctrl+Z) - the session keeps running',
  openInGhostty: 'Open in Ghostty',
  connected: 'Connected',
  disconnected: 'Disconnected',
  typingHere: 'Typing here',
  active: 'Active',
  paneActions: 'Pane actions',
  handoffReset: 'Handoff + Reset',
  handoffResetMenuTitle: 'The agent writes a handoff, then the pane is reset and continues',
  handoffResetContext: (tokens, limit) =>
    `Context ${tokenCount(tokens)} tokens > ${tokenCount(limit)}`,
  handoffResetPhases: {
    writing: 'Writing handoff…',
    resetting: 'Resetting…',
    continuing: 'Continuing…',
    done: 'Done',
  },
  handoffResetFailed: 'Handoff + Reset failed',
  handoffResetStartFailed: 'Handoff + Reset could not start',
  handoffResetCancelFailed: 'Handoff + Reset could not be cancelled',
  handoffResetLost:
    'The server no longer knows this Handoff + Reset (restarted?). The pane may be stuck between the reset and "weiter": look at it, and if the new session is waiting, type "weiter" yourself.',
  handoffResetUnreachable:
    'The server does not answer, so the state of the Handoff + Reset is unknown.',
  handoffResetRetry: 'Retry',
  handoffResetDismiss: 'Dismiss',
  handoffResetCancel: 'Cancel Handoff + Reset',
  handoffResetConfirmTitle: (name) => `Handoff + Reset for ${name}?`,
  handoffResetConfirmBody:
    'The agent first writes a handoff of its work. Then the pane is reset (/clear in Claude Code, /new in omp and pi) and continues with "weiter", picking the handoff up. The current conversation ends; nothing else in the pane is closed.',
  closeShellTitle: 'Close (ends the shell)',
  detachedNotice: 'Detached. The session keeps running in the background.',

  // AgentWorkspace
  layout: (layout) =>
    ({ columns: 'Panes side by side', rows: 'Panes stacked', grid: 'Panes in a grid' })[layout],
  closeBrowser: 'Close browser',
  moveBrowserToOwnTab: 'Move browser to its own tab',
  emptySplit: 'New split',
  splitPickerLabel: 'Open in this split',
  splitPickerSearch: 'Search agents, sessions and views',
  splitPickerAgent: 'Agent',
  splitPickerSessions: 'Sessions',
  splitPickerViews: 'Views',
  splitPickerNone: 'Nothing matches. Esc closes the split.',
  newAgentIn: (project) => `New agent in ${project}`,
  newAgentAnywhere: 'New agent…',
  browserView: 'Browser',
  closeEmptySplit: 'Close split',
  closeView: (name) => `Close ${name}`,
  moveViewToOwnTab: 'Move to its own tab',
  newBrowserTab: 'New browser tab',
  newBrowserTabTitle: 'New tab',
  noAgentAttached: (enter, arrow) =>
    createElement(
      Fragment,
      null,
      'No agent attached. Select a session and press ',
      enter,
      ' or ',
      arrow,
      ' to open it in a tab.'
    ),
  dragTabsHint: 'Drag one tab onto another pane to work with several agents side by side.',
  dragPaneTitle: 'Drag onto a pane edge to rearrange, or onto the tab strip for its own tab',
  attachedAgents: 'Attached agents',
  tabPaneTitle: (name, cwd, sessionId) =>
    `${name} · ${cwd}${sessionId ? ` · session ${sessionId}` : ''}`,
  tabAria: (title, state, panes, needsInput) =>
    `${title}, ${state}${panes > 1 ? `, ${panes} panes` : ''}${needsInput ? ', needs input' : ''}`,
  tabMoved: (title, position, total) => `${title} moved to position ${position} of ${total}`,
  splitRightTitle: 'Split right (into the neighbouring tab)',
  splitRight: (title) => `Split ${title} right`,
  splitDownTitle: 'Split down (into the neighbouring tab)',
  splitDown: (title) => `Split ${title} down`,
  allTabs: 'All tabs',
  allTabsHidden: (hidden) => `All tabs, ${hidden} hidden`,
  paneLayout: 'Pane layout',
  tabActive: 'active',
  tabHidden: 'hidden',
  tabVisible: 'visible',

  // ChatActivity
  stepStarting: 'Starting…',
  stepThinking: 'Thinking…',
  noOutputYet: '(no output yet)',
  updatedAt: (time) => `updated ${time}`,
  plan: 'Plan',
  background: 'Background',
  backgroundRunning: (count) => `${count} running`,
  planDone: 'done',
  planInProgress: 'in progress',
  planOpen: 'open',
  backgroundShell: (command) => `Background shell: ${command}`,
  subAgent: (type, description) => `Sub-agent ${type}: ${description}`,
  chipsMore: (count) => `+${count} more`,
  chipsLess: 'Show less',
  agentsDone: (count) => `${count} done`,
  noSubagentOutput: 'No sub-agent output yet',
  stepCount: (count) => `${count} steps`,

  // ChatArtifacts
  artifactsButtonTitle:
    'Claude artifacts (pages on claude.ai) and files this agent created or edited',
  artifactCount: (count) => `${count} artifact${count === 1 ? '' : 's'}`,
  fileCount: (count) => `${count} file${count === 1 ? '' : 's'}`,
  groupDocuments: 'Documents',
  groupCreated: 'Created',
  groupEdited: 'Edited',
  fileGone: 'The file no longer exists.',
  previewFailed: 'Preview failed',
  loadingPreview: 'Loading preview…',
  openElsewhere: 'Open it in VS Code or reveal it in Finder above.',
  emptyFile: 'Empty file',
  pageSource: (source) => ({ published: 'Published', linked: 'Linked', read: 'Read only' })[source],
  factType: 'Type',
  factStatus: 'Status',
  factVersion: 'Version',
  factUpdated: 'Updated',
  factLabel: 'Label',
  factDescription: 'Description',
  factSource: 'Source',
  factUrl: 'URL',
  claudeArtifact: (type) => `Claude artifact · ${type}`,
  artifactVersion: (version) => ` · version ${version}`,
  openOnClaude: 'Open on claude.ai',
  noLocalSource: 'No local source known',
  openSource: 'Open source',
  copyUrl: 'Copy URL',
  sourceNotWritten: (canOpen) =>
    `The source was not written in this session, so it has no preview here${canOpen ? ': open it with “Open source”.' : '.'}`,
  sectionClaudeArtifacts: 'Claude Artifacts',
  sectionFiles: 'Files',
  sessionDocument: 'session document',
  deleted: 'deleted',
  artifacts: 'Artifacts',
  countsFrom: (counts, title) => `${counts} from ${title}`,
  closeEsc: 'Close (Esc)',
  noArtifacts: 'No artifacts in this session yet.',
  btwTab: 'BTW',
  btwButtonTitle: 'Answers to /btw side questions in this session',
  btwCount: (count) => `${count} /btw answer${count === 1 ? '' : 's'}`,
  btwTruncated: 'partial',
  btwTruncatedNote:
    'Only the part of the answer that was visible in the pane was captured. Scroll the overlay in the terminal to capture more.',
  btwEmpty:
    'No /btw answers yet. Ask a side question with /btw in this chat or terminal; the answer is saved here when it appears.',
  btwLoadFailed: 'Could not load /btw answers.',
  btwStillAnswering: 'Claude is still writing the /btw answer. Send again when it is done.',
  btwRunning: 'Claude is answering…',
  btwRunLate: 'No answer yet. Check the terminal: the question may be waiting there.',
  btwAskLabel: 'Ask /btw',
  btwAskPlaceholder: 'Side question, without interrupting the work',
  btwAsk: 'Ask',
  btwDialogOpen: 'A dialog is open in the terminal. Answer it first, then ask.',
  btwInputNotEmpty: 'There is unsent text in the terminal input. Send or clear it there first.',
  btwLoadTerminal: 'Load from terminal',
  btwLoadTerminalTitle:
    'Reads the /btw answers Claude Code still holds; opens /btw in the terminal for a moment',
  btwLoadProgress: (done, total) => `Loading ${done} of ${total}…`,
  btwLoadBusy: 'The /btw answers are being loaded from the terminal. Send again when that is done.',
  btwLoadNone: 'Claude Code holds no /btw answers in this terminal.',
  btwMissing: 'Answer not recorded',
  btwMissingNote:
    'This answer was never recorded. If the session is still running, “Load from terminal” can fetch it.',
  nothingToPreview: 'Nothing to preview',
  openInVsCode: 'Open in VS Code',
  revealInFinder: 'Reveal in Finder',
  copyPath: 'Copy path',

  // ChatComposer
  composerDisconnected: 'Terminal not connected',
  composerPlaceholderEnter: 'Message · Enter sends · / commands · @ files',
  restorePrompt: 'Restore prompt',
  noPromptVersions: 'No previous prompt versions.',
  deletePromptVersion: 'Delete version',
  clearPromptHistory: 'Clear history',
  draftStorageFailed: 'The browser could not save this draft locally.',
  restoreBackupFailed: 'The current draft could not be backed up. It is still in the input.',
  restoreContainsKey: 'The current draft contains a key. It is still in the input.',
  promptHistoryEvicted: 'Storage was full. Older versions in this history were removed.',
  draftAlreadySent:
    'This draft was already sent in another window or is being sent. Send again to confirm.',
  draftSendCheckFailed: 'Could not check whether this draft was already sent. Try again.',
  composerPlaceholderModEnter: 'Message · Cmd/Ctrl+Enter sends · / commands · @ files',
  commands: 'Commands',
  filesAndAgents: 'Files and agents',
  suggestionKind: (kind) =>
    ({ command: 'command', agent: 'agent', file: 'file', dir: 'directory' })[kind],
  arguments: 'Arguments: ',
  noDescription: 'No description',
  pickerHintDir: '↑↓ choose · Tab opens the folder · Enter on a finished path sends · Esc close',
  pickerHint: '↑↓ choose · Enter/Tab insert · Esc close',
  message: 'Message',

  // ChatMarkdown
  modClickOpen: (mod) => `${mod}-click or middle click: open (with Shift: in VS Code)`,
  openInVsCodeMod: (mod) => `Open in VS Code (${mod}-click: default app)`,
  imagePlaceholder: (alt) => `[image${alt ? `: ${alt}` : ''}]`,
  taskDone: 'Done',
  taskOpen: 'Open',

  // ChatMessages
  openImage: 'Open image',
  toolResultImage: 'Tool result image',
  toolRunning: 'running…',
  toolError: 'error',
  diffLines: (count) => `${count} lines`,
  noOutput: '(no output)',
  thinking: 'Thinking',
  thinkingHidden: '(not shown by the CLI)',
  unknownAgent: 'unknown agent',
  messageFrom: 'Message from',
  withdraw: 'Withdraw',
  withdrawLabel: (excerpt) => `Withdraw the held message: ${excerpt}`,
  withdrawFailed: (state) =>
    state === 'in-flight' || state === 'already-delivered'
      ? 'Too late: the agent already has this message.'
      : `Could not withdraw the message (${state}).`,
  openAgent: (id) => `Open agent ${id}`,
  attachedImage: 'Attached image',
  imageRef: (path) => `[Image: ${path}]`,
  queuedNote: 'sent · waits for the current turn',
  queuedCommand: 'Command',
  resultDone: 'Done',
  resultInterrupted: 'Interrupted',
  resultError: (subtype) => `Error (${subtype})`,
  working: 'Working…',
  answerFrom: (harness) => `Answer from ${harness}`,
  answerStepsTitle: 'Tool calls of this answer (show steps to see them)',
  answerSteps: (count) => `${count} ${count === 1 ? 'step' : 'steps'}`,
  copyAnswer: 'Copy answer',
  recapInline: 'recap: ',
  contextDivider: (reason, time) =>
    `${{ clear: 'Context cleared', compact: 'Context compacted', switch: 'New session' }[reason]}${time ? ` · ${time}` : ''}`,

  reply: 'Reply',
  replyToSelection: 'Reply to selection',
  replyTo: (time) => `Reply to ${time}`,
  removeQuote: 'Remove quote',
  openThread: 'Open thread',
  threads: 'Threads',
  newThread: 'New thread',
  bindToTask: 'Bind to a task from the status report',
  threadWithoutTask: 'Thread without a task',
  threadWithoutTaskHint: 'The orchestrator names it after its project',
  noReportTasks: 'No status report yet',
  threadReplies: (count) => `${count} ${count === 1 ? 'reply' : 'replies'}`,
  inThread: 'in thread',
  unreadNew: (count) => `${count} new`,
  loadingThreads: 'Loading threads…',
  threadsFailed: 'Threads could not be loaded',
  threadsFailedHint: 'Messages still reach the orchestrator through the main chat.',
  tryAgain: 'Try again',
  uiViewFailed: (reason) =>
    `The UI view cannot read this agent's transcript (${reason}). The terminal view still works.`,
  closeThread: 'Close thread',
  renameThread: 'Rename',
  threadActions: 'Thread actions',
  threadNameField: 'Thread name (Enter saves, Esc cancels)',
  reopenThread: 'Reopen',
  closedThreads: 'Closed',
  statusList: 'Status',
  statusOf: (title) => `Status · ${title}`,
  taskState: (state) => (state === 'waiting' ? 'waiting for you' : state),
  showInStatus: 'Show in Status',
  backToThread: 'Back to the thread (Esc)',
  firstThreadMessage: (tag) =>
    `Write the first message. It goes to the orchestrator tagged ${tag}.`,
  boundTo: (repo) => `Bound to status task${repo ? ` · ${repo}` : ''}`,
  undoTidy: 'Undo tidy-up',
  undoTidyTitle: 'Restore the threads as they were before the last tidy-up',
  newMessages: 'New messages',
  loadingThreadHistory: 'Loading earlier messages of this thread…',

  // ChatPane
  notConnected: 'The terminal is not connected: use Reattach above, then send again',
  questionChanged: 'The question on the agent’s screen changed: check it and answer again',
  dropdownPrevious: 'Previous value',
  dropdownNext: 'Next value',
  dropdownUse: 'Use this value',
  dropdownNote: 'The list is only in the terminal: step through the values here, or answer there.',
  sendingFailed: 'Sending failed',
  noTerminalToReattach: 'No terminal to reattach: reopen the agent',
  statusDisconnected: 'terminal disconnected',
  reattachTitle: 'Reattach the terminal behind this view (the session keeps running)',
  hideStepsTitle: 'Hide thinking and tool calls',
  showStepsTitle: 'Show thinking and tool calls in the chat',
  showSteps: 'Show thinking and tool calls',
  showAnswersTitle: 'Show the answers again',
  promptsOnlyTitle: 'Show only my prompts (hide the answers)',
  promptsOnly: 'Show only my prompts',
  stopTurnTitle: 'Stop this turn (Esc)',
  stopTurn: 'Stop this turn',
  terminalViewTitle: 'Terminal view (same process, it keeps running)',
  terminalView: 'Terminal view',
  showLog: 'Show log',
  startPrompts: (count) => (count === 1 ? 'Start prompt' : `${count} start prompts`),
  startPromptsHint: '(session start, after compaction or /clear)',
  chatLog: (name) => `Chat ${name}`,
  loadingEarlier: 'Loading earlier messages…',
  loadEarlier: 'Load earlier messages',
  emptyChat: (harness, uploads) =>
    `Ask ${harness} anything. Markdown works${uploads ? '; paste or drop images' : ''}.`,
  startFailed: (harness, exitCode) =>
    `${harness} ended right after starting (exit code ${exitCode}). The terminal view shows why.`,
  waitingForSession: (harness) =>
    `Waiting for ${harness} to report its session; the terminal view works meanwhile.`,
  recap: 'Recap',
  recapPrefix: 'Recap: ',
  agentAskingPrompt: 'The agent is asking: pick an answer or type it below',
  sendMessage: 'Send message',
  switchModelBusy: 'Switch model and effort once the agent is idle',
  switchModel: (commands) => `Switch model and effort of this session (${commands})`,
  keepCurrent: 'current',

  // ChatStatusLine
  gitTitle: (untracked, changed, ahead, behind) =>
    `${untracked} untracked, ${changed} uncommitted changes${ahead || behind ? `, ${ahead} ahead, ${behind} behind` : ''}`,
  context: 'Context',
  contextFill: 'Context window fill',
  cacheColdTitle: 'Prompt cache expired: the next turn writes it again',
  cacheCold: 'cache cold',
  limitFiveHours: '5h',
  limitWeek: '7 days',
  today: 'Today',

  // QuestionCard
  permissionRequest: 'Permission request',
  agentQuestion: 'Agent question',
  permission: 'Permission',
  agentAsking: 'The agent is asking',
  answerSent: 'Answer sent',
  typed: (text) => `Typed: ${text}`,
  otherAnswer: 'Other answer',
  reason: 'Reason',
  denyWithReason: 'No, with reason',
  submit: 'Submit',
  next: 'Next',
  questionTabs: 'Questions',
  reviewTab: 'Review',

  // ImageAttachments
  removeAttachment: (name, index) => `Remove ${name || `attachment ${index}`}`,
  imageAlt: (index) => `Image ${index}`,
  attachFilesTitle: 'Attach images, PDF, text or code files up to 20 MB (or paste / drop them)',
  attachImagesTitle: 'Attach images (or paste / drop them)',
  attach: 'Attach',
  addImage: 'Add image',

  // LimitBar, formatResetIn
  limitUnknown: 'Limit unknown',
  limitUsed: (label) => `${label} used`,
  reset: 'Reset',
  resetDone: 'done',
  resetNow: 'now',
  resetInDays: (days, hours) => `in ${days} d ${hours} h`,
  resetInHours: (hours, minutes) => `in ${hours} h ${minutes} min`,
  resetInMinutes: (minutes) => `in ${minutes} min`,

  // useOpenFile, relativeTime
  launchableRevealed: (path) => `Launchable file, revealed in Finder: ${path}`,
  openFileFailed: (message) => `Could not open file: ${message}`,
  filesNotAvailable: 'Files cannot be opened from here',
  linkBlocked: (url) => `Not opened: only web, mail, VS Code and file links are allowed (${url})`,
  justNow: 'now',

  // rd-threads: thread tabs + composer target
  tabMain: 'Main',
  tabWaitingForYou: 'Waiting for you',
  tabQueued: 'Queued',
  tabNoAnswer: (minutes) => `No answer · ${formatMinutes(minutes)}`,
  tabNoAnswerShort: (minutes) => formatMinutes(minutes),
  tabWorking: 'Working',
  tabUnread: 'Unread',
  allThreads: (count) => `All threads (${count})`,
  threadSearch: 'Search threads',
  threadSearchNone: (query) => `No thread matches “${query}”`,
  noThreads: 'No threads yet. “+” starts one.',
  threadGroupWaiting: 'Waiting',
  threadGroupActive: 'Active',
  threadGroupDone: 'Done',
  threadKindAgent: 'Agent thread',
  threadKindTopic: 'Topic thread',
  threadLayoutSide: 'Show the thread list beside the chat',
  threadLayoutTabs: 'Hide the thread list',
  toTarget: 'To:',
  messagePlaceholderEnter: (agent) => `Message ${agent} · Enter sends`,
  messagePlaceholderModEnter: (agent) => `Message ${agent} · Cmd/Ctrl+Enter sends`,
  replyPlaceholderEnter: (thread) => `Reply in thread “${thread}” · Enter sends`,
  replyPlaceholderModEnter: (thread) => `Reply in thread “${thread}” · Cmd/Ctrl+Enter sends`,
  waitingInThread: (thread) => `Waiting for you in thread “${thread}”`,
  waitingInMain: 'Waiting for you in the main chat',
  openThreadAction: 'Open',
  fromAnswerText: 'from the answer text',
  noAnswerYet: (minutes) => `No answer yet · sent ${formatMinutes(minutes)} ago`,
  copyPathTitle: 'Copy working directory',
  copyModelTitle: 'Copy model',
  showMore: 'Show more',
  showLess: 'Show less',

  // rd-pills: activity pills + detail card
  pillShell: 'Shell',
  pillMonitor: 'Watch',
  pillSubagent: 'Subagent',
  pillRunning: 'running',
  pillWorking: 'working',
  pillDone: 'done',
  pillFailed: 'failed',
  pillStep: (count) => `step ${count}`,
  pillElapsed: (ms) => `${Math.floor(ms / 60_000)}m`,
  pillCommand: 'Command',
  pillType: 'Type',
  pillStarted: 'started',
  pillDuration: 'running for',
  pillSteps: 'Steps',
  pillResult: 'Result',
  pillOutput: 'Output',

  // rd-width: reading width
};

export const terminalDe: TerminalLabels = {
  // shared
  close: 'Schließen',
  closeNamed: (name) => `${name} schließen`,
  closeAgentTitle: 'Schließen (der Agent läuft weiter)',
  ownTab: 'Eigener Tab',
  moveToItsOwnTab: 'In eigenen Tab verschieben',
  reattach: 'Neu verbinden',
  send: 'Senden',
  copy: 'Kopieren',
  copied: 'Kopiert',
  loading: 'Lädt…',

  // AgentTerminal
  openInGhosttyFailed: (message) => `Öffnen in Ghostty fehlgeschlagen: ${message}`,
  noShells: 'Dieser Host kann keine Shells öffnen',
  noSpawn: 'Dieser Host kann keine Terminals starten',
  cwdNotFound: (cwd) => `${cwd} nicht gefunden`,
  shellStarted: (shell, cwd, pid) => `${shell} in ${cwd} (PID ${pid})`,
  reattachedPrefix: 'neu verbunden: ',
  ptyExit: (shell, exitCode) => `${shell ? 'Shell beendet' : 'getrennt'} (Exit-Code ${exitCode})`,
  wsError: 'WebSocket-Verbindungsfehler',
  moveToOwnTab: 'In eigenen Tab',
  restart: 'Neu starten',
  restartTitle: 'Neue Shell in diesem Verzeichnis starten',
  peek: 'Einblick',
  peekTitle: 'Einblick (letzte Ausgabe)',
  uiView: 'UI-Ansicht',
  uiViewTitle: 'Diesen Agent in der UI-Ansicht zeigen (gleicher Prozess, er läuft weiter)',
  detach: 'Trennen',
  detachTitle: 'Trennen (Ctrl+Z) – die Session läuft weiter',
  openInGhostty: 'In Ghostty öffnen',
  connected: 'Verbunden',
  disconnected: 'Getrennt',
  typingHere: 'Eingabe hier',
  active: 'Aktiv',
  paneActions: 'Aktionen des Bereichs',
  handoffReset: 'Handoff + Reset',
  handoffResetMenuTitle:
    'Der Agent schreibt eine Übergabe, danach wird der Bereich zurückgesetzt und macht weiter',
  handoffResetContext: (tokens, limit) =>
    `Kontext ${tokenCount(tokens)} Tokens > ${tokenCount(limit)}`,
  handoffResetPhases: {
    writing: 'Übergabe wird geschrieben…',
    resetting: 'Zurücksetzen…',
    continuing: 'Macht weiter…',
    done: 'Fertig',
  },
  handoffResetFailed: 'Handoff + Reset fehlgeschlagen',
  handoffResetStartFailed: 'Handoff + Reset konnte nicht starten',
  handoffResetCancelFailed: 'Handoff + Reset ließ sich nicht abbrechen',
  handoffResetLost:
    'Der Server kennt dieses Handoff + Reset nicht mehr (neu gestartet?). Der Bereich kann zwischen Reset und „weiter“ hängen: Bereich ansehen und, wenn die neue Session wartet, selbst „weiter“ eingeben.',
  handoffResetUnreachable:
    'Der Server antwortet nicht, der Stand des Handoff + Reset ist unbekannt.',
  handoffResetRetry: 'Erneut versuchen',
  handoffResetDismiss: 'Schließen',
  handoffResetCancel: 'Handoff + Reset abbrechen',
  handoffResetConfirmTitle: (name) => `Handoff + Reset für ${name}?`,
  handoffResetConfirmBody:
    'Der Agent schreibt zuerst eine Übergabe seiner Arbeit. Dann wird der Bereich zurückgesetzt (/clear in Claude Code, /new in omp und pi) und macht mit „weiter“ an der Übergabe weiter. Das aktuelle Gespräch endet; sonst wird nichts im Bereich geschlossen.',
  closeShellTitle: 'Schließen (beendet die Shell)',
  detachedNotice: 'Getrennt. Die Session läuft im Hintergrund weiter.',

  // AgentWorkspace
  layout: (layout) =>
    ({
      columns: 'Bereiche nebeneinander',
      rows: 'Bereiche untereinander',
      grid: 'Bereiche im Raster',
    })[layout],
  closeBrowser: 'Browser schließen',
  moveBrowserToOwnTab: 'Browser in eigenen Tab verschieben',
  emptySplit: 'Neuer Bereich',
  splitPickerLabel: 'In diesem Bereich öffnen',
  splitPickerSearch: 'Agents, Sessions und Ansichten suchen',
  splitPickerAgent: 'Agent',
  splitPickerSessions: 'Sessions',
  splitPickerViews: 'Ansichten',
  splitPickerNone: 'Kein Treffer. Esc schließt den Bereich.',
  newAgentIn: (project) => `Neuer Agent in ${project}`,
  newAgentAnywhere: 'Neuer Agent…',
  browserView: 'Browser',
  closeEmptySplit: 'Bereich schließen',
  closeView: (name) => `${name} schließen`,
  moveViewToOwnTab: 'In eigenen Tab verschieben',
  newBrowserTab: 'Neuer Browser-Tab',
  newBrowserTabTitle: 'Neuer Tab',
  noAgentAttached: (enter, arrow) =>
    createElement(
      Fragment,
      null,
      'Kein Agent geöffnet. Wähle eine Session und drücke ',
      enter,
      ' oder ',
      arrow,
      ', um sie in einem Tab zu öffnen.'
    ),
  dragTabsHint:
    'Zieh einen Tab auf einen anderen Bereich, um mit mehreren Agents nebeneinander zu arbeiten.',
  dragPaneTitle:
    'Auf den Rand eines Bereichs ziehen zum Umordnen, auf die Tab-Leiste für einen eigenen Tab',
  attachedAgents: 'Geöffnete Agents',
  tabPaneTitle: (name, cwd, sessionId) =>
    `${name} · ${cwd}${sessionId ? ` · Session ${sessionId}` : ''}`,
  tabAria: (title, state, panes, needsInput) =>
    `${title}, ${state}${panes > 1 ? `, ${panes} Bereiche` : ''}${needsInput ? ', wartet auf Eingabe' : ''}`,
  tabMoved: (title, position, total) => `${title} an Position ${position} von ${total} verschoben`,
  splitRightTitle: 'Nach rechts teilen (in den Nachbar-Tab)',
  splitRight: (title) => `${title} nach rechts teilen`,
  splitDownTitle: 'Nach unten teilen (in den Nachbar-Tab)',
  splitDown: (title) => `${title} nach unten teilen`,
  allTabs: 'Alle Tabs',
  allTabsHidden: (hidden) => `Alle Tabs, ${hidden} verborgen`,
  paneLayout: 'Anordnung der Bereiche',
  tabActive: 'aktiv',
  tabHidden: 'verborgen',
  tabVisible: 'sichtbar',

  // ChatActivity
  stepStarting: 'Startet…',
  stepThinking: 'Denkt nach…',
  noOutputYet: '(noch keine Ausgabe)',
  updatedAt: (time) => `aktualisiert ${time}`,
  plan: 'Plan',
  background: 'Hintergrund',
  backgroundRunning: (count) => (count === 1 ? '1 läuft' : `${count} laufen`),
  planDone: 'erledigt',
  planInProgress: 'in Arbeit',
  planOpen: 'offen',
  backgroundShell: (command) => `Hintergrund-Shell: ${command}`,
  subAgent: (type, description) => `Sub-Agent ${type}: ${description}`,
  chipsMore: (count) => `+${count} weitere`,
  chipsLess: 'Weniger',
  agentsDone: (count) => `${count} fertig`,
  noSubagentOutput: 'Noch keine Ausgabe des Sub-Agents',
  stepCount: (count) => `${count} Schritte`,

  // ChatArtifacts
  artifactsButtonTitle:
    'Claude-Artefakte (Seiten auf claude.ai) und Dateien, die dieser Agent erstellt oder bearbeitet hat',
  artifactCount: (count) => `${count} ${count === 1 ? 'Artefakt' : 'Artefakte'}`,
  fileCount: (count) => `${count} ${count === 1 ? 'Datei' : 'Dateien'}`,
  groupDocuments: 'Dokumente',
  groupCreated: 'Erstellt',
  groupEdited: 'Bearbeitet',
  fileGone: 'Die Datei existiert nicht mehr.',
  previewFailed: 'Vorschau fehlgeschlagen',
  loadingPreview: 'Vorschau lädt…',
  openElsewhere: 'Öffne sie oben in VS Code oder zeige sie im Finder.',
  emptyFile: 'Leere Datei',
  pageSource: (source) =>
    ({ published: 'Veröffentlicht', linked: 'Verlinkt', read: 'Nur gelesen' })[source],
  factType: 'Typ',
  factStatus: 'Status',
  factVersion: 'Version',
  factUpdated: 'Aktualisiert',
  factLabel: 'Label',
  factDescription: 'Beschreibung',
  factSource: 'Quelle',
  factUrl: 'URL',
  claudeArtifact: (type) => `Claude-Artefakt · ${type}`,
  artifactVersion: (version) => ` · Version ${version}`,
  openOnClaude: 'Auf claude.ai öffnen',
  noLocalSource: 'Keine lokale Quelle bekannt',
  openSource: 'Quelle öffnen',
  copyUrl: 'URL kopieren',
  sourceNotWritten: (canOpen) =>
    `Die Quelle wurde nicht in dieser Session geschrieben, daher gibt es hier keine Vorschau${canOpen ? ': öffne sie mit „Quelle öffnen“.' : '.'}`,
  sectionClaudeArtifacts: 'Claude-Artefakte',
  sectionFiles: 'Dateien',
  sessionDocument: 'Session-Dokument',
  deleted: 'gelöscht',
  artifacts: 'Artefakte',
  countsFrom: (counts, title) => `${counts} aus ${title}`,
  closeEsc: 'Schließen (Esc)',
  noArtifacts: 'Noch keine Artefakte in dieser Session.',
  btwTab: 'BTW',
  btwButtonTitle: 'Antworten auf /btw-Zwischenfragen in dieser Session',
  btwCount: (count) => `${count} /btw-${count === 1 ? 'Antwort' : 'Antworten'}`,
  btwTruncated: 'gekürzt',
  btwTruncatedNote:
    'Erfasst ist nur der Teil der Antwort, der im Pane sichtbar war. Im Terminal weiterscrollen, um mehr zu erfassen.',
  btwEmpty:
    'Noch keine /btw-Antworten. Stelle mit /btw eine Zwischenfrage in diesem Chat oder Terminal; die Antwort wird hier gespeichert, sobald sie erscheint.',
  btwLoadFailed: '/btw-Antworten konnten nicht geladen werden.',
  btwStillAnswering:
    'Claude schreibt noch an der /btw-Antwort. Sende erneut, sobald sie fertig ist.',
  btwRunning: 'Claude antwortet…',
  btwRunLate: 'Noch keine Antwort. Sieh im Terminal nach: Die Frage wartet vielleicht dort.',
  btwAskLabel: '/btw fragen',
  btwAskPlaceholder: 'Zwischenfrage, ohne die Arbeit zu unterbrechen',
  btwAsk: 'Fragen',
  btwDialogOpen: 'Im Terminal ist ein Dialog offen. Beantworte ihn zuerst, dann frage.',
  btwInputNotEmpty:
    'In der Terminal-Eingabe steht ungesendeter Text. Sende oder lösche ihn dort zuerst.',
  btwLoadTerminal: 'Aus dem Terminal laden',
  btwLoadTerminalTitle:
    'Liest die /btw-Antworten, die Claude Code noch hält; öffnet dafür kurz /btw im Terminal',
  btwLoadProgress: (done, total) => `Lade ${done} von ${total}…`,
  btwLoadBusy: 'Die /btw-Antworten werden gerade aus dem Terminal geladen. Sende danach erneut.',
  btwLoadNone: 'Claude Code hält in diesem Terminal keine /btw-Antworten.',
  btwMissing: 'Antwort nicht erfasst',
  btwMissingNote:
    'Diese Antwort wurde nie erfasst. Läuft die Session noch, holt „Aus dem Terminal laden“ sie nach.',
  nothingToPreview: 'Nichts zur Vorschau',
  openInVsCode: 'In VS Code öffnen',
  revealInFinder: 'Im Finder zeigen',
  copyPath: 'Pfad kopieren',

  // ChatComposer
  composerDisconnected: 'Terminal nicht verbunden',
  composerPlaceholderEnter: 'Nachricht · Enter sendet · / Befehle · @ Dateien',
  restorePrompt: 'Eingabe wiederherstellen',
  noPromptVersions: 'Keine früheren Eingabestände.',
  deletePromptVersion: 'Stand löschen',
  clearPromptHistory: 'Verlauf löschen',
  draftStorageFailed: 'Der Browser konnte diesen Entwurf nicht lokal speichern.',
  restoreBackupFailed:
    'Der aktuelle Entwurf konnte nicht gesichert werden. Er steht weiter im Eingabefeld.',
  restoreContainsKey:
    'Der aktuelle Entwurf enthält einen Schlüssel. Er steht weiter im Eingabefeld.',
  promptHistoryEvicted: 'Der Speicher war voll. Ältere Stände in diesem Verlauf wurden entfernt.',
  draftAlreadySent:
    'Dieser Entwurf wurde bereits in einem anderen Fenster gesendet oder wird gerade gesendet. Zum Bestätigen erneut senden.',
  draftSendCheckFailed:
    'Es konnte nicht geprüft werden, ob dieser Entwurf schon gesendet wurde. Bitte erneut versuchen.',
  composerPlaceholderModEnter: 'Nachricht · Cmd/Ctrl+Enter sendet · / Befehle · @ Dateien',
  commands: 'Befehle',
  filesAndAgents: 'Dateien und Agents',
  suggestionKind: (kind) =>
    ({ command: 'Befehl', agent: 'Agent', file: 'Datei', dir: 'Verzeichnis' })[kind],
  arguments: 'Argumente: ',
  noDescription: 'Keine Beschreibung',
  pickerHintDir:
    '↑↓ wählen · Tab öffnet den Ordner · Enter auf fertigem Pfad sendet · Esc schließen',
  pickerHint: '↑↓ wählen · Enter/Tab einfügen · Esc schließen',
  message: 'Nachricht',

  // ChatMarkdown
  modClickOpen: (mod) => `${mod}-Klick oder Mittelklick: öffnen (mit Shift: in VS Code)`,
  openInVsCodeMod: (mod) => `In VS Code öffnen (${mod}-Klick: Standard-App)`,
  imagePlaceholder: (alt) => `[Bild${alt ? `: ${alt}` : ''}]`,
  taskDone: 'Erledigt',
  taskOpen: 'Offen',

  // ChatMessages
  openImage: 'Bild öffnen',
  toolResultImage: 'Bild aus Tool-Ergebnis',
  toolRunning: 'läuft…',
  toolError: 'Fehler',
  diffLines: (count) => `${count} Zeilen`,
  noOutput: '(keine Ausgabe)',
  thinking: 'Denkt nach',
  thinkingHidden: '(von der CLI nicht gezeigt)',
  unknownAgent: 'unbekannter Agent',
  messageFrom: 'Nachricht von',
  withdraw: 'Zurückziehen',
  withdrawLabel: (excerpt) => `Gehaltene Nachricht zurückziehen: ${excerpt}`,
  withdrawFailed: (state) =>
    state === 'in-flight' || state === 'already-delivered'
      ? 'Zu spät: der Agent hat diese Nachricht schon.'
      : `Nachricht konnte nicht zurückgezogen werden (${state}).`,
  openAgent: (id) => `Agent ${id} öffnen`,
  attachedImage: 'Angehängtes Bild',
  imageRef: (path) => `[Bild: ${path}]`,
  queuedNote: 'gesendet · wartet auf den laufenden Turn',
  queuedCommand: 'Befehl',
  resultDone: 'Fertig',
  resultInterrupted: 'Unterbrochen',
  resultError: (subtype) => `Fehler (${subtype})`,
  working: 'Arbeitet…',
  answerFrom: (harness) => `Antwort von ${harness}`,
  answerStepsTitle: 'Tool-Aufrufe dieser Antwort (Schritte einblenden, um sie zu sehen)',
  answerSteps: (count) => `${count} ${count === 1 ? 'Schritt' : 'Schritte'}`,
  copyAnswer: 'Antwort kopieren',
  recapInline: 'Zusammenfassung: ',
  contextDivider: (reason, time) =>
    `${{ clear: 'Kontext geleert', compact: 'Kontext komprimiert', switch: 'Neue Session' }[reason]}${time ? ` · ${time}` : ''}`,

  reply: 'Antworten',
  replyToSelection: 'Auf Markierung antworten',
  replyTo: (time) => `Antwort auf ${time}`,
  removeQuote: 'Zitat entfernen',
  openThread: 'Thread öffnen',
  threads: 'Threads',
  newThread: 'Neuer Thread',
  bindToTask: 'An eine Aufgabe aus dem Status-Bericht binden',
  threadWithoutTask: 'Thread ohne Aufgabe',
  threadWithoutTaskHint: 'Der Orchestrator benennt ihn nach seinem Projekt',
  noReportTasks: 'Noch kein Status-Bericht',
  threadReplies: (count) => `${count} ${count === 1 ? 'Antwort' : 'Antworten'}`,
  inThread: 'im Thread',
  unreadNew: (count) => `${count} neu`,
  loadingThreads: 'Threads werden geladen…',
  threadsFailed: 'Threads konnten nicht geladen werden',
  threadsFailedHint: 'Nachrichten erreichen den Orchestrator weiter über den Haupt-Chat.',
  tryAgain: 'Erneut versuchen',
  uiViewFailed: (reason) =>
    `Die UI-Ansicht kann das Transkript dieses Agents nicht lesen (${reason}). Die Terminal-Ansicht geht weiter.`,
  closeThread: 'Thread schließen',
  renameThread: 'Umbenennen',
  threadActions: 'Thread-Aktionen',
  threadNameField: 'Thread-Name (Enter speichert, Esc bricht ab)',
  reopenThread: 'Wieder öffnen',
  closedThreads: 'Geschlossen',
  statusList: 'Status',
  statusOf: (title) => `Status · ${title}`,
  taskState: (state) =>
    ({
      waiting: 'wartet auf dich',
      running: 'läuft',
      planned: 'geplant',
      done: 'erledigt',
      cancelled: 'abgebrochen',
    })[state] ?? state,
  showInStatus: 'Im Status zeigen',
  backToThread: 'Zurück zum Thread (Esc)',
  firstThreadMessage: (tag) =>
    `Erste Nachricht schreiben. Sie geht mit der Kennung ${tag} an den Orchestrator.`,
  boundTo: (repo) => `An Status-Aufgabe gebunden${repo ? ` · ${repo}` : ''}`,
  undoTidy: 'Aufräumen rückgängig',
  undoTidyTitle: 'Threads wiederherstellen wie vor dem letzten Aufräumen',
  newMessages: 'Neue Nachrichten',
  loadingThreadHistory: 'Frühere Nachrichten dieses Threads werden geladen…',

  // ChatPane
  notConnected: 'Das Terminal ist nicht verbunden: oben neu verbinden, dann erneut senden',
  questionChanged:
    'Die Frage auf dem Bildschirm des Agents hat sich geändert: prüfen und erneut antworten',
  dropdownPrevious: 'Voriger Wert',
  dropdownNext: 'Nächster Wert',
  dropdownUse: 'Diesen Wert nehmen',
  dropdownNote:
    'Die Liste steht nur im Terminal: hier durch die Werte blättern oder dort antworten.',
  sendingFailed: 'Senden fehlgeschlagen',
  noTerminalToReattach: 'Kein Terminal zum Verbinden: Agent erneut öffnen',
  statusDisconnected: 'Terminal getrennt',
  reattachTitle: 'Terminal hinter dieser Ansicht neu verbinden (die Session läuft weiter)',
  hideStepsTitle: 'Denken und Tool-Aufrufe ausblenden',
  showStepsTitle: 'Denken und Tool-Aufrufe im Chat zeigen',
  showSteps: 'Denken und Tool-Aufrufe zeigen',
  showAnswersTitle: 'Antworten wieder zeigen',
  promptsOnlyTitle: 'Nur meine Prompts zeigen (Antworten ausblenden)',
  promptsOnly: 'Nur meine Prompts zeigen',
  stopTurnTitle: 'Diesen Turn stoppen (Esc)',
  stopTurn: 'Diesen Turn stoppen',
  terminalViewTitle: 'Terminal-Ansicht (gleicher Prozess, er läuft weiter)',
  terminalView: 'Terminal-Ansicht',
  showLog: 'Log zeigen',
  startPrompts: (count) => (count === 1 ? 'Start-Prompt' : `${count} Start-Prompts`),
  startPromptsHint: '(Session-Start, nach Kompaktierung oder /clear)',
  chatLog: (name) => `Chat ${name}`,
  loadingEarlier: 'Frühere Nachrichten laden…',
  loadEarlier: 'Frühere Nachrichten laden',
  emptyChat: (harness, uploads) =>
    `Frag ${harness}, was du willst. Markdown geht${uploads ? '; Bilder einfügen oder ablegen' : ''}.`,
  startFailed: (harness, exitCode) =>
    `${harness} hat sich direkt nach dem Start beendet (Exit-Code ${exitCode}). Die Terminal-Ansicht zeigt den Grund.`,
  waitingForSession: (harness) =>
    `Warte, bis ${harness} seine Session meldet; die Terminal-Ansicht funktioniert schon.`,
  recap: 'Zusammenfassung',
  recapPrefix: 'Zusammenfassung: ',
  agentAskingPrompt: 'Der Agent fragt: wähle eine Antwort oder tippe sie unten ein',
  sendMessage: 'Nachricht senden',
  switchModelBusy: 'Modell und Effort wechseln, sobald der Agent frei ist',
  switchModel: (commands) => `Modell und Effort dieser Session wechseln (${commands})`,
  keepCurrent: 'aktuell',

  // ChatStatusLine
  gitTitle: (untracked, changed, ahead, behind) =>
    `${untracked} nicht verfolgt, ${changed} nicht committete Änderungen${ahead || behind ? `, ${ahead} voraus, ${behind} zurück` : ''}`,
  context: 'Kontext',
  contextFill: 'Füllstand des Kontextfensters',
  cacheColdTitle: 'Prompt-Cache abgelaufen: der nächste Turn schreibt ihn neu',
  cacheCold: 'Cache kalt',
  limitFiveHours: '5 h',
  limitWeek: '7 Tage',
  today: 'Heute',

  // QuestionCard
  permissionRequest: 'Berechtigungsanfrage',
  agentQuestion: 'Frage des Agents',
  permission: 'Berechtigung',
  agentAsking: 'Der Agent fragt',
  answerSent: 'Antwort gesendet',
  typed: (text) => `Eingetippt: ${text}`,
  otherAnswer: 'Andere Antwort',
  reason: 'Begründung',
  denyWithReason: 'Nein, mit Begründung',
  submit: 'Absenden',
  next: 'Weiter',
  questionTabs: 'Fragen',
  reviewTab: 'Übersicht',

  // ImageAttachments
  removeAttachment: (name, index) => `${name || `Anhang ${index}`} entfernen`,
  imageAlt: (index) => `Bild ${index}`,
  attachFilesTitle:
    'Bilder, PDF-, Text- oder Code-Dateien bis 20 MB anhängen (oder einfügen / ablegen)',
  attachImagesTitle: 'Bilder anhängen (oder einfügen / ablegen)',
  attach: 'Anhängen',
  addImage: 'Bild hinzufügen',

  // LimitBar, formatResetIn
  limitUnknown: 'Limit unbekannt',
  limitUsed: (label) => `${label} genutzt`,
  reset: 'Reset',
  resetDone: 'erfolgt',
  resetNow: 'jetzt',
  resetInDays: (days, hours) => `in ${days} T ${hours} h`,
  resetInHours: (hours, minutes) => `in ${hours} h ${minutes} min`,
  resetInMinutes: (minutes) => `in ${minutes} min`,

  // useOpenFile, relativeTime
  launchableRevealed: (path) => `Startbare Datei, im Finder gezeigt: ${path}`,
  openFileFailed: (message) => `Datei öffnen fehlgeschlagen: ${message}`,
  filesNotAvailable: 'Dateien lassen sich von hier aus nicht öffnen',
  linkBlocked: (url) =>
    `Nicht geöffnet: erlaubt sind nur Web-, Mail-, VS-Code- und Dateilinks (${url})`,
  justNow: 'jetzt',

  // rd-threads: thread tabs + composer target
  tabMain: 'Main',
  tabWaitingForYou: 'Wartet auf dich',
  tabQueued: 'In der Warteschlange',
  tabNoAnswer: (minutes) => `Keine Antwort · ${formatMinutes(minutes, shellDe.ageUnits)}`,
  tabNoAnswerShort: (minutes) => formatMinutes(minutes, shellDe.ageUnits),
  tabWorking: 'Arbeitet',
  tabUnread: 'Ungelesen',
  allThreads: (count) => `Alle Threads (${count})`,
  threadSearch: 'Threads durchsuchen',
  threadSearchNone: (query) => `Kein Thread passt zu „${query}“`,
  noThreads: 'Noch keine Threads. „+“ legt einen an.',
  threadGroupWaiting: 'Wartet',
  threadGroupActive: 'Aktiv',
  threadGroupDone: 'Fertig',
  threadKindAgent: 'Agent-Thread',
  threadKindTopic: 'Themen-Thread',
  threadLayoutSide: 'Thread-Liste neben dem Chat zeigen',
  threadLayoutTabs: 'Thread-Liste ausblenden',
  toTarget: 'An:',
  messagePlaceholderEnter: (agent) => `Nachricht ${agent} · Enter sendet`,
  messagePlaceholderModEnter: (agent) => `Nachricht ${agent} · Cmd/Ctrl+Enter sendet`,
  replyPlaceholderEnter: (thread) => `Antwort im Thread “${thread}” · Enter sendet`,
  replyPlaceholderModEnter: (thread) => `Antwort im Thread “${thread}” · Cmd/Ctrl+Enter sendet`,
  waitingInThread: (thread) => `Wartet auf dich im Thread „${thread}“`,
  waitingInMain: 'Wartet auf dich im Hauptchat',
  openThreadAction: 'Öffnen',
  fromAnswerText: 'aus dem Antworttext',
  noAnswerYet: (minutes) =>
    `Noch keine Antwort · vor ${formatMinutes(minutes, shellDe.ageUnits)} gesendet`,
  copyPathTitle: 'Arbeitsverzeichnis kopieren',
  copyModelTitle: 'Modell kopieren',
  showMore: 'Mehr anzeigen',
  showLess: 'Weniger anzeigen',

  // rd-pills: activity pills + detail card
  pillShell: 'Shell',
  pillMonitor: 'Überwachung',
  pillSubagent: 'Sub-Agent',
  pillRunning: 'läuft',
  pillWorking: 'arbeitet',
  pillDone: 'fertig',
  pillFailed: 'fehlgeschlagen',
  pillStep: (count) => `Schritt ${count}`,
  pillElapsed: (ms) => `${Math.floor(ms / 60_000)} Min.`,
  pillCommand: 'Befehl',
  pillType: 'Typ',
  pillStarted: 'gestartet',
  pillDuration: 'läuft seit',
  pillSteps: 'Schritte',
  pillResult: 'Ergebnis',
  pillOutput: 'Ausgabe',

  // rd-width: reading width
};
