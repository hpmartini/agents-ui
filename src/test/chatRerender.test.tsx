// A new transcript line renders what it adds, not the chat before it: with eight long chats open,
// one line per second and chat kept the page busy all the time (Orkumo #420)
import React from 'react';
import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithAgents, testTransport } from './agents';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import type { ChatHandlers } from '../transport';
import type { AgentSession } from '../types';

const renders = vi.hoisted(() => ({ tools: 0 }));
// every tool block asks for its summary, once per render
vi.mock('../utils/chatEvents', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/chatEvents')>();
  return {
    ...actual,
    toolSummary: (input: Record<string, unknown>) => (renders.tools++, actual.toolSummary(input)),
  };
});

const PANE: AgentSession = {
  id: 'p1',
  sessionId: 's1',
  kind: 'background',
  cwd: '/repo',
  startedAt: 1,
  name: 'worker',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'working',
};

const step = (i: number) => ({
  type: 'assistant',
  ts: 1000 + i,
  message: {
    id: `msg_${i}`,
    content: [{ type: 'tool_use', id: `tool_${i}`, name: 'Bash', input: { command: `ls ${i}` } }],
  },
});

const STEPS = 200;

async function mount(history: unknown[], agent: AgentSession | null) {
  let handlers: ChatHandlers | null = null;
  renderWithAgents(
    <ChatPane
      pane={PANE}
      agent={agent ?? undefined}
      sessionId="s1"
      active
      focused
      submitKey="mod+enter"
      showSteps
      threadTabs
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={vi.fn()}
    />,
    {
      transport: testTransport({
        chat: {
          openTranscriptView: vi.fn(async () => ({
            id: 'c1',
            harness: 'claude' as const,
            cwd: '/repo',
            name: 'worker',
            sessionId: 's1',
            model: null,
            running: true,
            startedAt: 1,
          })),
          subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
            handlers = h;
            history.forEach((event) => h.onEvent(event));
            return () => {};
          }),
          fetchChatHistory: vi.fn(),
        },
      }),
    }
  );
  await waitFor(() => expect(renders.tools).toBeGreaterThanOrEqual(STEPS));
  await act(async () => {});
  return (event: unknown) => act(async () => handlers!.onEvent(event));
}

describe('a new line in a long chat', () => {
  beforeEach(() => {
    renders.tools = 0;
  });

  it('renders only the new step of the answer that grows', async () => {
    const emit = await mount(
      Array.from({ length: STEPS }, (_, i) => step(i)),
      PANE
    );
    renders.tools = 0;
    await emit(step(STEPS));
    expect(renders.tools).toBeLessThan(10);
  });

  it('leaves finished answers alone while the pane has no listed agent', async () => {
    const turns = Array.from({ length: STEPS }, (_, i) => [
      step(i),
      { type: 'result', subtype: 'success', duration_ms: 1 },
    ]).flat();
    const emit = await mount(turns, null);
    renders.tools = 0;
    await emit(step(STEPS));
    expect(renders.tools).toBeLessThan(10);
  });
});
