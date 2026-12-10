// AC-4 (thread panel contract): a question elsewhere never moves the user. The pane stays on its
// tab, the composer keeps draft, caret and focus; only a hint says where the question waits.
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

const tabOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-tab="${id}"]`) as HTMLElement;
const selected = () =>
  document
    .querySelector('[data-thread-tab][aria-selected="true"]')
    ?.getAttribute('data-thread-tab');
const composer = () => document.querySelector('textarea') as HTMLTextAreaElement;

afterEach(() => localStorage.clear());

describe('no automatic switch to the tab of a question', () => {
  it('typing in Main: a question of a thread leaves tab, draft, caret and focus alone', async () => {
    const { update } = mount();
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('main'));
    const field = composer();
    field.focus();
    fireEvent.change(field, { target: { value: 'half a sentence' } });
    field.setSelectionRange(4, 4);
    update({ question: prose('Ship it?') });
    await waitFor(() => expect(screen.getByText(/Waiting for you in thread/)).toBeTruthy());
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(selected()).toBe('main');
    expect(composer().value).toBe('half a sentence');
    expect(composer().selectionStart).toBe(4);
    expect(document.activeElement).toBe(composer());
  });

  it('a pane opened while a thread asks stays on Main and hints', async () => {
    mount({ agent: { question: prose('Ship it?') } });
    await waitFor(() => expect(screen.getByText(/Waiting for you in thread/)).toBeTruthy());
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(selected()).toBe('main');
  });

  it('the hint opens the thread on request', async () => {
    mount({ agent: { question: prose('Ship it?') } });
    const open = await waitFor(() => screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(open);
    await waitFor(() => expect(selected()).toBe('t1'));
  });
});

describe('AC-5: opening a thread from the list focuses its tab', () => {
  it('a thread that has a tab opens in it: no second tab, the draft of Main stays', async () => {
    localStorage.setItem('agents-ui.threadLayout', 'tabs');
    mount();
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.change(composer(), { target: { value: 'main draft' } });
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Shop · Checkout' }));
    await waitFor(() => expect(selected()).toBe('t1'));
    expect(document.querySelectorAll('[data-thread-tab="t1"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Shop · Checkout' }));
    expect(document.querySelectorAll('[data-thread-tab]')).toHaveLength(2);
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(composer().value).toBe('main draft'));
  });
});
