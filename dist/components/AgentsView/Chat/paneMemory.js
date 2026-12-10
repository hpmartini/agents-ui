const memory = new Map();
/** The memory a pane left behind (read while its next UI view mounts) */
export function paneMemoryOf(paneId) {
    return memory.get(paneId) ?? null;
}
/** Taken over by the mounted pane: it holds the only copy, a stored one must not come back */
export function forgetPaneMemory(paneId) {
    memory.delete(paneId);
}
export function keepPaneMemory(paneId, kept) {
    const empty = !kept.text && !kept.images.length && !kept.quote && !kept.activeTab && !kept.drafts.size;
    if (empty)
        memory.delete(paneId);
    else
        memory.set(paneId, kept);
}
/** Tests: panes of one id in several tests are not one pane */
export function forgetAllPaneMemory() {
    memory.clear();
}
