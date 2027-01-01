import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useReducer,
  useSyncExternalStore,
} from 'react';
import { Terminal as XTerm, type ITerminalOptions, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { ImageAddon } from '@xterm/addon-image';
import { getLinkKeys, getLinkTarget, linkTargetFor, openLink } from '../../utils/links';
import { createLineLinkProvider } from '../../utils/fileLinks';
import { findTextLinks, readTextLink } from '../../utils/textLinks';
import { styleTerminalLinks } from '../../utils/terminalLinkStyle';
import { readBtwOverlay, type BtwScreen } from '../../utils/btwOverlay';
import { promptInput, promptSuggestion } from '../../utils/terminalScreen';
import { useOpenFile, type OpenFile } from '../../utils/openFile';
import '@xterm/xterm/css/xterm.css';
import {
  RefreshCw,
  LogOut,
  Eye,
  X,
  Maximize2,
  SquareTerminal,
  Keyboard,
  MessageSquare,
} from 'lucide-react';
import { useHost, useTransport } from '../../host';
import { useLabels } from '../../labels';
import { DEFAULT_AGENT_VIEW_SETTINGS, type AgentSession } from '../../types';
import { PaneMenu } from './PaneMenu';
import {
  canHandoffReset,
  HandoffResetButton,
  HandoffResetDialog,
  HandoffResetNotice,
  useHandoffReset,
} from './HandoffResetControl';
import { attachTerminalKeys } from '../../utils/terminalKeys';
import { stateGlyph } from '../../utils/agentSessions';
import { shellCwd } from '../../utils/agentWorkspace';

/** Below this pane width the header actions fold into an overflow menu */
const NARROW_PX = 360;
/** Below this pane width the Handoff + Reset chip shows its icon only (the narrowest pane is 420 px) */
const COMPACT_PX = 640;
const paneBtnFocus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400';

interface AgentTerminalProps {
  session: AgentSession;
  /** Whether the pane is currently visible (tabs layout hides inactive panes) */
  visible: boolean;
  /** Highlight as the active pane in tiled layouts */
  active: boolean;
  /** Keyboard focus is inside this pane's terminal (true for at most one pane) */
  focused: boolean;
  onFocus: () => void;
  onClose: () => void;
  /** Absent: no Peek action (the transport cannot read logs) */
  onPeek?: () => void;
  /** Present in multi-pane tabs: pulls this pane out into its own tab */
  onMaximize?: () => void;
  /** Spread on the header, which doubles as the pane's drag handle */
  headerProps?: React.HTMLAttributes<HTMLDivElement>;
  /** Only pane of its tab: the tab already shows name and state, so the header is actions only */
  solo?: boolean;
  /** Linked PRs, issues and running processes, shown after the connection dot */
  meta?: React.ReactNode;
  /** Cmd/Ctrl-click on a link: open it in the built-in browser instead of externally */
  onOpenLink?: (url: string) => void;
  /** Present when the agent has a UI view: switches the pane to it, the process keeps running */
  onShowChat?: () => void;
  /** Host buttons before the pane's own actions (`host.renderPaneActions`) */
  hostActions?: (compact: boolean) => React.ReactNode;
  /** Tokens in the agent's context (`AgentContext.contextTokens`); Handoff + Reset shows above the threshold */
  contextTokens?: number | null;
  /** Context size above which the header offers Handoff + Reset */
  handoffResetTokens?: number;
  /** Host view over the terminal body (`host.renderPaneView`); the terminal keeps no focus meanwhile */
  paneView?: React.ReactNode;
}

/**
 * A pane's terminal and PTY connection outlive its component: splitting or unsplitting a tab
 * remounts the pane, and a new PTY would end the process behind it (an omp or shell pane has
 * nothing to reattach to, #195). An unmounted pane is released only if no mount takes it back.
 */
interface PaneTerminal {
  terminal: XTerm;
  fit: FitAddon;
  ws: WebSocket | null;
  connected: boolean;
  exited: boolean;
  /** re-renders the mounted pane after `connected` / `exited` changed */
  rerender: (() => void) | null;
  /** pending release of an unmounted pane */
  release?: number;
  /** Opens a new PTY connection (the mounted pane's Reattach); null while unmounted */
  reconnect?: (() => void) | null;
  /** The user detached on purpose (Detach, Ctrl+Z): no automatic reattach */
  userDetached?: boolean;
  /** The connection being opened is an automatic reattach, nobody asked for a start */
  automatic?: boolean;
  /** Automatic reattach attempts since the last successful connection */
  retries?: number;
  /** When the current connection opened (ms) */
  openedAt?: number;
  /** Exit code of an agent that ended right after its start: starting it again would fail the same way */
  startFailure?: string | null;
  retryTimer?: number;
  // latest props, read by the handlers bound once at creation
  onClose: () => void;
  onOpenLink?: (url: string) => void;
  cwd: string;
  openFile: OpenFile | null;
  /** Last theme/font applied from the --agents-* variables; null while the host sets the options */
  style: string | null;
}
const paneTerminals = new Map<string, PaneTerminal>();
const RELEASE_MS = 2000;
/** Re-render subscribers of any pane's connection state (the UI view of a pane reads it) */
const paneListeners = new Set<() => void>();
const notifyPanes = () => paneListeners.forEach((listener) => listener());

const sendTo = (pane: PaneTerminal | undefined, message: object) => {
  if (pane?.ws?.readyState === WebSocket.OPEN) pane.ws.send(JSON.stringify(message));
};

const subscribePanes = (listener: () => void) => {
  paneListeners.add(listener);
  return () => paneListeners.delete(listener);
};

/** Whether pane `id`'s PTY is connected, so its UI view can type into it */
export function usePaneConnected(id: string): boolean {
  return useSyncExternalStore(subscribePanes, () => paneTerminals.get(id)?.connected ?? false);
}

/** Exit code of pane `id`'s agent when it failed right after its start, else null */
export function usePaneStartFailure(id: string): string | null {
  return useSyncExternalStore(subscribePanes, () => paneTerminals.get(id)?.startFailure ?? null);
}

/**
 * Types a message into pane `id`'s agent as a bracketed paste followed by Enter (the UI view's
 * input), so a multi-line message stays one message. Bracketed always, not by xterm's mode: a TUI
 * switches it on once at start, and an xterm attached later replays a backlog that may have lost
 * that switch (omp then submitted a thread's tag line on its own). Control characters other than
 * tab / newline are dropped: an ESC would end the paste. false when the PTY is not connected.
 */
export function typeIntoPane(id: string, text: string): boolean {
  const pane = paneTerminals.get(id);
  if (!pane?.connected) return false;
  // eslint-disable-next-line no-control-regex -- control characters are what this strips
  const safe = text.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
  sendTo(pane, { type: 'input', data: `\x1b[200~${safe}\x1b[201~` });
  // A TUI that just received a paste treats an Enter in the same chunk as part of it
  window.setTimeout(() => sendTo(pane, { type: 'input', data: '\r' }), 80);
  return true;
}

/** Reattaches pane `id` (UI view's button); false when no mounted pane can */
export function reattachPane(id: string): boolean {
  const pane = paneTerminals.get(id);
  if (!pane?.reconnect) return false;
  pane.userDetached = false;
  pane.automatic = false;
  pane.retries = 0;
  window.clearTimeout(pane.retryTimer);
  pane.retryTimer = undefined;
  pane.reconnect();
  return true;
}

/** An agent that ends with an error within this time never really started */
const START_FAILURE_MS = 10_000;
const RETRY_MS = [1000, 2000, 5000, 10_000, 30_000];
/**
 * An agent pane whose connection dropped without the user detaching (server restart, app update,
 * sleep, network) reattaches by itself: the PTY lives on in its holder (ptyHolder.js), so a new
 * socket picks it up. Gives up after RETRY_MS; the window coming back or going online retries.
 */
function scheduleReattach(pane: PaneTerminal) {
  if (pane.userDetached || pane.startFailure || !pane.reconnect || pane.retryTimer !== undefined)
    return;
  const attempt = pane.retries ?? 0;
  if (attempt >= RETRY_MS.length) return;
  pane.retryTimer = window.setTimeout(() => {
    pane.retryTimer = undefined;
    if (pane.connected || pane.userDetached) return;
    pane.retries = attempt + 1;
    pane.automatic = true;
    pane.reconnect?.();
  }, RETRY_MS[attempt]);
}

if (typeof window !== 'undefined') {
  const retryAll = () => {
    if (document.visibilityState !== 'visible') return;
    for (const pane of paneTerminals.values()) {
      if (pane.connected || pane.userDetached || !pane.reconnect) continue;
      pane.retries = 0;
      scheduleReattach(pane);
    }
  };
  window.addEventListener('online', retryAll);
  document.addEventListener('visibilitychange', retryAll);
}

/** Sends raw keys to pane `id`'s PTY (Esc, a choice number); false when not connected */
export function pressKeys(id: string, keys: string): boolean {
  const pane = paneTerminals.get(id);
  if (!pane?.connected) return false;
  sendTo(pane, { type: 'input', data: keys });
  return true;
}

/** Every line of pane `id`'s visible screen, blank ones kept ('' without a terminal) */
export function paneViewport(id: string): string {
  const terminal = paneTerminals.get(id)?.terminal;
  if (!terminal) return '';
  const buffer = terminal.buffer.active;
  const lines: string[] = [];
  for (let y = buffer.viewportY; y < buffer.viewportY + terminal.rows; y++) {
    lines.push(buffer.getLine(y)?.translateToString(true) ?? '');
  }
  return lines.join('\n');
}

/** The /btw overlay open in pane `id`, null without one */
export function paneBtwOverlay(id: string): BtwScreen | null {
  const terminal = paneTerminals.get(id)?.terminal;
  return terminal ? readBtwOverlay(terminal) : null;
}

/** Last `maxLines` non-empty lines of pane `id`'s visible screen ('' without a terminal) */
export function paneScreen(id: string, maxLines = 18): string {
  return paneViewport(id)
    .split('\n')
    .filter((line) => line.trim())
    .slice(-maxLines)
    .join('\n');
}

/**
 * The question tab Claude's dialog in pane `id` is on: its tab row marks it by background colour
 * only, which the screen text loses. null without such a row or mark.
 */
export function paneActiveTab(id: string): string | null {
  const terminal = paneTerminals.get(id)?.terminal;
  if (!terminal) return null;
  const buffer = terminal.buffer.active;
  const cell = buffer.getNullCell();
  for (let y = buffer.viewportY + terminal.rows - 1; y >= buffer.viewportY; y--) {
    const line = buffer.getLine(y);
    if (!line || !/^\s*(?:←\s+[☐☒]|Ask {2,}\S)/.test(line.translateToString(true))) continue;
    let marked = '';
    for (let x = 0; x < line.length; x++) {
      line.getCell(x, cell);
      if (!cell.isBgDefault() || cell.isInverse()) marked += cell.getChars() || ' ';
      else if (marked.trim()) break;
    }
    return marked.replace(/[☐☒✔]/g, '').trim() || null;
  }
  return null;
}

/**
 * The full text of the suggestion in pane `id`, which the TUI cuts at the pane's width: Tab takes
 * it into the TUI's input, where it wraps over as many rows as it needs; read there, the input is
 * emptied again and the TUI shows the suggestion once more. null when the TUI took nothing.
 */
export async function takePaneSuggestion(id: string): Promise<string | null> {
  const pane = paneTerminals.get(id);
  if (!pane?.connected) return null;
  sendTo(pane, { type: 'input', data: '\t' });
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    const text = promptInput(pane.terminal);
    if (!text) continue;
    // Backspace, not Ctrl+U: Ctrl+U clears only the last wrapped row; extras on an empty input do nothing
    sendTo(pane, { type: 'input', data: '\x7f'.repeat(text.length + 8) });
    return text;
  }
  return null;
}

