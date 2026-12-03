import { describe, expect, it } from 'vitest';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import {
  noAnswerSince,
  routeThreads,
  threadTag,
  unreadCount,
  type ChatThread,
} from '../utils/chatThreads';

const T0 = Date.parse('2026-11-24T09:00:00Z');
const min = (n: number) => T0 + n * 60_000;
const TAG = threadTag({ project: 'Shop', task: 'Checkout' });
const shop: ChatThread = {
  id: 't1',
  tag: TAG,
  name: { project: 'Shop', task: 'Checkout' },
  createdAt: min(0),
  readAt: min(0),
  agents: [],
  closed: false,
};
const tags = new Set([TAG]);

let n = 0;
const user = (text: string, ts: number): ChatMessage => ({ kind: 'user', key: `u${n++}`, text, ts });
const thinkingOnly = (ts: number): ChatMessage => ({
  kind: 'assistant',
  key: `a${n++}`,
  streaming: false,
  blocks: [{ type: 'thinking' as const, text: 'weighing the options' }],
  ts,
});
const tagAndTool = (ts: number): ChatMessage => ({
  kind: 'assistant',
  key: `a${n++}`,
  streaming: false,
  blocks: [
    { type: 'text' as const, text: `${TAG}\n` },
    { type: 'tool' as const, id: `x${n}`, name: 'Bash', input: {} },
  ],
  ts,
});

describe('a thinking-only turn keeps its thinking (m4)', () => {
  it('stays in its thread for the renderer to show with steps on', () => {
    const r = routeThreads(
      groupAnswers([user(`${TAG}\nhow far?`, min(1)), thinkingOnly(min(2))]),
      [shop],
      true
    );
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
  });
});

describe('a tag-only reply is no reply (m5)', () => {
  const items = groupAnswers([user(`${TAG}\nhow far?`, min(1)), tagAndTool(min(2))]);
  it('keeps the No answer state', () => {
    expect(noAnswerSince(items, tags)).toBe(min(1));
  });
  it('is not counted as unread', () => {
    expect(unreadCount(items, min(0), tags)).toBe(0);
  });
});
