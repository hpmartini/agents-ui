import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { createMockTransport } from '../transports/mock';
import type { AgentSession } from '../types';
import { renderWithAgents, testHost } from './agents';
import { mockRow } from './agentsView';

// Orkumo A-164, AC-5: an error in one part of the view stops this part only.
const broken = vi.hoisted(() => new Set<string>());
vi.mock('../components/AgentsView/AgentTerminal', async (orig) => ({
  ...(await orig<object>()),
  AgentTerminal: ({ session }: { session: AgentSession }) => {
    if (broken.has(session.id)) throw new Error(`crash in ${session.id}`);
    return <div data-agent-pane={session.id} />;
  },
}));
const Page = () => {
  if (broken.has('page')) throw new Error('crash in page');
  return <p>page content</p>;
};

const view = (active: boolean) => (
  <AgentsView active={active} apps={[]}>
    <Page />
  </AgentsView>
);
const open = (active = true) => {
  const mock = createMockTransport([mockRow('one'), mockRow('two')]);
  return { mock, ...renderWithAgents(view(active), { transport: mock, host: testHost() }) };
};
const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[role="option"][data-session-id="${id}"]`);
const pane = (id: string) => document.querySelector(`[data-agent-pane="${id}"]`);

beforeEach(() => {
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  broken.clear();
  vi.restoreAllMocks();
});

describe('a part that throws', () => {
  it('a pane: the other agents, their tabs and the list stay, and it opens again', async () => {
    const { mock } = open();
    await waitFor(() => expect(rowOf('one')).toBeTruthy());
    fireEvent.doubleClick(rowOf('two')!);
    fireEvent.doubleClick(rowOf('one')!);
    await waitFor(() => expect(pane('one') && pane('two')).toBeTruthy());
    const other = pane('two');
    broken.add('one');
    act(() => mock.update('one', { detail: 'next' }));
    expect(screen.getByRole('alert').textContent).toMatch(/terminal view of one.*crash in one/i);
    expect(pane('two')).toBe(other);
    expect(rowOf('two')).toBeTruthy();
    // the list goes on with the live data
    act(() => mock.setAgents([mockRow('one'), mockRow('two'), mockRow('three')]));
    expect(rowOf('three')).toBeTruthy();
    broken.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Open again' }));
    expect(pane('one')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the page of another route: the agents and their terminals stay', async () => {
    const { rerender } = open();
    await waitFor(() => expect(rowOf('one')).toBeTruthy());
    fireEvent.doubleClick(rowOf('one')!);
    await waitFor(() => expect(pane('one')).toBeTruthy());
    const terminal = pane('one');
    broken.add('page');
    rerender(view(false));
    expect(screen.getByRole('alert').textContent).toContain('crash in page');
    expect(pane('one')).toBe(terminal);
    broken.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Open again' }));
    expect(screen.getByText('page content')).toBeTruthy();
  });
});
