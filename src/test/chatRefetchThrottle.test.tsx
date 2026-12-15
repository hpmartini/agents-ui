import { act } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useChatArtifacts } from '../components/AgentsView/Chat/ChatArtifacts';
import { ChatStatusLine } from '../components/AgentsView/Chat/ChatStatusLine';
import type { AgentsTransport } from '../transport';
import { renderWithAgents, testTransport } from './agents';

const fetchChatStatus = vi.fn(() => Promise.resolve(null));
const fetchChatArtifacts = vi.fn(() => Promise.resolve({ files: [], pages: [] }));
const transport = testTransport({
  chat: { fetchChatStatus } as unknown as AgentsTransport['chat'],
  artifacts: { fetchChatArtifacts } as unknown as AgentsTransport['artifacts'],
});

const Chat: React.FC<{ turns: number }> = ({ turns }) => {
  useChatArtifacts('c1', `0:${turns}`);
  return <ChatStatusLine chatId="c1" turns={turns} visible={false} />;
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// All panes share the server's request budget: a minute of short turns must not spend it
test('a turn refetches at once, a burst of turns at most every 15 s', async () => {
  const { rerender } = renderWithAgents(<Chat turns={0} />, { transport });
  rerender(<Chat turns={1} />);
  expect(fetchChatStatus).toHaveBeenCalledTimes(2);
  expect(fetchChatArtifacts).toHaveBeenCalledTimes(2);
  for (let turns = 2; turns <= 30; turns++) {
    await act(() => vi.advanceTimersByTimeAsync(2000));
    rerender(<Chat turns={turns} />);
  }
  await act(() => vi.advanceTimersByTimeAsync(15_000));
  expect(fetchChatStatus.mock.calls.length).toBeLessThanOrEqual(7);
  expect(fetchChatArtifacts.mock.calls.length).toBeLessThanOrEqual(7);
});
