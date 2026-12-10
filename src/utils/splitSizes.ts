/**
 * Split sizes of the workspace's pane groups (percent per panel id), kept in localStorage.
 * The split tree itself is part of the workspace (useAgentWorkspace); the sizes a person dragged
 * live only inside react-resizable-panels and were lost with every remount and reload.
 */
import type { Layout } from 'react-resizable-panels';

export const SPLIT_SIZES_KEY = 'devOrbitPaneSplitSizes';
/** Closed tabs leave their entries behind: only the newest this many groups are kept */
const MAX_GROUPS = 60;

function readAll(): Record<string, Layout> {
  try {
    const raw = JSON.parse(localStorage.getItem(SPLIT_SIZES_KEY) ?? '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

/** The stored layout of `groupId`, only when it has exactly these panels (else the library warns) */
export function readSplitSizes(groupId: string, panelIds: string[]): Layout | undefined {
  const layout = readAll()[groupId];
  if (!layout) return undefined;
  const ids = Object.keys(layout);
  const valid =
    ids.length === panelIds.length &&
    panelIds.every((id) => Number.isFinite(layout[id]) && layout[id] > 0);
  return valid ? layout : undefined;
}

export function writeSplitSizes(groupId: string, layout: Layout): void {
  try {
    const all = readAll();
    delete all[groupId];
    all[groupId] = layout;
    const keys = Object.keys(all);
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_GROUPS))) delete all[key];
    localStorage.setItem(SPLIT_SIZES_KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: the split still works, it only forgets its sizes
  }
}
