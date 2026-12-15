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
  connected: true,
  input: null as string | null,
  opens: false,
}));
vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  usePaneConnected: () => pty.connected,
  // the overlay covers the input: the lowest `❯` row is then an older message
  panePromptInput: () => (pty.overlay > 0 ? 'an older message' : pty.input),
  paneSuggestion: () => null,
  // the overlay shows until Esc closes it
  paneBtwOverlay: () => (pty.overlay > 0 ? parseBtwOverlay(pty.pending ? PENDING : OVERLAY) : null),
  pressKeys: (_id: string, keys: string) => {
    pty.log.push(`keys:${JSON.stringify(keys)}`);
    if (keys === '\x1b' && !pty.stuck) pty.overlay = 0;
    return true;
  },
  typeIntoPane: (_id: string, text: string) => {
    pty.log.push(`type:${text}`);
    if (pty.opens && text === '/btw') pty.overlay = 1;
    return true;
  },
}));

afterEach(() => {
  localStorage.clear();
  pty.log.length = 0;
  pty.overlay = 0;
  pty.stuck = false;
  pty.pending = false;
  pty.connected = true;
  pty.input = null;
  pty.opens = false;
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

const saveBtw = vi.fn(async () => {});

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
          saveBtw,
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

describe('the BTW tab of a connected pane', () => {
  const open = async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /^BTW/ }));
    return screen.getByRole('textbox', { name: 'Ask /btw' }) as HTMLInputElement;
  };
  const submit = (input: HTMLElement, text: string) => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.submit(input.closest('form')!);
  };
  const running = () => document.querySelector('[data-btw-run]')?.textContent ?? '';

  it('shows a question sent from the composer as running', async () => {
    const input = mount();
    send(input, '/btw how long is it?');
    await waitFor(() => expect(running()).toContain('how long is it?'));
    expect(running()).toContain('Claude is answering…');
  });

  it('shows a question typed in the terminal as running while its answer is written', async () => {
    pty.overlay = 1;
    pty.pending = true;
    await open();
    await waitFor(() => expect(running()).toContain('Claude is answering…'));
  });

  it('its input sends the question as /btw and empties itself', async () => {
    const input = await open();
    submit(input, 'what is y?');
    await waitFor(() => expect(pty.log).toEqual(['type:/btw what is y?']));
    await waitFor(() => expect(input.value).toBe(''));
    expect(running()).toContain('what is y?');
  });

  it('says why it cannot send while an answer is being written', async () => {
    const input = await open();
    submit(input, 'what is y?');
    await waitFor(() => expect(input.value).toBe(''));
    submit(input, 'and z?');
    expect(await screen.findByText(/still writing the \/btw answer/)).toBeTruthy();
    expect(pty.log).toEqual(['type:/btw what is y?']);
    expect(input.value).toBe('and z?');
  });

  it('says so when the terminal is not connected', async () => {
    pty.connected = false;
    const input = await open();
    submit(input, 'what is y?');
    expect(pty.log).toEqual([]);
    const ask = screen.getByRole('button', { name: 'Ask' }) as HTMLButtonElement;
    expect(ask.disabled).toBe(true);
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toMatch(
      /not connected/i
    );
  });

  it('asks past an answer still open in the terminal', async () => {
    const input = await open();
    pty.overlay = 1;
    submit(input, 'what is y?');
    await waitFor(() => expect(pty.log).toEqual(['keys:"\\u001b"', 'type:/btw what is y?']));
  });

  it('never appends to text waiting in the terminal input', async () => {
    const input = await open();
    pty.input = 'half a prompt';
    submit(input, 'what is y?');
    expect((await screen.findByRole('alert')).textContent).toMatch(/unsent text/);
    expect(pty.log).toEqual([]);
    expect(input.value).toBe('what is y?');
  });

  it('loads what Claude Code still holds', async () => {
    saveBtw.mockClear();
    pty.opens = true;
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Load from terminal' }));
    await waitFor(() => expect(saveBtw).toHaveBeenCalled(), { timeout: 4000 });
    expect(pty.log[0]).toBe('type:/btw');
    await waitFor(() => expect(pty.overlay).toBe(0), { timeout: 4000 });
  });

  it('says so when Claude Code holds none', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Load from terminal' }));
    expect((await screen.findByRole('alert', {}, { timeout: 8000 })).textContent).toMatch(
      /holds no \/btw answers/
    );
  }, 10_000);
});
