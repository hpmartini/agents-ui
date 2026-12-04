import { describe, expect, it } from 'vitest';
import { threadTag, type ChatThread } from '../utils/chatThreads';

const T0 = Date.parse('2026-11-24T09:00:00Z');
const min = (n: number) => T0 + n * 60_000;

describe('the request that opened a thread', () => {
  it('a thread keeps its origin: the text, when, who sent it and the agent it names', () => {
    const t: ChatThread = {
      id: 't1',
      tag: threadTag({ project: 'Shop', task: 'Checkout' }),
      name: { project: 'Shop', task: 'Checkout' },
      createdAt: min(0),
      readAt: min(0),
      agents: [],
      closed: false,
      origin: { text: 'how far is the checkout?', at: min(1), from: 'user', agentId: null },
      autoName: true,
    };
    expect(t.origin).toEqual({
      text: 'how far is the checkout?',
      at: min(1),
      from: 'user',
      agentId: null,
    });
    expect(t.autoName).toBe(true);
  });
});
