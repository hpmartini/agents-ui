import { describe, expect, it } from 'vitest';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import { routeThreads, threadTag, type ChatThread } from '../utils/chatThreads';

const T0 = Date.parse('2026-11-24T09:00:00Z');
const min = (n: number) => T0 + n * 60_000;

const shop: ChatThread = {
  id: 't1',
  tag: threadTag({ project: 'Shop', task: 'Checkout' }),
  name: { project: 'Shop', task: 'Checkout' },
  createdAt: min(0),
  readAt: min(0),
  agents: [],
  closed: false,
};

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
const steps = (ts?: number): ChatMessage => ({
  kind: 'assistant',
  key: `a${n++}`,
  streaming: false,
  blocks: [{ type: 'tool' as const, id: `x${n}`, name: 'Bash', input: {} }],
  ...(ts ? { ts } : {}),
});
const streaming = (ts?: number): ChatMessage => ({
  kind: 'assistant',
  key: `a${n++}`,
  streaming: true,
  blocks: [{ type: 'text' as const, text: '' }],
  ...(ts ? { ts } : {}),
});

const route = (messages: ChatMessage[]) => routeThreads(groupAnswers(messages), [shop]);

describe('an answer without visible text is no answer (no empty bubble)', () => {
  it('shows nowhere: neither in the main chat nor in its thread', () => {
    const r = route([
      user('[Thread: Shop · Checkout]\nhow far?', min(1)),
      answer('   \n  ', min(2)),
      answer('Form is done.', min(3)),
    ]);
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
    expect(r.main.filter((i) => i.kind === 'answer')).toHaveLength(0);
  });

  it('a turn of tool steps alone is kept (its pills and steps), without a thread', () => {
    const r = route([steps(min(1)), user('status?', min(2))]);
    expect(r.byThread.size).toBe(0);
    expect(r.main.filter((i) => i.kind === 'answer')).toHaveLength(1);
  });

  it('the turn of the item before it still holds: the answer after it goes to the thread', () => {
    const r = route([
      user('[Thread: Shop · Checkout]\nhow far?', min(1)),
      steps(min(2)),
      answer('Form is done.', min(3)),
    ]);
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
  });

  it('an answer that is still writing stays (it shows the working mark)', () => {
    const r = route([user('[Thread: Shop · Checkout]\nhow far?', min(1)), streaming(min(2))]);
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
  });
});
