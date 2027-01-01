import { beforeEach, expect, it, vi } from 'vitest';
import { AgentList } from '../components/AgentsView/AgentList';
import { renderWithAgents } from './agents';
import { mockRow } from './agentsView';

beforeEach(() => void (window.HTMLElement.prototype.scrollIntoView = () => {}));

type Items = React.ComponentProps<typeof AgentList>['items'];
const session = mockRow('a');
const group = {
  type: 'group',
  group: { key: 'finished', title: 'Finished', sessions: [session], hidden: [] },
} as unknown as Items[number];
const open = [
  group,
  {
    type: 'session',
    session,
    group: (group as unknown as { group: object }).group,
  } as unknown as Items[number],
];
const folded = [group];

const list = (items: Items, onRevealActive: (id: string) => void) => (
  <AgentList
    items={items}
    selectedIndex={0}
    onSelectIndex={() => {}}
    onActivate={() => {}}
    peekId={null}
    openIds={new Set()}
    activeSessionId="a"
    onRevealActive={onRevealActive}
    now={2000}
    grouping="state"
    contexts={{}}
    servers={new Map()}
    rowActions={() => []}
    groupActions={() => []}
    collapsedKeys={new Set()}
    onOpenPr={() => {}}
  />
);

it('a group the user folds stays folded although it holds the open agent', () => {
  const reveal = vi.fn();
  const { rerender } = renderWithAgents(list(open, reveal));
  rerender(list(folded, reveal));
  expect(reveal).not.toHaveBeenCalled();
});

it('an agent opened while its group is folded is shown, once', () => {
  const reveal = vi.fn();
  const { rerender } = renderWithAgents(list(folded, reveal));
  rerender(list([...folded], reveal));
  expect(reveal).toHaveBeenCalledTimes(1);
  expect(reveal).toHaveBeenCalledWith('a');
});
