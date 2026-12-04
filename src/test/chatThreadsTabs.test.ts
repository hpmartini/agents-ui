import { describe, expect, it } from 'vitest';
import { groupAnswers } from '../utils/chatEvents';
import { visibleThreadTabs, threadTag, type ChatThread } from '../utils/chatThreads';

const T0 = Date.parse('2026-11-24T09:00:00Z');
const min = (n: number) => T0 + n * 60_000;

const thread = (id: string, project: string, task: string, extra: Partial<ChatThread> = {}) =>
  ({
    id,
    tag: threadTag({ project, task }),
    name: { project, task },
    createdAt: min(0),
    readAt: min(0),
    agents: [],
    closed: false,
    ...extra,
  }) satisfies ChatThread;

const items = groupAnswers([
  { kind: 'user', key: 'u1', text: 'how far?', ts: min(1) },
]);

describe('the tabs of the thread list', () => {
  it('show every open thread', () => {
    const threads = [
      thread('t1', 'Shop', 'Checkout'),
      thread('t2', 'Weather app', 'Offline cache'),
      thread('t3', 'Docs', 'Guide', { closed: true }),
    ];
    expect(visibleThreadTabs(threads, new Map()).map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('hide a thread the host named and nobody wrote to', () => {
    const threads = [
      thread('t1', 'Shop', 'Checkout', { autoName: true }),
      thread('t2', 'Weather app', 'Offline cache', { autoName: true }),
    ];
    const byThread = new Map([['t2', items]]);
    expect(visibleThreadTabs(threads, byThread).map((t) => t.id)).toEqual(['t2']);
  });

  it('keep it when it has a request, an agent or a message', () => {
    const threads = [
      thread('t1', 'Shop', 'Checkout', {
        autoName: true,
        origin: { text: 'why is it slow?', at: min(1), from: 'user' },
      }),
      thread('t2', 'Weather app', 'Offline cache', {
        autoName: true,
        agents: ['omp-aaaa0000'],
      }),
      thread('t3', 'Docs', 'Guide', { autoName: true }),
    ];
    const byThread = new Map([['t3', items]]);
    expect(visibleThreadTabs(threads, byThread).map((t) => t.id)).toEqual(['t1', 't2', 't3']);
  });
});
