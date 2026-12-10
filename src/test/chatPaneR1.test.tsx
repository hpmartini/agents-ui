// Review round 1: where a waiting question is reachable from, drafts across tab switches, the
// host view over the thread, the label of a new thread's composer
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import { threadTag, type ChatThread } from '../utils/chatThreads';
import type { ChatHandlers } from '../transport';
import type { AgentSession } from '../types';
import { renderWithAgents, testTransport } from './agents';

const pty = vi.hoisted(() => ({ screen: '' }));
vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  paneScreen: () => pty.screen,
  paneActiveTab: () => null,
  paneSuggestion: () => null,
  usePaneConnected: () => true,
  pressKeys: () => true,
  typeIntoPane: () => true,
}));

const dialogScreen = fs
  .readFileSync(
    path.join(__dirname, 'fixtures', 'agentDialogs', 'claude-question-single.txt'),
    'utf8'
  )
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
const answer = (id: string, text: string) => ({
  type: 'assistant',
  message: { id, content: [{ type: 'text', text }] },
});
const done = { type: 'result', subtype: 'success', duration_ms: 1 };
const inThread = [
  { type: 'devorbit_user', text: `${TAG}\nhow far?`, ts: 2 },
  answer('m1', 'The form is done.'),
  done,
];
const inMain = [
  { type: 'devorbit_user', text: 'status?', ts: 2 },
  answer('m1', 'Shall I deploy?'),
  done,
];
const prose = (text: string) => ({ text, source: 'prose' as const });

const props = (agent: AgentSession, extra: Partial<React.ComponentProps<typeof ChatPane>> = {}) => (
  <ChatPane
    pane={PANE}
    agent={agent}
    sessionId="uuid-1"
    active
    focused
    submitKey="mod+enter"
    showSteps={false}
    threadTabs
    onToggleSteps={vi.fn()}
    onFocus={vi.fn()}
    onClose={vi.fn()}
    onShowTerminal={vi.fn()}
    {...extra}
  />
);

function mount(
  opts: {
    screen?: string;
    agent?: Partial<AgentSession>;
    events?: unknown[];
    createThread?: () => Promise<ChatThread>;
    pane?: Partial<React.ComponentProps<typeof ChatPane>>;
  } = {}
) {
  pty.screen = opts.screen ?? '';
  let handlers: ChatHandlers | null = null;
  const createThread = vi.fn(opts.createThread ?? (async () => THREAD));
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
        handlers = h;
        for (const e of opts.events ?? inThread) h.onEvent(e);
        return () => {};
      }),
      fetchChatHistory: vi.fn(async () => ({ events: [], before: 0, more: false })),
    },
    threads: {
      fetchThreads: vi.fn(async () => ({ orchestrator: 'o1', threads: [THREAD], tasks: [] })),
      createThread,
      updateThread: vi.fn(async () => THREAD),
    },
  });
  const agent = { ...PANE, ...opts.agent };
  const view = renderWithAgents(props(agent, opts.pane), { transport });
  return {
    ...view,
    createThread,
    emit: (e: unknown) => act(() => handlers?.onEvent(e)),
    update: (
      patch: Partial<AgentSession>,
      pane: Partial<React.ComponentProps<typeof ChatPane>> = opts.pane ?? {}
    ) => view.rerender(props({ ...agent, ...patch }, pane)),
  };
}

const panelOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-panel="${id}"]`) as HTMLElement;
const tabOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-tab="${id}"]`) as HTMLElement;
const selected = () =>
  document
    .querySelector('[data-thread-tab][aria-selected="true"]')
    ?.getAttribute('data-thread-tab');
const composer = () => document.querySelector('textarea') as HTMLTextAreaElement;
const type = (value: string) => fireEvent.change(composer(), { target: { value } });

afterEach(() => localStorage.clear());

