// RED REPRO of Hape's addendum: a question of a thread must wait in the tab of that thread.
// The tab strip and the panes of a thread come with the thread tabs (RdTabs1); the card that
// waits for the user belongs to the thread whose turn runs (RdTabs2).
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
  harness: 'omp',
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
function renderPane() {
  pty.screen = fixture('omp-ask-v19');
  pty.pressed = [];
  const transport = testTransport({
    chat: {
      openTranscriptView: vi.fn(async () => ({
        id: 'c1',
        harness: 'omp' as const,
        cwd: '/work/demo',
        name: 'orchestrator',
        sessionId: 'uuid-1',
        model: null,
        running: true,
        startedAt: 1,
      })),
      subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
        // the last routed turn runs in the thread: the prompt carries its tag line
        h.onEvent({ type: 'devorbit_user', text: `${TAG}\nhow far is the checkout?`, ts: 2 });
        h.onEvent({
          type: 'assistant',
          message: { id: 'msg_1', content: [{ type: 'text', text: 'The form is done.' }] },
        });
        return () => {};
      }),
      fetchChatHistory: vi.fn(async () => ({ events: [], before: 0, more: false })),
    },
    threads: {
      fetchThreads: vi.fn(async () => ({ orchestrator: 'o1', threads: [THREAD], tasks: [] })),
      createThread: vi.fn(async () => THREAD),
      updateThread: vi.fn(async () => THREAD),
    },
  });
  return renderWithAgents(
    <ChatPane
      pane={PANE}
      agent={PANE}
      sessionId="uuid-1"
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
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

// enabled by the question-routing step (RdTabs2)
describe.skip('the question of a thread waits in the tab of that thread', () => {
  it('the card sits in the tab of the thread whose turn runs, and Main only hints', async () => {
    renderPane();
    // the tab of the thread exists
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    // the question waits in the thread's tab
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(panelOf('t1')).toBeTruthy());
    expect(within(panelOf('t1')).getByText('Welche Farbe?')).toBeTruthy();
    // and it can be answered there
    fireEvent.click(within(panelOf('t1')).getByText('Rot'));
    await waitFor(() => expect(pty.pressed.length).toBeGreaterThan(0));
    // Main shows the hint, not the card
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(panelOf('main')).toBeTruthy());
    expect(within(panelOf('main')).getByText(/Waiting for you in thread/)).toBeTruthy();
    expect(within(panelOf('main')).queryByText('Welche Farbe?')).toBeNull();
  });
});
