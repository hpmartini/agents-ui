// Review round 1: pills keep their fit when a label grows; a Monitor call is a "Watch" pill
import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithAgents } from './agents';
import { initialChatState, reduceChat, type ChatState } from '../utils/chatEvents';
import { chatPills } from '../utils/chatActivity';
import { ChatActivity } from '../components/AgentsView/Chat/ChatActivity';

const tool = (id: string, name: string, input: Record<string, unknown>, ts?: number) => ({
  type: 'assistant',
  ...(ts === undefined ? {} : { ts }),
  message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] },
});
const result = (id: string, content: string, isError = false) => ({
  type: 'user',
  message: {
    content: [{ type: 'tool_result', tool_use_id: id, content, ...(isError ? { is_error: true } : {}) }],
  },
});
const user = (text: string) => ({ type: 'devorbit_user', text });
const fold = (events: unknown[]): ChatState =>
  events.reduce<ChatState>(reduceChat, initialChatState);

// as Claude Code 2.1 writes a Monitor call and its receipt
const MONITOR = (id: string, description: string, ts?: number) => [
  tool('mon', 'Monitor', { command: 'tail -n0 -f build.log | grep -E --line-buffered "FAIL|ok"', description, timeout_ms: 300000 }, ts),
  result(
    'mon',
    `Monitor started (task ${id}, expires in 5m unless the source ends first; you get one notice at expiry — re-arm if you still need the watch). You will be notified on each event.`
  ),
];

describe('a Monitor call is a Watch pill', () => {
  it('chatPills names it with its task id, its description and a running state', () => {
    const s = fold([user('go'), ...MONITOR('bnikif2zg', 'build log', 5)]);
    const [pill] = chatPills(s.messages);
    expect(pill).toMatchObject({
      kind: 'monitor',
      id: 'bnikif2zg',
      name: 'build log',
      status: 'running',
    });
  });

  it('ends with its task notification and fails with its tool error', () => {
    const s = fold([user('go'), ...MONITOR('bnikif2zg', 'build log')]);
    expect(chatPills(s.messages, {}, ['bnikif2zg'])[0].status).toBe('done');
    const bad = fold([
      user('go'),
      tool('mon', 'Monitor', { command: 'x', description: 'broken' }),
      result('mon', 'no such source', true),
    ]);
    expect(chatPills(bad.messages)[0].status).toBe('failed');
  });

  it('shows the pill and its card from the transcript events to the screen', () => {
    const s = fold([user('go'), ...MONITOR('bnikif2zg', 'build log')]);
    renderWithAgents(<ChatActivity chatId="c1" messages={s.messages} sub={{}} busy={false} />);
    expect(screen.getByText('Watch')).toBeTruthy();
    expect(screen.getByText('build log')).toBeTruthy();
    expect(screen.getByText('running')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Watch/ }));
    const card = screen.getByRole('region');
    expect(card.textContent).toContain('tail -n0 -f build.log');
    expect(card.textContent).toMatch(/running/);
  });
});

describe('the pill row remeasures when a label grows', () => {
  const widths: Record<string, number> = {};
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-03T10:00:00Z') });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      }
    );
    // layout by text: 8px a character, 6px between the pills, a row of the width in `widths.row`
    const pillBox = (el: HTMLElement) => el.tagName === 'BUTTON' && el.hasAttribute('aria-expanded');
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return pillBox(this) ? (this.textContent ?? '').length * 8 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
      configurable: true,
      get(this: HTMLElement) {
        let left = 0;
        for (let p = this.previousElementSibling as HTMLElement | null; p; p = p.previousElementSibling as HTMLElement | null)
          left += p.offsetWidth + 6;
        return left;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('overflow-hidden') ? widths.row : 0;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    // @ts-expect-error -- restore the prototype's own layout getters
    delete HTMLElement.prototype.offsetWidth;
    // @ts-expect-error -- see above
    delete HTMLElement.prototype.offsetLeft;
    // @ts-expect-error -- see above
    delete HTMLElement.prototype.clientWidth;
  });

  it('a status that grows to "running · 1m" pushes the last pill behind "+1 more"', () => {
    const started = Date.now() - 50_000;
    const s = fold([
      user('go'),
      tool('a', 'Bash', { command: 'one', run_in_background: true }, started),
      result('a', 'Command running in background with ID: a1'),
      tool('b', 'Bash', { command: 'two', run_in_background: true }, started),
      result('b', 'Command running in background with ID: b1'),
    ]);
    const base = 'Shellonerunning'.length * 8 + 6 + 'Shelltworunning'.length * 8;
    widths.row = base + 2;
    renderWithAgents(<ChatActivity chatId="c1" messages={s.messages} sub={{}} busy={false} />);
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
    // a minute passes: both labels read "running · 1m"
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole('button', { name: /\+?1 more|more/ })).toBeTruthy();
  });
});