/** Claude Code's prompt suggestion (ghost text) in pane `id`'s input line, see `promptSuggestion` */
export function paneSuggestion(id: string): ReturnType<typeof promptSuggestion> {
  const terminal = paneTerminals.get(id)?.terminal;
  return terminal ? promptSuggestion(terminal) : null;
}

/** What is typed in pane `id`'s input line, null when empty */
export function panePromptInput(id: string): string | null {
  const terminal = paneTerminals.get(id)?.terminal;
  return terminal ? promptInput(terminal) : null;
}

/** Nerd Font first (prompt and TUI glyphs), plain monospace when none is installed */
export const DEFAULT_TERMINAL_FONT =
  '"JetBrainsMono Nerd Font", "JetBrainsMono NF", "MesloLGS NF", "Hack Nerd Font", "FiraCode Nerd Font", "Symbols Nerd Font Mono", "JetBrains Mono", Menlo, Monaco, Consolas, monospace';

const ANSI = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
] as const;
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/**
 * Terminal colours from the view's CSS variables, so the host theme (light or dark) reaches
 * xterm too: --agents-term-* first, then --agents-bg/--agents-text, and the 16 ANSI colours as
 * --agents-term-<name> (e.g. --agents-term-bright-blue) where the host sets them.
 */
function themeFrom(el: HTMLElement): ITheme {
  const css = getComputedStyle(el);
  const v = (name: string, fallback = '') => css.getPropertyValue(name).trim() || fallback;
  const background = v('--agents-term-bg', v('--agents-bg', '#0b1220'));
  const theme: ITheme = {
    background,
    foreground: v('--agents-term-fg', v('--agents-text', '#e4e4e7')),
    cursor: v('--agents-term-cursor', v('--agents-accent', '#8fd0ff')),
    cursorAccent: background,
    selectionBackground: v('--agents-term-selection', '#3f639980'),
  };
  for (const name of ANSI) {
    const colour = v(`--agents-term-${kebab(name)}`);
    if (colour) theme[name] = colour;
  }
  return theme;
}

