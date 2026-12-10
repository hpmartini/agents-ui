// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ThreadLog } from '../components/AgentsView/Chat/ChatThreads';
import {
  ChatTopicsContext,
  TopicMail,
  TopicStepNote,
  TopicSuggestions,
  type ChatTopicsValue,
} from '../components/AgentsView/Chat/ChatTopics';
import type { ChatThread, ChatTopics } from '../utils/chatThreads';
import { renderWithAgents, testTransport } from './agents';

const thread = (id: string, task: string, extra: Partial<ChatThread> = {}): ChatThread =>
  ({
    id,
    name: { project: 'Demo', task },
    tag: `[Thread: Demo · ${task}]`,
    agents: [],
    closed: false,
    createdAt: 0,
    readAt: 0,
    ...extra,
  }) as ChatThread;

const threads = [thread('t-news', 'Newsletter'), thread('t-off', 'Team offsite')];

function mount(topics: ChatTopics, extra: Partial<ChatTopicsValue> = {}, ui?: React.ReactNode) {
  const value: ChatTopicsValue = {
    topics,
    threads,
    assign: vi.fn(async () => {}),
    answer: vi.fn(async () => {}),
    step: null,
    undo: vi.fn(async () => {}),
    clearStep: vi.fn(),
    ...extra,
  };
  const view = renderWithAgents(
    <ChatTopicsContext.Provider value={value}>
      {ui ?? (
        <ThreadLog
          items={[
            { kind: 'user', key: 'h1:u-1', text: 'plan the newsletter' },
            { kind: 'user', key: 'u-2', text: 'no entry for me' },
          ]}
          threads={threads}
          byThread={new Map()}
          onOpenThread={vi.fn()}
          showSteps={false}
          harness="claude"
          model={null}
        />
      )}
    </ChatTopicsContext.Provider>,
    { transport: testTransport() }
  );
  return { ...view, value };
}

/** A topic click disables its controls until the host answered */
const settled = () =>
  waitFor(() =>
    expect(screen.getAllByRole('button').every((b) => !(b as HTMLButtonElement).disabled)).toBe(
      true
    )
  );

const entries = (e: ChatTopics['entries']): ChatTopics => ({ entries: e, suggestions: [] });

