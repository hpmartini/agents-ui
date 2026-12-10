// The thread panel (contract orkumo-thread-panel): every thread with its status (waiting, active,
// done), kind (agent or topic), last activity and a live search; tabs that stay apart; the layout
// the user picks is kept.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import {
  ThreadList,
  ThreadTabs,
  threadKind,
  threadStatus,
  type ThreadTabState,
} from '../components/AgentsView/Chat/ChatThreads';
import { threadTag, type ChatThread } from '../utils/chatThreads';
import { renderWithAgents } from './agents';

const now = Date.now();
const thread = (id: string, task: string, extra: Partial<ChatThread> = {}): ChatThread => ({
  id,
  tag: threadTag({ project: 'Shop', task }),
  name: { project: 'Shop', task },
  createdAt: now - 3 * 3600_000,
  readAt: now - 3 * 3600_000,
  agents: [],
  closed: false,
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
const fromAgent = (agentState: string | null): Partial<ChatThread> => ({
  agents: ['w1'],
  agentState,
  origin: { text: '/goal x', at: now, agentId: 'w1', from: 'agent' },
});

const tabs: ThreadTabState[] = [
  stateOf(thread('q', 'Asks'), { need: 'question' }),
  stateOf(thread('b', 'Blocked worker', fromAgent('needs-input'))),
  stateOf(thread('w', 'Working worker', fromAgent('working')), { lastAt: now - 5 * 60_000 }),
  stateOf(thread('r', 'Reply runs'), { need: 'working' }),
  stateOf(thread('d', 'Done worker', fromAgent('done'))),
  stateOf(thread('i', 'Idle topic')),
];

const list = (props: Partial<React.ComponentProps<typeof ThreadList>> = {}) =>
  renderWithAgents(
    <ThreadList
      tabs={tabs}
      closed={[thread('c', 'Old one', { closed: true })]}
      activeId={null}
      onSelect={vi.fn()}
      onReopen={vi.fn()}
      {...props}
    />
  );
const group = (status: string) =>
  [...document.querySelectorAll(`[data-thread-group="${status}"] [data-thread-row]`)].map((x) =>
    x.getAttribute('data-thread-row')
  );

afterEach(() => localStorage.clear());

describe('AC-2: status, last activity, live search', () => {
  it('maps the contract: waiting = needs input or blocked, active = works, done = the rest', () => {
    expect(tabs.map(threadStatus)).toEqual([
      'waiting',
      'waiting',
      'active',
      'active',
      'done',
      'done',
    ]);
  });

  it('groups every thread under Waiting, Active, Done; the closed ones fold away', () => {
    list();
    expect(group('waiting').sort()).toEqual(['b', 'q']);
    expect(group('active')).toEqual(['w', 'r']);
    expect(group('done').sort()).toEqual(['d', 'i']);
    expect(group('closed')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /Closed/ }));
    expect(group('closed')).toEqual(['c']);
  });

  it('shows the last activity of each thread', () => {
    list();
    const row = document.querySelector('[data-thread-row="w"]') as HTMLElement;
    expect(row.textContent).toContain('5m');
  });

  it('filters live by name, also the closed ones; no match says so', () => {
    list();
    const search = screen.getByRole('searchbox', { name: 'Search threads' });
    fireEvent.change(search, { target: { value: 'worker' } });
    expect([...group('waiting'), ...group('active'), ...group('done')].sort()).toEqual([
      'b',
      'd',
      'w',
    ]);
    fireEvent.change(search, { target: { value: 'old' } });
    expect(group('closed')).toEqual(['c']);
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No thread matches “zzz”')).toBeTruthy();
    fireEvent.keyDown(search, { key: 'Escape' });
    expect((search as HTMLInputElement).value).toBe('');
  });

  it('picking a row opens it, a closed one is reopened', () => {
    const onSelect = vi.fn();
    const onReopen = vi.fn();
    list({ onSelect, onReopen });
    fireEvent.click(screen.getByRole('button', { name: 'Shop · Working worker' }));
    expect(onSelect).toHaveBeenCalledWith('w');
    fireEvent.click(screen.getByRole('button', { name: 'Main' }));
    expect(onSelect).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: /Closed/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Shop · Old one' }));
    expect(onReopen).toHaveBeenCalledWith('c');
  });

  it('an empty chat says how to start a thread', () => {
    list({ tabs: [], closed: [] });
    expect(screen.getByText(/No threads yet/)).toBeTruthy();
  });
});

