// A reconnect replays the chat's history: the rows that are shown stay the same nodes, nothing is
// emptied in between, older pages stay loaded (Orkumo contract orkumo-ansicht, AC-3/4/5)
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, waitFor } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import { foldReplay, mergeReplay, prependNew } from '../utils/chatReplay';
import type { ChatHandlers } from '../transport';
import type { AgentSession } from '../types';

const PANE: AgentSession = {
  id: 'p1',
  sessionId: 's1',
  kind: 'background',
  cwd: '/repo',
  startedAt: 1,
  name: 'worker',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'working',
};
const turn = (n: number) => [
  { type: 'devorbit_user', key: `uuid-${n}`, text: `Question ${n}`, ts: n * 1000 },
  {
    type: 'assistant',
    ts: n * 1000 + 1,
    message: { id: `msg_${n}`, content: [{ type: 'text', text: `Answer ${n}` }] },
  },
  { type: 'result', subtype: 'success', duration_ms: 1 },
];
const turns = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => turn(from + i)).flat();
const page = (before: number, replay = true) => ({
  type: 'devorbit_page',
  before,
  more: before > 0,
  ...(replay ? { replay: true } : {}),
});
const END = { type: 'devorbit_replayed' };

function setup() {
  const handlers: ChatHandlers[] = [];
  let view = 0;
  const openTranscriptView = vi.fn(async (_id: string, opts: { sessionId: string }) => ({
    id: `c${++view}`,
    harness: 'claude' as const,
    cwd: '/repo',
    name: 'worker',
    sessionId: opts.sessionId,
    model: null,
    running: true,
    startedAt: 1,
  }));
  const fetchChatHistory = vi.fn();
  const transport = testTransport({
    chat: {
      openTranscriptView,
      subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
        handlers.push(h);
        return () => {};
      }),
      fetchChatHistory,
    },
  });
  const ui = (patch: Partial<AgentSession> = {}, key = 'a') => (
    <ChatPane
      key={key}
      pane={{ ...PANE, ...patch }}
      agent={{ ...PANE, ...patch }}
      sessionId={(patch.sessionId as string | undefined) ?? 's1'}
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={vi.fn()}
    />
  );
  const rendered = renderWithAgents(ui(), { transport });
  /** One event per task, as an EventSource delivers them */
  const stream = async (events: unknown[], h = handlers.at(-1)!) => {
    for (const e of events) await act(async () => h.onEvent(e));
  };
  return {
    handlers,
    openTranscriptView,
    fetchChatHistory,
    stream,
    rerender: (patch: Partial<AgentSession>, key?: string) => rendered.rerender(ui(patch, key)),
    open: async (events: unknown[]) => {
      const count = handlers.length;
      if (!count) await waitFor(() => expect(handlers.length).toBeGreaterThan(0));
      await act(async () => handlers.at(-1)!.onOpen());
      await stream(events);
    },
  };
}
const rows = () => [...document.querySelectorAll<HTMLElement>('[role=log] [data-chat-key]')];
/** Rows taken out of the document while `run` runs, and the fewest that were shown */
async function watchRows(run: () => Promise<void>) {
  let removed = 0;
  let fewest = rows().length;
  const mo = new MutationObserver((list) => {
    fewest = Math.min(fewest, rows().length);
    for (const m of list)
      for (const n of m.removedNodes)
        if (n instanceof HTMLElement)
          removed += n.matches('[data-chat-key]')
            ? 1
            : n.querySelectorAll('[data-chat-key]').length;
  });
  mo.observe(document.body, { childList: true, subtree: true });
  await run();
  await act(async () => {});
  mo.disconnect();
  return { removed, fewest };
}

