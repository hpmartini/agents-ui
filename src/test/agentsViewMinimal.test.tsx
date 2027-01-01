import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { STORAGE_KEY as RAIL_KEY } from '../hooks/useRailPreferences';
import { STORAGE_KEY as WORKSPACE_KEY } from '../hooks/useAgentWorkspace';
import type { AgentSession, AgentsResponse } from '../types';
import type { AgentsTransport, TransportError } from '../transport';
import { renderWithAgents, testHost, testTransport } from './agents';
import { isMac } from '../utils/platform';

// A host with only the required transport groups and toasts (MAPLE): the view works and hides
// everything it has no capability for; plus the MAPLE props (stop guard, list errors, selection)

vi.mock('../components/AgentsView/AgentTerminal', async (orig) => ({
  ...(await orig<object>()),
  AgentTerminal: ({ session }: { session: AgentSession }) => (
    <div data-agent-pane={session.id}>{session.name}</div>
  ),
}));

const SESSION: AgentSession = {
  id: 's1',
  sessionId: null,
  kind: 'background',
  cwd: '/vault',
  startedAt: 1,
  name: 'vault-worker',
  state: 'working',
  pinned: false,
  order: null,
  links: [],
  displayState: 'working',
};

const listed = (sessions: AgentSession[]): AgentsResponse => ({
  sessions,
  daemon: null,
  userSettings: null,
  cli: { installed: true, path: '/usr/bin/claude' },
});

const minimal = (agents: Partial<AgentsTransport['agents']> = {}) => {
  const base = testTransport();
  return testTransport({
    agents: {
      ...base.agents,
      fetchAgents: vi.fn(async () => listed([SESSION])),
      ...agents,
    },
  });
};

const failure = (message: string, status: number): TransportError =>
  Object.assign(new Error(message), { status });

beforeEach(() => {
  localStorage.removeItem(RAIL_KEY);
  localStorage.removeItem(WORKSPACE_KEY);
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
});
afterEach(() => cleanup());

const rowMenu = async () => {
  fireEvent.contextMenu(await screen.findByText('vault-worker'));
  return screen.getByRole('menu');
};