describe('AC-3: threads of agents and topics are told apart', () => {
  it('an agent thread and a topic get a different symbol and name, in the list and the tabs', () => {
    expect(threadKind(tabs[1].thread)).toBe('agent');
    expect(threadKind(tabs[0].thread)).toBe('topic');
    list();
    const kindOf = (id: string) =>
      document
        .querySelector(`[data-thread-row="${id}"] [data-thread-kind]`)
        ?.getAttribute('aria-label');
    expect(kindOf('w')).toBe('Agent thread');
    expect(kindOf('i')).toBe('Topic thread');
  });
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

describe('AC-3/AC-5 in the tab strip', () => {
  it('tabs show the kind of their thread', () => {
    strip({ tabs: [tabs[1], tabs[5]] });
    const kind = (id: string) =>
      document
        .querySelector(`[data-thread-tab="${id}"] [data-thread-kind]`)
        ?.getAttribute('data-thread-kind');
    expect(kind('b')).toBe('agent');
    expect(kind('i')).toBe('topic');
  });

  it('two open threads of the same name get apart by their start time', () => {
    const a = thread('a1', 'App orchestrator', {
      createdAt: new Date(2026, 11, 7, 9, 5).getTime(),
    });
    const b = thread('a2', 'App orchestrator', {
      createdAt: new Date(2026, 11, 7, 14, 30).getTime(),
    });
    strip({ tabs: [stateOf(a), stateOf(b)] });
    const names = within(screen.getByRole('tablist'))
      .getAllByRole('tab')
      .map((x) => x.textContent);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([
      'Main',
      'Shop · App orchestrator · 09:05',
      'Shop · App orchestrator · 14:30',
    ]);
  });

  it('without the side list the "All threads" popup has the search and the status groups', () => {
    strip({ tabs: [tabs[0], tabs[4]], layout: 'tabs' });
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    const menu = screen.getByRole('menu', { name: /All threads/ });
    expect(within(menu).getByRole('searchbox')).toBe(document.activeElement);
    expect(menu.querySelector('[data-thread-group="waiting"] [data-thread-row="q"]')).toBeTruthy();
    expect(menu.querySelector('[data-thread-group="done"] [data-thread-row="d"]')).toBeTruthy();
  });

  it('a pane too narrow for the side list still offers the searchable popup', () => {
    strip({ tabs: [tabs[0]], layout: 'side', onLayout: vi.fn(), sideShown: false });
    fireEvent.click(screen.getByRole('button', { name: /All threads/ }));
    expect(screen.getByRole('searchbox')).toBe(document.activeElement);
  });

  it('the layout toggle hides and shows the side list', () => {
    const onLayout = vi.fn();
    strip({ layout: 'side', onLayout });
    fireEvent.click(screen.getByRole('button', { name: 'Hide the thread list' }));
    expect(onLayout).toHaveBeenCalledWith('tabs');
  });
});

describe('a new topic thread is active until the user opens it (follow-up AC-1)', () => {
  const topic = (extra: Partial<ChatThread> = {}) =>
    thread('n', 'Release notes', { createdBy: 'topic', readAt: now - 3 * 3600_000, ...extra });

  it('the host opened it and nobody looked: active, not done', () => {
    expect(threadStatus(stateOf(topic()))).toBe('active');
    // an answered prompt moved in (the model's thread) is no reason for done either
    expect(threadStatus(stateOf(topic({ origin: null }), { lastAt: now }))).toBe('active');
  });

  it('opened once (read mark after its creation): its real status; other threads unchanged', () => {
    expect(threadStatus(stateOf(topic({ readAt: now - 3 * 3600_000 + 1 })))).toBe('done');
    expect(threadStatus(stateOf(thread('u', 'Mine', { createdBy: 'user' })))).toBe('done');
    expect(threadStatus(stateOf(topic(), { need: 'question' }))).toBe('waiting');
  });

  it('shows in the active group of the list', () => {
    const { container } = list({ tabs: [stateOf(topic())] });
    const active = container.querySelector('[data-thread-group="active"]')!;
    expect(active.textContent).toContain('Release notes');
    expect(container.querySelector('[data-thread-group="done"]')?.textContent ?? '').not.toContain(
      'Release notes'
    );
  });
});
