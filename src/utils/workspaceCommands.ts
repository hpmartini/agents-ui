/**
 * Commands the host sends to the agents view's workspace from its own shortcuts (Orkumo:
 * configurable split and browser-tab keys, also forwarded from the native browser view).
 * The mounted view registers the one handler; without it a command reports `false`.
 */
export type WorkspaceCommand =
  /** Split the focused pane (`view`: the host shows that view outside the tabs, split it instead) */
  | { type: 'split'; zone: 'right' | 'bottom'; view?: string }
  /** A new tab with a browser pane, on `url` or empty (address bar first) */
  | { type: 'browser-tab'; url?: string }
  /** Close the active tab (Cmd+W outside a terminal, also typed inside the native browser view) */
  | { type: 'close-tab' }
  /** Open the focused Claude pane's artifacts window on its BTW tab (switches it to the UI view) */
  | { type: 'btw' };

type Handler = (command: WorkspaceCommand) => void;

let handler: Handler | null = null;

/** Called by the agents view; returns the unregister function */
export function registerWorkspaceCommands(next: Handler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

/** Runs `command` in the mounted agents view; false when none is mounted */
export function runWorkspaceCommand(command: WorkspaceCommand): boolean {
  if (!handler) return false;
  handler(command);
  return true;
}
