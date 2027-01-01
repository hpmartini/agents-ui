/**
 * The reply field of the peek panel, per session: the unsent text, and a message whose delivery is
 * open (sent, but no answer came back). Kept in localStorage, so closing the panel, another
 * session or a reload loses neither. Every mounted panel of a session shows the same entry.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { TransportError } from '../transport';

export interface PeekReply {
  text: string;
  /** Sent without hearing back: it may have arrived */
  open: string | null;
}

const PREFIX = 'agents-ui:peek-reply:';
const EMPTY: PeekReply = { text: '', open: null };
const entries = new Map<string, { raw: string | null; value: PeekReply }>();
// What storage refused (private mode, full) lives as long as the page, in front of the stale entry
// that may still be stored; null: emptied, but storage would not remove it
const fallback = new Map<string, string | null>();
const listeners = new Set<() => void>();

function readRaw(key: string): string | null {
  const unstored = fallback.get(key);
  if (unstored !== undefined) return unstored;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readPeekReply(id: string): PeekReply {
  const key = PREFIX + id;
  const raw = readRaw(key);
  const known = entries.get(key);
  if (known && known.raw === raw) return known.value;
  let value = EMPTY;
  try {
    const stored = raw ? (JSON.parse(raw) as Partial<PeekReply>) : null;
    if (stored)
      value = {
        text: typeof stored.text === 'string' ? stored.text : '',
        open: typeof stored.open === 'string' ? stored.open : null,
      };
  } catch {
    // unreadable entry: start empty
  }
  entries.set(key, { raw, value });
  return value;
}

export function writePeekReply(id: string, change: Partial<PeekReply>): void {
  const key = PREFIX + id;
  const next = { ...readPeekReply(id), ...change };
  const raw = next.text || next.open !== null ? JSON.stringify(next) : null;
  fallback.delete(key);
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch {
    fallback.set(key, raw);
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function usePeekReply(id: string): PeekReply {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => readPeekReply(id), [id])
  );
}

/**
 * Whether a failed send may still have arrived: no answer at all (network error), or a proxy or
 * server that gave up waiting. Any other HTTP status is the server's refusal.
 */
export function deliveryUnknown(error: unknown): boolean {
  const status = (error as TransportError | null)?.status;
  return status === undefined || [408, 502, 504].includes(status);
}
