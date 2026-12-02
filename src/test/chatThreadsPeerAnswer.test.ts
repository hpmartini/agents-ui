import { describe, expect, it } from 'vitest';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import { routeThreads, threadTag, type ChatThread } from '../utils/chatThreads';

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

let n = 0;
const user = (text: string, ts?: number): ChatMessage => ({
  kind: 'user',
  key: `u${n++}`,
  text,
  ...(ts ? { ts } : {}),
});
const answer = (text: string, ts?: number): ChatMessage => ({
  kind: 'assistant',
  key: `a${n++}`,
  streaming: false,
  blocks: [{ type: 'text' as const, text }],
  ...(ts ? { ts } : {}),
});
const worker = (id: string, body: string, ts?: number) =>
  user(`[from agent ${id} "worker" via orkumo send]\n\n${body}`, ts);

describe('the answer of a thread-routed peer message', () => {
  it('goes to that thread; the message after it stays in the main chat', () => {
    // the thread knows its agent in one form, the message names it in the other
    const t = thread('t1', 'Shop', 'Checkout', {
      agents: ['omp-aaaa0000-0000-0000-0000-000000000001'],
    });
    const r = routeThreads(
      groupAnswers([
        worker('aaaa0000-0000-0000-0000-000000000001', 'tests green', min(1)),
        answer('Noted, merging next.', min(2)),
        user('anything else?', min(3)),
      ]),
      [t]
    );
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
    expect(r.main.filter((i) => i.kind === 'user')).toHaveLength(1);
  });

  it('the message of an unbound agent and its answer stay in the main chat', () => {
    const t = thread('t1', 'Shop', 'Checkout', { agents: ['omp-bbbb0000-0000-0000-0000-000000000002'] });
    const r = routeThreads(
      groupAnswers([
        worker('cccc0000-0000-0000-0000-000000000003', 'tests green', min(1)),
        answer('Noted, merging next.', min(2)),
      ]),
      [t]
    );
    expect(r.byThread.size).toBe(0);
    expect(r.main.filter((i) => i.kind === 'user')).toHaveLength(1);
  });
});
