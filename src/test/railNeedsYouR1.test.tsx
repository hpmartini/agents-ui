// Review round 1: the rail header and the N key read the same candidates; one activation per click
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AgentList } from '../components/AgentsView/AgentList';
import {
  flattenGroups,
  groupSessions,
  nextNeedsYouSession,
  type NavItem,
} from '../utils/agentSessions';
import type { AgentGrouping, AgentSession } from '../types';

const session = (id: string, displayState: AgentSession['displayState'], extra = {}) =>
  ({
    id,
    sessionId: null,
    kind: 'background',
    cwd: '/home/dev/Orkumo',
    startedAt: 1000,
    name: `agent-${id}`,
    state: 'working',
    pinned: false,
    order: null,
    links: [],
    displayState,
    ...extra,
  }) as AgentSession;

function renderRail(
  sessions: AgentSession[],
  grouping: AgentGrouping,
  collapsed: string[] = [],
  onActivate: (item: NavItem) => void = () => {}
) {
  const items = flattenGroups(groupSessions(sessions, grouping), new Set(collapsed));
  return render(
    <AgentList
      items={items}
      selectedIndex={-1}
      onSelectIndex={() => {}}
      onActivate={onActivate}
      onTogglePeek={() => {}}
      peekId={null}
      openIds={new Set()}
      now={2000}
      grouping={grouping}
      lookup={{}}
      contexts={{}}
      servers={new Map()}
      rowActions={() => []}
      groupActions={() => []}
      collapsedKeys={new Set(collapsed)}
      onOpenIssue={() => {}}
      onOpenPr={() => {}}
    />
  );
}

const header = () => screen.getByText('Agents').parentElement as HTMLElement;

describe('the rail header counts what the rail holds', () => {
  const sessions = [
    session('a', 'needs-input'),
    session('b', 'working'),
    session('c', 'completed'),
  ];

  it('a flat list has no group row and still counts its rows', () => {
    renderRail(sessions, 'none');
    expect(header().textContent).toContain('3');
  });

  it('a flat list offers the N key for its agent that needs you', () => {
    renderRail(sessions, 'none');
    expect(header().querySelector('kbd')?.textContent).toBe('N');
  });

  it('a pinned agent that needs you counts too', () => {
    renderRail([session('p', 'needs-input', { pinned: true }), session('b', 'working')], 'state');
    expect(header().querySelector('kbd')?.textContent).toBe('N');
  });

  it('no candidate, no hint', () => {
    renderRail([session('b', 'working')], 'none');
    expect(header().querySelector('kbd')).toBeNull();
  });
});

describe('the N key finds an agent in a collapsed group, flat list or pinned row', () => {
  it('a collapsed Needs you group still holds its candidate', () => {
    const groups = groupSessions([session('a', 'needs-input'), session('b', 'working')], 'state');
    const items = flattenGroups(groups, new Set(['needs-you']));
    expect(nextNeedsYouSession(items, null)?.id).toBe('a');
  });

  it('a flat list has no header row', () => {
    const groups = groupSessions([session('a', 'needs-input')], 'none');
    expect(nextNeedsYouSession(flattenGroups(groups, new Set()), null)?.id).toBe('a');
  });
});

describe('a Needs you row activates once per double-click', () => {
  const click = (row: HTMLElement) => {
    fireEvent.click(row, { detail: 1 });
    fireEvent.click(row, { detail: 2 });
    fireEvent.doubleClick(row);
  };

  it('a row that needs you: one activation', () => {
    const onActivate = vi.fn();
    renderRail([session('a', 'needs-input')], 'state', [], onActivate);
    click(document.querySelector('[data-session-id]') as HTMLElement);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('another row: the double-click activates, the clicks only select', () => {
    const onActivate = vi.fn();
    renderRail([session('b', 'working')], 'state', [], onActivate);
    click(document.querySelector('[data-session-id]') as HTMLElement);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });
});
