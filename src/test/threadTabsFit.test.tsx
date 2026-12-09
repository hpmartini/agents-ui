// e2e: the "All threads" popup holds its items and goes away with Esc; the tab strip fits a narrow pane
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderWithAgents } from './agents';
import { threadTag, type ChatThread } from '../utils/chatThreads';
import { ThreadTabs, type ThreadTabState } from '../components/AgentsView/Chat/ChatThreads';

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

/** jsdom lays nothing out: the strip is `width` px wide */
function stripWidth(width: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
}
afterEach(() => vi.restoreAllMocks());

describe('the "All threads" popup', () => {
  const open = () => {
    const tabs = ['a', 'b', 'c'].map((id) => stateOf(thread(id)));
    strip({ tabs, closed: [thread('old', { closed: true })] });
    // the popup also lists the closed thread
    const button = screen.getByRole('button', { name: /All threads/ });
    fireEvent.click(button);
    return { button, menu: screen.getByRole('menu', { name: /All threads/ }) };
  };

  it('is not clipped by the strip: it sizes by the window, not by its parent', () => {
    const { menu } = open();
    // the strip is 30 px high: a percentage of it collapsed the popup to a bar
    expect(menu.style.maxHeight).toMatch(/^\d+(\.\d+)?px$/);
    expect(parseFloat(menu.style.maxHeight)).toBeGreaterThan(200);
    expect(menu.closest('[data-thread-tabs]')).toBeNull();
    expect(menu.style.position || menu.className).toMatch(/fixed/);
    expect(within(menu).getByRole('menuitem', { name: 'Shop · Task old' })).toBeTruthy();
  });

  it('Esc closes it and nothing of it stays, the focus goes back to its button', () => {
    const { button, menu } = open();
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: /All threads/ })).toBeNull();
    expect(document.querySelector('[data-thread-overflow-menu]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('a click outside closes it', () => {
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu', { name: /All threads/ })).toBeNull();
  });
});

describe('a narrow tab strip', () => {
  const four = () => [
    stateOf(thread('a'), { need: 'question' }),
    stateOf(thread('b'), { need: 'no-answer', noAnswerAt: Date.now() - 12 * 60_000 }),
    stateOf(thread('c'), { need: 'working' }),
    stateOf(thread('d')),
  ];
  const tabEl = (id: string) => document.querySelector<HTMLElement>(`[data-thread-tab="${id}"]`);

  it('keeps every tab with its full state words when there is room', () => {
    stripWidth(1400);
    strip({ tabs: four() });
    expect(tabEl('a')!.textContent).toContain('Waiting for you');
    expect(tabEl('b')!.textContent).toContain('No answer · 12m');
    expect(screen.getAllByRole('tab')).toHaveLength(5);
  });

  it('shows the state as a symbol and the minutes, with the full words in title and name', () => {
    stripWidth(520);
    strip({ tabs: four(), activeId: 'a' });
    const a = tabEl('a')!;
    expect(a.textContent).not.toContain('Waiting for you');
    expect(a.getAttribute('title')).toContain('Waiting for you');
    expect(a.getAttribute('aria-label')).toBe('Shop · Task a – Waiting for you');
    // a single tab that fits
    const shown = screen.getAllByRole('tab');
    expect(shown.length).toBeLessThan(5);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    // the rest goes to "All threads" earlier, nothing is lost: the popup lists Main and every thread
    fireEvent.click(screen.getByRole('button', { name: /All threads \(4\)/ }));
    const menu = screen.getByRole('menu', { name: /All threads/ });
    expect(within(menu).getAllByRole('menuitem').length).toBe(1 + 4);
  });

  it('says the minutes of a missing answer short', () => {
    stripWidth(300); // a narrow strip spends less on chrome (count only): 380 px fits one tab in words
    strip({
      tabs: [stateOf(thread('b'), { need: 'no-answer', noAnswerAt: Date.now() - 12 * 60_000 })],
    });
    expect(tabEl('b')!.textContent).toContain('12m');
    expect(tabEl('b')!.textContent).not.toContain('No answer');
  });

  it('never scrolls: a narrow strip keeps the count of "All threads" and its words in the label', () => {
    stripWidth(400);
    strip({ tabs: four() });
    expect(screen.getByRole('tablist')).not.toHaveClass('overflow-x-auto');
    const all = screen.getByRole('button', { name: 'All threads (4)' });
    expect(all.textContent?.trim()).toBe('4');
  });

  it('keeps the open tab shown even when it is the last of many', () => {
    stripWidth(520);
    strip({ tabs: four(), activeId: 'd' });
    expect(tabEl('d')).toBeTruthy();
    expect(tabEl('d')!.getAttribute('aria-selected')).toBe('true');
  });
});
