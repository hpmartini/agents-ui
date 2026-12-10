// Plan, shells and sub-agents in the pane's side panel (Orkumo "sidepanel-plan-shells"): by default
// beside the chat, per setting back in the conversation; a pane without room keeps them inline
import React from 'react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import type { ChatHandlers, ChatThreadList } from '../transport';
import type { AgentSession } from '../types';

vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  usePaneConnected: () => true,
  paneSuggestion: () => null,
  typeIntoPane: () => true,
}));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const PANE: AgentSession = {
  id: 'p1',
  sessionId: 's1',
  kind: 'background',
  cwd: '/repo',
  startedAt: 1,
  name: 'agent',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'idle',
};

const todos = (done: number) =>
  ['Collect the candidates', 'Tag the release'].map((content, i) => ({
    content,
    status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending',
  }));
const plan = (done: number, id: string) => ({
  type: 'assistant',
  ts: Date.now() - 60_000,
  message: {
    id: `msg_${id}`,
    content: [{ type: 'tool_use', id, name: 'TodoWrite', input: { todos: todos(done) } }],
  },
});
const WORK = [
  { type: 'user', ts: Date.now() - 50 * 60_000, message: { content: 'Release it' } },
  plan(1, 'tu_plan1'),
  {
    type: 'assistant',
    ts: Date.now() - 43 * 60_000,
    message: {
      id: 'msg_sh',
      content: [
        {
          type: 'tool_use',
          id: 'tu_sh',
          name: 'Bash',
          input: { command: 'npm run watch', description: 'Watch the build', run_in_background: true },
        },
        {
          type: 'tool_use',
          id: 'tu_sub',
          name: 'Agent',
          input: { description: 'Collect the merged PRs', subagent_type: 'general-purpose' },
        },
      ],
    },
  },
  {
    type: 'user',
    message: {
      content: [
        { type: 'tool_result', tool_use_id: 'tu_sh', content: 'Command running in background with ID: b1' },
        { type: 'tool_result', tool_use_id: 'tu_sub', content: 'Async agent launched successfully. agentId: a1' },
      ],
    },
  },
];

async function mount(
  opts: {
    width?: number;
    orchestrator?: boolean;
    planInChat?: boolean;
    backgroundInChat?: boolean;
  } = {}
) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(opts.width ?? 1200);
  const list: ChatThreadList = { orchestrator: 'o1', threads: [], tasks: [] };
  let emit: ChatHandlers['onEvent'] = () => {};
  renderWithAgents(
    <ChatPane
      pane={PANE}
      agent={PANE}
      sessionId="s1"
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
      planInChat={opts.planInChat}
      backgroundInChat={opts.backgroundInChat}
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={vi.fn()}
    />,
    {
      transport: testTransport({
        ...(opts.orchestrator && {
          threads: {
            fetchThreads: vi.fn(async () => list),
            createThread: vi.fn(),
            updateThread: vi.fn(),
          },
        }),
        chat: {
          openTranscriptView: vi.fn(async () => ({
            id: 'c1',
            harness: 'claude' as const,
            cwd: '/repo',
            name: 'agent',
            sessionId: 's1',
            model: null,
            running: true,
            startedAt: 1,
          })),
          subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
            emit = h.onEvent;
            for (const e of WORK) h.onEvent(e);
            return () => {};
          }),
          fetchChatHistory: vi.fn(),
        },
      }),
    }
  );
  await waitFor(() => {
    if (!document.querySelector('[data-plan], [data-chat-activity]')) throw new Error('not yet');
  });
  return { emit: (e: unknown) => act(() => emit(e)) };
}

const side = () => document.querySelector<HTMLElement>('[data-side-panel]');
const inline = () => document.querySelector<HTMLElement>('[data-chat-activity]');

