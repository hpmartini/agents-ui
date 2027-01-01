const memory = new Map();
// the reader's place in a pane's logs (main, a thread), by pane id and log
const places = new Map();
const placeKey = (paneId, log) => `${paneId}\n${log}`;
/** Where the reader was in a log of a pane, null at its end */
export function panePlaceOf(paneId, log) {
    return places.get(placeKey(paneId, log)) ?? null;
}
export function keepPanePlace(paneId, log, place) {
    if (place)
        places.set(placeKey(paneId, log), place);
    else
        places.delete(placeKey(paneId, log));
}
const logs = new Map();
/** The log a pane's previous UI view left behind: its next one shows it at once */
export function paneLogOf(paneId, sessionId) {
    const kept = logs.get(paneId);
    return kept && sessionId && kept.sessionId === sessionId && kept.state.messages.length
        ? kept
        : null;
}
export function keepPaneLog(paneId, log) {
    logs.set(paneId, log);
}
/** The memory a pane left behind (read while its next UI view mounts) */
export function paneMemoryOf(paneId, scope) {
    const kept = memory.get(paneId);
    return kept?.scope === scope ? kept.draft : null;
}
/** Closed panes: only the panes still open keep their memory */
export function prunePaneMemory(open) {
    for (const id of memory.keys())
        if (!open.includes(id))
            memory.delete(id);
    for (const id of logs.keys())
        if (!open.includes(id))
            logs.delete(id);
    for (const key of places.keys())
        if (!open.includes(key.split('\n')[0]))
            places.delete(key);
}
export function keepPaneMemory(paneId, scope, draft) {
    memory.set(paneId, { scope, draft });
}
/** Tests: panes of one id in several tests are not one pane */
export function forgetAllPaneMemory() {
    memory.clear();
    places.clear();
    logs.clear();
}
