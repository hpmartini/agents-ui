import { describe, expect, it } from 'vitest';
import { groupAnswers, type ChatMessage } from '../utils/chatEvents';
import {
  heldByThread,
  noAnswerSince,
  routeThreads,
  threadTag,
  unreadCount,
  visibleThreadTabs,
  type ChatThread,
} from '../utils/chatThreads';

const T0 = Date.parse('2026-11-24T09:00:00Z');
const min = (n: number) => T0 + n * 60_000;
const iso = (n: number) => new Date(min(n)).toISOString();

const thread = (id: string, project: string, extra: Partial<ChatThread> = {}): ChatThread => ({
  id,
  tag: threadTag({ project, task: 'Checkout' }),
  name: { project, task: 'Checkout' },
  createdAt: min(0),
  readAt: min(0),
  agents: [],
  closed: false,
  ...extra,
});
const shop = thread('t1', 'Shop');
const pay = thread('t2', 'Pay');

let n = 0;
const user = (text: string, ts?: number): ChatMessage => ({
  kind: 'user',
  key: `u${n++}`,
  text,
  ...(ts ? { ts } : {}),
});
const steps = (ts?: number): ChatMessage => ({
  kind: 'assistant',
  key: `a${n++}`,
  streaming: false,
  blocks: [{ type: 'tool' as const, id: `x${n}`, name: 'Bash', input: {} }],
  ...(ts ? { ts } : {}),
});
const result = (ok: boolean): ChatMessage => ({
  kind: 'result',
  key: `r${n++}`,
  ok,
  subtype: ok ? 'success' : 'error_during_execution',
  durationMs: 1000,
} as ChatMessage);

describe('a turn without text keeps its tool steps and its failure', () => {
  it('a turn of tool steps stays in its thread (the pills read its steps)', () => {
    const r = routeThreads(
      groupAnswers([user('[Thread: Shop · Checkout]\nrun it', min(1)), steps(min(2))]),
      [shop]
    );
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
  });

  it('a turn of tool steps stays in the main chat', () => {
    const r = routeThreads(groupAnswers([user('status?', min(1)), steps(min(2))]), [shop]);
    expect(r.main.filter((i) => i.kind === 'answer')).toHaveLength(1);
  });

  it('a failed turn without text stays, so its failure mark shows', () => {
    const r = routeThreads(
      groupAnswers([
        user('[Thread: Shop · Checkout]\nrun it', min(1)),
        { kind: 'assistant', key: 'af', streaming: false, blocks: [], ts: min(2) },
        result(false),
      ]),
      [shop]
    );
    expect(r.byThread.get('t1')?.map((i) => i.kind)).toEqual(['user', 'answer']);
  });

  it('a tool-only turn is no reply: the own message stays unanswered and nothing is unread', () => {
    const items = routeThreads(
      groupAnswers([user('[Thread: Shop · Checkout]\nrun it', min(1)), steps(min(2))]),
      [shop]
    ).byThread.get('t1')!;
    expect(noAnswerSince(items)).toBe(min(1));
    expect(unreadCount(items, 0)).toBe(0);
  });
});

describe('a held message resolves like a delivered one', () => {
  const header = '[from agent omp-aaaa0000-0000 "worker" via orkumo send]';
  const heldOf = (text: string, at = 5) => ({ id: 'h1', text, source: 'agent', createdAt: iso(at) });
  const deliveredTab = (text: string, threads: ChatThread[], overrides?: Parameters<typeof routeThreads>[4]) => {
    const r = routeThreads(groupAnswers([user(text, min(5))]), threads, true, undefined, overrides);
    return [...r.byThread].find(([, items]) => items.length)?.[0] ?? 'main';
  };

  it('the sender header comes first, the thread tag after it', () => {
    const text = `${header}\n${shop.tag}\ndone`;
    expect(heldByThread([heldOf(text)], [shop]).get('t1')).toHaveLength(1);
    expect(deliveredTab(text, [shop])).toBe('t1');
  });

  it('follows a merge to the thread that survives', () => {
    const overrides = { entries: {}, merged: { t1: 't2' } };
    const text = `${header}\n${shop.tag}\ndone`;
    const map = heldByThread([heldOf(text)], [shop, pay], overrides);
    expect(map.get('t2')).toHaveLength(1);
    expect(map.has('t1')).toBe(false);
    expect(deliveredTab(text, [shop, pay], overrides)).toBe('t2');
  });

  it('a bound sender without a tag goes to its thread', () => {
    const bound = thread('t3', 'Docs', { agents: ['omp-aaaa0000-0000'] });
    const text = `${header}\n\ndone`;
    expect(heldByThread([heldOf(text)], [bound]).get('t3')).toHaveLength(1);
    expect(deliveredTab(text, [bound])).toBe('t3');
  });

  it('a message of nobody stays in the main chat', () => {
    expect(heldByThread([heldOf('just a note')], [shop]).get('main')).toHaveLength(1);
  });
});

describe('the tab strip keeps the threads the user can reach', () => {
  const auto = thread('t9', 'Auto', { autoName: true });
  const none = new Map();
  it('an unused automatic thread stays out', () => {
    expect(visibleThreadTabs([auto], none)).toEqual([]);
  });
  it('the open one stays', () => {
    expect(visibleThreadTabs([auto], none, { active: 't9' })).toEqual([auto]);
  });
  it('one opened from an answer stays', () => {
    const opened = { ...auto, parentKey: 'a1' };
    expect(visibleThreadTabs([opened], none)).toEqual([opened]);
  });
  it('one with a held message stays', () => {
    expect(visibleThreadTabs([auto], none, { held: new Map([['t9', [{}]]]) })).toEqual([auto]);
  });
  it('a thread the user created stays after a reload, an equally fresh automatic one does not', () => {
    const user = { ...auto, id: 'u1', createdBy: 'user' as const, createdAt: Date.now() };
    const automatic = { ...auto, id: 'a1', createdAt: Date.now() };
    expect(visibleThreadTabs([user, automatic], none).map((t) => t.id)).toEqual(['u1']);
  });
});
