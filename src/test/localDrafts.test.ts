import { afterEach, expect, it, vi } from 'vitest';
import { readLocalDraft, readDraftText, saveDraftText } from '../utils/localDrafts';
import { readPrompts } from '../utils/promptVersions';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('ends a hanging IndexedDB open within the time limit', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('indexedDB', { open: () => ({}) });
  const failure = expect(readLocalDraft('stalled')).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(2000);
  await failure;
});

it('keeps the text displaced by a second editor available for recovery', async () => {
  const scope = 'window-conflict';
  await saveDraftText(scope, 'from window one', '');
  await saveDraftText(scope, 'from window two', '');
  expect(await readDraftText(scope)).toBe('from window two');
  expect(readPrompts(scope)).toContain('from window one');
});

it('retains the newest text in memory when the browser is over quota', async () => {
  const scope = 'quota';
  await saveDraftText(scope, 'old text', '');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  await expect(saveDraftText(scope, 'new text', 'old text')).resolves.toBe(false);
  expect(await readDraftText(scope)).toBe('new text');
});
