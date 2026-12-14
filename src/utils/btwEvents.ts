/**
 * Signals between the pane's BTW capture, the chat view's BTW button and the workspace
 * command that opens the BTW tab. Module level: the capture runs without a mounted chat view.
 */

type Listener = (key: string) => void;

const saved = new Set<Listener>();
const openRequests = new Set<Listener>();
/** Panes asked to open the BTW tab before their chat view mounted */
const pendingOpen = new Set<string>();

/** The capture stored an entry of `sessionId`: lists of that session reload */
export function notifyBtwSaved(sessionId: string): void {
  for (const l of saved) l(sessionId);
}

export function onBtwSaved(listener: Listener): () => void {
  saved.add(listener);
  return () => void saved.delete(listener);
}

/** Asks the chat view of `paneId` to open the artifacts window on its BTW tab */
export function requestBtwTab(paneId: string): void {
  pendingOpen.add(paneId);
  for (const l of openRequests) l(paneId);
}

/** Subscribes the chat view of `paneId`; a request made before it mounted fires at once */
export function onBtwTabRequest(paneId: string, open: () => void): () => void {
  const listener: Listener = (id) => {
    if (id !== paneId || !pendingOpen.delete(id)) return;
    open();
  };
  openRequests.add(listener);
  listener(paneId);
  return () => void openRequests.delete(listener);
}
