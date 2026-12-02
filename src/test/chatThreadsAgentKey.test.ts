import { describe, expect, it } from 'vitest';
import { groupAnswers } from '../utils/chatEvents';
import { agentKey, threadOf, threadTag, type ChatThread } from '../utils/chatThreads';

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
const worker = (id: string, body: string, ts?: number) => ({
  kind: 'user' as const,
  key: `u${n++}`,
  text: `[from agent ${id} "worker" via orkumo send]\n\n${body}`,
  ...(ts ? { ts } : {}),
});

describe('the id of an agent', () => {
  it('the harness prefix is not part of it', () => {
    expect(agentKey('omp-01ab')).toBe('01ab');
    expect(agentKey('01ab')).toBe('01ab');
  });

  it('a thread of a bound agent takes its message, in either form', () => {
    const t = thread('t1', 'Shop', 'Checkout', { agents: ['omp-01ab'] });
    expect(threadOf(worker('01ab', 'tests green', min(1)), [t])).toBe('t1');
    const other = thread('t2', 'Shop', 'Payment', { agents: ['01ab'] });
    expect(threadOf(worker('omp-01ab', 'tests green', min(1)), [other])).toBe('t2');
  });
});
