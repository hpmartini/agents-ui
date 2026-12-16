import { useCallback, useEffect, useRef, useState } from 'react';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { collectBtw } from '../../../utils/btwCollect';
import { notifyBtwSaved } from '../../../utils/btwEvents';
import { nextBtwRun, sentBtwRun } from '../../../utils/btwRunning';
import { paneBtwOverlay, pressKeys, typeIntoPane } from '../AgentTerminal';
const POLL_MS = 500;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Closes Claude Code's /btw overlay when the pane shows one: Esc, then wait until it is gone.
 * Never sends Esc without the overlay, that would interrupt a running turn. False: not connected. */
export async function closeBtwOverlay(paneId) {
    for (let i = 0; i < 10 && paneBtwOverlay(paneId); i++) {
        if (i % 5 === 0 && !pressKeys(paneId, '\x1b'))
            return false;
        await wait(100);
    }
    // still open: typed text would hit its live keys (c copies, f forks)
    return !paneBtwOverlay(paneId);
}
/** Follows the pane's /btw overlay: the question being answered, and reading the history Claude
 * Code holds. Lives in the chat pane, so both outlast the window. */
export function useBtwPane(paneId, sessionId, entries) {
    const t = useLabels().terminal;
    const { artifacts } = useTransport();
    const [run, setRun] = useState(null);
    const [loading, setLoading] = useState(null);
    const reading = useRef(false);
    const latest = useRef(entries);
    useEffect(() => {
        latest.current = entries;
    }, [entries]);
    useEffect(() => {
        if (!sessionId)
            return;
        const timer = setInterval(() => {
            // while the history is read, the overlay shows old questions
            if (reading.current)
                return;
            const screen = paneBtwOverlay(paneId);
            setRun((current) => nextBtwRun(current, screen, latest.current, Date.now()));
        }, POLL_MS);
        return () => {
            clearInterval(timer);
            setRun(null);
        };
    }, [paneId, sessionId]);
    const sent = useCallback((question) => setRun(sentBtwRun(question, Date.now())), []);
    const load = async () => {
        const saveBtw = artifacts?.saveBtw;
        if (!sessionId || !saveBtw || reading.current)
            return null;
        reading.current = true;
        setLoading({ done: 0, total: 0 });
        try {
            if (!(await closeBtwOverlay(paneId)))
                return t.notConnected;
            const saved = await collectBtw({
                read: () => paneBtwOverlay(paneId),
                press: (keys) => pressKeys(paneId, keys),
                type: (text) => typeIntoPane(paneId, text),
                save: async (entry) => {
                    await saveBtw(sessionId, entry);
                },
                wait,
            }, (done, total) => setLoading({ done, total }), Date.now());
            if (saved === 0)
                return t.btwLoadNone;
            notifyBtwSaved(sessionId);
            return null;
        }
        catch (e) {
            return e instanceof Error ? e.message : t.btwLoadFailed;
        }
        finally {
            reading.current = false;
            setLoading(null);
        }
    };
    return { run, sent, loading, load };
}
