// BtwCapture keeps a /btw answer whose save failed and sends it again on the next poll
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { parseBtwOverlay } from '../utils/btwOverlay';
import { BtwCapture } from '../components/AgentsView/BtwCapture';

const OVERLAY = readFileSync(join(__dirname, 'fixtures/btw-overlay-claude-2.1.347.txt'), 'utf8');

vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  paneBtwOverlay: () => parseBtwOverlay(OVERLAY),
}));

afterEach(() => vi.useRealTimers());

describe('BtwCapture', () => {
  it('retries a failed save instead of dropping the answer', async () => {
    vi.useFakeTimers();
    let fail = true;
    const saveBtw = vi.fn(async () => {
      if (fail) throw new Error('offline');
    });
    const transport = testTransport({
      artifacts: {
        fetchChatArtifacts: vi.fn(async () => ({ pages: [], files: [] })),
        fetchChatArtifactContent: vi.fn(),
        fetchBtw: vi.fn(async () => []),
        saveBtw,
      },
    });
    renderWithAgents(<BtwCapture paneId="p1" sessionId="s1" />, { transport });
    // the overlay is saved once two reads agree
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(saveBtw).toHaveBeenCalledTimes(1);
    fail = false;
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(saveBtw).toHaveBeenCalledTimes(2);
    const calls = saveBtw.mock.calls as unknown as [string, { id: string }][];
    expect(calls[1][1].id).toBe(calls[0][1].id);
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(saveBtw).toHaveBeenCalledTimes(2);
  });
});
