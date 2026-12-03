// Orchestrators in the triage rail (#rd-rail): ordinary rows with a tag, sorted by their state;
// the other groupings keep pinning them in a group of their own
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
];

const hoisted = vi.hoisted(() => ({ grouping: 'state' as string }));
vi.mock('../hooks/useAgentSessions', () => ({
  useAgentSessions: () => ({
    sessions: SESSIONS,
    daemon: null,
    userSettings: null,
    cliInstalled: true,
    capabilities: null,
    settings: { ...DEFAULT_AGENT_VIEW_SETTINGS, grouping: hoisted.grouping, orchestrators: ['o'] },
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
  it('state grouping: no Orchestrators group; a waiting orchestrator sits in Needs you with a tag', () => {
    renderView('state');
    expect(screen.queryByLabelText('Orchestrators')).toBeNull();
    const rows = options();
    const needsYou = rows.findIndex((o) => /Needs you/.test(o.textContent ?? ''));
    const running = rows.findIndex((o) => /Running/.test(o.textContent ?? ''));
    expect(needsYou).toBeGreaterThanOrEqual(0);
    const chief = rows.findIndex((o) => /chief/.test(o.textContent ?? ''));
    expect(chief).toBeGreaterThan(needsYou);
    expect(chief).toBeLessThan(running);
    expect(within(rows[chief]).getByTestId('orchestrator-badge').textContent).toBe('Orchestrator');
    // the tag sits on the state line (second line), not beside the name
    const badge = within(rows[chief]).getByTestId('orchestrator-badge');
    expect(badge.parentElement?.textContent).toMatch(/^Waiting for you/);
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
