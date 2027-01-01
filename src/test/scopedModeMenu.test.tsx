import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Workflow } from 'lucide-react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { STORAGE_KEY as RAIL_KEY } from '../hooks/useRailPreferences';
import { summarizeSessions } from '../utils/agentSessions';
import { DEFAULT_AGENT_VIEW_SETTINGS, type AgentContext } from '../types';
import type { AgentsTransport } from '../transport';
import { renderWithAgents } from './agents';
import { mockRow, nav, orkumoHost, orkumoTransport } from './agentsView';

const SESSIONS = ['by-workflow', 'by-pull'].map((id) => ({
  ...mockRow(id),
  cwd: '/home/dev/alpha',
}));

vi.mock('../hooks/useAgentSessions', () => ({
  useAgentSessions: () => ({
    sessions: SESSIONS,
    daemon: null,
    userSettings: null,
    cliInstalled: true,
    capabilities: null,
    settings: { ...DEFAULT_AGENT_VIEW_SETTINGS, grouping: 'directory' },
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
  localStorage.removeItem(RAIL_KEY);
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
});

describe('"Show <mode>" in the row menu', () => {
  it('is offered to agents of the workflow only, not to one linked by its pull request', async () => {
    const openMode = vi.fn();
    const context: AgentContext = {
      repo: {
        name: 'r',
        root: '/home/dev/alpha',
        slug: 'o/r',
        branch: 'x',
        dirty: false,
        ahead: 0,
        behind: 0,
        isWorktree: false,
        worktreeName: null,
        worktreePath: null,
      },
      model: null,
      issues: null,
      pulls: null,
      servers: [],
      subagents: { running: 0, total: 0, names: [] },
    };
    const contexts = { 'by-workflow': context, 'by-pull': context };
    renderWithAgents(
      <AgentsView
        active
        apps={[]}
        onExit={() => {}}
        nav={{
          ...nav,
          modes: [{ id: 'flow', label: 'Workflows', icon: Workflow, scoped: true }],
        }}
        onOpenView={() => {}}
      />,
      {
        transport: orkumoTransport({
          contexts: {
            fetchAgentContexts: vi.fn().mockResolvedValue(contexts),
          } as unknown as AgentsTransport['contexts'],
        }),
        host: orkumoHost({
          openMode,
          useIssues: () => ({
            byAgent: new Map([
              ['by-workflow', ['o/r#1']],
              ['by-pull', ['o/r#2']],
            ]),
            workflowIssues: new Map([['by-workflow', 'o/r#1']]),
            titles: new Map(),
            workflowName: null,
          }),
        }),
      }
    );
    const entry = (name: string) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      fireEvent.contextMenu(screen.getAllByText(name)[0]);
      return screen.getByRole('menuitem', { name: 'Show Workflows' });
    };
    await waitFor(() => expect(entry('by-workflow')).toBeEnabled());
    expect(entry('by-pull')).toBeDisabled();
    fireEvent.click(entry('by-workflow'));
    expect(openMode).toHaveBeenCalledWith('flow', 'o/r', 'by-workflow');
  });
});
