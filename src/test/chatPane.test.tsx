// Chat pane with thread tabs: one composer for Main and every thread, the footer spans the pane,
// rename goes to the host
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import { useChatThreads } from '../components/AgentsView/Chat/ChatThreads';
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

beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:test';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  localStorage.clear();
  pty.typed.length = 0;
});

const PANE: AgentSession = {
  id: 'p1',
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
};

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

let n = 0;
const shot = () => new File(['png'], `shot-${++n}.png`, { type: 'image/png' });

/** One answer of the orchestrator in the main chat */
const ANSWER = {
  type: 'assistant',
  ts: 5000,
  message: { id: 'msg_1', content: [{ type: 'text', text: '**Stand:** shop is ready' }] },
};

async function mount(
  opts: {
    list?: Partial<ChatThreadList>;
    undoTidy?: (s: string) => Promise<ChatThreadList>;
    noTab?: boolean;
    /** the setting "horizontal thread tabs"; these tests use the tab row unless said otherwise */
    threadTabs?: boolean;
    /** the threads route fails after the first list */
    failThreads?: boolean;
  } = {}
) {
  const updateThread = vi.fn(async () => THREAD);
  const createThread = vi.fn(async () => ({ ...THREAD, id: 't2' }));
  const list: ChatThreadList = { orchestrator: 'o1', threads: [THREAD], tasks: [], ...opts.list };
  let calls = 0;
  const fetchThreads = vi.fn(async () => {
    if (opts.failThreads && calls++ > 0) throw new Error('fixture failure');
    return list;
  });
  renderWithAgents(
    <ChatPane
      pane={PANE}
      agent={PANE}
      sessionId="s1"
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
      threadTabs={opts.threadTabs ?? true}
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={vi.fn()}
    />,
    {
      transport: testTransport({
        threads: {
          fetchThreads,
          createThread,
          updateThread,
          ...(opts.undoTidy ? { undoTidy: opts.undoTidy } : {}),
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
            h.onEvent(ANSWER);
            h.onEvent({ type: 'result', subtype: 'success', duration_ms: 1 });
            return () => {};
          }),
          fetchChatHistory: vi.fn(),
        },
        uploads: {
          uploadAttachment: vi.fn(),
          agentImageUrl: () => null,
          attachmentExtensions: ['pdf'],
        },
      }),
    }
  );
  if (opts.noTab)
    return { tab: null as never, input: null as never, updateThread, createThread, fetchThreads };
  const tab = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-thread-tab="t1"]');
    if (!el) throw new Error('no thread tab yet');
    return el;
  });
  act(() => tab.click());
  // one composer for Main and every thread
  const input = screen.getByRole('textbox', { name: 'Message' });
  return { tab, input, updateThread, createThread, fetchThreads };
}

const clipboard = (file: File) => ({ clipboardData: { files: [file], types: ['Files'] } });
const dropped = (file: File) => ({ dataTransfer: { files: [file], types: ['Files'] } });

describe('attachments in the one composer', () => {
  it('paste, drop and Attach with a thread open: the one composer gets each file once', async () => {
    const { input } = await mount();
    const pasted = shot();
    fireEvent.paste(input, clipboard(pasted));
    expect(screen.getAllByRole('img', { name: pasted.name })).toHaveLength(1);
    const drop = shot();
    fireEvent.drop(input, dropped(drop));
    expect(screen.getAllByRole('img', { name: drop.name })).toHaveLength(1);
    const picked = shot();
    const attach = document.querySelectorAll('[data-testid="attachment-input"]');
    expect(attach).toHaveLength(1);
    fireEvent.change(attach[0], { target: { files: [picked] } });
    expect(screen.getAllByRole('img', { name: picked.name })).toHaveLength(1);
  });

  it('a file let go on the tab strip is taken by the pane, not opened by the window', async () => {
    await mount();
    const file = shot();
    const strip = screen.getByRole('tablist');
    expect(fireEvent.drop(strip, dropped(file))).toBe(false);
  });
});

