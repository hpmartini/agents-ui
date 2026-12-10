export const SPLIT_SIZES_KEY = 'devOrbitPaneSplitSizes';
/** Closed tabs leave their entries behind: only the newest this many groups are kept */
const MAX_GROUPS = 60;
function readAll() {
    try {
        const raw = JSON.parse(localStorage.getItem(SPLIT_SIZES_KEY) ?? '{}');
        return raw && typeof raw === 'object' ? raw : {};
    }
    catch {
        return {};
    }
}
/** The stored layout of `groupId`, only when it has exactly these panels (else the library warns) */
export function readSplitSizes(groupId, panelIds) {
    const layout = readAll()[groupId];
    if (!layout)
        return undefined;
    const ids = Object.keys(layout);
    const valid = ids.length === panelIds.length &&
        panelIds.every((id) => Number.isFinite(layout[id]) && layout[id] > 0);
    return valid ? layout : undefined;
}
export function writeSplitSizes(groupId, layout) {
    try {
        const all = readAll();
        delete all[groupId];
        all[groupId] = layout;
        const keys = Object.keys(all);
        for (const key of keys.slice(0, Math.max(0, keys.length - MAX_GROUPS)))
            delete all[key];
        localStorage.setItem(SPLIT_SIZES_KEY, JSON.stringify(all));
    }
    catch {
        // storage full or blocked: the split still works, it only forgets its sizes
    }
}