describe('side panel: plan, shells and sub-agents', () => {
  it('by default the plan and the background work stand in the side panel, not in the chat', async () => {
    await mount({ orchestrator: true });
    await waitFor(() => expect(side()?.querySelector('[data-plan]')).toBeTruthy());
    const panel = side()!;
    expect(within(panel).getByRole('button', { name: /Plan\s*1\/2/ })).toBeInTheDocument();
    expect(within(panel).getByLabelText('done')).toBeInTheDocument();
    const work = panel.querySelector<HTMLElement>('[data-background]')!;
    expect(within(work).getByText('Watch the build')).toBeInTheDocument();
    expect(within(work).getByText(/running · 43m/)).toBeInTheDocument();
    expect(within(work).getByText('Collect the merged PRs')).toBeInTheDocument();
    // the thread list is still the panel's first part
    expect(panel.querySelector('[data-thread-head]')).toBeTruthy();
    expect(inline()?.querySelector('[data-plan]') ?? null).toBeNull();
    expect(inline()?.textContent ?? '').not.toContain('Watch the build');
  });

  it('a shell and a sub-agent look the same: one row each, kind, name and status', async () => {
    await mount({ orchestrator: true });
    const rows = await waitFor(() => {
      const r = side()?.querySelectorAll<HTMLElement>('[data-background] [data-pill]');
      if (!r?.length) throw new Error('no rows');
      return [...r];
    });
    expect(rows.map((r) => r.dataset.pill)).toEqual(['shell', 'subagent']);
    expect(new Set(rows.map((r) => r.className)).size).toBe(1);
  });

  it('the plan updates live: a new TodoWrite ticks the last item', async () => {
    const { emit } = await mount({ orchestrator: true });
    await waitFor(() => expect(side()?.querySelector('[data-plan]')).toBeTruthy());
    emit(plan(2, 'tu_plan2'));
    await waitFor(() =>
      expect(within(side()!).getByRole('button', { name: /Plan\s*2\/2/ })).toBeInTheDocument()
    );
  });

  it('the settings put the plan, and the shells and sub-agents, back into the conversation', async () => {
    await mount({ orchestrator: true, planInChat: true, backgroundInChat: true });
    await waitFor(() => expect(inline()?.querySelector('[data-plan]')).toBeTruthy());
    expect(within(inline()!).getByText('Watch the build')).toBeInTheDocument();
    expect(side()?.querySelector('[data-plan]') ?? null).toBeNull();
    expect(side()?.querySelector('[data-background]') ?? null).toBeNull();
  });

  it('each setting moves only its own part', async () => {
    await mount({ orchestrator: true, planInChat: true });
    await waitFor(() => expect(inline()?.querySelector('[data-plan]')).toBeTruthy());
    expect(side()?.querySelector('[data-background]')).toBeTruthy();
    expect(inline()!.textContent).not.toContain('Watch the build');
  });

  it('a worker without threads gets the side panel for its work alone', async () => {
    await mount({ orchestrator: false });
    await waitFor(() => expect(side()?.querySelector('[data-background]')).toBeTruthy());
    expect(side()!.querySelector('[data-thread-head]')).toBeNull();
    expect(within(side()!).getByText('Collect the merged PRs')).toBeInTheDocument();
  });

  it('a pane without room keeps everything in the conversation: nothing is lost', async () => {
    await mount({ orchestrator: true, width: 600 });
    await waitFor(() => expect(inline()?.querySelector('[data-plan]')).toBeTruthy());
    expect(within(inline()!).getByText('Watch the build')).toBeInTheDocument();
    expect(side()).toBeNull();
  });

  it('a row opens its card in the panel with the command and the start time', async () => {
    await mount({ orchestrator: true });
    const row = await waitFor(() => {
      const el = side()?.querySelector<HTMLElement>('[data-background] [data-pill="shell"]');
      if (!el) throw new Error('no row');
      return el;
    });
    fireEvent.click(row);
    const card = within(side()!).getByRole('region', { name: /Watch the build/ });
    expect(within(card).getByText('npm run watch')).toBeInTheDocument();
  });

  it('an opened card below the fold of the panel scrolls into view', async () => {
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    // jsdom has no layout: the stub records the call the panel makes
    Element.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      Element.prototype.scrollIntoView = original;
    });
    await mount({ orchestrator: true });
    const row = await waitFor(() => {
      const el = side()?.querySelector<HTMLElement>('[data-background] [data-pill="shell"]');
      if (!el) throw new Error('no row');
      return el;
    });
    fireEvent.click(row);
    const card = within(side()!).getByRole('region', { name: /Watch the build/ });
    expect(scroll.mock.contexts).toContain(card);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('the plan marks its current item, the one the list keeps in view', async () => {
    const { emit } = await mount({ orchestrator: true });
    const current = () => side()!.querySelector('[data-plan] li[data-current]');
    await waitFor(() => expect(current()).toHaveTextContent('Tag the release'));
    emit(plan(2, 'tu_plan2'));
    // all done: the last item stays in view
    await waitFor(() => expect(current()).toHaveTextContent('Tag the release'));
    expect(side()!.querySelectorAll('[data-plan] li[data-current]')).toHaveLength(1);
  });

  it('the background head counts its rows once nothing runs any more', async () => {
    const { emit } = await mount({ orchestrator: true });
    const head = () => side()!.querySelector('[data-background] button')!;
    await waitFor(() => expect(head()).toHaveTextContent('2 running'));
    emit({
      type: 'assistant',
      ts: Date.now(),
      message: {
        id: 'msg_stop',
        content: [
          { type: 'tool_use', id: 'tu_stop1', name: 'TaskStop', input: { task_id: 'b1' } },
          { type: 'tool_use', id: 'tu_stop2', name: 'TaskStop', input: { task_id: 'a1' } },
        ],
      },
    });
    emit({
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: 'tu_stop1', content: 'stopped' },
          { type: 'tool_result', tool_use_id: 'tu_stop2', content: 'stopped' },
        ],
      },
    });
    await waitFor(() => expect(head()).not.toHaveTextContent('running'));
    expect(head()).toHaveTextContent(/2$/);
  });
});
