import { describe, it, expect } from 'vitest';
import { statusLineText } from '../utils/agentSessions';
import { shellEn } from '../labels/shell';
import type { AgentSession } from '../types';

function session(partial: Partial<AgentSession>): AgentSession {
  return {
    id: Math.random().toString(36).slice(2, 10),
    sessionId: null,
    kind: 'background',
    cwd: '/home/dev/app',
    startedAt: 1000,
    name: 'session',
    state: 'done',
    pinned: false,
    order: null,
    links: [],
    displayState: 'completed',
    ...partial,
  };
}

describe('rail status line (#rd-rail)', () => {
  it('shows the question of an agent that waits for you', () => {
    const s = session({
      displayState: 'needs-input',
      state: 'blocked',
      question: { text: 'Which tier?', source: 'dialog' },
    });
    expect(statusLineText(s, shellEn)).toBe('Which tier?');
  });

  it('marks a question from the answer text', () => {
    const s = session({
      displayState: 'needs-input',
      state: 'blocked',
      question: { text: 'Switch now?', source: 'prose' },
    });
    expect(statusLineText(s, shellEn)).toBe('Switch now? · from the answer text');
  });

  it('falls back to the waiting reason and then to a generic text', () => {
    expect(
      statusLineText(
        session({ displayState: 'needs-input', state: 'blocked', waitingFor: 'a PR review' }),
        shellEn
      )
    ).toBe('a PR review');
    expect(statusLineText(session({ displayState: 'needs-input', state: 'blocked' }), shellEn)).toBe(
      'Waiting for your answer'
    );
  });

  it('shows why an agent failed, what it does and what it did', () => {
    expect(
      statusLineText(
        session({
          displayState: 'failed',
          state: 'failed',
          result: '401 from the staging webhook',
          detail: 'ignored',
        }),
        shellEn
      )
    ).toBe('401 from the staging webhook');
    expect(
      statusLineText(session({ displayState: 'failed', state: 'failed', detail: 'ignored' }), shellEn)
    ).toBe('ignored');
    expect(
      statusLineText(
        session({
          displayState: 'working',
          state: 'working',
          detail: 'Step 3 · running the pricing tests',
        }),
        shellEn
      )
    ).toBe('Step 3 · running the pricing tests');
    expect(
      statusLineText(
        session({ displayState: 'completed', state: 'done', result: '412 links checked' }),
        shellEn
      )
    ).toBe('412 links checked');
  });

  it('counts the background tasks an agent waits for', () => {
    expect(statusLineText(session({ displayState: 'waiting', inFlight: { tasks: 3 } }), shellEn)).toBe(
      '3 tasks'
    );
    expect(
      statusLineText(
        session({ displayState: 'waiting', detail: 'waiting for the build' }),
        shellEn
      )
    ).toBe('waiting for the build');
  });

  it('appends the threads without an answer', () => {
    expect(
      statusLineText(
        session({ displayState: 'waiting', inFlight: { tasks: 3 }, unansweredThreads: 1 }),
        shellEn
      )
    ).toBe('3 tasks · 1 thread without answer');
    expect(
      statusLineText(
        session({ displayState: 'waiting', inFlight: { tasks: 3 }, unansweredThreads: 2 }),
        shellEn
      )
    ).toBe('3 tasks · 2 threads without answer');
  });
});
