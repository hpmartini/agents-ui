/**
 * Split sizes of the workspace's pane groups (percent per panel id), kept in localStorage.
 * The split tree itself is part of the workspace (useAgentWorkspace); the sizes a person dragged
 * live only inside react-resizable-panels and were lost with every remount and reload.
 */
import type { Layout } from 'react-resizable-panels';
export declare const SPLIT_SIZES_KEY = "devOrbitPaneSplitSizes";
/** The stored layout of `groupId`, only when it has exactly these panels (else the library warns) */
export declare function readSplitSizes(groupId: string, panelIds: string[]): Layout | undefined;
export declare function writeSplitSizes(groupId: string, layout: Layout): void;
