import { describe, it, expect } from 'vitest';
import type { AgentSession } from '../types';
import { collapseCopies } from './sessionCopies';

const job = (over: Partial<AgentSession>): AgentSession => ({
  id: 'x',
  sessionId: null,
  kind: 'background',
  cwd: '/Users/hape/MAGOS',
  startedAt: 0,
  name: 'x',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'idle',
  ...over,
});

describe('collapseCopies', () => {
  // Measured 2026-12-09 in the running app: a stopped leftover job held the transcript of the
  // running General-Director and folded it away as a copy
  const stopped = job({
    id: '065f8ec6',
    sessionId: '065f8ec6-3131-4568-9893-fbb6c9de24ab',
    sessionIds: ['065f8ec6-3131-4568-9893-fbb6c9de24ab'],
    name: 'hape-skills pr 57 pdf-lesen',
    state: 'stopped',
    pid: null,
    startedAt: Date.parse('2026-12-09T13:15:43.199Z'),
  });
  const running = job({
    id: '090adfa4',
    sessionId: '065f8ec6-3131-4568-9893-fbb6c9de24ab',
    sessionIds: ['065f8ec6-3131-4568-9893-fbb6c9de24ab', '090adfa4-fbfd-4981-8f24-e9de9708bfd8'],
    name: 'General-Director',
    state: 'working',
    pid: 76562,
    startedAt: Date.parse('2026-12-09T15:51:41.661Z'),
  });

  it('a running job keeps its row over an older stopped job on the same transcript', () => {
    const rows = collapseCopies([stopped, running]);
    expect(rows.map((r) => r.id)).toEqual(['090adfa4']);
    expect(rows[0].copies?.map((c) => c.id)).toEqual(['065f8ec6']);
  });

  it('between two running jobs the older one stays the source', () => {
    const older = { ...stopped, state: 'blocked' as const, pid: 4242 };
    const rows = collapseCopies([running, older]);
    expect(rows.map((r) => r.id)).toEqual(['065f8ec6']);
  });

  it('a background job stays the source before an interactive process on its transcript', () => {
    const terminal = job({ ...running, id: 'interactive-1', kind: 'interactive', startedAt: 0 });
    const rows = collapseCopies([terminal, running]);
    expect(rows.map((r) => r.id)).toEqual(['090adfa4']);
  });
});
