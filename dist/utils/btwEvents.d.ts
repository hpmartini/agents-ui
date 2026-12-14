/**
 * Signals between the pane's BTW capture, the chat view's BTW button and the workspace
 * command that opens the BTW tab. Module level: the capture runs without a mounted chat view.
 */
type Listener = (key: string) => void;
/** The capture stored an entry of `sessionId`: lists of that session reload */
export declare function notifyBtwSaved(sessionId: string): void;
export declare function onBtwSaved(listener: Listener): () => void;
/** Asks the chat view of `paneId` to open the artifacts window on its BTW tab */
export declare function requestBtwTab(paneId: string): void;
/** Subscribes the chat view of `paneId`; a request made before it mounted fires at once */
export declare function onBtwTabRequest(paneId: string, open: () => void): () => void;
export {};