const fontFrom = (el: HTMLElement) =>
  getComputedStyle(el).getPropertyValue('--agents-mono').trim() || DEFAULT_TERMINAL_FONT;

/**
 * Re-reads colours and font of every open terminal from the --agents-* variables (terminals of a
 * host without `terminalOptions`). Runs by itself when <html>/<body> change class, style or
 * data-theme, or the OS colour scheme flips; a host that switches its theme elsewhere (a wrapper
 * element) calls it after the switch.
 */
export function refreshTerminalTheme() {
  for (const pane of paneTerminals.values()) {
    const host = pane.terminal.element?.parentElement;
    if (pane.style === null || !host) continue;
    const theme = themeFrom(host);
    const font = fontFrom(host);
    const style = JSON.stringify([theme, font]);
    // applying a theme mutates xterm's own styles, which wakes the observer again: stop here
    if (style === pane.style) continue;
    const fontChanged = font !== pane.terminal.options.fontFamily;
    pane.style = style;
    pane.terminal.options.theme = theme;
    if (fontChanged) {
      pane.terminal.options.fontFamily = font;
      try {
        pane.fit.fit();
      } catch {
        // not laid out
      }
    }
  }
}
let themeWatch: (() => void) | null = null;
/** One watcher for all panes: class/style/data-theme changes on html/body, and the OS colour scheme */
function watchTheme() {
  if (themeWatch || typeof MutationObserver === 'undefined') return;
  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refreshTerminalTheme);
  };
  // no subtree: watching every element would run on each xterm repaint; themes live on html/body
  const observer = new MutationObserver(schedule);
  const filter = { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] };
  observer.observe(document.documentElement, filter);
  if (document.body) observer.observe(document.body, filter);
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  media?.addEventListener?.('change', schedule);
  themeWatch = () => {
    observer.disconnect();
    media?.removeEventListener?.('change', schedule);
    themeWatch = null;
  };
}

