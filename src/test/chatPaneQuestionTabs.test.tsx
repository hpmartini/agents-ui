// RED REPRO of Hape's addendum: a question of a thread must wait in the tab of that thread.
// The tab strip and the panes of a thread come with the thread tabs (RdTabs1); the card that
// waits for the user belongs to the thread whose turn runs (RdTabs2).
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import { parseAgentDialog, dialogKeys } from '../utils/agentDialog';
import { threadTag, type ChatThread } from '../utils/chatThreads';
import type { ChatHandlers } from '../transport';
import type { AgentSession } from '../types';
import { renderWithAgents, testTransport } from './agents';

const pty = vi.hoisted(() => ({ screen: '', pressed: [] as string[] }));
vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  paneScreen: () => pty.screen,
  paneActiveTab: () => null,
  paneSuggestion: () => null,
  usePaneConnected: () => true,
  pressKeys: (id: string, keys: string) => {
    pty.pressed.push(keys);
    return true;
  },
  typeIntoPane: () => true,
}));

const fixture = (name: string) =>
  fs
    .readFileSync(path.join(__dirname, 'fixtures', 'agentDialogs', `${name}.txt`), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .slice(-40)
    .join('\n');

const PANE: AgentSession = {
  id: 'p1',
  sessionId: 'uuid-1',
  kind: 'interactive',
  cwd: '/work/demo',
  startedAt: 1,
  name: 'orchestrator',
  state: null,
  pinned: false,
  order: null,
  links: [],
  harness: 'claude',
  displayState: 'waiting',
};

const TAG = threadTag({ project: 'Shop', task: 'Checkout' });
const THREAD: ChatThread = {
  id: 't1',
  name: { project: 'Shop', task: 'Checkout' },
  tag: TAG,
  createdAt: 1,
  readAt: 1,
  agents: [],
  closed: false,
  binding: null,
};

/** The pane's screen shows a dialog the parser takes */
function renderPane(
  opts: {
    screen?: string;
    agent?: Partial<AgentSession>;
    events?: unknown[];
    threads?: ChatThread[];
  } = {}
) {
  const agent = { ...PANE, ...opts.agent };
  pty.screen = opts.screen ?? fixture('claude-question-single');
  pty.pressed = [];
  const transport = testTransport({
    chat: {
      openTranscriptView: vi.fn(async () => ({
        id: 'c1',
        harness: 'claude' as const,
        cwd: '/work/demo',
        name: 'orchestrator',
        sessionId: 'uuid-1',
        model: null,
        running: true,
        startedAt: 1,
      })),
      subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
        // the last routed turn runs in the thread: the prompt carries its tag line
        const events = opts.events ?? [
          { type: 'devorbit_user', text: `${TAG}\nhow far is the checkout?`, ts: 2 },
          {
            type: 'assistant',
            message: { id: 'msg_1', content: [{ type: 'text', text: 'The form is done.' }] },
          },
        ];
        for (const e of events) h.onEvent(e);
        return () => {};
      }),
      fetchChatHistory: vi.fn(async () => ({ events: [], before: 0, more: false })),
    },
    threads: {
      fetchThreads: vi.fn(async () => ({
        orchestrator: 'o1',
        threads: opts.threads ?? [THREAD],
        tasks: [],
      })),
      createThread: vi.fn(async () => THREAD),
      updateThread: vi.fn(async () => THREAD),
    },
  });
  const element = (revealSeq?: number) => (
    <ChatPane
      pane={{ ...PANE, harness: agent.harness }}
      agent={agent}
      sessionId="uuid-1"
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={vi.fn()}
      revealSeq={revealSeq}
    />
  );
  const result = renderWithAgents(element(), { transport });
  // the host asks again for the question: an explicit click on the agent's row or the N key
  return { ...result, reveal: (seq: number) => result.rerender(element(seq)) };
}

const panelOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-panel="${id}"]`) as HTMLElement;

const tabOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-tab="${id}"]`) as HTMLElement;

afterEach(() => localStorage.clear());