describe('AgentsView with the required transport groups only', () => {
  it('renders rail, list and composer; hides what needs other groups or host fields', async () => {
    const { container } = renderWithAgents(<AgentsView className="maple" />, {
      transport: minimal(),
    });
    expect(await screen.findByText('vault-worker')).toBeInTheDocument();
    const root = container.querySelector('[data-agents-view]')!;
    expect(root).toHaveClass('agents-ui', 'maple');
    expect(screen.queryByRole('navigation', { name: 'Activity bar' })).toBeNull();
    expect(screen.queryByRole('button', { name: /open PRs?/ })).toBeNull();
    expect(screen.queryByTitle('Copy `claude agents --json --all`')).toBeNull();
    // the bar's "More actions" holds settings, shortcuts and refresh; no copy without `manage`
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const more = within(screen.getByRole('menu', { name: 'More actions' }))
      .getAllByRole('menuitem')
      .map((b) => b.textContent?.trim());
    expect(more).toEqual(expect.arrayContaining(['Shortcuts (?)', 'Refresh']));
    expect(more.some((x) => x?.includes('claude agents --json'))).toBe(false);
    fireEvent.keyDown(screen.getByRole('menu', { name: 'More actions' }), { key: 'Escape' });

    const items = within(await rowMenu())
      .getAllByRole('menuitem')
      .map((b) => b.textContent?.trim());
    expect(items).toContain('Stop');
    for (const hidden of [
      'Peek / reply',
      'Open in Code',
      'Open terminal here',
      'Show on Board',
      'Rename',
      'Delete',
      'Mark as orchestrator',
    ])
      expect(items).not.toContain(hidden);
    fireEvent.keyDown(document.body, { key: 'Escape' });

    // New task menu: only what the transport can start (no `pty.spawn`: no agent, no chat)
    fireEvent.click(screen.getByRole('button', { name: /More: new agent/ }));
    const menu = screen.getByRole('menu', { name: 'Create' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((b) => b.textContent)
    ).toEqual(['New task⌘N / Ctrl+N']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: /New task/ }));
    const composer = await screen.findByRole('dialog', { name: 'New task' });
    expect(within(composer).queryByRole('tab', { name: 'Issue' })).toBeNull();
    expect(within(composer).queryByRole('tab', { name: 'Chat' })).toBeNull();
    expect(within(composer).getByRole('tab', { name: 'Task' })).toBeInTheDocument();
  });

  it('keeps a failed start readable in the composer until the user goes on', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const transport = minimal();
      vi.mocked(transport.agents.dispatchAgent).mockRejectedValue(new Error('daemon unreachable'));
      renderWithAgents(<AgentsView />, { transport });
      await screen.findByText('vault-worker');
      fireEvent.click(screen.getByRole('button', { name: /^New task/ }));
      const composer = await screen.findByRole('dialog', { name: 'New task' });
      const box = within(composer).getByRole('textbox');
      fireEvent.change(box, { target: { value: 'Refactor the vault importer into modules' } });
      fireEvent.click(within(composer).getByRole('button', { name: /^Dispatch$/ }));
      await within(composer).findByText('daemon unreachable');
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(within(composer).getByText('daemon unreachable')).toBeInTheDocument();
      expect(box).toHaveValue('Refactor the vault importer into modules');
      fireEvent.change(box, { target: { value: 'Refactor the vault importer, again' } });
      expect(within(composer).queryByText('daemon unreachable')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('without pty.spawn: no attach, agent, chat or other harness; dispatch runs in the background', async () => {
    const transport = minimal();
    expect(transport.pty.spawn).toBeUndefined();
    renderWithAgents(<AgentsView />, { transport });
    await screen.findByText('vault-worker');
    fireEvent.click(screen.getByRole('button', { name: /^New task/ }));
    const composer = await screen.findByRole('dialog', { name: 'New task' });
    expect(within(composer).queryByRole('tab', { name: 'Agent' })).toBeNull();
    expect(within(composer).queryByRole('tab', { name: 'Chat' })).toBeNull();
    expect(within(composer).queryByRole('button', { name: 'Dispatch and attach' })).toBeNull();
    expect(within(composer).queryByRole('button', { name: /^Harness/ })).toBeNull();
    expect(within(composer).queryByRole('option', { name: /Codex|OpenCode|Oh My Pi/ })).toBeNull();
    fireEvent.change(within(composer).getByRole('textbox'), {
      target: { value: 'Refactor the vault importer into smaller modules' },
    });
    fireEvent.click(within(composer).getByRole('button', { name: /^Dispatch$/ }));
    await waitFor(() =>
      expect(transport.agents.dispatchAgent).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'Refactor the vault importer into smaller modules' })
      )
    );
  });

  it('canStop false: no Stop for that agent', async () => {
    renderWithAgents(<AgentsView canStop={(s) => s.id !== 's1'} />, { transport: minimal() });
    const items = within(await rowMenu())
      .getAllByRole('menuitem')
      .map((b) => b.textContent?.trim());
    expect(items).not.toContain('Stop');
  });

  it('confirmStop: Stop asks first, stops only on yes', async () => {
    const transport = minimal();
    renderWithAgents(<AgentsView confirmStop />, { transport });
    fireEvent.click(within(await rowMenu()).getByRole('menuitem', { name: 'Stop' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Stop agent?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(transport.agents.stopAgent).not.toHaveBeenCalled();

    fireEvent.click(within(await rowMenu()).getByRole('menuitem', { name: 'Stop' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Stop agent?' })).getByRole('button', {
        name: 'Stop',
      })
    );
    expect(transport.agents.stopAgent).toHaveBeenCalledWith('s1');
  });

  it('without confirmStop, Stop stops at once (Orkumo)', async () => {
    const transport = minimal();
    renderWithAgents(<AgentsView />, { transport });
    fireEvent.click(within(await rowMenu()).getByRole('menuitem', { name: 'Stop' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(transport.agents.stopAgent).toHaveBeenCalledWith('s1');
  });

  it.each([
    [403, 'No access to the agents.'],
    [503, 'The agent service is not available right now.'],
    [400, 'Could not load the agents.'],
  ])('a list that fails before any arrived (%i) shows why, with a retry', async (status, text) => {
    const fetchAgents = vi.fn(async (): Promise<AgentsResponse> => {
      throw failure('agents: nope', status);
    });
    renderWithAgents(<AgentsView />, { transport: minimal({ fetchAgents }) });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveTextContent('agents: nope');
    fetchAgents.mockResolvedValueOnce(listed([SESSION]));
    fireEvent.click(within(alert).getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('vault-worker')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a stream error before any list carries its status', async () => {
    const subscribeToAgents: AgentsTransport['agents']['subscribeToAgents'] = ({ onError }) => {
      onError?.('stream: forbidden', 401);
      return () => {};
    };
    const fetchAgents = vi.fn(() => new Promise<AgentsResponse>(() => {}));
    renderWithAgents(<AgentsView />, {
      transport: minimal({ fetchAgents, subscribeToAgents }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('No access to the agents.');
  });

  it('selectedId opens that agent once it is listed and the active pane is reported', async () => {
    const onSelectedIdChange = vi.fn();
    renderWithAgents(<AgentsView selectedId="s1" onSelectedIdChange={onSelectedIdChange} />, {
      transport: minimal(),
      host: testHost(),
    });
    await waitFor(() => expect(document.querySelector('[data-agent-pane="s1"]')).not.toBeNull());
    await waitFor(() => expect(onSelectedIdChange).toHaveBeenLastCalledWith('s1'));
  });

  it('without an activity bar: a header switch hides and shows the agent list, Cmd+B only inside the view', async () => {
    localStorage.removeItem('orkumo.railCollapsed');
    renderWithAgents(
      <>
        <input aria-label="host field" />
        <AgentsView />
      </>,
      { transport: minimal() }
    );
    const toggle = await screen.findByRole('button', { name: 'Agent list' });
    const list = () => document.querySelector('[data-agents-view] [data-collapsed]');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(list()).not.toBeNull();
    expect(localStorage.getItem('orkumo.railCollapsed')).toBe('true');
    // the host's own Cmd+B (MAPLE: its navigation) outside the view is left alone
    const cmdB = { code: 'KeyB', key: 'b', metaKey: isMac, ctrlKey: !isMac };
    fireEvent.keyDown(screen.getByLabelText('host field'), cmdB);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown(toggle, cmdB);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(list()).toBeNull();
  });

  it('with an activity bar (Orkumo): no header switch, Cmd+B anywhere', async () => {
    localStorage.removeItem('orkumo.railCollapsed');
    renderWithAgents(
      <>
        <input aria-label="host field" />
        <AgentsView />
      </>,
      { transport: minimal(), host: testHost({ renderActivityBar: () => null }) }
    );
    await screen.findByText('vault-worker');
    expect(screen.queryByRole('button', { name: 'Agent list' })).toBeNull();
    fireEvent.keyDown(screen.getByLabelText('host field'), {
      code: 'KeyB',
      key: 'b',
      metaKey: isMac,
      ctrlKey: !isMac,
    });
    expect(localStorage.getItem('orkumo.railCollapsed')).toBe('true');
  });

  it("leaves keys typed in a host dialog (settings' shortcut recorder) to that dialog", async () => {
    localStorage.removeItem('orkumo.railCollapsed');
    localStorage.removeItem(RAIL_KEY);
    localStorage.removeItem(WORKSPACE_KEY);
    renderWithAgents(
      <>
        <div role="dialog" aria-modal="true" aria-label="Admin Panel">
          <input aria-label="recorder" />
        </div>
        <AgentsView />
      </>,
      { transport: minimal(), host: testHost({ renderActivityBar: () => null }) }
    );
    await screen.findByText('vault-worker');
    const rail = localStorage.getItem(RAIL_KEY);
    const field = screen.getByLabelText('recorder');
    fireEvent.keyDown(field, { code: 'KeyB', key: 'b', metaKey: isMac, ctrlKey: !isMac });
    fireEvent.keyDown(field, { code: 'KeyS', key: 's', ctrlKey: true });
    fireEvent.keyDown(field, { code: 'KeyG', key: 'g', ctrlKey: true });
    fireEvent.keyDown(field, { code: 'Digit1', key: '1', altKey: true });
    expect(localStorage.getItem('orkumo.railCollapsed')).toBeNull();
    expect(localStorage.getItem(RAIL_KEY)).toBe(rail);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(localStorage.getItem(WORKSPACE_KEY) ?? '').not.toContain('vault-worker');
  });
});
