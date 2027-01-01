// AgentTerminal against the transport: the PTY comes from `pty.attach` / `pty.shell`, optional
// groups (ghostty, targets, files) only add their actions.
import React from 'react';
import { describe, it, expect, vi, type Mock } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { AgentSession } from '../types';
import type { AgentsTransport, PtySocket } from '../transport';
import { renderWithAgents, testHost, testTransport } from './agents';
import { registerShellBrowser } from '../utils/links';
import {
  AgentTerminal,
  reattachPane,
  typeIntoPane,
  usePaneStartFailure,
} from '../components/AgentsView/AgentTerminal';

// xterm needs a canvas and real layout: a stand-in that records what reaches it
const terminals = vi.hoisted(() => [] as { write: Mock; options: Record<string, unknown> }[]);
vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    element: HTMLElement | undefined;
    options: Record<string, unknown>;
    write = vi.fn();
    // xterm brackets a paste only in the mode it saw switched on: this one never saw it
    paste = vi.fn();
    constructor(options: Record<string, unknown>) {
      this.options = { ...options };
      terminals.push(this);
    }
    loadAddon() {}
    registerLinkProvider() {}
    open(container: HTMLElement) {
      this.element = document.createElement('div');
      container.appendChild(this.element);
    }
    onData() {}
    onResize() {}
    reset() {}
    focus() {}
    dispose() {}
  },
}));
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
  },
}));
vi.mock('@xterm/addon-web-links', () => ({
  WebLinksAddon: class {
    constructor(activate: (event: MouseEvent, uri: string) => void) {
      links.activate = activate;
    }
  },
}));
// the handler a click on a plain-text URL reaches
const links = vi.hoisted(() => ({ activate: (_event: MouseEvent, _uri: string) => {} }));
vi.mock('@xterm/addon-image', () => ({ ImageAddon: class {} }));
vi.mock('../utils/terminalLinkStyle', () => ({ styleTerminalLinks: () => ({ dispose() {} }) }));
vi.mock('../utils/terminalKeys', () => ({ attachTerminalKeys: () => {} }));

const session = (id: string, over: Partial<AgentSession> = {}): AgentSession => ({
  id,
  sessionId: null,
  kind: 'background',
  cwd: '/w/app',
  startedAt: 0,
  name: 'worker',
  state: null,
  pinned: false,
  order: null,
  links: [],
  displayState: 'idle',
  ...over,
});

function fakeSocket() {
  return {
    readyState: 0,
    send: vi.fn(),
    close: vi.fn(),
    onopen: null as (() => void) | null,
    onmessage: null as ((event: { data: string }) => void) | null,
    onclose: null as (() => void) | null,
    onerror: null as (() => void) | null,
  };
}

function setup(id: string, overrides: Partial<AgentsTransport> = {}, host = testHost()) {
  const socket = fakeSocket();
  const attach = vi.fn(() => socket as unknown as PtySocket);
  const transport = testTransport({ ...overrides, pty: { attach, ...overrides.pty } });
  renderWithAgents(
    <AgentTerminal
      session={session(id)}
      visible
      active
      focused={false}
      onFocus={() => {}}
      onClose={() => {}}
      onPeek={() => {}}
    />,
    { transport, host }
  );
  return { socket, attach, transport, host };
}