describe('a waiting question is reachable from every tab', () => {
  it('a prose question of a thread: the pane stays, other tabs hint where it waits', async () => {
    mount({ agent: { question: prose('Ship it?') } });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    expect(selected()).toBe('main');
    const hint = await waitFor(() => {
      const el = within(panelOf('main')).getByText(/Waiting for you in thread/);
      return el;
    });
    expect(hint).toBeTruthy();
    fireEvent.click(within(panelOf('main')).getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(selected()).toBe('t1'));
  });

  it('a prose question of the main chat: a pane left on a thread stays there and hints', async () => {
    const { update } = mount({ events: inMain });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    update({ question: prose('Shall I deploy?') });
    await waitFor(() =>
      expect(within(panelOf('t1')).getByText(/Waiting for you in the main chat/)).toBeTruthy()
    );
    expect(selected()).toBe('t1');
  });

  it('a prose question of the main chat: a thread tab hints and opens Main', async () => {
    mount({ events: inMain, agent: { question: prose('Shall I deploy?') } });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    const hint = within(panelOf('t1')).getByText(/Waiting for you in the main chat/);
    expect(hint).toBeTruthy();
    fireEvent.click(within(panelOf('t1')).getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(selected()).toBe('main'));
  });

  it('the tab of the owner carries the question mark also for a prose question', async () => {
    mount({ agent: { question: prose('Ship it?') } });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    expect(tabOf('t1').textContent).toMatch(/Waiting for you/);
  });
});

describe('the host view does not cover a question', () => {
  it('opening the tab of the question closes the host view through the host, once', async () => {
    const onClosePaneView = vi.fn();
    mount({
      screen: dialogScreen,
      pane: { paneView: <div data-testid="host-view">Status</div>, onClosePaneView },
    });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    await waitFor(() => expect(onClosePaneView).toHaveBeenCalledTimes(1));
  });

  it('a host that closes its view shows the question; its new element every render does not bring it back', async () => {
    const view = mount({
      screen: dialogScreen,
      pane: { paneView: <div data-testid="host-view">Status</div> },
    });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    // the host closed its view
    view.update({}, { paneView: null });
    await waitFor(() => expect(screen.queryByTestId('host-view')).toBeNull());
    // and keeps rendering without it
    view.update({}, { paneView: null });
    expect(screen.queryByTestId('host-view')).toBeNull();
  });
});

describe('drafts follow the tab they were typed in', () => {
  const withAnswers = [
    { type: 'devorbit_user', text: 'status?', ts: 2 },
    answer('m1', 'All good so far.'),
    done,
  ];

  it('Open thread on an answer keeps the draft of the tab it was typed in', async () => {
    mount({ events: withAnswers });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    type('my draft');
    fireEvent.click(await screen.findByRole('button', { name: /Open thread/ }));
    await waitFor(() => expect(selected()).toBe('t1'));
    expect(composer().value).toBe('');
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(composer().value).toBe('my draft'));
  });

  it('a send that finishes after a tab switch clears only the sent draft', async () => {
    let finish: (t: ChatThread) => void = () => {};
    const { createThread } = mount({
      events: withAnswers,
      createThread: () => new Promise<ChatThread>((resolve) => (finish = resolve)),
    });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    type('keep me');
    fireEvent.click(document.querySelector('[data-thread-new]') as HTMLElement);
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /without a task|Thread without/i })
    );
    await waitFor(() => expect(selected()).toBe('draft'));
    type('new topic');
    fireEvent.keyDown(composer(), { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(createThread).toHaveBeenCalled());
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(composer().value).toBe('keep me'));
    await act(async () => finish(THREAD));
    // the other tab's draft stays
    expect(composer().value).toBe('keep me');
    // and what was sent does not come back
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(composer().value).toBe(''));
  });
});

describe('the composer names where a message goes', () => {
  it('a new thread draft is not "Main"', async () => {
    mount({ events: inMain });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    fireEvent.click(document.querySelector('[data-thread-new]') as HTMLElement);
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /without a task|Thread without/i })
    );
    const target = document.querySelector('[data-composer-target]') as HTMLElement;
    expect(target.textContent).not.toMatch(/Main/);
    expect(target.textContent).toMatch(/New thread/);
  });
});