describe('the question of a thread waits in the tab of that thread', () => {
  it('the card sits in the tab of the thread whose turn runs, and Main only hints', async () => {
    renderPane();
    // the tab of the thread exists
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    // the question waits in the thread's tab
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(panelOf('t1')).toBeTruthy());
    expect(within(panelOf('t1')).getByText('Wohin deployen?')).toBeTruthy();
    // and it can be answered there
    fireEvent.click(within(panelOf('t1')).getByText('Staging'));
    await waitFor(() => expect(pty.pressed.length).toBeGreaterThan(0));
    // Main shows the hint, not the card
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(panelOf('main')).toBeTruthy());
    expect(within(panelOf('main')).getByText(/Waiting for you in thread/)).toBeTruthy();
    expect(within(panelOf('main')).queryByText('Wohin deployen?')).toBeNull();
  });
});

describe('the omp v19 ask form is a prompt', () => {
  it('shows all questions of the form in the tab of the thread and sends the keys of dialogKeys', async () => {
    const screenText = fixture('omp-ask-v19');
    renderPane({ screen: screenText, agent: { harness: 'omp' } });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(panelOf('t1')).toBeTruthy());
    const panel = within(panelOf('t1'));
    await waitFor(() => expect(panel.getAllByText('Welche Farbe?').length).toBeGreaterThan(0));
    for (const q of ['Wohin?', 'Welche Tools?', 'Wie lange?', 'Notiz?'])
      expect(panel.getAllByText(q).length).toBeGreaterThan(0);
    const dialog = parseAgentDialog(screenText, null);
    expect(dialog).not.toBeNull();
    const row = dialog!.options.findIndex((o) => o.label === 'Blau');
    fireEvent.click(panel.getByText('Blau'));
    const expected = dialogKeys(dialog!, { type: 'pick', row });
    await waitFor(() => expect(pty.pressed.length).toBeGreaterThanOrEqual(expected.length));
    expect(pty.pressed).toEqual(expected);
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(panelOf('main')).toBeTruthy());
    expect(within(panelOf('main')).getByText(/Waiting for you in thread/)).toBeTruthy();
    expect(within(panelOf('main')).queryByText('Welche Farbe?')).toBeNull();
  });
});

describe('the state of a tab comes from its turn', () => {
  it('the tab holding the question says Waiting for you, the other does not', async () => {
    renderPane();
    await waitFor(() => expect(within(tabOf('t1')).getByText('Waiting for you')).toBeTruthy());
    expect(within(tabOf('main')).queryByText('Waiting for you')).toBeNull();
  });

  it('the tab whose turn runs says Working, also while its answer streams', async () => {
    renderPane({ screen: '', agent: { displayState: 'working' } });
    await waitFor(() => expect(within(tabOf('t1')).getByText('Working')).toBeTruthy());
  });
});

describe('the tab of a waiting question opens once', () => {
  const selected = (id: string) => tabOf(id)?.getAttribute('aria-selected') === 'true';

  it('opens the tab of the thread, and a later choice of tab stays', async () => {
    renderPane();
    await waitFor(() => expect(selected('t1')).toBe(true));
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(selected('main')).toBe(true));
    // the same question polled again does not pull the user back
    await act(() => new Promise((r) => setTimeout(r, 1200)));
    expect(selected('main')).toBe(true);
  });

  it('an explicit reveal returns to the tab of the question, also after a manual pick', async () => {
    const { reveal } = renderPane();
    await waitFor(() => expect(selected('t1')).toBe(true));
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(selected('main')).toBe(true));
    reveal(1);
    await waitFor(() => expect(selected('t1')).toBe(true));
    fireEvent.click(tabOf('main'));
    reveal(2);
    await waitFor(() => expect(selected('t1')).toBe(true));
  });

  it('a prose question of Main is revealed in Main from a thread tab', async () => {
    const { reveal } = renderPane({
      events: [{ type: 'devorbit_user', text: 'a plain question', ts: 2 }],
    });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected('t1')).toBe(true));
    reveal(1);
    await waitFor(() => expect(selected('main')).toBe(true));
  });

  it('stays on Main when the question belongs to the turn of Main', async () => {
    renderPane({ events: [{ type: 'devorbit_user', text: 'a plain question', ts: 2 }] });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(selected('main')).toBe(true);
  });
});

describe('a question from the answer text waits above the composer of its thread', () => {
  const ask = { text: 'Soll ich den Checkout mergen?', source: 'prose' as const };
  const bannerIn = (id: string) =>
    within(panelOf(id)).queryByText(ask.text) ?? screen.queryByText(ask.text);

  it('shows in the tab of the last answer, labelled, and a click focuses the composer', async () => {
    renderPane({ screen: '', agent: { question: ask } });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    const text = await screen.findByText(ask.text);
    expect(screen.getByText('from the answer text')).toBeTruthy();
    fireEvent.click(text);
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(screen.queryByText(ask.text)).toBeNull());
    expect(bannerIn('main')).toBeNull();
  });

  it('a question of a job has no source note', async () => {
    renderPane({
      screen: '',
      agent: { question: { text: 'Welche Branch?', source: 'job' } },
    });
    await screen.findByText('Welche Branch?');
    expect(screen.queryByText('from the answer text')).toBeNull();
  });
});

