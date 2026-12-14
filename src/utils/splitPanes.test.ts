import { describe, it, expect } from 'vitest';
import {
  EMPTY_WORKSPACE,
  browserUrl,
  fillEmpty,
  isEmptyPane,
  isLocalPane,
  migrateWorkspace,
  openBrowserTab,
  openEmptyTab,
  openSession,
  paneViewKey,
  pruneMissing,
  splitEmpty,
  splitView,
  type SplitNode,
  type Workspace,
} from './agentWorkspace';

const open = (...ids: string[]) => ids.reduce(openSession, EMPTY_WORKSPACE);
const tree = (node: SplitNode): string =>
  'pane' in node ? node.pane : `${node.dir}(${node.children.map(tree).join(',')})`;
const activeTab = (ws: Workspace) => ws.tabs.find((t) => t.id === ws.activeTabId)!;

describe('splitEmpty (Cmd+D / Cmd+Shift+D)', () => {
  it('puts an empty pane right of the target and focuses it', () => {
    const ws = splitEmpty(open('a'), 'a', 'right');
    const tab = activeTab(ws);
    expect(tree(tab.root)).toBe('row(a,empty:1)');
    expect(tab.activeSessionId).toBe('empty:1');
    expect(isEmptyPane(tab.activeSessionId)).toBe(true);
  });

  it('stacks the empty pane below for the down split', () => {
    expect(tree(activeTab(splitEmpty(open('a'), 'a', 'bottom')).root)).toBe('column(a,empty:1)');
  });

  it('halves only the target inside a split', () => {
    const ws = splitEmpty(splitEmpty(open('a'), 'a', 'right'), 'a', 'bottom');
    expect(tree(activeTab(ws).root)).toBe('row(column(a,empty:2),empty:1)');
  });

  it('works on every pane kind: browser, shell, view', () => {
    for (const id of ['browser:1:https://x.test/', 'shell:k1:/tmp', 'view:1:board']) {
      expect(tree(activeTab(splitEmpty(open(id), id, 'right')).root)).toBe(`row(${id},empty:1)`);
    }
  });

  it('ignores unknown panes', () => {
    const ws = open('a');
    expect(splitEmpty(ws, 'zz', 'right')).toBe(ws);
  });
});

describe('splitView (shortcut on a view outside the tabs)', () => {
  it('opens a tab with the view and an empty pane beside it', () => {
    const ws = splitView(open('a'), 'board', 'right');
    expect(ws.tabs).toHaveLength(2);
    expect(tree(activeTab(ws).root)).toBe('row(view:1:board,empty:1)');
    expect(paneViewKey('view:1:board')).toBe('board');
    expect(activeTab(ws).activeSessionId).toBe('empty:1');
  });
});

describe('fillEmpty (choice in the empty split)', () => {
  it('replaces the empty pane in place', () => {
    const ws = fillEmpty(splitEmpty(open('a'), 'a', 'right'), 'empty:1', 'view:1:issues');
    expect(tree(activeTab(ws).root)).toBe('row(a,view:1:issues)');
    expect(activeTab(ws).activeSessionId).toBe('view:1:issues');
  });

  it('moves a session that is open in another tab', () => {
    const base = splitEmpty(open('b', 'a'), 'a', 'right');
    const ws = fillEmpty(base, 'empty:1', 'b');
    expect(ws.tabs).toHaveLength(1);
    expect(tree(ws.tabs[0].root)).toBe('row(a,b)');
  });

  it('is a no-op once the empty pane is gone', () => {
    const ws = open('a');
    expect(fillEmpty(ws, 'empty:1', 'b')).toBe(ws);
    expect(fillEmpty(ws, 'a', 'b')).toBe(ws);
  });
});

describe('openBrowserTab / openEmptyTab', () => {
  it('opens an empty browser tab', () => {
    const ws = openBrowserTab(open('a'));
    const id = activeTab(ws).activeSessionId;
    expect(browserUrl(id)).toBe('');
    expect(ws.tabs).toHaveLength(2);
  });

  it('opens a browser tab on a page (a link without its own pane, #I-06)', () => {
    const ws = openBrowserTab(open('a'), 'https://example.com/x?y=1');
    expect(browserUrl(activeTab(ws).activeSessionId)).toBe('https://example.com/x?y=1');
    expect(ws.tabs).toHaveLength(2);
  });

  it('numbers browser panes apart', () => {
    const ws = openBrowserTab(openBrowserTab(EMPTY_WORKSPACE));
    expect(new Set(ws.tabs.flatMap((t) => t.panes)).size).toBe(2);
  });

  it('opens an empty tab without any tab', () => {
    expect(tree(activeTab(openEmptyTab(EMPTY_WORKSPACE)).root)).toBe('empty:1');
  });
});

describe('local panes persist', () => {
  it('survive prune and migration', () => {
    let ws = splitView(open('a'), 'board', 'right');
    ws = openBrowserTab(ws);
    expect(pruneMissing(ws, new Set(['a']))).toEqual(ws);
    expect(migrateWorkspace(JSON.parse(JSON.stringify(ws)))).toEqual(ws);
  });

  it('knows which ids need no session row', () => {
    expect(['empty:1', 'view:2:pulls', 'browser:1:', 'shell:k:/x'].every(isLocalPane)).toBe(true);
    expect(isLocalPane('abc')).toBe(false);
    expect(paneViewKey('view:1:')).toBeNull();
  });
});
