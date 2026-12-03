import type { AgentsTransport } from './transport';
/**
 * `settings` group for a host without a server store: the view settings live in localStorage
 * under `storageKey`, on top of Orkumo's defaults. `null` keeps them in memory only.
 */
/** Revision of the grouping default: 2 = the state grouping (needs you / running / finished) */
export declare const GROUPING_REV = 2;
export declare function createLocalSettings(storageKey: string | null): AgentsTransport['settings'];
