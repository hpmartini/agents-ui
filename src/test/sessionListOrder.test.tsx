import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import { AgentsProvider } from '../host';
import { useAgentSessions } from '../hooks/useAgentSessions';
import type { AgentsResponse } from '../types';
import type { AgentsHandlers } from '../transport';
import { testHost, testTransport } from './agents';
import { mockRow } from './agentsView';

// A-164: a tab opened with "Dispatch and attach" vanished again, because a slow answer without the
// new job replaced the list of the stream that had it already

function world() {
  let handlers!: AgentsHandlers;
  const answers: ((ids: string[]) => void)[] = [];
  const transport = testTransport({
    agents: {
      ...testTransport().agents,
      fetchAgents: vi.fn(
        () =>
          new Promise<AgentsResponse>((resolve) =>
            answers.push((ids) =>
              resolve({
                sessions: ids.map(mockRow),
                daemon: null,
                userSettings: null,
                cli: { installed: true, path: '/c' },
              })
            )
          )
      ),
      subscribeToAgents: vi.fn((h: AgentsHandlers) => {
        handlers = h;
        return () => {};
      }),
    },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AgentsProvider transport={transport} host={testHost()}>
      {children}
    </AgentsProvider>
  );
  const { result } = renderHook(() => useAgentSessions(), { wrapper });
  return {
    ids: () => result.current.sessions.map((s) => s.id),
    daemonKnown: () => result.current.cliInstalled,
    refresh: () => act(() => void result.current.refresh()),
    answer: (n: number, ids: string[]) => act(async () => answers[n](ids)),
    stream: (ids: string[]) => act(() => handlers.onSessions(ids.map(mockRow))),
  };
}

describe('order of the session lists', () => {
  it('an answer the stream overtook does not take a new row away, its other data counts', async () => {
    const w = world();
    w.stream(['old', 'new']);
    await w.answer(0, ['old']);
    expect(w.ids()).toEqual(['old', 'new']);
    expect(w.daemonKnown()).toBe(true);
  });

  it('a later answer counts, an older one that arrives after it does not', async () => {
    const w = world();
    w.stream(['old', 'new']);
    w.refresh();
    w.refresh();
    await w.answer(2, ['new']);
    expect(w.ids()).toEqual(['new']);
    await w.answer(1, ['old', 'new']);
    expect(w.ids()).toEqual(['new']);
  });
});
