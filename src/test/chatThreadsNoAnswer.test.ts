import { describe, expect, it } from 'vitest';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import { noAnswerSince } from '../utils/chatThreads';

const T0 = Date.parse('2026-11-24T09:00:00Z');
const min = (n: number) => T0 + n * 60_000;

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

describe('the own message no answer follows', () => {
  it('is the time of the newest own message', () => {
    const items = groupAnswers([user('how far?', min(1)), answer('Form is done.', min(2))]);
    expect(noAnswerSince(items)).toBeNull();
  });

  it('is null when the answer came after it', () => {
    const items = groupAnswers([
      user('how far?', min(1)),
      answer('Form is done.', min(2)),
      user('and now?', min(3)),
    ]);
    expect(noAnswerSince(items)).toBe(min(3));
  });

  it('a message of another agent is no own message', () => {
    const items = groupAnswers([worker('omp-aaaa0000', 'tests green', min(1))]);
    expect(noAnswerSince(items)).toBeNull();
  });

  it('an own message that is not sent yet (no time) asks nothing', () => {
    const items = groupAnswers([user('how far?', min(1)), { ...user('and now?'), ts: undefined }]);
    expect(noAnswerSince(items)).toBe(min(1));
  });

  it('no own message asks nothing', () => {
    expect(noAnswerSince(groupAnswers([answer('Form is done.', min(1))]))).toBeNull();
    expect(noAnswerSince([])).toBeNull();
  });
});
