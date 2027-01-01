// Pills above the composer: kind, name and status; a click opens the detail card
import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithAgents } from './agents';
import { initialChatState, reduceChat, type ChatState } from '../utils/chatEvents';
import type { ChatBlock } from '../utils/chatEvents';
import { ChatActivity } from '../components/AgentsView/Chat/ChatActivity';

const tool = (id: string, name: string, input: Record<string, unknown>, ts?: number) => ({
  type: 'assistant',
  ...(ts === undefined ? {} : { ts }),
  message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] },
});
const result = (id: string, content: string) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
});
const failedResult = (id: string) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'boom', is_error: true }] },
});
const user = (text: string) => ({ type: 'devorbit_user', text });
const fold = (events: unknown[]): ChatState =>
  events.reduce<ChatState>(reduceChat, initialChatState);
// Claude Code answers a background Agent call at once; the end comes as a <task-notification>
const asyncLaunch = (agentId: string) =>
  `Async agent launched successfully. (This tool result is internal metadata.) agentId: ${agentId} (use SendMessage)`;

const agentBlock = (id: string, name: string, input: Record<string, unknown>): ChatBlock => ({
  type: 'tool',
  id,
  name,
  input,
  result: '',
  isError: false,
});

describe('activity pills', () => {
  it('shows kind, name and status for a shell and a sub-agent', () => {
    const s = fold([
      user('go'),
      tool('b', 'Bash', { command: 'npm run dev', run_in_background: true }),
      result('b', 'Command running in background with ID: b1'),
      tool('ag', 'Agent', { subagent_type: 'general-purpose', description: 'Draft changelog' }),
      result('ag', asyncLaunch('a1')),
    ]);
    renderWithAgents(
      <ChatActivity
        chatId="c1"
        messages={s.messages}
        sub={{
          ag: [
            agentBlock('g1', 'Grep', { pattern: 'changelog' }),
            { type: 'thinking', text: 'where to look' },
          ],
        }}
        busy={false}
      />
    );
    expect(screen.getByText('Shell')).toBeTruthy();
    expect(screen.getByText('npm run dev')).toBeTruthy();
    expect(screen.getByText('running')).toBeTruthy();
    expect(screen.getByText('Subagent')).toBeTruthy();
    expect(screen.getByText('Draft changelog')).toBeTruthy();
    // the steps of a sub-agent: its tool calls and thinking blocks so far
    expect(screen.getByText('working · step 2')).toBeTruthy();
  });

  it('shows how long a shell has been running when the transcript knows when it started', () => {
    const s = fold([
      user('go'),
      tool('b', 'Bash', { command: 'npm run dev', run_in_background: true }, Date.now() - 14 * 60_000),
      result('b', 'Command running in background with ID: b1'),
    ]);
    renderWithAgents(
      <ChatActivity chatId="c1" messages={s.messages} sub={{}} busy={false} />
    );
    expect(screen.getByText('running · 14m')).toBeTruthy();
  });

  it('shows done and failed for finished work', () => {
    const done = fold([
      user('go'),
      tool('ag', 'Agent', { subagent_type: 'general-purpose', description: 'Draft changelog' }),
      result('ag', asyncLaunch('a1')),
    ]);
    const { rerender } = renderWithAgents(
      <ChatActivity
        chatId="c1"
        messages={done.messages}
        sub={{}}
        busy={false}
        endedTasks={['a1']}
      />
    );
    expect(screen.getByText('done')).toBeTruthy();

    const failed = fold([
      user('go'),
      tool('ag2', 'Task', { subagent_type: 'general-purpose', description: 'Broken job' }),
      failedResult('ag2'),
    ]);
    rerender(
      <ChatActivity chatId="c1" messages={failed.messages} sub={{}} busy={false} />
    );
    expect(screen.getByText('failed')).toBeTruthy();
  });

  it('opens one detail card at a time and gives the focus back to the pill', () => {
    const s = fold([
      user('go'),
      tool('b', 'Bash', { command: 'npm run dev', description: 'Preview server', run_in_background: true }),
      result('b', 'Command running in background with ID: b1'),
    ]);
    renderWithAgents(
      <ChatActivity chatId="c1" messages={s.messages} sub={{}} busy={false} />
    );
    const pill = screen.getByRole('button', { name: /Preview server/ });
    expect(pill.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(pill);
    const card = screen.getByRole('region');
    expect(card.getAttribute('aria-labelledby')).toBe(pill.getAttribute('id'));
    expect(screen.getByText('npm run dev')).toBeTruthy();
    expect(pill.getAttribute('aria-expanded')).toBe('true');

    // a second click closes it again
    fireEvent.click(pill);
    expect(screen.queryByRole('region')).toBeNull();

    // the close button closes it and the focus goes back to the pill
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(pill);

    // escape closes it too
    fireEvent.click(pill);
    fireEvent.keyDown(pill, { key: 'Escape' });
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(pill);
  });

  it('a running sub-agent shows its newest text, and says so while there is none (Orkumo#356)', () => {
    const s = fold([user('go'), tool('ag', 'Agent', { description: 'Look' })]);
    const view = (sub: Record<string, ChatBlock[]>) => (
      <ChatActivity chatId="c1" messages={s.messages} sub={sub} busy={false} />
    );
    const { rerender } = renderWithAgents(view({}));
    fireEvent.click(screen.getByText('Look'));
    expect(screen.getByText('No sub-agent output yet')).toBeTruthy();
    rerender(view({ ag: [{ type: 'text', text: 'first' }, { type: 'text', text: 'second' }] }));
    expect(screen.getByText('second')).toBeTruthy();
    expect(screen.queryByText('No sub-agent output yet')).toBeNull();
    // no heading over an empty list
    expect(screen.queryByText('Steps')).toBeNull();
  });

  it('keeps a finished pill until the next turn starts, then files it under "N done"', () => {
    const events = [
      user('go'),
      tool('ag', 'Agent', { subagent_type: 'general-purpose', description: 'Draft changelog' }),
      result('ag', asyncLaunch('a1')),
    ];
    const s = fold(events);
    const { rerender } = renderWithAgents(
      <ChatActivity
        chatId="c1"
        messages={s.messages}
        sub={{}}
        busy={false}
        endedTasks={['a1']}
      />
    );
    // finished in the running turn: it stays in the row and says so
    expect(screen.getByText('done')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /1 done/ })).toBeNull();

    // the next turn starts: the finished pill goes behind "N done"
    const next = fold([...events, user('again')]);
    rerender(
      <ChatActivity
        chatId="c1"
        messages={next.messages}
        sub={{}}
        busy={false}
        endedTasks={['a1']}
      />
    );
    expect(screen.queryByText('done')).toBeNull();
    expect(screen.getByRole('button', { name: '1 done' })).toBeTruthy();
  });

  it('names the kinds and states in German', () => {
    const s = fold([
      user('go'),
      tool('b', 'Bash', { command: 'npm run dev', run_in_background: true }),
      result('b', 'Command running in background with ID: b1'),
      tool('ag', 'Agent', { subagent_type: 'general-purpose', description: 'Draft changelog' }),
      result('ag', asyncLaunch('a1')),
    ]);
    renderWithAgents(
      <ChatActivity chatId="c1" messages={s.messages} sub={{}} busy={false} />,
      { locale: 'de' }
    );
    expect(screen.getByText('Sub-Agent')).toBeTruthy();
    expect(screen.getByText('läuft')).toBeTruthy();
    expect(screen.getByText('arbeitet')).toBeTruthy();
  });

  it('shows only the sub-agents of the messages it is given', () => {
    const one = fold([
      user('one'),
      tool('ag1', 'Agent', { subagent_type: 'general-purpose', description: 'First job' }),
      result('ag1', asyncLaunch('a1')),
    ]);
    const two = fold([
      user('two'),
      tool('ag2', 'Agent', { subagent_type: 'general-purpose', description: 'Second job' }),
      result('ag2', asyncLaunch('a2')),
    ]);
    renderWithAgents(
      <>
        <ChatActivity chatId="c1" messages={one.messages} sub={{}} busy={false} />
        <ChatActivity chatId="c2" messages={two.messages} sub={{}} busy={false} />
      </>
    );
    expect(screen.getByText('First job')).toBeTruthy();
    expect(screen.getByText('Second job')).toBeTruthy();
    expect(screen.getAllByText('Subagent')).toHaveLength(2);
  });
});