describe('AgentTerminal', () => {
  it('only pty.attach: attaches through the transport and is a plain working terminal', async () => {
    const { socket, attach } = setup('t-plain');
    expect(attach).toHaveBeenCalledWith({ cwd: '/w/app', cols: 80, rows: 24, id: 't-plain' });
    // theme from the --agents-* variables (defaults here), not a host's options
    const terminal = terminals.at(-1)!;
    expect(terminal.options.fontFamily).toContain('Nerd Font');
    expect(screen.queryByRole('button', { name: 'Open in Ghostty' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'UI view' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Disconnected' })).toBeInTheDocument();

    act(() => {
      socket.readyState = WebSocket.OPEN;
      socket.onopen?.();
    });
    await waitFor(() => expect(screen.getByRole('img', { name: 'Connected' })).toBeInTheDocument());
    act(() => socket.onmessage?.({ data: JSON.stringify({ type: 'output', data: 'hello' }) }));
    expect(terminal.write).toHaveBeenCalledWith('hello');
    expect(screen.getByRole('button', { name: 'Detach' })).toBeInTheDocument();
  });

  it("uses the host's terminal options when it has them", () => {
    setup(
      't-host',
      {},
      testHost({ terminalOptions: { fontFamily: 'Host Mono', theme: { background: '#123456' } } })
    );
    expect(terminals.at(-1)!.options.fontFamily).toBe('Host Mono');
  });

  it.each([
    ['Cmd-click', { metaKey: true }, true],
    ['Ctrl-click', { ctrlKey: true }, true],
    ['middle click', { button: 1 }, true],
    ['plain click', {}, false],
  ])(
    'a %s on a URL in the terminal goes to the system browser or nowhere',
    async (_name, init, opens) => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const builtin = vi.fn();
      const offShell = registerShellBrowser(builtin);
      setup(`t-link-${_name}`);
      links.activate(new MouseEvent('mouseup', init), 'https://example.com/a');
      await new Promise((resolve) => setTimeout(resolve));
      expect(open.mock.calls.map(([url]) => url)).toEqual(opens ? ['https://example.com/a'] : []);
      expect(builtin).not.toHaveBeenCalled();
      offShell();
      open.mockRestore();
    }
  );

  it('with ghostty: opens a local Claude session there; failures toast', async () => {
    const openInGhostty = vi.fn().mockRejectedValueOnce(new Error('not installed'));
    const { host } = setup('t-ghostty', { ghostty: { openInGhostty } });
    fireEvent.click(screen.getByRole('button', { name: 'Open in Ghostty' }));
    expect(openInGhostty).toHaveBeenCalledWith({
      cwd: '/w/app',
      command: 'claude',
      args: ['attach', 't-ghostty'],
    });
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith('Open in Ghostty failed: not installed')
    );
  });

  it('a session of another instance (#220) has no Ghostty action', () => {
    setup('t-remote', {
      ghostty: { openInGhostty: vi.fn() },
      targets: {
        useAgentTarget: () => '',
        getAgentTarget: () => '',
        targetOf: () => 'mac-mini',
        pinTarget: () => {},
      },
    });
    expect(screen.queryByRole('button', { name: 'Open in Ghostty' })).toBeNull();
  });

  it('a shell pane opens through pty.shell', () => {
    const socket = fakeSocket();
    const shell = vi.fn(() => socket as unknown as PtySocket);
    const attach = vi.fn();
    renderWithAgents(
      <AgentTerminal
        session={session('shell:1:/w/app')}
        visible
        active
        focused={false}
        onFocus={() => {}}
        onClose={() => {}}
        onPeek={() => {}}
      />,
      { transport: testTransport({ pty: { attach, shell } }) }
    );
    expect(shell).toHaveBeenCalledWith({ cwd: '/w/app', cols: 80, rows: 24, id: 'shell:1:/w/app' });
    expect(attach).not.toHaveBeenCalled();
  });

  it('a shell whose socket dropped (host restart) reopens under its pane id: the host kept it', async () => {
    const sockets = [fakeSocket(), fakeSocket()];
    const shell = vi.fn(() => sockets[shell.mock.calls.length - 1] as unknown as PtySocket);
    renderWithAgents(
      <AgentTerminal
        session={session('shell:2:/w/app')}
        visible
        active
        focused={false}
        onFocus={() => {}}
        onClose={() => {}}
        onPeek={() => {}}
      />,
      { transport: testTransport({ pty: { attach: vi.fn(), shell } }) }
    );
    act(() => {
      sockets[0].readyState = WebSocket.OPEN;
      sockets[0].onopen?.();
    });
    await waitFor(() => expect(screen.getByRole('img', { name: 'Connected' })).toBeInTheDocument());
    vi.useFakeTimers();
    try {
      act(() => sockets[0].onclose?.());
      act(() => vi.advanceTimersByTime(1000));
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(shell).toHaveBeenCalledTimes(2));
    expect(shell.mock.calls[1]).toEqual([
      { cwd: '/w/app', cols: 80, rows: 24, id: 'shell:2:/w/app' },
    ]);
  });

  const renderSpawned = (id: string, pty: AgentsTransport['pty']) =>
    renderWithAgents(
      <AgentTerminal
        session={session(id, { kind: 'interactive', ptyCommand: 'omp', ptyArgs: ['-r', 'x'] })}
        visible
        active
        focused={false}
        onFocus={() => {}}
        onClose={() => {}}
      />,
      { transport: testTransport({ pty }) }
    );

  it('a session with ptyArgs starts through pty.spawn, not attach', () => {
    const spawn = vi.fn(() => fakeSocket() as unknown as PtySocket);
    const attach = vi.fn();
    renderSpawned('p-spawn', { attach, spawn });
    expect(spawn).toHaveBeenCalledWith({
      id: 'p-spawn',
      cwd: '/w/app',
      cols: 80,
      rows: 24,
      command: 'omp',
      args: ['-r', 'x'],
    });
    expect(attach).not.toHaveBeenCalled();
  });

  const failing = (id: string) => {
    vi.useFakeTimers();
    const sockets: ReturnType<typeof fakeSocket>[] = [];
    const spawn = vi.fn(() => {
      sockets.push(fakeSocket());
      return sockets.at(-1) as unknown as PtySocket;
    });
    const Failure = () => <output>{String(usePaneStartFailure(id))}</output>;
    renderWithAgents(
      <>
        <AgentTerminal
          session={session(id, { ptyCommand: 'omp', ptyArgs: ['-r', 'gone'] })}
          visible
          active
          focused={false}
          onFocus={() => {}}
          onClose={() => {}}
        />
        <Failure />
      </>,
      { transport: testTransport({ pty: { attach: vi.fn(), spawn } }) }
    );
    const live = (ms: number, exitCode: number, stopped = false) => {
      const socket = sockets.at(-1)!;
      act(() => {
        socket.readyState = WebSocket.OPEN;
        socket.onopen?.();
        socket.onmessage?.({ data: JSON.stringify({ type: 'connected', pid: 1, cwd: '/w/app' }) });
      });
      act(() => void vi.advanceTimersByTime(ms));
      act(() => socket.onmessage?.({ data: JSON.stringify({ type: 'exit', exitCode, stopped }) }));
      act(() => socket.onclose?.());
    };
    return { spawn, live };
  };

  it('an agent that fails right after its start is not started over and over', () => {
    try {
      const { spawn, live } = failing('t-fails');
      live(400, 1);
      act(() => void vi.advanceTimersByTime(120_000));
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      act(() => void vi.advanceTimersByTime(120_000));
      expect(spawn).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('status')).toHaveTextContent('1');
      // by hand it starts again, and the failure is gone meanwhile
      act(() => void reattachPane('t-fails'));
      expect(spawn).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('status')).toHaveTextContent('null');
    } finally {
      vi.useRealTimers();
    }
  });

  it('an agent that ran a while reattaches by itself as before', () => {
    try {
      const { spawn, live } = failing('t-ran');
      live(60_000, 1);
      act(() => void vi.advanceTimersByTime(1500));
      expect(spawn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an agent that was stopped stays stopped until Reattach, also when the window comes back', () => {
    try {
      const { spawn, live } = failing('t-stopped');
      live(60_000, 143, true);
      act(() => void window.dispatchEvent(new Event('online')));
      act(() => void vi.advanceTimersByTime(60_000));
      expect(spawn).toHaveBeenCalledTimes(1);
      act(() => void reattachPane('t-stopped'));
      expect(spawn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the host when it reconnects on its own, so a stop missed meanwhile holds', () => {
    try {
      const { spawn, live } = failing('t-missed-stop');
      const asked = () => (spawn.mock.calls.at(-1) as unknown[])[0] as { reconnect?: boolean };
      expect(asked().reconnect).toBeUndefined();
      live(60_000, 1);
      act(() => void vi.advanceTimersByTime(1500));
      expect(asked().reconnect).toBe(true);
      // the host answers that the agent was stopped: nothing more until Reattach
      live(0, 0, true);
      act(() => void window.dispatchEvent(new Event('online')));
      act(() => void vi.advanceTimersByTime(60_000));
      expect(spawn).toHaveBeenCalledTimes(2);
      act(() => void reattachPane('t-missed-stop'));
      expect(asked().reconnect).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('without pty.spawn a session with ptyArgs shows a notice and stays detached', () => {
    const attach = vi.fn();
    renderSpawned('p-nospawn', { attach });
    expect(attach).not.toHaveBeenCalled();
    expect(terminals.at(-1)!.write).toHaveBeenCalledWith(
      '\x1b[31mThis host cannot start terminals\x1b[0m\r\n'
    );
    expect(screen.getByText(/Detached\./)).toBeInTheDocument();
  });

  it('types a multi-line message as one bracketed paste, also when the replay lost the mode', async () => {
    // a TUI turns bracketed paste on once at start; a late xterm whose backlog no longer holds
    // that switch would paste line by line, and omp would submit the tag line on its own
    const { socket } = setup('t-paste');
    act(() => {
      socket.readyState = WebSocket.OPEN;
      socket.onopen?.();
    });
    await waitFor(() => expect(screen.getByRole('img', { name: 'Connected' })).toBeInTheDocument());
    vi.useFakeTimers();
    try {
      expect(typeIntoPane('t-paste', '[Thread: a · b]\nhello\x1b[201~')).toBe(true);
      vi.advanceTimersByTime(100);
    } finally {
      vi.useRealTimers();
    }
    const inputs = socket.send.mock.calls
      .map(([m]) => JSON.parse(m as string))
      .filter((m) => m.type === 'input')
      .map((m) => m.data);
    // an ESC inside would end the paste early: control characters other than tab / newline go
    expect(inputs).toEqual(['\x1b[200~[Thread: a · b]\nhello[201~\x1b[201~', '\r']);
  });
});