describe('Topic chip under an own message', () => {
  it('shows the thread the message is in, by its entry key; no entry: no chip', () => {
    const { container } = mount(entries({ 'u-1': { status: 'auto', thread: 't-news' } }));
    const chip = container.querySelector('[data-topic-chip="u-1"]')!;
    expect(chip.getAttribute('data-topic-status')).toBe('auto');
    expect(chip.textContent).toContain('Demo · Newsletter');
    expect(container.querySelectorAll('[data-topic-chip]')).toHaveLength(1);
  });

  it('says that the model is still judging, and that it failed (the message stayed)', () => {
    const { container, unmount } = mount(entries({ 'u-1': { status: 'pending', thread: 'main' } }));
    expect(container.textContent).toContain('Assigning topic…');
    unmount();
    const failed = mount(entries({ 'u-1': { status: 'unassigned', thread: 'main' } }));
    const chip = failed.container.querySelector('[data-topic-status="unassigned"]')!;
    expect(chip.textContent).toContain('Not assigned');
  });

  it('moves the message with one click to another thread or the main chat', async () => {
    const { value } = mount(entries({ 'u-1': { status: 'auto', thread: 't-news' } }));
    fireEvent.click(screen.getByRole('button', { name: /Topic: Demo · Newsletter/ }));
    const menu = screen.getByRole('menu');
    // the current thread is not a target
    expect(within(menu).queryByText('Demo · Newsletter')).toBeNull();
    fireEvent.click(within(menu).getByText('Demo · Team offsite'));
    expect(value.assign).toHaveBeenCalledWith('u-1', 't-off');
    expect(screen.queryByRole('menu')).toBeNull();
    await settled();
    fireEvent.click(screen.getByRole('button', { name: /Topic: Demo · Newsletter/ }));
    fireEvent.click(within(screen.getByRole('menu')).getByText('Main chat'));
    expect(value.assign).toHaveBeenLastCalledWith('u-1', 'main');
  });

  it('opens a new topic by name from the menu', () => {
    const { value } = mount(entries({ 'u-1': { status: 'kept', thread: 'main' } }));
    fireEvent.click(screen.getByRole('button', { name: /Topic: Main chat/ }));
    fireEvent.click(screen.getByText('New topic…'));
    const field = screen.getByRole('textbox', { name: /Name of the new topic/ });
    fireEvent.change(field, { target: { value: 'Budget 2027' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(value.assign).toHaveBeenCalledWith('u-1', { name: 'Budget 2027' });
  });

  it('accepts a suggestion with one click', () => {
    const { value } = mount(
      entries({
        'u-1': {
          status: 'suggested',
          thread: 'main',
          suggest: { newTopic: { slug: 'budget', name: 'Budget' } },
        },
      })
    );
    expect(screen.getByText('Suggested: Budget')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(value.assign).toHaveBeenCalledWith('u-1', { name: 'Budget' });
  });

  it('closes the menu on Escape and shows a refused move next to the chip', async () => {
    mount(entries({ 'u-1': { status: 'auto', thread: 't-news' } }), {
      assign: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: /Topic: Demo/ }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Topic: Demo/ }));
    fireEvent.click(within(screen.getByRole('menu')).getByText('Main chat'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Topic change failed: offline')
    );
  });
});

describe('Split and merge suggestions', () => {
  const topics: ChatTopics = {
    entries: {},
    suggestions: [
      {
        id: 's1',
        kind: 'split',
        thread: 't-news',
        keys: ['a', 'b'],
        to: { newTopic: { slug: 'team-offsite', name: 'Team offsite' } },
        confidence: 0.9,
      },
      { id: 's2', kind: 'merge', thread: 't-off', into: 't-news', confidence: 0.9 },
    ],
  };

  it('shows the tab only the suggestions that involve it', () => {
    const { container } = mount(topics, {}, <TopicSuggestions thread="t-off" />);
    expect(container.querySelectorAll('[data-topic-suggestion]')).toHaveLength(1);
    expect(container.textContent).toContain(
      '“Demo · Team offsite” works on the same topic as “Demo · Newsletter”'
    );
  });

  it('splits, merges or ignores with one click', async () => {
    const { value } = mount(topics, {}, <TopicSuggestions thread="t-news" />);
    expect(screen.getByText('2 messages here are about another topic: Team offsite')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Split off' }));
    expect(value.answer).toHaveBeenCalledWith('s1', 'apply');
    await settled();
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    expect(value.answer).toHaveBeenCalledWith('s2', 'apply');
    await settled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Ignore' })[0]);
    expect(value.answer).toHaveBeenCalledWith('s1', 'dismiss');
  });
});

describe('Step note', () => {
  it('names what the click did and takes it back with one click', () => {
    const { value } = mount(
      entries({}),
      { step: { id: 'op-1', kind: 'split', to: 't-off' } },
      <TopicStepNote />
    );
    expect(screen.getByRole('status').textContent).toContain('Split off to Demo · Team offsite');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(value.undo).toHaveBeenCalledWith('op-1');
  });

  it('shows nothing without a step', () => {
    const { container } = mount(entries({}), {}, <TopicStepNote />);
    expect(container.textContent).toBe('');
  });
});

describe('Postfach cards of a topic thread', () => {
  it('shows the topic id, the handoff file and every message', () => {
    const t = thread('t-x', 'Release notes', {
      slug: 'release-notes',
      handoff: '/handoff/release-notes.md',
      mail: [
        {
          id: 7,
          ts: '2026-12-01T10:00:00Z',
          from: 'demo-worker',
          type: 'STATUS',
          text: 'draft ready',
        },
      ],
    });
    const { container } = mount(entries({}), {}, <TopicMail thread={t} />);
    expect(container.textContent).toContain('Topic id release-notes');
    expect(container.textContent).toContain('Handoff file');
    expect(container.textContent).toContain('Postfach · STATUS from demo-worker');
    expect(container.textContent).toContain('draft ready');
  });

  it('shows nothing for a thread without a topic id', () => {
    const { container } = mount(entries({}), {}, <TopicMail thread={threads[0]} />);
    expect(container.textContent).toBe('');
  });
});
