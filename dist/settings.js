import { DEFAULT_AGENT_VIEW_SETTINGS } from './types';
/**
 * `settings` group for a host without a server store: the view settings live in localStorage
 * under `storageKey`, on top of Orkumo's defaults. `null` keeps them in memory only.
 */
/** Revision of the grouping default: 2 = the state grouping (needs you / running / finished) */
export const GROUPING_REV = 2;
export function createLocalSettings(storageKey) {
    let current = { ...DEFAULT_AGENT_VIEW_SETTINGS, groupingRev: GROUPING_REV };
    if (storageKey) {
        try {
            const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
            if (stored && typeof stored === 'object') {
                current = { ...current, ...stored };
                // A stored project grouping predates the state grouping: move it once (#rd-rail)
                if (stored.grouping === 'project' && stored.groupingRev !== GROUPING_REV)
                    current.grouping = 'state';
                current.groupingRev = GROUPING_REV;
            }
        }
        catch {
            // unavailable or corrupt storage: defaults
        }
    }
    return {
        fetchAgentViewSettings: async () => current,
        updateAgentViewSettings: async (partial) => {
            // `revision` belongs to a server store
            const { revision: _revision, ...change } = partial;
            current = { ...current, ...change };
            if (storageKey) {
                try {
                    localStorage.setItem(storageKey, JSON.stringify(current));
                }
                catch {
                    // full or unavailable: the change still holds for this page
                }
            }
            return current;
        },
    };
}
