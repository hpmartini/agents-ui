/**
 * Signals between the pane's BTW capture, the chat view's BTW button and the workspace
 * command that opens the BTW tab. Module level: the capture runs without a mounted chat view.
 */
const saved = new Set();
const openRequests = new Set();
/** Panes asked to open the BTW tab before their chat view mounted */
const pendingOpen = new Set();
/** The capture stored an entry of `sessionId`: lists of that session reload */
export function notifyBtwSaved(sessionId) {
    for (const l of saved)
        l(sessionId);
}
export function onBtwSaved(listener) {
    saved.add(listener);
    return () => void saved.delete(listener);
}
/** Asks the chat view of `paneId` to open the artifacts window on its BTW tab */
export function requestBtwTab(paneId) {
    pendingOpen.add(paneId);
    for (const l of openRequests)
        l(paneId);
}
/** Subscribes the chat view of `paneId`; a request made before it mounted fires at once */
export function onBtwTabRequest(paneId, open) {
    const listener = (id) => {
        if (id !== paneId || !pendingOpen.delete(id))
            return;
        open();
    };
    openRequests.add(listener);
    listener(paneId);
    return () => void openRequests.delete(listener);
}
