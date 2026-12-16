import { useEffect } from 'react';
import { useTransport } from '../../host';
import { createBtwCapture } from '../../utils/btwOverlay';
import { notifyBtwSaved } from '../../utils/btwEvents';
import { newUuid } from '../../utils/uuid';
import { paneBtwOverlay } from './AgentTerminal';
const POLL_MS = 1000;
/**
 * Keeps the `/btw` answers of a Claude pane: Claude Code shows them only as an overlay on the
 * screen, so the pane's screen is read once a second and every answer saved to its session.
 * Renders nothing; mounted per pane, independent of the chat view.
 */
export function BtwCapture({ paneId, sessionId }) {
    const save = useTransport().artifacts?.saveBtw;
    useEffect(() => {
        if (!save)
            return;
        const step = createBtwCapture();
        // an answer whose save failed is sent again on the next poll (entries are upserted by id)
        let unsaved = null;
        const timer = setInterval(() => {
            const entry = step(paneBtwOverlay(paneId), Date.now(), newUuid()) ?? unsaved;
            if (!entry)
                return;
            unsaved = null;
            save(sessionId, entry)
                .then(() => notifyBtwSaved(sessionId))
                .catch(() => {
                unsaved ??= entry;
            });
        }, POLL_MS);
        return () => clearInterval(timer);
    }, [save, paneId, sessionId]);
    return null;
}