describe('no answer, and messages the agent holds', () => {
  const sentAt = Date.now() - 4 * 60_000;
  const asked = [{ type: 'devorbit_user', text: `${TAG}\nare you there?`, ts: sentAt }];

  it('says "No answer yet" under the own message, and the tab counts the same minutes', async () => {
    renderPane({ screen: '', events: asked });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    expect(within(tabOf('t1')).getByText('No answer · 4m')).toBeTruthy();
    fireEvent.click(tabOf('t1'));
    expect(await within(panelOf('t1')).findByText('No answer yet · sent 4m ago')).toBeTruthy();
  });

  it('no note once an answer follows', async () => {
    renderPane({ screen: '' });
    fireEvent.click(await waitFor(() => tabOf('t1') ?? Promise.reject()));
    await waitFor(() => expect(panelOf('t1')).toBeTruthy());
    expect(within(panelOf('t1')).queryByText(/No answer yet/)).toBeNull();
  });

  it('held messages queue at the end of their thread and the tab says Queued', async () => {
    renderPane({
      screen: '',
      events: asked,
      agent: {
        held: [
          {
            id: 'h1',
            text: `${TAG}\nplease hurry`,
            source: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'h2',
            text: 'for the main chat',
            source: 'user',
            createdAt: '2026-01-01T00:00:01Z',
          },
        ],
      },
    });
    await waitFor(() => expect(within(tabOf('t1')).getByText('Queued')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    const bubble = await within(panelOf('t1')).findByText('please hurry');
    expect(bubble.closest('[data-queued]')).toBeTruthy();
    expect(within(panelOf('t1')).queryByText('for the main chat')).toBeNull();
    fireEvent.click(tabOf('main'));
    expect(
      within(panelOf('main')).getByText('for the main chat').closest('[data-queued]')
    ).toBeTruthy();
  });
});

describe('the pills belong to the tab of their turn', () => {
  it('a subagent started in a thread turn shows in that thread only', async () => {
    renderPane({
      screen: '',
      agent: { displayState: 'working' },
      events: [
        { type: 'devorbit_user', text: `${TAG}\nlook around`, ts: 2 },
        {
          type: 'assistant',
          message: {
            id: 'a1',
            content: [
              {
                type: 'tool_use',
                id: 'ag1',
                name: 'Agent',
                input: { subagent_type: 'Explore', description: 'Find the form' },
              },
            ],
          },
        },
      ],
    });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('main'));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByText('Find the form')).toBeNull();
    fireEvent.click(tabOf('t1'));
    expect(await screen.findByText('Find the form')).toBeTruthy();
  });
});

describe('the pane header', () => {
  const stateOf = () => document.querySelector<HTMLElement>('[data-pane-state]');

  it('names the state in the shared words, with the project as a tag', async () => {
    renderPane({ screen: '', agent: { displayState: 'working' } });
    await waitFor(() => expect(stateOf()?.textContent).toBe('Working'));
    expect(document.querySelector('[data-project-tag]')?.textContent).toBe('demo');
    expect(screen.queryByText('working…')).toBeNull();
  });

  it('says Waiting for you while a question waits, and Waiting on tasks without one', async () => {
    renderPane({ screen: '' });
    await waitFor(() => expect(stateOf()?.textContent).toBe('Waiting on tasks'));
    renderPane();
    await waitFor(() =>
      expect(
        [...document.querySelectorAll('[data-pane-state]')].some(
          (n) => n.textContent === 'Waiting for you'
        )
      ).toBe(true)
    );
  });

  it('keeps path and model reachable in the pane menu', async () => {
    renderPane({ screen: '', agent: { displayState: 'idle' } });
    await waitFor(() => expect(stateOf()).toBeTruthy());
    expect(screen.queryByText('/work/demo')).toBeNull();
    fireEvent.click(screen.getAllByLabelText('Pane actions')[0]);
    expect(await screen.findByText('/work/demo')).toBeTruthy();
  });
});
