// The tab strip of an orchestrator pane: Main, one tab per thread with its state, ⋯ menu, overflow
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { renderWithAgents } from './agents';
import { threadTag, type ChatThread } from '../utils/chatThreads';
import {
  ThreadLog,
  ThreadTabs,
  sortThreadTabs,
  threadTabState,
  type ThreadTabState,
} from '../components/AgentsView/Chat/ChatThreads';

const at = new Date(2026, 10, 24, 9, 32).getTime();
const thread = (id: string, extra: Partial<ChatThread> = {}): ChatThread => ({
  id,
  tag: threadTag({ project: 'Shop', task: `Task ${id}` }),
  name: { project: 'Shop', task: `Task ${id}` },
  createdAt: at,
  readAt: at,
  agents: [],
  closed: false,
  repo: 'example-org/shop',
  summary: null,
  ...extra,
});
const stateOf = (t: ChatThread, extra: Partial<ThreadTabState> = {}): ThreadTabState => ({
  thread: t,
  need: null,
  noAnswerAt: null,
  unread: 0,
  lastAt: t.createdAt,
  ...extra,
});

const strip = (props: Partial<React.ComponentProps<typeof ThreadTabs>> = {}) =>
  renderWithAgents(
    <ThreadTabs
      status="ready"
      tabs={[]}
      closed={[]}
      tasks={[]}
      activeId={null}
      draft={false}
      onSelect={vi.fn()}
      onRetry={vi.fn()}
      onNewTask={vi.fn()}
      onNewFree={vi.fn()}
      onClose={vi.fn()}
      onRename={vi.fn()}
      {...props}
    />
  );

