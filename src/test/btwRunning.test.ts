import { describe, expect, it } from 'vitest';
import type { BtwScreen } from '../utils/btwOverlay';
import { nextBtwRun, sentBtwRun } from '../utils/btwRunning';

const screen = (over: Partial<BtwScreen> = {}): BtwScreen => ({
  question: 'what is x?',
  answer: '',
  more: false,
  pending: false,
  count: 1,
  ...over,
});
const answering = screen({ pending: true });
const answered = screen({ answer: 'x is y' });

describe('nextBtwRun', () => {
  it('runs from sending until the answer is saved', () => {
    let run = nextBtwRun(sentBtwRun('what is x?', 1000), null, [], 1500);
    expect(run).toMatchObject({ question: 'what is x?', seen: false, late: false });
    run = nextBtwRun(run, answering, [], 2000);
    expect(run).toMatchObject({ since: 1000, seen: true, answeredAt: null });
    run = nextBtwRun(run, answered, [], 4000);
    expect(run).toMatchObject({ answeredAt: 4000 });
    expect(nextBtwRun(run, answered, [{ question: 'what is x?', at: 4500 }], 4600)).toBeNull();
  });

  it('keeps running while the history only knows the question', () => {
    const run = { ...sentBtwRun('what is x?', 0), seen: true, answeredAt: 4000 };
    const missing = { question: 'what is x?', at: 4500, missing: true as const };
    expect(nextBtwRun(run, answered, [missing], 4600)).toBe(run);
  });

  it('picks up a question typed in the terminal', () => {
    expect(nextBtwRun(null, answering, [], 1000)).toMatchObject({
      question: 'what is x?',
      since: 1000,
      seen: true,
    });
  });

  it('ignores an overlay that only shows a finished answer', () => {
    expect(nextBtwRun(null, answered, [], 1000)).toBeNull();
  });

  it('keeps the full question when the overlay cuts it off', () => {
    const run = sentBtwRun('what is x and why does it matter?', 1000);
    expect(
      nextBtwRun(run, screen({ pending: true, question: 'what is x and…' }), [], 1500)
    ).toMatchObject({ question: 'what is x and why does it matter?', since: 1000, seen: true });
  });

  it('ends when the overlay closes, or when nothing gets saved', () => {
    const seen = { ...sentBtwRun('what is x?', 0), seen: true };
    expect(nextBtwRun(seen, null, [], 900)).toBeNull();
    const done = { ...seen, answeredAt: 1000 };
    expect(nextBtwRun(done, answered, [], 5900)).toBe(done);
    expect(nextBtwRun(done, answered, [], 6000)).toBeNull();
  });

  it('tells when no overlay appears, and gives up later', () => {
    const run = sentBtwRun('what is x?', 0);
    expect(nextBtwRun(run, null, [], 14_900)).toBe(run);
    expect(nextBtwRun(run, null, [], 15_000)).toMatchObject({ late: true });
    expect(nextBtwRun(run, null, [], 60_000)).toBeNull();
  });
});