describe('the composer targets the open tab', () => {
  it('a thread tab: "To: <name>", reply placeholder; Main: "To: Main", message placeholder', async () => {
    const { input } = await mount();
    const to = () => document.querySelector('[data-composer-target]')!;
    expect(to().textContent).toBe('To: Shop · Checkout');
    expect(to().querySelector('strong')!.textContent).toBe('Shop · Checkout');
    expect((input as HTMLTextAreaElement).placeholder).toBe(
      'Reply in thread “Shop · Checkout” · Cmd/Ctrl+Enter sends'
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    expect(to().textContent).toBe('To: Main');
    expect((input as HTMLTextAreaElement).placeholder).toBe(
      'Message orchestrator · Cmd/Ctrl+Enter sends'
    );
  });
});

describe('one deliverPrompt', () => {
  it('a message in a thread tab is typed with the tag line; in Main without it', async () => {
    const { input } = await mount();
    fireEvent.change(input, { target: { value: 'how far?' } });
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
    await waitFor(() => expect(pty.typed).toHaveLength(1));
    expect(pty.typed[0]).toBe(`${THREAD.tag}\nhow far?`);
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
    await waitFor(() => expect(pty.typed).toHaveLength(2));
    expect(pty.typed[1]).toBe('hello');
  });

  it('each tab keeps its own unsent text', async () => {
    const { input } = await mount();
    fireEvent.change(input, { target: { value: 'for the thread' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    expect((input as HTMLTextAreaElement).value).toBe('');
    fireEvent.click(screen.getByRole('tab', { name: /Checkout/ }));
    expect((input as HTMLTextAreaElement).value).toBe('for the thread');
  });
});

describe('footer and rename in the pane', () => {
  it('the footer is the last row of the whole pane, below the tabs and the chat', async () => {
    await mount();
    const footer = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-chat-footer]');
      if (!el) throw new Error('no footer yet');
      return el;
    });
    const pane = document.querySelector('[data-chat-pane]')!;
    expect(footer.parentElement).toBe(pane);
    const tabs = screen.getByRole('tablist');
    expect(tabs.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a rename sends only the new name to the host', async () => {
    const { updateThread, tab } = await mount();
    fireEvent.doubleClick(tab);
    const field = screen.getByRole('textbox', { name: /^Thread name/ });
    fireEvent.change(field, { target: { value: 'Shop · Payment page' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() =>
      expect(updateThread).toHaveBeenCalledWith('p1', 't1', {
        name: { project: 'Shop', task: 'Payment page' },
      })
    );
  });
});

describe('automatic names, tidy-up overrides and undo', () => {
  it('a thread opened on an answer sends the answer, never a name made of time or words', async () => {
    const { createThread } = await mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    const main = screen.getByRole('log');
    fireEvent.click(within(main).getByRole('button', { name: 'Open thread' }));
    await waitFor(() =>
      expect(createThread).toHaveBeenCalledWith('p1', {
        parentKey: 'msg_1',
        answerText: '**Stand:** shop is ready',
      })
    );
  });

  it('an unbound thread shows no "Not bound" line', async () => {
    await mount();
    expect(document.body.textContent).not.toContain('Not bound');
  });

  it('an answer moved by the orchestrator shows in its thread, not in the main chat', async () => {
    await mount({
      list: { overrides: { entries: { msg_1: 't1' }, merged: {} } },
    });
    await waitFor(() =>
      expect(document.querySelector('[data-thread-panel="t1"]')!.textContent).toContain(
        'shop is ready'
      )
    );
    expect(document.querySelector('[data-thread-panel="main"]')!.textContent).not.toContain(
      'shop is ready'
    );
  });

  const openOverflow = async () =>
    fireEvent.click(await screen.findByRole('button', { name: /All threads/ }));

  it('Undo tidy-up calls the host and shows the list it returns', async () => {
    const undoTidy = vi.fn(async () => ({ orchestrator: 'o1', threads: [THREAD], tasks: [] }));
    await mount({ list: { canUndo: true }, undoTidy });
    await openOverflow();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Undo tidy-up' }));
    await waitFor(() => expect(undoTidy).toHaveBeenCalledWith('p1'));
    // a narrow pane keeps the popup for the search; the undo is gone from it
    await openOverflow();
    await waitFor(() =>
      expect(screen.queryByRole('menuitem', { name: 'Undo tidy-up' })).toBeNull()
    );
  });

  it('no Undo tidy-up when the host has no undo', async () => {
    await mount({ list: { canUndo: true } });
    await openOverflow();
    expect(screen.queryByRole('menuitem', { name: 'Undo tidy-up' })).toBeNull();
  });

  // `orkumo thread open` must show within 3 s of the CLI call, the CLI itself takes ~0.5 s
  it('an active pane polls the threads every 2 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { fetchThreads } = await mount();
      const before = fetchThreads.mock.calls.length;
      await act(async () => {
        vi.advanceTimersByTime(2_100);
      });
      expect(fetchThreads.mock.calls.length).toBeGreaterThan(before);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('live threads poll', () => {
  it('an unchanged poll keeps the same list (no regroup, no scroll jump)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const seen: unknown[] = [];
      const fetchThreads = vi.fn(async () => ({
        orchestrator: 'o1',
        threads: [THREAD],
        tasks: [],
      }));
      const Probe = () => {
        const list = useChatThreads('p1', true).threads;
        if (seen.at(-1) !== list) seen.push(list);
        return null;
      };
      renderWithAgents(<Probe />, {
        transport: testTransport({
          threads: { fetchThreads, createThread: vi.fn(), updateThread: vi.fn() },
        }),
      });
      await waitFor(() => expect(fetchThreads).toHaveBeenCalledTimes(1));
      const loaded = seen.length;
      await act(async () => {
        vi.advanceTimersByTime(6_100);
      });
      expect(fetchThreads.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(seen.length).toBe(loaded);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('threads list after an orchestrator change', () => {
  it('a poll saying the session is no orchestrator any more takes the panel away', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let orchestrator: string | null = 'o1';
      const fetchThreads = vi.fn(async () => ({ orchestrator, threads: [THREAD], tasks: [] }));
      let enabled: boolean[] = [];
      const Probe = () => {
        enabled = [...enabled, useChatThreads('p1', true).enabled];
        return null;
      };
      renderWithAgents(<Probe />, {
        transport: testTransport({
          threads: { fetchThreads, createThread: vi.fn(), updateThread: vi.fn() },
        }),
      });
      await waitFor(() => expect(enabled.at(-1)).toBe(true));
      orchestrator = null;
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(enabled.at(-1)).toBe(false));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('thread tabs in the pane', () => {
  it('the open tab marks its thread read; an unused auto thread has no tab', async () => {
    const { updateThread } = await mount({
      list: {
        overrides: { entries: { msg_1: 't1' }, merged: {} },
        threads: [
          { ...THREAD, readAt: 0 },
          {
            ...THREAD,
            id: 'auto',
            tag: threadTag({ project: 'Shop', task: 'Auto' }),
            name: { project: 'Shop', task: 'Auto' },
            autoName: true,
          },
        ],
      },
    });
    await waitFor(() =>
      expect(updateThread).toHaveBeenCalledWith('p1', 't1', { readAt: expect.any(Number) })
    );
    expect(document.querySelector('[data-thread-tab="auto"]')).toBeNull();
  });

  it('"+" then a thread without a task opens a draft tab; sending creates the thread', async () => {
    const { createThread, input } = await mount();
    fireEvent.click(screen.getByRole('button', { name: 'New thread' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /without a task/i }));
    expect(screen.getByRole('tab', { name: 'New thread' }).getAttribute('aria-selected')).toBe(
      'true'
    );
    fireEvent.change(input, { target: { value: 'free question' } });
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
    await waitFor(() =>
      expect(createThread).toHaveBeenCalledWith('p1', {
        name: { project: 'Thread', task: 'Thread' },
      })
    );
  });

  it('closing a thread from its tab menu goes to the host', async () => {
    const { updateThread, tab } = await mount();
    fireEvent.click(within(tab.parentElement!).getByRole('button', { name: 'Thread actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Close thread/ }));
    await waitFor(() => expect(updateThread).toHaveBeenCalledWith('p1', 't1', { closed: true }));
  });

  it('no thread maximise: no button, no shortcut, no side panel', async () => {
    const { input } = await mount();
    expect(screen.queryByRole('button', { name: /Maximize threads|Restore threads/ })).toBeNull();
    fireEvent.keyDown(input, { code: 'KeyM', key: 'M', shiftKey: true, metaKey: true });
    expect(
      document.querySelector('aside, [data-threads-mode], [data-threads-maximized]')
    ).toBeNull();
  });

  it('a pane without threads has no tab strip', async () => {
    const { fetchThreads } = await mount({ list: { orchestrator: null as never }, noTab: true });
    await waitFor(() => expect(fetchThreads).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('tablist')).toBeNull());
  });
});

describe('without the setting "horizontal thread tabs" (default)', () => {
  const to = () => document.querySelector('[data-composer-target]')?.textContent;

  it('has no thread tab row; new thread and list toggle sit in the pane header', async () => {
    await mount({ threadTabs: false, noTab: true });
    await waitFor(() => expect(document.querySelector('[data-thread-controls]')).not.toBeNull());
    expect(document.querySelector('[data-thread-tabs]')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    const controls = document.querySelector('[data-thread-controls]') as HTMLElement;
    // the pane header holds them (no side list in a pane without width)
    expect(controls.closest('[data-chat-pane] > div')).toBe(
      document.querySelector('[data-chat-pane]')!.firstElementChild
    );
    fireEvent.click(within(controls).getByRole('button', { name: 'New thread' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /without a task/i }));
    expect(to()).toBe('To: New thread');
    // every thread stays reachable through "All threads"
    fireEvent.click(within(controls).getByRole('button', { name: /All threads/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Checkout/ }));
    expect(to()).toBe('To: Shop · Checkout');
  });

  it('Cmd/Ctrl+Alt+N opens a new thread, Cmd/Ctrl+Alt+B shows and hides the list', async () => {
    await mount({ threadTabs: false, noTab: true });
    await waitFor(() => expect(document.querySelector('[data-thread-controls]')).not.toBeNull());
    const pane = document.querySelector('[data-chat-pane]') as HTMLElement;
    const mod = navigator.platform.match(/mac/i) ? { metaKey: true } : { ctrlKey: true };
    fireEvent.keyDown(pane, { code: 'KeyN', key: 'n', altKey: true, ...mod });
    expect(to()).toBe('To: New thread');
    fireEvent.keyDown(pane, { code: 'KeyB', key: 'b', altKey: true, ...mod });
    expect(localStorage.getItem('agents-ui.threadLayout')).toBe('tabs');
    fireEvent.keyDown(pane, { code: 'KeyB', key: 'b', altKey: true, ...mod });
    expect(localStorage.getItem('agents-ui.threadLayout')).toBe('side');
  });

  it('a narrow pane renames and closes threads in "All threads" (no list, no tab row)', async () => {
    const { updateThread } = await mount({ threadTabs: false, noTab: true });
    await waitFor(() => expect(document.querySelector('[data-thread-controls]')).not.toBeNull());
    const controls = document.querySelector('[data-thread-controls]') as HTMLElement;
    fireEvent.click(within(controls).getByRole('button', { name: /All threads/ }));
    const menu = document.querySelector('[data-thread-overflow-menu]') as HTMLElement;
    const row = menu.querySelector<HTMLElement>('[data-thread-row="t1"]')!;
    fireEvent.click(within(row.parentElement!).getByRole('button', { name: 'Thread actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Close thread/ }));
    await waitFor(() => expect(updateThread).toHaveBeenCalledWith('p1', 't1', { closed: true }));
  });

  it('with room the list stands beside the chat with the controls in its head', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
    try {
      const { updateThread } = await mount({ threadTabs: false, noTab: true });
      const head = await waitFor(() => {
        const el = document.querySelector<HTMLElement>('[data-thread-side] [data-thread-head]');
        if (!el) throw new Error('no list head yet');
        return el;
      });
      expect(document.querySelector('[data-thread-tabs]')).toBeNull();
      expect(within(head).getByRole('button', { name: 'New thread' })).toBeInTheDocument();
      fireEvent.click(within(head).getByRole('button', { name: /Hide the thread list/ }));
      expect(document.querySelector('[data-thread-side]')).toBeNull();
      // the toggle waits in the pane header to bring the list back
      fireEvent.click(screen.getByRole('button', { name: /Show the thread list/ }));
      // a thread row of the list carries rename and close (the tab menu without tabs)
      const row = await waitFor(() => {
        const el = document.querySelector<HTMLElement>('[data-thread-side] [data-thread-row="t1"]');
        if (!el) throw new Error('no row yet');
        return el;
      });
      fireEvent.click(within(row.parentElement!).getByRole('button', { name: 'Thread actions' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /Close thread/ }));
      await waitFor(() => expect(updateThread).toHaveBeenCalledWith('p1', 't1', { closed: true }));
    } finally {
      width.mockRestore();
    }
  });

  it('a header with more controls than room folds its view toggles into ⋯, nothing is clipped', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    // the pane header (first child of the pane) needs 1000 px for everything in one line
    const scroll = vi
      .spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.parentElement?.hasAttribute('data-chat-pane') ? 1000 : 800;
      });
    try {
      await mount({ threadTabs: false, noTab: true });
      const pane = document.querySelector('[data-chat-pane]') as HTMLElement;
      await waitFor(() =>
        expect(within(pane).queryByRole('button', { name: 'Terminal view' })).toBeNull()
      );
      fireEvent.click(within(pane).getByRole('button', { name: 'Pane actions' }));
      expect(within(pane).getByRole('menuitem', { name: /Terminal view/ })).toBeInTheDocument();
    } finally {
      scroll.mockRestore();
      width.mockRestore();
    }
  });

  it('a failed thread list says so in words, with the tab row off too', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fetchThreads } = await mount({ threadTabs: false, noTab: true, failThreads: true });
    await waitFor(() => expect(fetchThreads).toHaveBeenCalledTimes(1));
    // the next poll fails
    await act(async () => {
      vi.advanceTimersByTime(6_100);
    });
    vi.useRealTimers();
    const card = await screen.findByText('Threads could not be loaded');
    expect(card.closest('[role="alert"]')).not.toBeNull();
    expect(
      within(card.closest('[role="alert"]') as HTMLElement).getByRole('button', {
        name: /Try again/,
      })
    ).toBeInTheDocument();
  });

  it('a header that fits keeps its view toggles as buttons', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(800);
    try {
      await mount({ threadTabs: false, noTab: true });
      const pane = document.querySelector('[data-chat-pane]') as HTMLElement;
      expect(
        await within(pane).findByRole('button', { name: 'Terminal view' })
      ).toBeInTheDocument();
    } finally {
      scroll.mockRestore();
      width.mockRestore();
    }
  });
});
