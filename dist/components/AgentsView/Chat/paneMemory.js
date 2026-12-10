const memory = new Map();
/** The memory a pane left behind (read while its next UI view mounts) */
export function paneMemoryOf(paneId) {
    return memory.get(paneId) ?? null;
}
/** Closed panes: only the panes still open keep their memory */
export function prunePaneMemory(open) {
    for (const id of memory.keys())
        if (!open.includes(id))
            memory.delete(id);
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