/** Terminal background before xterm paints: the host's theme, else the --agents-* variables */
const CSS_TERMINAL_BG = 'var(--agents-term-bg, var(--agents-bg, #0b1220))';

/**
 * `hostOptions`: the host's xterm options (theme, font); without them theme and font come from
 * the --agents-* variables and follow theme switches.
 */
function createPaneTerminal(
  container: HTMLElement,
  hostOptions: ITerminalOptions | undefined,
  props: Pick<PaneTerminal, 'onClose' | 'onOpenLink' | 'cwd' | 'openFile'>
): PaneTerminal {
  // Like other terminals: a plain click selects text, Cmd/Ctrl-click (#140) and middle click open,
  // Shift and Option on top of Cmd/Ctrl pick; each target is the one set in the settings. Shared by plain-text URLs (WebLinksAddon) and OSC 8 hyperlinks, which
  // xterm otherwise opens through its own confirm() + window.open, a dead end in the desktop app
  const activateLink = (event: MouseEvent, uri: string) => {
    if (event.button !== 1 && !(event.metaKey || event.ctrlKey)) return;
    const open = pane.onOpenLink;
    // after xterm's own mouseup handling: opening the split remounts this pane
    const target = linkTargetFor(event, getLinkTarget(), getLinkKeys(), true);
    setTimeout(() => openLink(uri, open, target));
  };
  let style: string | null = null;
  let options = hostOptions;
  if (!options) {
    watchTheme();
    const theme = themeFrom(container);
    const fontFamily = fontFrom(container);
    style = JSON.stringify([theme, fontFamily]);
    options = { theme, fontFamily, fontSize: 13, cursorStyle: 'bar', cursorBlink: true };
  }
  const terminal = new XTerm({
    ...options,
    scrollback: 5000,
    allowProposedApi: true,
    // file://, vscode:// and mailto: too: openLink decides what may open
    linkHandler: { activate: activateLink, allowNonHttpProtocols: true },
  });
  const fit = new FitAddon();
  const pane: PaneTerminal = {
    terminal,
    fit,
    ws: null,
    connected: false,
    exited: false,
    rerender: null,
    style,
    ...props,
  };
  terminal.loadAddon(fit);
  terminal.loadAddon(new WebLinksAddon(activateLink));
  // Inline images (SIXEL, iTerm2 protocol); DA1 / XTSMGRAPHICS answers let TUIs detect SIXEL
  terminal.loadAddon(new ImageAddon());
  // What WebLinksAddon does not see: paths (where the transport can open files), file:// and other
  // schemes, a dev server without its scheme. Cmd/Ctrl-click and middle click open them (#188)
  terminal.registerLinkProvider(
    createLineLinkProvider(
      terminal,
      (text) =>
        findTextLinks(text).filter((l) =>
          l.kind === 'path' ? !!props.openFile : !/^https?:\/\//i.test(text.slice(l.start))
        ),
      (event, match, text) => {
        if (event.button !== 1 && !(event.metaKey || event.ctrlKey)) return;
        const link = readTextLink(text, match.start) ?? match;
        if (link.kind === 'url') return activateLink(event, link.url);
        const target = linkTargetFor(event, getLinkTarget(), getLinkKeys(), true);
        const { path, line, col, candidates, guess } = link;
        void pane.openFile?.(path, pane.cwd, {
          editor: target !== 'system',
          line,
          col,
          candidates,
          guess,
        });
      }
    )
  );
  terminal.open(container);
  styleTerminalLinks(terminal); // as long as the terminal lives; its dispose drops the decorations
  try {
    fit.fit();
  } catch {
    // container not laid out yet
  }
  const input = (data: string) => {
    if (data === '\x1a') pane.userDetached = true; // Ctrl+Z: `claude attach` detaches
    sendTo(pane, { type: 'input', data });
  };
  terminal.onData(input);
  terminal.onResize(({ cols, rows }) => sendTo(pane, { type: 'resize', cols, rows }));
  attachTerminalKeys(
    terminal,
    input,
    () => pane.onClose(),
    // F6 moves focus back to the rail (handled at document level)
    (event) => event.key !== 'F6'
  );
  return pane;
}

