// A failed agent's pane: the reason and the actions its row already offers, above the composer (#rd-rail)
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import type { AgentRowAction } from '../components/AgentsView/AgentList';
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
  displayState: 'failed',
};

const toolError = {
  type: 'assistant',
  uuid: 'a1',
  message: {
    role: 'assistant',
    content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'make' } }],
  },
};
const toolResult = {
  type: 'user',
  uuid: 'u1',
  message: {
    role: 'user',
    content: [
      {
        type: 'tool_result',
        tool_use_id: 't1',
        is_error: true,
        content: 'make: *** [all] Error 2',
      },
    ],
  },
};

const render = (
  agent: AgentSession,
  rowActions: AgentRowAction[] | undefined,
  events: unknown[] = []
) => {
  const onShowTerminal = vi.fn();
  const transport = testTransport({
    chat: {
      openTranscriptView: vi.fn(async () => ({
        id: 'c1',
        harness: 'claude' as const,
        cwd: '/work/demo',
        name: 'migration',
        sessionId: 'uuid-f',
        model: null,
        running: false,
        startedAt: 1,
      })),
      subscribeToChat: vi.fn((_id: string, handlers: ChatHandlers) => {
        handlers.onOpen();
        for (const event of events) handlers.onEvent(event);
        return () => {};
      }),
      fetchChatHistory: vi.fn(async () => ({ events: [], before: 0, more: false })),
    },
    threads: {
      fetchThreads: vi.fn(async () => ({ orchestrator: 'o1', threads: [], tasks: [] })),
      createThread: vi.fn(),
      updateThread: vi.fn(),
    },
  });
  renderWithAgents(
    <ChatPane
      pane={agent}
      agent={agent}
      sessionId="uuid-f"
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={onShowTerminal}
      rowActions={rowActions}
    />,
    { transport }
  );
  return { onShowTerminal };
};

afterEach(() => localStorage.clear());

const settle = () => act(() => new Promise((r) => setTimeout(r, 50)));
const action = (id: string, label: string): AgentRowAction & { fn: ReturnType<typeof vi.fn> } => {
  const fn = vi.fn();
  return { id, label, onSelect: fn, fn };
};

describe('failure card', () => {
  it('names the reason from the row result and offers respawn, terminal and the log', async () => {
    const respawn = action('respawn', 'Respawn (restart)');
    const terminal = action('terminal', 'Open terminal here');
    const stop = action('stop', 'Stop');
    const { onShowTerminal } = render({ ...base, result: 'exit 2: migration 0042 failed' }, [
      respawn,
      terminal,
      stop,
    ]);
    await settle();
    const card = screen.getByRole('alert', { name: 'Failed' });
    expect(within(card).getByText('exit 2: migration 0042 failed')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Respawn (restart)' }));
    expect(respawn.fn).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByRole('button', { name: 'Open terminal here' }));
    expect(terminal.fn).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByRole('button', { name: 'Show log' }));
    expect(onShowTerminal).toHaveBeenCalledTimes(1);
    // only what the row has for failures: no Stop
    expect(within(card).queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('prefers the row detail, else the last failed tool result', async () => {
    const view = render({ ...base, detail: 'pid 4242 exited' }, []);
    await settle();
    expect(
      within(screen.getByRole('alert', { name: 'Failed' })).getByText('pid 4242 exited')
    ).toBeTruthy();
    document.body.innerHTML = '';
    view.onShowTerminal.mockClear();
    render(base, [], [toolError, toolResult]);
    await settle();
    expect(
      within(await screen.findByRole('alert', { name: 'Failed' })).getByText(
        'make: *** [all] Error 2'
      )
    ).toBeTruthy();
  });

  it('a row type without retry shows only the actions it has; other states show no card', async () => {
    render({ ...base, result: 'boom' }, [action('terminal', 'Open terminal here')]);
    await settle();
    const card = screen.getByRole('alert', { name: 'Failed' });
    expect(within(card).queryByRole('button', { name: /Respawn/ })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Open terminal here' })).toBeTruthy();
    document.body.innerHTML = '';
    render({ ...base, displayState: 'idle', result: 'fine' }, []);
    await settle();
    expect(screen.queryByRole('alert', { name: 'Failed' })).toBeNull();
  });
});
