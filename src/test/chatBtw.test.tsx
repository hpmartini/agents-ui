// BTW tab: saved /btw answers in the artifacts window, opened by its button, a tab or a request
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { ChatArtifactsModal, type ArtifactsTab } from '../components/AgentsView/Chat/ChatArtifacts';
import { ChatBtwButton, useBtwEntries } from '../components/AgentsView/Chat/ChatBtw';
import type { AgentsTransport, BtwEntry, ChatArtifacts } from '../transport';
import { notifyBtwSaved, onBtwTabRequest, requestBtwTab } from '../utils/btwEvents';
import { renderWithAgents, testTransport } from './agents';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const entry = (id: string, at: number, over: Partial<BtwEntry> = {}): BtwEntry => ({
  id,
  question: `question ${id}`,
  answer: `answer ${id}`,
  more: false,
  at,
  ...over,
});

const api = (
  fetchBtw: (id: string) => Promise<BtwEntry[]>
): NonNullable<AgentsTransport['artifacts']> => ({
  fetchChatArtifacts: vi.fn(async (): Promise<ChatArtifacts> => ({ pages: [], files: [] })),
  fetchChatArtifactContent: vi.fn(async () => ({ path: '', content: '', size: 0, mtime: 1 })),
  fetchBtw: vi.fn(fetchBtw),
  saveBtw: vi.fn(async () => {}),
});

/** Button plus window the way the chat footer wires them */
let sessionSeq = 0;
/** Each render a fresh session: the hook keeps the last list per session */
function Harness({ chatId = 'chat-1' }: { chatId?: string | null }) {
  const [sessionId] = useState(() => `sess-${++sessionSeq}`);
  const btw = useBtwEntries(sessionId);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ArtifactsTab>('artifacts');
  return (
    <>
      <ChatBtwButton
        btw={btw}
        onOpen={() => {
          setTab('btw');
          setOpen(true);
        }}
      />
      {open && (
        <ChatArtifactsModal
          chatId={chatId}
          cwd="/w/app"
          title="agent"
          artifacts={{ pages: [], files: [] }}
          btwSessionId={sessionId}
          tab={tab}
          onTab={setTab}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const renderWith = (artifacts: NonNullable<AgentsTransport['artifacts']>, ui = <Harness />) =>
  renderWithAgents(ui, { transport: testTransport({ artifacts }) });

describe('BTW tab', () => {
  it('button counts the answers and opens the window on the BTW tab, newest first', async () => {
    renderWith(api(async () => [entry('old', 1000), entry('new', 2000, { more: true })]));
    const button = await screen.findByRole('button', { name: /BTW/ });
    await waitFor(() => expect(button.textContent).toBe('BTW2'));
    fireEvent.click(button);
    expect(screen.getByRole('tab', { name: 'BTW' }).getAttribute('aria-selected')).toBe('true');
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining('question new'),
      expect.stringContaining('question old'),
    ]);
    expect(options[0].textContent).toContain('partial');
    // newest is shown; arrow down selects the older one
    expect(screen.getByRole('tabpanel').textContent).toContain('answer new');
    fireEvent.keyDown(screen.getByRole('listbox', { name: 'BTW' }), { key: 'ArrowDown' });
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toContain('answer old');
  });

  it('shows the answer as the screen showed it: line breaks kept, no markdown re-render', async () => {
    renderWith(api(async () => [entry('a', 1, { answer: 'Pinguin\n\n1\n2\n**x**' })]));
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    const answer = screen.getByTestId('btw-answer');
    expect(answer.textContent).toBe('Pinguin\n\n1\n2\n**x**');
    expect(answer.className).toContain('whitespace-pre-wrap');
  });

  it('arrow keys move between the Artifacts and BTW tabs', async () => {
    renderWith(api(async () => [entry('a', 1)]));
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    const btwTab = screen.getByRole('tab', { name: 'BTW' });
    fireEvent.keyDown(btwTab, { key: 'ArrowLeft' });
    const artifactsTab = screen.getAllByRole('tab').find((t) => t !== btwTab)!;
    expect(artifactsTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('listbox', { name: 'BTW' })).toBeNull();
  });

  it('empty and error states', async () => {
    const { unmount } = renderWith(api(async () => []));
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    expect(await screen.findByText(/No \/btw answers yet/)).toBeTruthy();
    unmount();
    renderWith(api(async () => Promise.reject(new Error('down'))));
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load');
  });

  it('a pane without a chat subscription still opens the BTW tab', async () => {
    renderWith(
      api(async () => [entry('a', 1)]),
      <Harness chatId={null} />
    );
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    expect(screen.getByRole('tab', { name: 'BTW' }).getAttribute('aria-selected')).toBe('true');
  });

  it('a saved capture reloads the list', async () => {
    let entries = [entry('a', 1)];
    const artifacts = api(async () => entries);
    renderWith(artifacts);
    const button = await screen.findByRole('button', { name: /BTW/ });
    await waitFor(() => expect(button.textContent).toBe('BTW1'));
    entries = [...entries, entry('b', 2)];
    act(() => notifyBtwSaved('other-session'));
    act(() => notifyBtwSaved(`sess-${sessionSeq}`));
    await waitFor(() => expect(button.textContent).toBe('BTW2'));
    expect(artifacts.fetchBtw).toHaveBeenCalledTimes(2);
  });

  it('no button without a btw store in the host', () => {
    const { fetchBtw: _f, saveBtw: _s, ...withoutBtw } = api(async () => []);
    renderWith(withoutBtw);
    expect(screen.queryByRole('button', { name: /BTW/ })).toBeNull();
  });
});

describe('btw tab requests', () => {
  it('a request before the chat view mounted fires once on subscribe, only for its pane', () => {
    requestBtwTab('pane-a');
    const other = vi.fn();
    const offOther = onBtwTabRequest('pane-b', other);
    const open = vi.fn();
    const off = onBtwTabRequest('pane-a', open);
    expect(open).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    requestBtwTab('pane-a');
    expect(open).toHaveBeenCalledTimes(2);
    off();
    offOther();
  });

  it('without a pane there is no input: nothing could send it', async () => {
    renderWith(api(async () => [entry('a', 1000)]));
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    expect(screen.queryByRole('textbox', { name: 'Ask /btw' })).toBeNull();
  });

  it('a question whose answer was never captured says so and has nothing to copy', async () => {
    renderWith(api(async () => [entry('a', 1000, { answer: '', missing: true })]));
    fireEvent.click(await screen.findByRole('button', { name: /BTW/ }));
    expect((await screen.findByRole('option')).textContent).toContain('Answer not recorded');
    expect(screen.getByText(/was never recorded/)).toBeTruthy();
    expect(screen.queryByTestId('btw-answer')).toBeNull();
    expect(screen.queryByRole('button', { name: /copy/i })).toBeNull();
  });
});