describe('a replay after a reconnect', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it('keeps every shown row and adds only what is new', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 10), END]);
    const before = rows();
    expect(before).toHaveLength(20);
    const { removed, fewest } = await watchRows(() => s.open([page(0), ...turns(0, 11), END]));
    expect(removed).toBe(0);
    expect(fewest).toBe(20);
    expect(rows()).toHaveLength(22);
    expect(rows().slice(0, 20)).toEqual(before);
    expect(rows().every((r, i) => i >= 20 || r === before[i])).toBe(true);
  });

  it('a host that does not name the end: the replay still lands in one step', async () => {
    const s = setup();
    await s.open([page(0, false), ...turns(0, 10)]);
    const before = rows();
    const { removed, fewest } = await watchRows(async () => {
      await s.open([page(0, false), ...turns(0, 11)]);
      expect(rows()).toHaveLength(20);
      await waitFor(() => expect(rows()).toHaveLength(22));
    });
    expect({ removed, fewest }).toEqual({ removed: 0, fewest: 20 });
    expect(rows()[0]).toBe(before[0]);
  });

  it('a server restart opens another view: the rows stay', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 10), END]);
    const before = rows();
    const { removed, fewest } = await watchRows(async () => {
      await act(async () => s.handlers.at(-1)!.onClose?.());
      await act(async () => s.handlers.at(-1)!.onGone());
      await waitFor(() => expect(s.handlers).toHaveLength(2));
      await s.open([page(0), ...turns(0, 10), END]);
    });
    expect({ removed, fewest }).toEqual({ removed: 0, fewest: 20 });
    expect(rows().every((r, i) => r === before[i])).toBe(true);
  });

  it('another working directory opens no other view', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 3), END]);
    const { removed } = await watchRows(async () => s.rerender({ cwd: '/repo/src' }));
    expect(removed).toBe(0);
    expect(s.openTranscriptView).toHaveBeenCalledTimes(1);
  });

  it('a remounted pane (split) shows its log at once, not an empty one', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 10), END]);
    s.rerender({}, 'b');
    expect(rows()).toHaveLength(20);
  });

  it('another session replaces the log', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 10), END]);
    s.rerender({ sessionId: 's2' });
    await waitFor(() => expect(s.handlers).toHaveLength(2));
    await s.open([page(0), ...turns(50, 52), END]);
    expect(rows().map((r) => r.dataset.chatKey)).toEqual([
      'uuid-50',
      'msg_50',
      'uuid-51',
      'msg_51',
    ]);
  });

  it('a stream that drops within its replay changes nothing', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 10), END]);
    const before = rows();
    await s.open([page(0), ...turns(0, 4)]);
    await act(async () => s.handlers.at(-1)!.onClose?.());
    expect(rows()).toEqual(before);
    await s.open([page(0), ...turns(0, 10), END]);
    expect(rows().every((r, i) => r === before[i])).toBe(true);
  });

  it('more turns passed than one replay holds: the pages between are fetched first', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 5), END]);
    const before = rows();
    s.fetchChatHistory.mockResolvedValueOnce({ events: turns(3, 20), before: 9, more: true });
    await s.open([page(60), ...turns(20, 30), END]);
    await waitFor(() => expect(rows()).toHaveLength(60));
    expect(
      rows()
        .slice(0, 10)
        .every((r, i) => r === before[i])
    ).toBe(true);
    expect(s.fetchChatHistory).toHaveBeenCalledWith('c1', 60);
  });

  it('a page that fails on the way is asked for again: the shown log stays', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 5), END]);
    const before = rows();
    s.fetchChatHistory
      .mockRejectedValueOnce(new Error('502'))
      .mockResolvedValueOnce({ events: turns(3, 20), before: 9, more: true });
    await s.open([page(60), ...turns(20, 30), END]);
    await waitFor(() => expect(rows()).toHaveLength(60), { timeout: 4000 });
    expect(rows()[0]).toBe(before[0]);
  });

  it('a long gap is closed over many pages', async () => {
    const s = setup();
    await s.open([page(0), ...turns(0, 5), END]);
    const before = rows();
    // turns 160..180 come with the replay, seven pages of 20 lead back to what is shown
    s.fetchChatHistory.mockImplementation(async (_id: string, at: number) => ({
      events: turns(at - 20, at),
      before: at - 20,
      more: at > 20,
    }));
    await s.open([page(160), ...turns(160, 180), END]);
    await waitFor(() => expect(rows()).toHaveLength(360));
    expect(rows()[0]).toBe(before[0]);
  });

  it('an older page that arrives after a change of session stays out of the new log', async () => {
    const s = setup();
    let arrive!: (page: unknown) => void;
    s.fetchChatHistory.mockReturnValueOnce(new Promise((r) => (arrive = r)));
    await s.open([page(60), ...turns(20, 22), END]);
    expect(s.fetchChatHistory).toHaveBeenCalledWith('c1', 60);
    s.rerender({ sessionId: 's2' });
    await waitFor(() => expect(s.handlers).toHaveLength(2));
    await s.open([page(0), ...turns(50, 52), END]);
    await act(async () => arrive({ events: turns(10, 20), before: 0, more: false }));
    expect(rows().map((r) => r.dataset.chatKey)).toEqual([
      'uuid-50',
      'msg_50',
      'uuid-51',
      'msg_51',
    ]);
  });

  it('a pending page of the old session does not hold up older turns of the new one', async () => {
    const s = setup();
    let arrive!: (page: unknown) => void;
    s.fetchChatHistory.mockReturnValueOnce(new Promise((r) => (arrive = r)));
    await s.open([page(60), ...turns(20, 22), END]);
    s.rerender({ sessionId: 's2' });
    await waitFor(() => expect(s.handlers).toHaveLength(2));
    s.fetchChatHistory.mockResolvedValueOnce({ events: turns(45, 50), before: 0, more: false });
    await s.open([page(40), ...turns(50, 52), END]);
    await waitFor(() => expect(s.fetchChatHistory).toHaveBeenCalledWith('c2', 40));
    expect(s.fetchChatHistory).not.toHaveBeenCalledWith('c2', 60); // the old session's cursor
    await waitFor(() => expect(rows()).toHaveLength(14));
    await act(async () => arrive({ events: turns(10, 20), before: 0, more: false }));
    expect(rows()).toHaveLength(14);
  });
});

