// A pane's UI view unmounts (Terminal view and back, a change of the split tree): its next UI view
// keeps the drafts of every target and the open thread; a sent draft never comes back.
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import { threadTag, type ChatThread } from '../utils/chatThreads';
import type { ChatHandlers, ChatThreadList } from '../transport';
import type { AgentSession } from '../types';

const pty = vi.hoisted(() => ({ typed: [] as string[] }));
vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  usePaneConnected: () => true,
  paneSuggestion: () => null,
  typeIntoPane: (_id: string, text: string) => (pty.typed.push(text), true),
}));
import { IDBFactory } from 'fake-indexeddb';
import { forgetAllPaneMemory } from '../components/AgentsView/Chat/paneMemory';

beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:test';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  pty.typed.length = 0;
});

let paneN = 0;
const pane = (): AgentSession => ({
  id: `mem-${++paneN}`,
  sessionId: 's1',
  kind: 'background',
  cwd: '/repo',
  startedAt: 1,
  name: 'orchestrator',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'idle',
});

const THREAD: ChatThread = {
  id: 't1',
  name: { project: 'Shop', task: 'Checkout' },
  tag: threadTag({ project: 'Shop', task: 'Checkout' }),
  createdAt: 1,
  readAt: 1,
  agents: [],
  closed: false,
  binding: null,
};

// A split change moves the pane in one update: the new ChatPane mounts before the old one unmounts
let move: () => void = () => {};
const Movable: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [wrapped, setWrapped] = React.useState(false);
  move = () => setWrapped((w) => !w);
  return wrapped ? <div data-split>{children}</div> : <>{children}</>;
};

function renderPane(p: AgentSession) {
  const list: ChatThreadList = { orchestrator: 'o1', threads: [THREAD], tasks: [] };
  return renderWithAgents(
    <Movable>
      <ChatPane
        pane={p}
        agent={p}
        sessionId="s1"
        active
        focused
        submitKey="mod+enter"
        showSteps={false}
        threadTabs
        onToggleSteps={vi.fn()}
        onFocus={vi.fn()}
        onClose={vi.fn()}
        onShowTerminal={vi.fn()}
      />
    </Movable>,
    {
      transport: testTransport({
        threads: {
          fetchThreads: vi.fn(async () => list),
          createThread: vi.fn(async () => ({ ...THREAD, id: 't2' })),
          updateThread: vi.fn(async () => THREAD),
        },
        chat: {
          openTranscriptView: vi.fn(async () => ({
            id: 'c1',
            harness: 'claude' as const,
            cwd: '/repo',
            name: 'orchestrator',
            sessionId: 's1',
            model: null,
            running: true,
            startedAt: 1,
          })),
          subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
            h.onEvent({ type: 'result', subtype: 'success', duration_ms: 1 });
            return () => {};
          }),
          fetchChatHistory: vi.fn(),
        },
      }),
    }
  );
}

const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
const to = () => document.querySelector('[data-composer-target]')?.textContent;
const threadTab = () =>
  waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-thread-tab="t1"]');
    if (!el) throw new Error('no thread tab yet');
    return el;
  });

describe('a remounted UI view keeps what the pane held', () => {
  it('drafts of Main and the thread and the open thread come back', async () => {
    const p = pane();
    const first = renderPane(p);
    fireEvent.change(input(), { target: { value: 'draft in Main' } });
    act(() => {
      void threadTab().then((t) => t.click());
    });
    await waitFor(() => expect(to()).toBe('To: Shop · Checkout'));
    fireEvent.change(input(), { target: { value: 'draft in the thread' } });
    first.unmount();

    renderPane(p);
    await waitFor(() => expect(to()).toBe('To: Shop · Checkout'));
    expect(input().value).toBe('draft in the thread');
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    expect(input().value).toBe('draft in Main');
  });

  it('a split change in one update (new mount before the old unmount) keeps the drafts and the thread', async () => {
    renderPane(pane());
    fireEvent.change(input(), { target: { value: 'draft in Main' } });
    act(() => {
      void threadTab().then((t) => t.click());
    });
    await waitFor(() => expect(to()).toBe('To: Shop · Checkout'));
    fireEvent.change(input(), { target: { value: 'draft in the thread' } });
    const before = input();
    act(() => move());
    expect(input()).not.toBe(before);
    await waitFor(() => expect(to()).toBe('To: Shop · Checkout'));
    expect(input().value).toBe('draft in the thread');
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    expect(input().value).toBe('draft in Main');
    // and again: the memory was not dropped by the mount that took it over
    act(() => move());
    expect(input().value).toBe('draft in Main');
  });

  it('a sent message does not come back after a remount', async () => {
    const p = pane();
    const first = renderPane(p);
    fireEvent.change(input(), { target: { value: 'send me' } });
    fireEvent.keyDown(input(), { key: 'Enter', metaKey: true });
    await waitFor(() => expect(pty.typed).toHaveLength(1));
    await waitFor(() => expect(input().value).toBe(''));
    first.unmount();
    renderPane(p);
    expect(input().value).toBe('');
  });

  it('a reload keeps the draft although the server knows another start time (A-164)', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const p = pane();
    const first = renderPane(p);
    fireEvent.change(input(), { target: { value: 'typed right after the start' } });
    await waitFor(() =>
      expect(JSON.stringify({ ...localStorage })).toContain('typed right after the start')
    );
    first.unmount();
    forgetAllPaneMemory(); // the page is new, only the browser's store is left
    renderPane({ ...p, startedAt: 2 });
    await waitFor(() => expect(input().value).toBe('typed right after the start'));
  });

  it('takes over a draft an earlier version kept by start time', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const p = pane();
    const journal = JSON.stringify({ tab: null, key: 'main', slots: { main: 'older' } });
    localStorage.setItem(
      `agents-ui:draft-text:chat:${JSON.stringify(['', 'claude', p.id, p.startedAt])}`,
      JSON.stringify({ text: journal, revision: 1 })
    );
    renderPane(p);
    await waitFor(() => expect(input().value).toBe('older'));
  });

  it('another pane does not get the draft', async () => {
    const first = renderPane(pane());
    fireEvent.change(input(), { target: { value: 'only mine' } });
    first.unmount();
    renderPane(pane());
    expect(input().value).toBe('');
  });
});

describe('the reader’s place in a pane’s logs', () => {
  it('is kept per pane and log, cleared at the end and with the closed pane', async () => {
    const { keepPanePlace, panePlaceOf, prunePaneMemory } =
      await import('../components/AgentsView/Chat/paneMemory');
    const place = { key: 'm5', char: 228, dy: -10, rowDy: -700 };
    keepPanePlace('p1', 'main', place);
    keepPanePlace('p2', 'main', { ...place, key: 'm9' });
    expect(panePlaceOf('p1', 'main')).toEqual(place);
    expect(panePlaceOf('p1', 'thread:t1')).toBeNull();
    keepPanePlace('p1', 'main', null);
    expect(panePlaceOf('p1', 'main')).toBeNull();
    prunePaneMemory(['p1']);
    expect(panePlaceOf('p2', 'main')).toBeNull();
  });
});
