// The transcript view could not open (A-164: "Too many agent operations" left the log empty for good)
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import type { AgentSession } from '../types';
import type { ChatHandlers } from '../transport';
import { renderWithAgents, testTransport } from './agents';

vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  paneScreen: () => '',
  paneActiveTab: () => null,
  paneSuggestion: () => null,
  usePaneConnected: () => true,
  pressKeys: () => true,
  typeIntoPane: () => true,
}));

const base: AgentSession = {
  id: 'job-f',
  sessionId: 'uuid-f',
  kind: 'background',
  cwd: '/work/demo',
  startedAt: 1,
  name: 'migration',
  state: null,
  pinned: false,
  order: null,
  links: [],
  harness: 'claude',
  displayState: 'idle',
};

afterEach(() => void vi.useRealTimers());

describe('chat pane: the transcript view does not open', () => {
  it('says why, tries again on its own and then shows the log', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = {
      id: 'c1',
      harness: 'claude' as const,
      cwd: '/work/demo',
      name: 'migration',
      sessionId: 'uuid-f',
      model: null,
      running: false,
      startedAt: 1,
    };
    const openTranscriptView = vi
      .fn(async () => view)
      .mockRejectedValueOnce(new Error('please slow down'))
      .mockRejectedValueOnce(new Error('please slow down'));
    const transport = testTransport({
      chat: {
        openTranscriptView,
        subscribeToChat: vi.fn((_id: string, handlers: ChatHandlers) => {
          handlers.onOpen();
          handlers.onEvent({
            type: 'assistant',
            uuid: 'a1',
            message: { role: 'assistant', content: [{ type: 'text', text: 'Hier bin ich' }] },
          });
          return () => {};
        }),
        fetchChatHistory: vi.fn(async () => ({ events: [], before: 0, more: false })),
      },
    });
    renderWithAgents(
      <ChatPane
        pane={base}
        agent={base}
        sessionId="uuid-f"
        active
        focused
        submitKey="mod+enter"
        showSteps={false}
        onToggleSteps={vi.fn()}
        onFocus={vi.fn()}
        onClose={vi.fn()}
        onShowTerminal={vi.fn()}
      />,
      { transport }
    );
    expect(await screen.findByText(/please slow down/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3_100));
    expect(openTranscriptView).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(6_100));
    expect(await screen.findByText('Hier bin ich')).toBeInTheDocument();
    expect(screen.queryByText(/please slow down/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(openTranscriptView).toHaveBeenCalledTimes(3);
  });
});