/**
 * A terminal pane attached to a background Claude Code session (`claude attach <id>`).
 * The xterm instance lives for the whole lifetime of the pane; the WebSocket/PTY can be
 * re-established with "Reattach" after the CLI detached (Ctrl+Z / ← / session end).
 */
export const AgentTerminal: React.FC<AgentTerminalProps> = ({
  session,
  visible,
  active,
  focused,
  onFocus,
  onClose,
  onPeek,
  onMaximize,
  headerProps,
  solo,
  meta,
  onOpenLink,
  onShowChat,
  hostActions,
  contextTokens,
  handoffResetTokens = DEFAULT_AGENT_VIEW_SETTINGS.handoffResetTokens,
  paneView = null,
}) => {
  const transport = useTransport();
  const host = useHost();
  const openFile = useOpenFile();
  const containerRef = useRef<HTMLDivElement>(null);
  const viewShown = paneView !== null && paneView !== undefined && paneView !== false;
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const pane = paneTerminals.get(session.id);
  const connected = pane?.connected ?? false;
  const exited = pane?.exited ?? false;
  if (pane) {
    // Cmd+W, links and file paths are bound once at creation: they act through the latest props
    pane.onClose = onClose;
    pane.onOpenLink = onOpenLink;
    pane.cwd = session.cwd;
    pane.openFile = openFile;
  }
  const [narrow, setNarrow] = useState(false);
  // below this the header has no room for words next to the actions: the chip keeps its icon only
  const [compact, setCompact] = useState(false);
  const shell = shellCwd(session.id) !== null;
  const handoff = useHandoffReset(
    session.id,
    session.name,
    contextTokens,
    handoffResetTokens,
    visible && !shell,
    canHandoffReset(session)
  );
  const [generation, setGeneration] = useState(0);
  const terminalOptions = host.terminalOptions;
  const optionsRef = useRef(terminalOptions);
  optionsRef.current = terminalOptions;

  const sendInput = useCallback(
    (data: string) => sendTo(paneTerminals.get(session.id), { type: 'input', data }),
    [session.id]
  );

  // Fit, then tell the PTY the real size even if xterm saw no change: the pty is opened
  // with the size from before layout, and a TUI only redraws after a resize.
  const syncSize = useCallback(() => {
    const current = paneTerminals.get(session.id);
    if (!current) return;
    try {
      current.fit.fit();
    } catch {
      return;
    }
    const { cols, rows } = current.terminal;
    sendTo(current, { type: 'resize', cols, rows });
  }, [session.id]);

  // Create the pane's terminal, or take back the one a remount left behind
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let current = paneTerminals.get(session.id);
    if (current?.terminal.element) {
      window.clearTimeout(current.release);
      container.appendChild(current.terminal.element);
      // a parked pane missed theme switches while it was out of the document
      refreshTerminalTheme();
    } else {
      current = createPaneTerminal(container, optionsRef.current, {
        onClose,
        onOpenLink,
        cwd: session.cwd,
        openFile,
      });
      paneTerminals.set(session.id, current);
    }
    current.rerender = rerender;
    rerender();
    const id = session.id;
    const held = current;
    return () => {
      held.rerender = null;
      held.reconnect = null;
      window.clearTimeout(held.retryTimer);
      held.retryTimer = undefined;
      held.release = window.setTimeout(() => {
        held.ws?.close();
        held.terminal.dispose();
        if (paneTerminals.get(id) === held) paneTerminals.delete(id);
        notifyPanes();
      }, RELEASE_MS);
    };
    // created once per pane; the props it reads are refreshed on every render above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  // The host's options (Orkumo: its Ghostty config) may arrive after the terminal was created
  useEffect(() => {
    const current = paneTerminals.get(session.id);
    if (!current || !terminalOptions || current.style !== null) return;
    Object.assign(current.terminal.options, terminalOptions);
    try {
      current.fit.fit();
    } catch {
      // ignore
    }
  }, [terminalOptions, session.id]);

  const labels = useLabels();
  const t = labels.terminal;
  const ghostty = transport.ghostty;
  const openInGhostty = useCallback(async () => {
    try {
      await ghostty?.openInGhostty({
        cwd: session.cwd,
        command: 'claude',
        args: ['attach', session.id],
      });
    } catch (err) {
      host.toast.error(t.openInGhosttyFailed(String(err instanceof Error ? err.message : err)));
    }
  }, [ghostty, host.toast, session.cwd, session.id, t]);

  // (Re)connect the PTY whenever generation changes
  useEffect(() => {
    const current = paneTerminals.get(session.id);
    if (!current) return;
    // A remounted pane (split, unsplit) keeps its connection and the process behind it
    if (generation === 0 && current.ws) return;
    const { terminal } = current;
    const update = (state: Partial<Pick<PaneTerminal, 'connected' | 'exited'>>) => {
      Object.assign(current, state);
      current.rerender?.();
      notifyPanes();
    };
    current.ws?.close();
    current.startFailure = null;
    update({ connected: false, exited: false });
    try {
      current.fit.fit();
    } catch {
      // ignore
    }
    const size = { cwd: session.cwd, cols: terminal.cols, rows: terminal.rows };
    // the agent may have been stopped while this pane was offline: the host then answers `exit`
    const again = current.automatic ? { reconnect: true } : {};
    current.automatic = false;
    const openShell = transport.pty.shell;
    const spawn = transport.pty.spawn;
    const args = session.ptyArgs;
    if (shell ? !openShell : args && !spawn) {
      terminal.write(`\x1b[31m${shell ? t.noShells : t.noSpawn}\x1b[0m\r\n`);
      update({ exited: true });
      return;
    }
    const ws =
      shell && openShell
        ? openShell({ ...size, id: session.id })
        : args && spawn
          ? spawn({
              ...size,
              ...again,
              id: session.id,
              command: session.ptyCommand ?? 'claude',
              args,
            })
          : transport.pty.attach({ ...size, ...again, id: session.id });
    current.ws = ws;
    if (generation > 0) terminal.reset();

    ws.onopen = () => {
      current.retries = 0;
      current.openedAt = Date.now();
      current.userDetached = false;
      update({ connected: true });
      syncSize();
    };
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        switch (data.type) {
          case 'output':
            terminal.write(data.data);
            break;
          case 'connected': {
            // control characters stripped: a folder name must not drive the terminal
            // eslint-disable-next-line no-control-regex -- matching control characters is the point
            const safe = (s: string) => s.replace(/[\x00-\x1f\x7f]/g, '');
            const cwd = safe(data.cwd ?? session.cwd);
            // the server falls back to $HOME when the folder is gone (e.g. a removed worktree)
            if (shell && data.cwd && data.cwd !== session.cwd.replace(/(.)\/+$/, '$1')) {
              terminal.write(`\x1b[33m# ${t.cwdNotFound(safe(session.cwd))}\x1b[0m\r\n`);
            }
            terminal.write(
              shell
                ? `\x1b[2m# ${t.shellStarted(data.shell ?? 'shell', cwd, data.pid)}\x1b[0m\r\n`
                : `\x1b[2m# ${data.reattached ? t.reattachedPrefix : ''}${session.ptyCommand ?? 'claude'} ${(session.ptyArgs ?? ['attach', session.id]).join(' ')} (PID ${data.pid})\x1b[0m\r\n`
            );
            if (data.reattached) current.openedAt = undefined; // it has been running for a while
            break;
          }
          case 'exit':
            terminal.write(`\r\n\x1b[2m# ${t.ptyExit(shell, data.exitCode)}\x1b[0m\r\n`);
            // only what this pane started itself: an attach that ends says nothing about its agent
            if (
              session.ptyArgs &&
              Number(data.exitCode) > 0 &&
              current.openedAt !== undefined &&
              Date.now() - current.openedAt < START_FAILURE_MS
            )
              current.startFailure = String(data.exitCode);
            update({ connected: false, exited: true });
            // stopped on purpose: only Reattach brings it back, not a retry or the window's return
            if (data.stopped) current.userDetached = true;
            if (!shell) scheduleReattach(current);
            break;
          case 'error':
            terminal.write(`\x1b[31m${data.message}\x1b[0m\r\n`);
            update({ exited: true });
            break;
        }
      } catch {
        terminal.write(event.data);
      }
    };
    ws.onclose = () => {
      // a superseded socket (Reattach) must not flag the live one as detached
      if (current.ws !== ws) return;
      const wasUp = current.connected;
      update({ connected: false, exited: true });
      // 'exit' already scheduled one; a dropped socket (server restart, sleep) did not. A shell
      // lives on in its holder too: reattached by its pane id before the host ends it
      if (wasUp) scheduleReattach(current);
    };
    ws.onerror = () => terminal.write(`\x1b[31m${t.wsError}\x1b[0m\r\n`);
    // no cleanup: the socket belongs to the pane terminal, released with it
    // session.id / cwd are stable for the pane lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation, session.id]);

  // Fit on resize / visibility
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fit = () => {
      setNarrow(container.clientWidth < NARROW_PX);
      setCompact(container.clientWidth < COMPACT_PX);
      if (timer) clearTimeout(timer);
      timer = setTimeout(syncSize, 50);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    window.addEventListener('resize', fit);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [syncSize]);

  useEffect(() => {
    if (visible) {
      const id = requestAnimationFrame(() => {
        syncSize();
        if (active && !viewShown && !document.querySelector('[aria-modal="true"]'))
          paneTerminals.get(session.id)?.terminal.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [visible, active, viewShown, syncSize, session.id]);

  const glyph = stateGlyph(session.displayState, labels.shell.displayStates);
  const reconnect = () => setGeneration((g) => g + 1);
  if (pane) pane.reconnect = reconnect;
  const moveToTab = onMaximize
    ? [
        {
          label: t.moveToOwnTab,
          title: t.moveToItsOwnTab,
          icon: <Maximize2 size={12} />,
          run: onMaximize,
        },
      ]
    : [];
  // A plain shell (#207) has nothing to peek, detach from or resume: only restart it once it ended
  const shellActions = [
    ...(connected
      ? []
      : [
          {
            label: t.restart,
            title: t.restartTitle,
            icon: <RefreshCw size={12} />,
            run: reconnect,
            showLabel: true,
          },
        ]),
    ...moveToTab,
  ];
  const agentActions = [
    ...(onPeek
      ? [{ label: t.peek, title: t.peekTitle, icon: <Eye size={12} />, run: onPeek }]
      : []),
    ...(onShowChat
      ? [
          {
            label: t.uiView,
            title: t.uiViewTitle,
            icon: <MessageSquare size={12} />,
            run: onShowChat,
          },
        ]
      : []),
    connected
      ? {
          label: t.detach,
          title: t.detachTitle,
          icon: <LogOut size={12} />,
          run: () => {
            const current = paneTerminals.get(session.id);
            if (current) current.userDetached = true;
            sendInput('\x1a');
          },
        }
      : {
          label: t.reattach,
          title: t.reattach,
          icon: <RefreshCw size={12} />,
          run: () => reattachPane(session.id),
          showLabel: true,
        },
    // Ghostty attaches locally only: a pane of another instance (#220) has no local session to open
    // …and only Claude Code sessions: other harnesses (#195) have no `claude attach` counterpart
    ...(!ghostty ||
    (session.ptyCommand && session.ptyCommand !== 'claude') ||
    (transport.targets?.targetOf(session.id) ?? '') !== ''
      ? []
      : [
          {
            label: t.openInGhostty,
            title: t.openInGhostty,
            icon: <SquareTerminal size={12} />,
            run: openInGhostty,
          },
        ]),
    ...moveToTab,
  ];
  const actions = (shell ? shellActions : agentActions) as {
    label: string;
    title: string;
    icon: React.ReactNode;
    run: () => void;
    showLabel?: boolean;
  }[];
  // The ⋯ menu: what a narrow pane has no room for as buttons, and Handoff + Reset in every width
  const menuItems = [
    ...(narrow ? actions : []),
    ...(!shell && handoff.supported ? [handoff.menuItem] : []),
  ];

  return (
    <div
      className={`flex flex-col h-full min-h-0 bg-gray-950 border rounded-lg overflow-hidden transition-colors motion-reduce:transition-none ${
        focused
          ? 'border-blue-300 ring-2 ring-blue-300/70'
          : active
            ? 'border-blue-400/40'
            : 'border-gray-800'
      }`}
      onMouseDown={onFocus}
      data-agent-pane={session.id}
      data-pane-active={active}
      data-pane-focused={focused}
    >
      <div
        {...headerProps}
        className={`flex flex-nowrap items-center gap-x-1.5 h-8 px-2 border-b text-xs shrink-0 ${
          focused ? 'bg-blue-600/40 border-blue-300/50' : 'bg-gray-900 border-gray-800'
        } ${headerProps?.draggable ? 'cursor-grab active:cursor-grabbing' : ''} ${headerProps?.className ?? ''}`}
      >
        {!solo && (
          <>
            <span
              className={`${glyph.className} shrink-0 ${glyph.animate ? 'animate-spin motion-reduce:animate-none' : ''}`}
              title={glyph.label}
            >
              <glyph.Icon size={12} aria-hidden="true" />
            </span>
            <span className="font-medium text-gray-200 truncate min-w-0">{session.name}</span>
            <span className="text-gray-500 font-mono truncate min-w-0 hidden xl:inline">
              {session.id}
            </span>
          </>
        )}
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${connected ? 'bg-emerald-500' : 'bg-gray-600'}`}
          role="img"
          aria-label={connected ? t.connected : t.disconnected}
        />
        {meta && (
          <div className="flex items-center gap-x-2 min-w-0 overflow-hidden ml-1 text-[11px] text-gray-400">
            {meta}
          </div>
        )}
        <div className="flex-1" />
        {focused ? (
          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-300 text-gray-950 font-medium shrink-0">
            <Keyboard size={11} aria-hidden="true" /> {t.typingHere}
          </span>
        ) : (
          active && (
            <span className="px-1.5 py-0.5 rounded border border-gray-600 text-gray-300 shrink-0">
              {t.active}
            </span>
          )
        )}
        <HandoffResetButton control={handoff} compact={compact} />
        {hostActions?.(compact)}
        {narrow
          ? null
          : actions.map((a) => (
              <button
                key={a.label}
                onClick={a.run}
                className={`flex items-center gap-1 p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-800 shrink-0 ${paneBtnFocus}`}
                title={a.title}
                aria-label={a.label}
              >
                {a.icon}
                {a.showLabel && <span>{a.label}</span>}
              </button>
            ))}
        {menuItems.length > 0 && (
          <PaneMenu
            items={menuItems}
            buttonClassName={`p-1.5 rounded text-gray-300 hover:text-white hover:bg-gray-800 ${paneBtnFocus}`}
          />
        )}
        <button
          onClick={onClose}
          className={`p-1.5 rounded text-gray-400 hover:text-red-300 hover:bg-gray-800 shrink-0 ${paneBtnFocus}`}
          title={shell ? t.closeShellTitle : t.closeAgentTitle}
          aria-label={t.closeNamed(session.name)}
        >
          <X size={12} />
        </button>
      </div>
      <HandoffResetNotice control={handoff} />
      <div
        className={`relative flex-1 min-h-0 transition-opacity motion-reduce:transition-none ${
          focused || viewShown ? '' : active ? 'opacity-80' : 'opacity-60'
        }`}
      >
        <div
          ref={containerRef}
          className="absolute inset-0 p-1"
          style={{ backgroundColor: terminalOptions?.theme?.background ?? CSS_TERMINAL_BG }}
        />
        {exited && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3 py-1.5 bg-gray-900/95 border-t border-gray-800 text-xs text-gray-400">
            <span>{t.detachedNotice}</span>
            <button
              onClick={() => setGeneration((g) => g + 1)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white shrink-0"
            >
              <RefreshCw size={12} /> {t.reattach}
            </button>
          </div>
        )}
        {viewShown && (
          <div data-pane-view className="absolute inset-0 z-10 flex flex-col bg-gray-950">
            {paneView}
          </div>
        )}
      </div>
      <HandoffResetDialog control={handoff} />
    </div>
  );
};