describe('mergeReplay', () => {
  const loaded = prependNew(foldReplay([page(30), ...turns(10, 20)]), {
    events: turns(0, 10),
    before: 0,
    more: false,
  });

  it('keeps older pages in front, their keys and the cursor of the same view', () => {
    const merged = mergeReplay(loaded, foldReplay([page(33), ...turns(11, 21)]), true)!;
    expect(merged.messages).toHaveLength(63);
    expect(merged.messages.slice(0, 60)).toEqual(loaded.messages);
    expect(merged.messages.slice(0, 60).every((m, i) => m === loaded.messages[i])).toBe(true);
    expect(merged.older).toEqual(loaded.older);
    expect(new Set(merged.messages.map((m) => m.key)).size).toBe(63);
  });

  it('another view counts anew: its cursor counts, loaded turns come only once', () => {
    const merged = mergeReplay(loaded, foldReplay([page(45), ...turns(15, 20)]), false)!;
    expect(merged.older?.before).toBe(45);
    const next = prependNew(merged, { events: turns(5, 15), before: 15, more: true });
    expect(next.messages).toEqual(loaded.messages);
    expect(next.older?.before).toBe(15);
  });

  it('nothing new: the same state', () => {
    const state = foldReplay([page(30), ...turns(10, 20)]);
    expect(mergeReplay(state, foldReplay([page(30), ...turns(10, 20)]), true)).toBe(state);
  });

  it('nothing in common: null', () => {
    expect(mergeReplay(loaded, foldReplay([page(90), ...turns(40, 50)]), true)).toBeNull();
  });
});
