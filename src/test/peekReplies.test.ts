import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPeekReply, writePeekReply } from '../utils/peekReplies';

const quota = () => {
  throw new DOMException('full', 'QuotaExceededError');
};

describe('peek replies when storage is full', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('the newer text wins over the stored older one', () => {
    writePeekReply('s1', { text: 'alt' });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(quota);
    writePeekReply('s1', { text: 'neu' });
    expect(readPeekReply('s1').text).toBe('neu');
    writePeekReply('s1', { open: 'gesendet' });
    expect(readPeekReply('s1')).toEqual({ text: 'neu', open: 'gesendet' });
  });

  it('an emptied reply stays empty, also when storage cannot remove it', () => {
    writePeekReply('s2', { text: 'alt' });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(quota);
    writePeekReply('s2', { text: '' });
    expect(readPeekReply('s2').text).toBe('');
  });

  it('storage takes over again once it works', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(quota);
    writePeekReply('s3', { text: 'eins' });
    full.mockRestore();
    writePeekReply('s3', { text: 'zwei' });
    expect(readPeekReply('s3').text).toBe('zwei');
    expect(JSON.stringify(localStorage)).toContain('zwei');
  });
});
