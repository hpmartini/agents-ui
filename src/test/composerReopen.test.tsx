import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { STORAGE_KEY as WORKSPACE_KEY } from '../hooks/useAgentWorkspace';
import { createMockTransport } from '../transports/mock';
import { createLocalSettings } from '../settings';
import { DEFAULT_AGENT_VIEW_SETTINGS, type AgentSession } from '../types';
import type { AgentsTransport } from '../transport';
import { renderWithAgents } from './agents';
import { nav, orkumoHost, orkumoTransport } from './agentsView';

// Orkumo#354: the tab of a just started job survives a list that does not know the job yet.
// Orkumo#355: a text left in the closed composer is selected on reopening, so typing replaces it.

vi.mock('../components/AgentsView/AgentTerminal', async (orig) => ({
  ...(await orig<object>()),
  AgentTerminal: ({ session }: { session: AgentSession }) => <div data-agent-pane={session.id} />,
}));

const row = (id: string): AgentSession => ({
  id,
  sessionId: null,
  kind: 'background',
  cwd: '/w',
  name: id,
  startedAt: 1,
  state: 'working',
  pinned: false,
  order: null,
  links: [],
  displayState: 'working',
});
const RESUMED = '8ad3a501-8a76-4085-b7b0-431272c71900';

function setup(homeAllowed?: boolean) {
  const mock = createMockTransport([row('old')], { latencyMs: 0 });
  const base = orkumoTransport();
  const dispatchAgent = vi.fn(async () => ({
    id: 'job-1',
    name: 'resumed',
    alreadyRunning: false,
    output: '',
  }));
  // /resume of a Claude session is the path of #354; the default harness is another one
  const settings = createLocalSettings(null);
  void settings.updateAgentViewSettings({
    dispatch: { ...DEFAULT_AGENT_VIEW_SETTINGS.dispatch, harness: 'claude' },
  });
  const transport: AgentsTransport = {
    ...base,
    settings,
    agents: { ...mock.agents, dispatchAgent },
    discovery: {
      ...base.discovery!,
      fetchAgentRepos: vi.fn(async () => ({
        cwd: '/w',
        repos: [],
        home: '/h',
        homeAllowed,
        chats: '/chats',
      })),
      fetchSubagents: vi.fn(async () => []),
      fetchAgentCommands: vi.fn(async () => []),
    },
  };
  renderWithAgents(
    <AgentsView
      active
      apps={[]}
      nav={nav}
      onOpenView={() => {}}
      prefill={null}
      onPrefillConsumed={() => {}}
    />,
    { transport, host: orkumoHost() }
  );
  return { mock, dispatchAgent };
}
const openChat = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^More: new agent/ }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /New chat|Chat/ }));
  return screen.findByRole('dialog', { name: 'New chat' });
};
const field = (dialog: HTMLElement) =>
  within(dialog).getByLabelText<HTMLTextAreaElement>('Task description');
/** The job has a tab, and its pane is on screen */
const tabs = () =>
  (localStorage.getItem(WORKSPACE_KEY) ?? '').includes('job-1') &&
  !!document.querySelector('[data-agent-pane="job-1"]');

beforeEach(() => {
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
});
afterEach(cleanup);

describe('composer', () => {
  it('#354: /resume keeps its tab while the list does not name the job yet, and drops it once the job is gone', async () => {
    const { mock, dispatchAgent } = setup();
    fireEvent.change(field(await openChat()), { target: { value: `/resume ${RESUMED}` } });
    fireEvent.click(screen.getByRole('button', { name: /Start chat/ }));
    await waitFor(() => expect(dispatchAgent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(tabs()).toBe(true));
    // an update that was under way when the job started
    act(() => mock.setAgents([row('old'), row('other')]));
    await act(async () => {});
    expect(tabs()).toBe(true);
    act(() => mock.setAgents([row('old'), row('job-1')]));
    await act(async () => {});
    expect(tabs()).toBe(true);
    act(() => mock.setAgents([row('old')]));
    await waitFor(() => expect(tabs()).toBe(false));
  });

  it.each([
    [undefined, '/h'],
    [false, '/w'],
  ])('New agent starts in home unless the host refuses that (%s)', async (homeAllowed, folder) => {
    setup(homeAllowed);
    await screen.findByText('old');
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^More: new agent/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /New agent/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New agent' });
    expect(within(dialog).getByTitle(/directory/i)).toHaveTextContent(folder);
  });

  it('#355: reopening selects the text left behind; nothing is sent or lost', async () => {
    const { dispatchAgent } = setup();
    const first = await openChat();
    fireEvent.change(field(first), { target: { value: '/resume abc' } });
    fireEvent.click(within(first).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'New chat' })).toBeNull();
    const again = field(await openChat());
    expect(again.value).toBe('/resume abc');
    await waitFor(() => expect([again.selectionStart, again.selectionEnd]).toEqual([0, 11]));
    expect(dispatchAgent).not.toHaveBeenCalled();
  });
});
