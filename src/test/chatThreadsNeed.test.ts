import { describe, expect, it } from 'vitest';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import { threadNeed } from '../utils/chatThreads';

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

const base = { questionHere: false, workingHere: false, queued: 0, readAt: null as number | null };

describe('what a thread needs', () => {
  it('a question first', () => {
    const items = groupAnswers([user('how far?', min(1))]);
    expect(
      threadNeed({ ...base, questionHere: true, workingHere: true, queued: 2, items })
    ).toBe('question');
  });

  it('then the queued messages', () => {
    const items = groupAnswers([user('how far?', min(1))]);
    expect(threadNeed({ ...base, workingHere: true, queued: 2, items })).toBe('queued');
  });

  it('then the working turn, even for an own message no answer follows yet', () => {
    const items = groupAnswers([user('how far?', min(1))]);
    expect(threadNeed({ ...base, workingHere: true, items })).toBe('working');
  });

  it('then the own message no answer follows, when no turn runs', () => {
    const items = groupAnswers([user('how far?', min(1))]);
    expect(threadNeed({ ...base, items })).toBe('no-answer');
  });

  it('the working turn also while an earlier answer exists', () => {
    const items = groupAnswers([user('how far?', min(1)), answer('Form is done.', min(2))]);
    expect(threadNeed({ ...base, workingHere: true, items })).toBe('working');
  });

  it('then the unread answer', () => {
    const items = groupAnswers([user('how far?', min(1)), answer('Form is done.', min(2))]);
    expect(threadNeed({ ...base, readAt: min(1), items })).toBe('unread');
  });

  it('and nothing when all is read and answered', () => {
    const items = groupAnswers([user('how far?', min(1)), answer('Form is done.', min(2))]);
    expect(threadNeed({ ...base, readAt: min(2), items })).toBeNull();
  });
});
