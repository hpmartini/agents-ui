// Concept 3.1.3: one click on a row of the Needs you group, or the N key, opens its pane
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { summarizeSessions } from '../utils/agentSessions';
import { DEFAULT_AGENT_VIEW_SETTINGS, type AgentSession } from '../types';
import { renderWithAgents } from './agents';
import { nav, orkumoHost, orkumoTransport } from './agentsView';

const row = (id: string, name: string, displayState: AgentSession['displayState']) =>
  ({
    id,
    sessionId: null,
    kind: 'background',
    cwd: `/home/dev/${name}`,
    startedAt: 1,
    name,
    state: 'working',
    pinned: false,
    order: null,
    links: [],
    displayState,
  }) as AgentSession;

const SESSIONS = [
  row('s1', 'alpha-worker', 'working'),
  row('s2', 'beta-asker', 'needs-input'),
  row('s3', 'gamma-done', 'completed'),
];

vi.mock('../hooks/useAgentSessions', () => ({
  useAgentSessions: () => ({
    sessions: SESSIONS,
    daemon: null,
    userSettings: null,
    cliInstalled: true,
    capabilities: null,
    settings: { ...DEFAULT_AGENT_VIEW_SETTINGS, grouping: 'state' },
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

const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-session-id="${id}"]`)!;
// the terminal icon of a row that has an open pane
const isOpen = (id: string) => !!rowOf(id).querySelector('.sr-only');

// the pane of an open agent attaches to its terminal: a socket that never opens
const attach = vi.fn(
  () =>
    Object.assign(new EventTarget(), {
      close: vi.fn(),
      send: vi.fn(),
      readyState: 0,
    }) as unknown as WebSocket
);

beforeEach(() => {
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
  renderWithAgents(
    <AgentsView active apps={[]} onExit={() => {}} nav={nav} onOpenView={() => {}} />,
    { transport: orkumoTransport({ pty: { attach } }), host: orkumoHost() }
  );
});
afterEach(() => {
  cleanup();
});

describe('an agent that needs you opens with one click', () => {
  it('a single click on its row opens the pane, other rows only select', () => {
    expect(isOpen('s2')).toBe(false);
    fireEvent.click(rowOf('s2'));
    expect(isOpen('s2')).toBe(true);
    expect(rowOf('s2').getAttribute('aria-current')).toBe('true');
    fireEvent.click(rowOf('s1'));
    expect(isOpen('s1')).toBe(false);
    expect(rowOf('s1').getAttribute('aria-selected')).toBe('true');
  });

  it('the N key opens the next agent that needs you, not only selects it', () => {
    expect(isOpen('s2')).toBe(false);
    fireEvent.keyDown(document.body, { key: 'n', code: 'KeyN' });
    expect(isOpen('s2')).toBe(true);
  });

  it('the N key opens a collapsed Needs you group to show the row it selected', () => {
    const header = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (el) => !el.dataset.sessionId && /Needs you/.test(el.textContent ?? '')
    )!;
    fireEvent.click(header);
    expect(document.querySelector('[data-session-id="s2"]')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'n', code: 'KeyN' });
    expect(document.querySelector('[data-session-id="s2"]')).not.toBeNull();
    expect(isOpen('s2')).toBe(true);
  });
});
