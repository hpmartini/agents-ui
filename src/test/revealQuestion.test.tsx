// A click on a Needs-you row (or the N key) asks the open pane to reveal its question
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { summarizeSessions } from '../utils/agentSessions';
import { DEFAULT_AGENT_VIEW_SETTINGS, type AgentSession } from '../types';
import { renderWithAgents } from './agents';
import { nav, orkumoHost, orkumoTransport } from './agentsView';

const asker = {
  id: 's2',
  sessionId: null,
  kind: 'background',
  cwd: '/home/dev/beta-asker',
  startedAt: 1,
  name: 'beta-asker',
  state: 'working',
  pinned: false,
  order: null,
  links: [],
  displayState: 'needs-input',
} as AgentSession;
const SESSIONS = [asker];

vi.mock('../hooks/useAgentSessions', () => ({
  useAgentSessions: () => ({
    sessions: SESSIONS,
    daemon: null,
    userSettings: null,
    cliInstalled: true,
    capabilities: null,
    settings: { ...DEFAULT_AGENT_VIEW_SETTINGS, grouping: 'state', agentOpenView: 'chat' },
    updateSettings: () => {},
    loading: false,
    error: null,
    errorStatus: null,
    received: true,
    connected: true,
    counts: summarizeSessions(SESSIONS),
    lastCompleted: null,
    refresh: () => {},
  }),
}));

const seen = vi.hoisted(() => ({ seqs: [] as (number | undefined)[] }));
vi.mock('../components/AgentsView/Chat/ChatPane', () => ({
  ChatPane: ({ revealSeq }: { revealSeq?: number }) => {
    seen.seqs.push(revealSeq);
    return <div data-testid="chat-pane" data-reveal={revealSeq} />;
  },
}));

// the pane attaches to its terminal: a socket that never opens
const attach = vi.fn(
  () =>
    Object.assign(new EventTarget(), {
      close: vi.fn(),
      send: vi.fn(),
      readyState: 0,
    }) as unknown as WebSocket
);

const rowOf = () => document.querySelector<HTMLElement>('[data-session-id="s2"]')!;
const revealNow = () =>
  document.querySelector('[data-testid="chat-pane"]')?.getAttribute('data-reveal');

beforeEach(() => {
  localStorage.clear();
  seen.seqs = [];
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
  renderWithAgents(
    <AgentsView active apps={[]} onExit={() => {}} nav={nav} onOpenView={() => {}} />,
    { transport: orkumoTransport({ pty: { attach } }), host: orkumoHost() }
  );
});
afterEach(cleanup);

describe('the question of an open pane is revealed on an explicit click', () => {
  it('each click on the needs-you row and each N press bumps the pane reveal counter', () => {
    fireEvent.click(rowOf());
    expect(document.querySelector('[data-testid="chat-pane"]')).not.toBeNull();
    const first = Number(revealNow());
    fireEvent.click(rowOf());
    const second = Number(revealNow());
    expect(second).toBeGreaterThan(first);
    fireEvent.keyDown(document.body, { key: 'n', code: 'KeyN' });
    expect(Number(revealNow())).toBeGreaterThan(second);
  });
});
