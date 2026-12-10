// e2e: an omp turn that is only a tool call (ask) still belongs to the thread of its prompt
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
  return renderWithAgents(
    <ChatPane
      pane={{ ...PANE, harness: agent.harness }}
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
    />,
    { transport }
  );
}

const panelOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-panel="${id}"]`) as HTMLElement;

const tabOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-tab="${id}"]`) as HTMLElement;

afterEach(() => localStorage.clear());

const OPS = { project: 'Ops', task: 'Retry queue' };
const OPS_THREAD: ChatThread = { ...THREAD, id: 't2', name: OPS, tag: threadTag(OPS) };

/** omp: the prompt with the tag line, then an assistant message that is only the ask tool call */
const ASK_TURN = [
  {
    type: 'devorbit_user',
    text: `${OPS_THREAD.tag}\n[ASK] Please ask me your questions now.`,
    history: true,
    ts: 2,
  },
  {
    type: 'assistant',
    history: true,
    message: {
      id: 'a1',
      content: [
        { type: 'tool_use', id: 'call_ask1', name: 'ask', input: { html: '<form></form>' } },
      ],
    },
  },
];

const selected = (id: string) => tabOf(id)?.getAttribute('aria-selected') === 'true';

describe('an ask started from a thread waits in that thread', () => {
  it('puts the card in the thread tab, and Main hints with the name of the thread', async () => {
    renderPane({
      screen: fixture('omp-ask-v19'),
      agent: { harness: 'omp' },
      events: ASK_TURN,
      threads: [OPS_THREAD],
    });
    // the pane stays on Main (AC-4): the user opens the thread
    await waitFor(() => expect(tabOf('t2')).toBeTruthy());
    fireEvent.click(tabOf('t2'));
    await waitFor(() => expect(selected('t2')).toBe(true));
    await waitFor(() =>
      expect(within(panelOf('t2')).getAllByText('Welche Farbe?').length).toBeGreaterThan(0)
    );
    expect(within(panelOf('t2')).queryByText(/Waiting for you in/)).toBeNull();
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(panelOf('main')).toBeTruthy());
    expect(
      within(panelOf('main')).getByText(/Waiting for you in thread “Ops · Retry queue”/)
    ).toBeTruthy();
    expect(within(panelOf('main')).queryByText('Welche Farbe?')).toBeNull();
  });

  it('a question of Main never makes a hint that names Main as a thread', async () => {
    renderPane({
      screen: fixture('omp-ask-v19'),
      agent: { harness: 'omp' },
      events: [
        { type: 'devorbit_user', text: 'a plain question', history: true, ts: 2 },
        ASK_TURN[1],
      ],
      threads: [OPS_THREAD],
    });
    await waitFor(() => expect(tabOf('t2')).toBeTruthy());
    fireEvent.click(tabOf('t2'));
    await waitFor(() => expect(panelOf('t2')).toBeTruthy());
    const hint = within(panelOf('t2')).getByText(/Waiting for you in/);
    expect(hint.textContent).not.toMatch(/thread/);
    expect(hint.textContent).toMatch(/main chat/);
  });
});

describe('a text question of the omp form has its own field', () => {
  it('types the answer into the field and sends the keys of dialogKeys', async () => {
    const screenText = fixture('omp-ask-v19-text-empty');
    renderPane({
      screen: screenText,
      agent: { harness: 'omp' },
      events: ASK_TURN,
      threads: [OPS_THREAD],
    });
    // the pane stays on Main (AC-4): the user opens the thread
    await waitFor(() => expect(tabOf('t2')).toBeTruthy());
    fireEvent.click(tabOf('t2'));
    await waitFor(() => expect(selected('t2')).toBe(true));
    const input = await within(panelOf('t2')).findByRole('textbox', { name: 'Queue name' });
    fireEvent.change(input, { target: { value: 'retry-queue-eu' } });
    fireEvent.click(within(panelOf('t2')).getByRole('button', { name: 'Send' }));
    const dialog = parseAgentDialog(screenText, null)!;
    const row = dialog.options.findIndex((o) => o.role === 'text');
    // the text and Enter go out as two writes
    await waitFor(() => expect(pty.pressed.length).toBeGreaterThanOrEqual(2));
    expect(pty.pressed).toEqual(dialogKeys(dialog, { type: 'text', row, text: 'retry-queue-eu' }));
    expect(pty.pressed).toEqual(['retry-queue-eu', '\r']);
  });
});
