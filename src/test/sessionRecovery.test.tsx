import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { AgentsView } from '../components/AgentsView/AgentsView';
import { createMockTransport } from '../transports/mock';
import { renderWithAgents, testHost } from './agents';
import { mockRow as row } from './agentsView';

// #47: the stream drops and comes back, a send loses its answer. #51: what was typed, focused and
// selected survives a view switch and a remount. Synthetic data only: everything runs in the mock
// transport, nothing leaves the process (`bun run test src/test/sessionRecovery.test.tsx`).

const ROWS = [row('one'), row('two')];
const view = (active = true) => <AgentsView active={active} apps={[]} />;

function open(mock = createMockTransport(ROWS)) {
  return { mock, ...renderWithAgents(view(), { transport: mock, host: testHost() }) };
}
const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[role="option"][data-session-id="${id}"]`)!;
const selected = () =>
  [...document.querySelectorAll('[role="option"][data-session-id][aria-selected="true"]')].map(
    (el) => el.getAttribute('data-session-id')
  );
/** The peek panel is mounted twice (beside the list, full screen on phones); CSS shows one */
const reply = () => screen.getAllByLabelText<HTMLInputElement>('Reply to session')[0];
const peek = async (id: string) => {
  await waitFor(() => expect(rowOf(id)).toBeTruthy());
  fireEvent.click(rowOf(id));
  fireEvent.keyDown(rowOf(id), { key: ' ' });
  await waitFor(() => expect(reply()).toBeTruthy());
};
const type = (text: string) => fireEvent.change(reply(), { target: { value: text } });
const enter = async () => {
  fireEvent.keyDown(reply(), { key: 'Enter' });
  await act(async () => {});
};

beforeEach(() => {
  localStorage.clear();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.scrollTo = () => {};
});
afterEach(cleanup);

describe('the list stream', () => {
  it('a drop and a reconnect keep one subscription and the selected session; unmount releases it', async () => {
    const { mock, unmount } = open();
    await waitFor(() => expect(rowOf('two')).toBeTruthy());
    fireEvent.click(rowOf('two'));
    expect(selected()).toEqual(['two']);
    const before = mock.listeners();
    expect(before.open).toBe(1);
    act(() => mock.disconnect());
    act(() => mock.setAgents([row('zero'), ...ROWS]));
    expect(rowOf('zero')).toBeNull();
    act(() => mock.reconnect());
    await waitFor(() => expect(rowOf('zero')).toBeTruthy());
    expect(selected()).toEqual(['two']);
    expect(mock.listeners()).toEqual(before);
    unmount();
    expect(mock.listeners().open).toBe(0);
  });
});

describe('a reply whose answer got lost', () => {
  it('shows an unresolved delivery and sends again only on the explicit button', async () => {
    const { mock } = open();
    await peek('one');
    mock.failSends('lost');
    type('deploy it');
    await enter();
    expect(screen.getAllByRole('alert')[0].textContent).toMatch(/may have arrived/);
    expect(mock.sent).toEqual([{ id: 'one', text: 'deploy it' }]);
    mock.failSends(null);
    await enter();
    await enter();
    expect(mock.sent).toHaveLength(1);
    expect(reply().value).toBe('deploy it');
    fireEvent.click(screen.getAllByRole('button', { name: 'Send again' })[0]);
    await waitFor(() => expect(screen.queryAllByRole('alert')).toEqual([]));
    expect(mock.sent).toHaveLength(2);
    expect(reply().value).toBe('');
  });

  it('stays unresolved after a remount, and "It arrived" clears it without sending', async () => {
    const { mock, unmount } = open();
    await peek('one');
    mock.failSends('lost');
    type('deploy it');
    await enter();
    unmount();
    mock.failSends(null);
    open(mock);
    await peek('one');
    expect(screen.getAllByRole('alert')).not.toEqual([]);
    await enter();
    expect(mock.sent).toHaveLength(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'It arrived' })[0]);
    expect(screen.queryAllByRole('alert')).toEqual([]);
    expect(reply().value).toBe('');
    expect(mock.sent).toHaveLength(1);
  });

  it('a refused send is no unresolved one: the text stays and Enter tries again', async () => {
    const { mock } = open();
    await peek('one');
    mock.failSends('refused');
    type('deploy it');
    await enter();
    expect(screen.queryAllByRole('alert')).toEqual([]);
    expect(reply().value).toBe('deploy it');
    mock.failSends(null);
    await enter();
    expect(mock.sent).toEqual([{ id: 'one', text: 'deploy it' }]);
  });
});

describe('a host without chat, status or messaging', () => {
  it('lists, reconnects and peeks read-only', async () => {
    const mock = createMockTransport(ROWS);
    const { chat: _chat, messaging: _messaging, ...rest } = mock;
    const { unmount } = renderWithAgents(view(), { transport: rest, host: testHost() });
    await waitFor(() => expect(rowOf('one')).toBeTruthy());
    act(() => mock.disconnect());
    act(() => mock.reconnect());
    fireEvent.click(rowOf('one'));
    fireEvent.keyDown(rowOf('one'), { key: ' ' });
    await waitFor(() => expect(document.querySelector('[data-peek-panel]')).toBeTruthy());
    expect(screen.queryAllByLabelText('Reply to session')).toEqual([]);
    expect(mock.listeners().open).toBe(1);
    unmount();
    expect(mock.listeners().open).toBe(0);
  });
});

describe('what was typed, focused and selected', () => {
  it('each session keeps its own reply draft over closing, switching and a remount', async () => {
    const { mock, unmount } = open();
    await peek('one');
    type('for one');
    fireEvent.keyDown(reply(), { key: 'Escape' });
    expect(screen.queryAllByLabelText('Reply to session')).toEqual([]);
    await peek('two');
    expect(reply().value).toBe('');
    type('for two');
    unmount();
    open(mock);
    await peek('one');
    expect(reply().value).toBe('for one');
    fireEvent.keyDown(reply(), { key: 'Escape' });
    await peek('two');
    expect(reply().value).toBe('for two');
    expect(mock.sent).toEqual([]);
  });

  it('a view switch (inactive and back) keeps draft, focus, caret and selected session', async () => {
    const { mock, rerender } = open();
    await peek('two');
    type('half a sentence');
    reply().focus();
    reply().setSelectionRange(2, 6);
    rerender(view(false));
    act(() => mock.setAgents([...ROWS, row('three')]));
    rerender(view(true));
    await waitFor(() => expect(rowOf('three')).toBeTruthy());
    expect(reply().value).toBe('half a sentence');
    expect(document.activeElement).toBe(reply());
    expect([reply().selectionStart, reply().selectionEnd]).toEqual([2, 6]);
    expect(selected()).toEqual(['two']);
    expect(mock.listeners().open).toBe(1);
    expect(mock.sent).toEqual([]);
  });

  it('a broken restoration is noticed: the same check fails once the stored drafts are gone', async () => {
    const draftComesBack = async (between: () => void) => {
      const { mock, unmount } = open();
      await peek('one');
      type('for one');
      unmount();
      between();
      const again = open(mock);
      await peek('one');
      const { value } = reply();
      again.unmount();
      expect(value).toBe('for one');
    };
    await draftComesBack(() => {});
    await expect(draftComesBack(() => localStorage.clear())).rejects.toThrow(/for one/);
  });
});
