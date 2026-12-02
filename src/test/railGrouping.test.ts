import { describe, it, expect } from 'vitest';
import {
  groupSessions,
  nextNeedsYouSession,
  COMPLETED_VISIBLE_LIMIT,
  type NavItem,
} from '../utils/agentSessions';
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

describe('rail state grouping (#rd-rail)', () => {
  it('groups the agents into needs you, running and finished', () => {
    const sessions = [
      session({ id: 'asks', displayState: 'needs-input', state: 'blocked' }),
      session({ id: 'failed', displayState: 'failed', state: 'failed' }),
      session({ id: 'working', displayState: 'working', state: 'working' }),
      session({ id: 'waiting', displayState: 'waiting' }),
      session({ id: 'loop', displayState: 'loop' }),
      session({ id: 'done', displayState: 'completed' }),
      session({ id: 'idle', displayState: 'idle' }),
      session({ id: 'stopped', displayState: 'stopped' }),
      session({ id: 'interactive', displayState: 'interactive' }),
    ];
    const groups = groupSessions(sessions, 'state');
    expect(groups.map((g) => g.key)).toEqual(['needs-you', 'running', 'finished']);
    const ids = (key: string) => groups.find((g) => g.key === key)!.sessions.map((s) => s.id);
    expect(ids('needs-you')).toEqual(['asks', 'failed']);
    expect(ids('running')).toEqual(['working', 'waiting', 'loop']);
    expect(ids('finished')).toEqual(['done', 'idle', 'stopped', 'interactive']);
  });

  it('names the three groups', () => {
    expect(groupSessions([], 'state').map((g) => g.title)).toEqual([
      'Needs you',
      'Running',
      'Finished',
    ]);
  });

  it('puts the agent that waits longest first in Needs you', () => {
    const sessions = [
      session({ id: 'fresh', displayState: 'needs-input', state: 'blocked', updatedAt: 5000 }),
      session({ id: 'old', displayState: 'needs-input', state: 'blocked', updatedAt: 1000 }),
    ];
    const groups = groupSessions(sessions, 'state');
    expect(groups[0].sessions.map((s) => s.id)).toEqual(['old', 'fresh']);
  });

  it('folds the finished group', () => {
    const sessions = Array.from({ length: COMPLETED_VISIBLE_LIMIT + 3 }, (_, i) =>
      session({ id: `done-${i}`, displayState: 'completed', startedAt: i })
    );
    const finished = groupSessions(sessions, 'state').find((g) => g.key === 'finished')!;
    expect(finished.sessions).toHaveLength(COMPLETED_VISIBLE_LIMIT);
    expect(finished.hidden).toHaveLength(3);
  });

  it('keeps pinned agents in their own leading group', () => {
    const sessions = [
      session({ id: 'pinned', pinned: true, displayState: 'working' }),
      session({ id: 'working', displayState: 'working' }),
    ];
    const groups = groupSessions(sessions, 'state');
    expect(groups[0].key).toBe('pinned');
    expect(groups[0].sessions.map((s) => s.id)).toEqual(['pinned']);
    expect(groups.find((g) => g.key === 'running')!.sessions.map((s) => s.id)).toEqual([
      'working',
    ]);
  });

  it('finds the next agent that needs you and wraps around', () => {
    const sessions = [
      session({ id: 'a', displayState: 'needs-input', state: 'blocked' }),
      session({ id: 'b', displayState: 'working' }),
      session({ id: 'c', displayState: 'needs-input', state: 'blocked' }),
    ];
    const groups = groupSessions(sessions, 'state');
    const items: NavItem[] = groups.flatMap((g) => [
      { type: 'group', group: g },
      ...g.sessions.map((s) => ({ type: 'session' as const, session: s, group: g })),
    ]);
    expect(nextNeedsYouSession(items, 'a')?.id).toBe('c');
    expect(nextNeedsYouSession(items, 'c')?.id).toBe('a');
    expect(nextNeedsYouSession(items, 'b')?.id).toBe('a');
    expect(nextNeedsYouSession(items, null)?.id).toBe('a');
  });
});