describe('thread tabs', () => {
  it('a tablist: Main first, then one tab per thread, the open one selected', () => {
    strip({ tabs: [stateOf(thread('t1')), stateOf(thread('t2'))], activeId: 't2' });
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((x) => x.textContent)).toEqual(['Main', 'Shop · Task t1', 'Shop · Task t2']);
    expect(tabs.map((x) => x.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
  });

  it('a click selects: Main = null, a thread = its id', () => {
    const onSelect = vi.fn();
    strip({ tabs: [stateOf(thread('t1'))], activeId: 't1', onSelect });
    fireEvent.click(screen.getByRole('tab', { name: 'Main' }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole('tab', { name: /Task t1/ }));
    expect(onSelect).toHaveBeenLastCalledWith('t1');
  });

  it('arrows move the focus between the tabs, wrapping around', () => {
    strip({ tabs: [stateOf(thread('t1'))] });
    const main = screen.getByRole('tab', { name: 'Main' });
    main.focus();
    fireEvent.keyDown(main, { key: 'ArrowRight' });
    const t1 = screen.getByRole('tab', { name: /Task t1/ });
    expect(document.activeElement).toBe(t1);
    fireEvent.keyDown(t1, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(main);
    fireEvent.keyDown(main, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(t1);
  });

  it('shows the state of a tab: waiting, queued, no answer with minutes, working, unread', () => {
    const t = [thread('a'), thread('b'), thread('c'), thread('d'), thread('e')];
    strip({
      tabs: [
        stateOf(t[0], { need: 'question' }),
        stateOf(t[1], { need: 'queued' }),
        stateOf(t[2], { need: 'no-answer', noAnswerAt: Date.now() - 5 * 60_000 }),
        stateOf(t[3], { need: 'working' }),
        stateOf(t[4], { need: 'unread', unread: 2 }),
      ],
    });
    const text = (id: string) => document.querySelector(`[data-thread-tab="${id}"]`)!.textContent;
    expect(text('a')).toContain('Waiting for you');
    expect(text('b')).toContain('Queued');
    expect(text('c')).toContain('No answer · 5m');
    expect(text('d')).toContain('Working');
    expect(document.querySelector('[data-thread-tab="e"]')!.innerHTML).toMatch(/unread|dot/i);
  });

  it('loading and error with retry show above the tabs', () => {
    const { unmount } = strip({ status: 'loading' });
    expect(screen.getByText('Loading threads…')).toBeTruthy();
    unmount();
    const onRetry = vi.fn();
    strip({ status: 'error', onRetry });
    expect(screen.getByRole('alert').textContent).toContain('Threads could not be loaded');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('more than 8 tabs: the rest and the closed ones wait in the "All threads (N)" menu', () => {
    const many = Array.from({ length: 10 }, (_, i) => thread(`t${i}`));
    const onSelect = vi.fn();
    const onClose = vi.fn();
    strip({
      tabs: many.map((x) => stateOf(x)),
      closed: [thread('old', { closed: true })],
      onSelect,
      onClose,
    });
    expect(screen.getAllByRole('tab')).toHaveLength(1 + 8);
    fireEvent.click(screen.getByRole('button', { name: /All threads \(11\)/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Shop · Task t9' }));
    expect(onSelect).toHaveBeenCalledWith('t9');
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Shop · Task old' }));
    expect(onClose).toHaveBeenCalledWith('old', false);
  });

  it('the closed threads of the "All threads" menu sit under a Closed heading', () => {
    strip({
      tabs: [stateOf(thread('t1'))],
      closed: [thread('old', { closed: true })],
    });
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    const menu = screen.getByRole('menu', { name: /All threads/ });
    const heading = within(menu).getByText('Closed');
    expect(heading.closest('[role="menuitem"]')).toBeNull();
    // the heading comes before the closed thread and after the open ones
    const old = within(menu).getByRole('menuitem', { name: 'Shop · Task old' });
    const open = within(menu).getByRole('menuitem', { name: 'Shop · Task t1' });
    const after = (a: Node, b: Node) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(heading, old)).toBe(true);
    expect(after(open, heading)).toBe(true);
  });

  it('a thread tab reserves room for its hover menu, so the title is never covered', () => {
    strip({ tabs: [stateOf(thread('t1'))], activeId: 't1' });
    const open = document.querySelector<HTMLElement>('[data-thread-tab="t1"]')!;
    const main = document.querySelector<HTMLElement>('[data-thread-tab="main"]')!;
    expect(open.className).toMatch(/\bpr-7\b/);
    expect(main.className).not.toMatch(/\bpr-7\b/);
  });

  it('Undo tidy-up sits in the overflow menu only when the host can undo, and calls it', () => {
    const onUndo = vi.fn();
    const { unmount } = strip({ canUndo: true });
    expect(screen.queryByRole('button', { name: /All threads/ })).toBeNull();
    unmount();
    strip({ canUndo: true, onUndo });
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Undo tidy-up' }));
    expect(onUndo).toHaveBeenCalled();
  });

  it('the + menu: bind a new thread to a report task or start without one', () => {
    const onNewTask = vi.fn();
    const onNewFree = vi.fn();
    strip({
      onNewTask,
      onNewFree,
      tasks: [
        {
          project: 'shop',
          projectName: 'Shop',
          task: 'co',
          title: 'Checkout',
          repo: 'example-org/shop',
        },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'New thread' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Checkout/ }));
    expect(onNewTask).toHaveBeenCalledWith({ project: 'shop', task: 'co' });
  });

  it('a draft thread has its own tab', () => {
    strip({ draft: true, activeId: 'draft' });
    expect(screen.getByRole('tab', { name: 'New thread' }).getAttribute('aria-selected')).toBe(
      'true'
    );
  });

  it('rename: double-click on the tab, Enter saves; the tab menu has Rename and Close', () => {
    const onRename = vi.fn();
    const onClose = vi.fn();
    strip({ tabs: [stateOf(thread('t1'))], onRename, onClose });
    fireEvent.doubleClick(screen.getByRole('tab', { name: /Task t1/ }));
    const field = screen.getByRole('textbox', { name: /^Thread name/ });
    fireEvent.change(field, { target: { value: 'Shop · Archived' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith('t1', { project: 'Shop', task: 'Archived' });
    fireEvent.click(screen.getByRole('button', { name: 'Thread actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Close/ }));
    expect(onClose).toHaveBeenCalledWith('t1', true);
  });

  it('the context menu of a tab opens the same actions', () => {
    strip({ tabs: [stateOf(thread('t1'))] });
    fireEvent.contextMenu(screen.getByRole('tab', { name: /Task t1/ }));
    expect(screen.getByRole('menuitem', { name: /Rename/ })).toBeTruthy();
  });

  it('threadTabState derives the need from the messages and the flags', () => {
    const t1 = thread('t1');
    expect(
      threadTabState({ thread: t1, items: [], questionHere: true, workingHere: false, queued: 0 })
        .need
    ).toBe('question');
    expect(
      threadTabState({ thread: t1, items: [], questionHere: false, workingHere: false, queued: 0 })
        .need
    ).toBeNull();
  });
});

describe('tab order and ticks', () => {
  it('tabs sort by need: question, queued, no answer, working, unread, then creation order', () => {
    const mk = (id: string, createdAt: number, extra: Partial<ThreadTabState> = {}) =>
      stateOf(thread(id, { createdAt }), extra);
    const sorted = sortThreadTabs([
      mk('plain-late', 9),
      mk('unread', 1, { need: 'unread', unread: 1 }),
      mk('working', 2, { need: 'working' }),
      mk('no-answer', 3, { need: 'no-answer' }),
      mk('queued', 4, { need: 'queued' }),
      mk('question', 5, { need: 'question' }),
      mk('plain-early', 6),
    ]);
    expect(sorted.map((x) => x.thread.id)).toEqual([
      'question',
      'queued',
      'no-answer',
      'working',
      'unread',
      'plain-early',
      'plain-late',
    ]);
  });

  it('the "No answer · Nm" minutes tick every 60 s without the strip being re-rendered from outside', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(at);
      strip({
        tabs: [stateOf(thread('t1'), { need: 'no-answer', noAnswerAt: at - 2 * 60_000 })],
      });
      expect(screen.getByRole('tab', { name: /Task t1/ }).textContent).toContain('No answer · 2m');
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByRole('tab', { name: /Task t1/ }).textContent).toContain('No answer · 3m');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('thread log', () => {
  const log = (props: Partial<React.ComponentProps<typeof ThreadLog>> = {}) =>
    renderWithAgents(
      <ThreadLog
        items={[]}
        threads={[thread('t1')]}
        byThread={new Map()}
        onOpenThread={vi.fn()}
        showSteps={false}
        harness="omp"
        model={null}
        {...props}
      />
    );

  it('the marker in Main opens its thread', () => {
    const onOpenThread = vi.fn();
    log({ items: [{ kind: 'thread', key: 'm1', threadId: 't1', count: 2 }], onOpenThread });
    fireEvent.click(document.querySelector('[data-thread-marker="t1"]')!);
    expect(onOpenThread).toHaveBeenCalledWith('t1');
  });

  it('the thread shows its origin on top, collapsed to 3 lines, with Show more / Show less', () => {
    log({ origin: { text: 'Please check the checkout\nline 2\nline 3\nline 4' } as never });
    const origin = document.querySelector('[data-thread-origin]')!;
    const body = origin.firstElementChild as HTMLElement;
    expect(body.className).toContain('line-clamp-3');
    fireEvent.click(within(origin as HTMLElement).getByRole('button', { name: 'Show more' }));
    expect(body.className).not.toContain('line-clamp-3');
    fireEvent.click(within(origin as HTMLElement).getByRole('button', { name: 'Show less' }));
    expect(body.className).toContain('line-clamp-3');
  });

  it('no origin, no box', () => {
    log();
    expect(document.querySelector('[data-thread-origin]')).toBeNull();
  });
});
