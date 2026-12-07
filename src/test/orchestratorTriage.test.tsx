// Orchestrators in the rail: one pinned Orchestrators group in every grouping, the state
// grouping included (its triage tag stays on the row). A marked external terminal session (no
// Orkumo pane, Orkumo #370) shows there without the "Interactive sessions" switch; unmarked
// ones stay hidden.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { cleanup, screen, within } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { STORAGE_KEY } from '../hooks/useRailPreferences';
import { summarizeSessions } from '../utils/agentSessions';
import { DEFAULT_AGENT_VIEW_SETTINGS, type AgentSession } from '../types';
import { renderWithAgents } from './agents';
import { nav, orkumoHost, orkumoTransport } from './agentsView';

const base = {
  sessionId: null,
  kind: 'background' as const,
  cwd: '/home/dev/alpha',
  pinned: false,
  order: null,
  links: [],
};
const SESSIONS: AgentSession[] = [
  { ...base, id: 'w', startedAt: 1, name: 'worker', state: 'working', displayState: 'working' },
  {
    ...base,
    id: 'o',
    startedAt: 2,
    name: 'chief',
    state: 'blocked',
    displayState: 'needs-input',
  },
  {
    ...base,
    id: 'omp-ext',
    sessionId: 'ext-uuid',
    kind: 'interactive',
    startedAt: 3,
    name: 'outside chief',
    state: null,
    displayState: 'idle',
  },
  {
    ...base,
    id: 'omp-old',
    sessionId: 'old-uuid',
    kind: 'interactive',
    startedAt: 5,
    name: 'ended chief',
    state: 'done',
    displayState: 'completed',
  },
  {
    ...base,
    id: 'omp-plain',
    sessionId: 'plain-uuid',
    kind: 'interactive',
    startedAt: 4,
    name: 'outside plain',
    state: null,
    displayState: 'idle',
  },
];

const hoisted = vi.hoisted(() => ({ grouping: 'state' as string }));
vi.mock('../hooks/useAgentSessions', () => ({
  useAgentSessions: () => ({
    sessions: SESSIONS,
    daemon: null,
    userSettings: null,
    cliInstalled: true,
    capabilities: null,
    settings: {
      ...DEFAULT_AGENT_VIEW_SETTINGS,
      grouping: hoisted.grouping,
      orchestrators: ['o', 'ext-uuid'],
    },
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

beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY);
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
});
afterEach(cleanup);

const renderView = (grouping: string) => {
  hoisted.grouping = grouping;
  renderWithAgents(
    <AgentsView
      active
      apps={[{ id: 'alpha', name: 'alpha', path: '/home/dev/alpha' }]}
      onExit={() => {}}
      nav={nav}
      onOpenView={() => {}}
    />,
    { transport: orkumoTransport(), host: orkumoHost() }
  );
};
const options = () => screen.getAllByRole('option', { hidden: true });

describe('orchestrators in the rail', () => {
  it('state grouping: a pinned Orchestrators group holds every marked session, each once', () => {
    renderView('state');
    const rows = options();
    const group = rows.findIndex((o) => /^Orchestrators/.test(o.textContent ?? ''));
    const needsYou = rows.findIndex((o) => /Needs you/.test(o.textContent ?? ''));
    expect(group).toBe(0);
    const isChief = (o: HTMLElement) => /^chief/.test(o.textContent ?? '');
    const chief = rows.findIndex(isChief);
    expect(chief).toBeGreaterThan(group);
    // the waiting orchestrator is not repeated under Needs you
    expect(rows.filter(isChief)).toHaveLength(1);
    if (needsYou >= 0) expect(chief).toBeLessThan(needsYou);
    expect(within(rows[chief]).getByTestId('orchestrator-badge').textContent).toBe('Orchestrator');
  });

  it('a marked external terminal session shows without the switch, an unmarked or ended one does not', () => {
    renderView('state');
    const text = options().map((o) => o.textContent ?? '');
    expect(text.some((t) => /outside chief/.test(t))).toBe(true);
    expect(text.some((t) => /outside plain/.test(t))).toBe(false);
    // an earlier, ended run of a marked external session stays behind the switch
    expect(text.some((t) => /ended chief/.test(t))).toBe(false);
  });

  it('project grouping keeps the Orchestrators group', () => {
    renderView('project');
    expect(
      options().some(
        (o) =>
          o.getAttribute('aria-label') === 'Orchestrators' ||
          /^Orchestrators/.test(o.textContent ?? '')
      )
    ).toBe(true);
  });
});
