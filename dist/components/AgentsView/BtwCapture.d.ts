/**
 * Keeps the `/btw` answers of a Claude pane: Claude Code shows them only as an overlay on the
 * screen, so the pane's screen is read once a second and every answer saved to its session.
 * Renders nothing; mounted per pane, independent of the chat view.
 */
export declare function BtwCapture({ paneId, sessionId }: {
    paneId: string;
    sessionId: string;
}): null;
