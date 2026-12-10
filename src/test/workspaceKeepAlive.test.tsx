// View switches (Orkumo: another route hides the agents view with `display: none`) must leave the
// panes of a split mounted: a remount drops drafts, scroll, the open thread and the split sizes.
import React, { useEffect, useState } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup } from '@testing-library/react';
import { AgentWorkspace } from '../components/AgentsView/AgentWorkspace';
import type { AgentSession } from '../types';
import type { Workspace } from '../utils/agentWorkspace';
import { readSplitSizes, writeSplitSizes, SPLIT_SIZES_KEY } from '../utils/splitSizes';
import { renderWithAgents } from './agents';

const session = (id: string): AgentSession => ({
  id,
  sessionId: null,
  kind: 'background',
  cwd: '/w/app',
  startedAt: 1,
  name: `agent-${id}`,
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'idle',
});

const WORKSPACE: Workspace = {
  tabs: [
    {
      id: 't1',
      root: {
        id: 's1',
        dir: 'row',
        children: [
          { id: 's2', pane: 'a' },
          { id: 's3', pane: 'b' },
        ],
      },
      panes: ['a', 'b'],
      layout: 'columns',
      activeSessionId: 'a',
    },
  ],
  activeTabId: 't1',
};

// A pane that counts its mounts (a remount would show 2)
const mounts: Record<string, number> = {};
const Probe: React.FC<{ id: string }> = ({ id }) => {
  const [draft] = useState(() => `draft-${id}`);
  useEffect(() => {
    mounts[id] = (mounts[id] ?? 0) + 1;
  }, [id]);
  return <div data-probe={id}>{draft}</div>;
};

// ResizeObserver that the test drives; clientWidth of the workspace body is set per step
let observers: Array<(entries: unknown[]) => void> = [];
let width = 1400;
const OriginalRO = global.ResizeObserver;

beforeEach(() => {
  observers = [];
  width = 1400;
  for (const k of Object.keys(mounts)) delete mounts[k];
  localStorage.removeItem(SPLIT_SIZES_KEY);
  global.ResizeObserver = class {
    cb: (entries: unknown[]) => void;
    constructor(cb: (entries: unknown[]) => void) {
      this.cb = cb;
    }
    observe() {
      observers.push(this.cb);
    }
    unobserve() {}
    disconnect() {
      observers = observers.filter((o) => o !== this.cb);
    }
  } as unknown as typeof ResizeObserver;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  global.ResizeObserver = OriginalRO;
});

const resize = (w: number) =>
  act(() => {
    width = w;
    for (const o of [...observers]) o([]);
  });

function renderWorkspace() {
  const noop = () => {};
  return renderWithAgents(
    <AgentWorkspace
      sessions={[session('a'), session('b')]}
      workspace={WORKSPACE}
      onActivateTab={noop}
      onFocusPane={noop}
      onClosePane={noop}
      onCloseTab={noop}
      onMoveTab={noop}
      onSplit={noop}
      onDetach={noop}
      onSetLayout={noop}
      focusZone="terminal"
      renderCustomPane={(s) => <Probe id={s.id} />}
    />
  );
}

describe('workspace kept alive across view switches', () => {
  it('a hidden workspace (width 0) keeps the panes of a split mounted', () => {
    const { container } = renderWorkspace();
    resize(1400);
    expect(mounts).toEqual({ a: 1, b: 1 });
    // another route: display none
    resize(0);
    // back
    resize(1400);
    expect(mounts).toEqual({ a: 1, b: 1 });
    expect(
      container.querySelector('[data-group]')?.getAttribute('aria-orientation') ?? 'horizontal'
    ).toBe('horizontal');
  });

  it('a window too narrow for two panes stacks them without a remount', () => {
    renderWorkspace();
    resize(1400);
    resize(600);
    resize(1400);
    expect(mounts).toEqual({ a: 1, b: 1 });
  });
});

describe('split sizes', () => {
  it('reads back what was written, only for the same panels', () => {
    writeSplitSizes('g1', { p1: 30, p2: 70 });
    expect(readSplitSizes('g1', ['p1', 'p2'])).toEqual({ p1: 30, p2: 70 });
    expect(readSplitSizes('g1', ['p1', 'p3'])).toBeUndefined();
    expect(readSplitSizes('g2', ['p1', 'p2'])).toBeUndefined();
  });

  it('keeps only the newest groups', () => {
    for (let i = 0; i < 70; i++) writeSplitSizes(`g${i}`, { a: 50, b: 50 });
    const stored = JSON.parse(localStorage.getItem(SPLIT_SIZES_KEY) ?? '{}');
    expect(Object.keys(stored)).toHaveLength(60);
    expect(stored.g0).toBeUndefined();
    expect(stored.g69).toBeDefined();
  });

  it('survives broken storage content', () => {
    localStorage.setItem(SPLIT_SIZES_KEY, '{nope');
    expect(readSplitSizes('g1', ['a'])).toBeUndefined();
    writeSplitSizes('g1', { a: 100 });
    expect(readSplitSizes('g1', ['a'])).toEqual({ a: 100 });
  });
});
