// /btw from the chat composer: an open /btw overlay is closed before typing (Esc only while it
// shows), and sending /btw opens the artifacts window on its BTW tab
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithAgents, testTransport } from './agents';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import type { ChatHandlers } from '../transport';
import type { AgentSession } from '../types';
import { requestBtwTab } from '../utils/btwEvents';
import { parseBtwOverlay } from '../utils/btwOverlay';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const OVERLAY = fixture('btw-overlay-claude-2.1.347.txt');
const PENDING = fixture('btw-pending-claude-2.1.347.txt');

const pty = vi.hoisted(() => ({
  log: [] as string[],
  overlay: 0,
  stuck: false,
  pending: false,
}));
vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  usePaneConnected: () => true,
  paneSuggestion: () => null,
  // the overlay shows until Esc closes it
  paneBtwOverlay: () => (pty.overlay > 0 ? parseBtwOverlay(pty.pending ? PENDING : OVERLAY) : null),
  pressKeys: (_id: string, keys: string) => {
    pty.log.push(`keys:${JSON.stringify(keys)}`);
    if (keys === '\x1b' && !pty.stuck) pty.overlay = 0;
    return true;
  },
  typeIntoPane: (_id: string, text: string) => (pty.log.push(`type:${text}`), true),
}));

afterEach(() => {
  localStorage.clear();
  pty.log.length = 0;
  pty.overlay = 0;
  pty.stuck = false;
  pty.pending = false;
});

const PANE: AgentSession = {
  id: 'p1',
  sessionId: 's1',
  kind: 'background',
  cwd: '/repo',
  startedAt: 1,
  name: 'orchestrator',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'idle',
};

function mount() {
  const fetchBtw = vi.fn(async () => [
    { id: 'b1', question: 'what is x?', answer: 'x is y', more: false, at: 1 },
  ]);
  renderWithAgents(
    <ChatPane
      pane={PANE}
      agent={PANE}
      sessionId="s1"
      active
      focused
      submitKey="mod+enter"
      showSteps={false}
      threadTabs={false}
      onToggleSteps={vi.fn()}
      onFocus={vi.fn()}
      onClose={vi.fn()}
      onShowTerminal={vi.fn()}
    />,
    {
      transport: testTransport({
        threads: {
          fetchThreads: vi.fn(async () => ({ orchestrator: null, threads: [], tasks: [] })),
          createThread: vi.fn(),
          updateThread: vi.fn(),
        },
        artifacts: {
          fetchChatArtifacts: vi.fn(async () => ({ pages: [], files: [] })),
          fetchChatArtifactContent: vi.fn(),
          fetchBtw,
          saveBtw: vi.fn(async () => {}),
        },
        chat: {
          openTranscriptView: vi.fn(async () => ({
            id: 'c1',
            harness: 'claude' as const,
            cwd: '/repo',
            name: 'orchestrator',
            sessionId: 's1',
            model: null,
            running: true,
            startedAt: 1,
          })),
          subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
            h.onEvent({ type: 'result', subtype: 'success', duration_ms: 1 });
            return () => {};
          }),
          fetchChatHistory: vi.fn(),
        },
      }),
    }
  );
  return screen.getByRole('textbox', { name: 'Message' });
}

const send = (input: HTMLElement, text: string) => {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
};

describe('/btw in the chat view', () => {
  it('the footer button opens the window on the BTW tab', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /^BTW/ }));
    expect(screen.getByRole('tab', { name: 'BTW' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText('x is y')).toBeTruthy();
  });

  it('sending /btw types it and opens the BTW tab; a normal prompt does not', async () => {
    const input = mount();
    send(input, 'hello');
    await waitFor(() => expect(pty.log).toEqual(['type:hello']));
    expect(screen.queryByRole('tab', { name: 'BTW' })).toBeNull();
    send(input, '/btw what is x?');
    await waitFor(() => expect(pty.log).toContain('type:/btw what is x?'));
    expect(screen.getByRole('tab', { name: 'BTW' }).getAttribute('aria-selected')).toBe('true');
  });

  it('an open /btw overlay gets Esc before the prompt is typed; without one no Esc', async () => {
    const input = mount();
    pty.overlay = 99;
    send(input, 'next step');
    await waitFor(() => expect(pty.log).toContain('type:next step'));
    expect(pty.log).toEqual(['keys:"\\u001b"', 'type:next step']);
    pty.log.length = 0;
    send(input, 'again');
    await waitFor(() => expect(pty.log).toEqual(['type:again']));
  });

  it('an overlay that stays open after Esc gets no text typed into it (c/f are live keys there)', async () => {
    const input = mount();
    pty.overlay = 99;
    pty.stuck = true;
    send(input, 'copy that');
    await waitFor(() => expect(pty.log.length).toBeGreaterThanOrEqual(2), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 1200));
    expect(pty.log.some((l) => l.startsWith('type:'))).toBe(false);
  });

  it('an answer still being written is not cut off by Esc: the prompt stays a draft', async () => {
    const input = mount();
    pty.overlay = 99;
    pty.pending = true;
    send(input, 'next step');
    expect(await screen.findByText(/still writing the \/btw answer/)).toBeTruthy();
    expect(pty.log).toEqual([]);
    expect((input as HTMLTextAreaElement).value).toBe('next step');
  });

  it('a workspace request (shortcut, Cmd+P) opens the BTW tab of its pane', async () => {
    mount();
    await screen.findByRole('button', { name: /^BTW/ });
    act(() => requestBtwTab('other-pane'));
    expect(screen.queryByRole('tab', { name: 'BTW' })).toBeNull();
    act(() => requestBtwTab('p1'));
    expect(screen.getByRole('tab', { name: 'BTW' }).getAttribute('aria-selected')).toBe('true');
  });
});
