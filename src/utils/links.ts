import {
  localPathOf,
  pathOfHref,
  splitPosition,
  textLinkAt,
  type PathReading,
  type TextLink,
} from './textLinks';

/**
 * Where a clicked link opens (#140): the built-in browser by default, the system browser on request.
 * Every link source (terminal, app UI, Electron window.open from the Web-IDE) goes through openLink.
 * A desktop host registers its system-browser opener and built-in browser at startup (`configureLinks`).
 */

/**
 * 'builtin': split next to the agent pane the link came from (the host's shell browser elsewhere),
 * 'side': always the host's shell browser (Orkumo: a new browser tab), 'system': the system browser
 */
export type LinkTarget = 'builtin' | 'side' | 'system';
/** Where each click gesture opens a link; a plain click follows the link target */
export interface LinkKeys {
  cmd: LinkTarget;
  shift: LinkTarget;
  alt: LinkTarget;
  middle: LinkTarget;
}
export const DEFAULT_LINK_KEYS: LinkKeys = {
  cmd: 'system',
  middle: 'system',
  shift: 'side',
  alt: 'builtin',
};
export type LinkRoute = 'builtin' | 'system' | 'file' | 'blocked';

/** The schemes the system may open besides http(s); link targets come from agent text */
const SYSTEM_PROTOCOLS = new Set(['mailto:', 'vscode:']);

/**
 * Pure decision: only http(s) ever reaches the built-in browser. A `file://` (or `vscode://file/`)
 * URL is a path on this machine and takes the way of every path; any other scheme opens nowhere.
 */
export function routeLink(url: string, target: LinkTarget): LinkRoute {
  let protocol: string;
  try {
    protocol = new URL(url).protocol;
  } catch {
    return 'blocked';
  }
  if (localPathOf(url)) return 'file';
  if (SYSTEM_PROTOCOLS.has(protocol)) return 'system';
  if (protocol !== 'http:' && protocol !== 'https:') return 'blocked';
  return target === 'system' ? 'system' : 'builtin';
}

/**
 * Target of a click gesture. Precedence: middle button, Cmd/Ctrl, Option, Shift. In a terminal
 * every click on a link holds Cmd/Ctrl (a plain click selects text), so Option and Shift go first
 */
export function linkTargetFor(
  e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  click: LinkTarget,
  keys: LinkKeys,
  terminal = false
): LinkTarget {
  if (e.button === 1) return keys.middle;
  const picksOther = terminal && (e.altKey || e.shiftKey);
  if ((e.metaKey || e.ctrlKey) && !picksOther) return keys.cmd;
  if (e.altKey) return keys.alt;
  if (e.shiftKey) return keys.shift;
  return click;
}

/**
 * An iframe-based built-in browser cannot show these hosts (X-Frame-Options/frame-ancestors) -> blank panel.
 * shortcut: known hosts only, other refusing sites still show the refused page; Electron's BrowserView is unaffected.
 */
const FRAME_REFUSING_HOST = /(^|\.)github\.com$/i;
const refusesFraming = (url: string) => FRAME_REFUSING_HOST.test(new URL(url).hostname);

/** What the host platform adds to link handling; registered once at startup */
export interface LinkPlatform {
  /** Opens `url` in the system browser (Electron: shell.openExternal); resolves `success: false` when refused */
  openExternal?: (url: string) => Promise<{ success: boolean; error?: string }>;
  /** The built-in browser shows sites that refuse framing (Electron BrowserView, not an iframe) */
  embedsAnySite?: boolean;
}
let platform: LinkPlatform = {};

/** Registers the host platform's link handling; replaces the previous registration */
export function configureLinks(next: LinkPlatform) {
  platform = next;
}

/** Whether the built-in browser shows sites that refuse framing (see `configureLinks`) */
export const getEmbedsAnySite = () => !!platform.embedsAnySite;

/** Opens a clicked path (`useLinkOpener`); `target` 'system' is the default program, else VS Code */
export interface LinkOpener {
  file: (
    at: PathReading & { candidates?: PathReading[]; guess?: boolean },
    cwd: string,
    editor: boolean
  ) => void;
  /** A link that opens nowhere: tell the reader why */
  blocked: (url: string) => void;
}
const openers: LinkOpener[] = [];

/** The provider's opener; the one registered last answers. Returns the unregister function */
export function registerLinkOpener(opener: LinkOpener) {
  openers.push(opener);
  return () => {
    openers.splice(openers.indexOf(opener), 1);
  };
}
const opener = () => openers.at(-1);

/** URL of the shell browser panel */
export const SHELL_BROWSER_KEY = 'devOrbitShellBrowser';

let linkTarget: LinkTarget = 'builtin';
let linkKeys: LinkKeys = DEFAULT_LINK_KEYS;
let shellBrowser: ((url: string) => void) | null = null;
/** Agent workspaces: open a browser split next to a pane they hold, false for foreign panes */
const paneBrowsers = new Set<(paneId: string, url: string) => boolean>();

export const getLinkTarget = () => linkTarget;
export function setLinkTarget(target: LinkTarget) {
  linkTarget = target;
}
export const getLinkKeys = () => linkKeys;
export function setLinkKeys(keys: Partial<LinkKeys> | undefined) {
  linkKeys = { ...DEFAULT_LINK_KEYS, ...keys };
}

/** An agent workspace registers here; returns the unregister function */
export function registerPaneBrowser(open: (paneId: string, url: string) => boolean) {
  paneBrowsers.add(open);
  return () => {
    paneBrowsers.delete(open);
  };
}

/** Split opener for links inside agent pane `paneId`; undefined when no workspace holds it */
function paneSplit(paneId: string | null | undefined) {
  if (!paneId) return undefined;
  return (url: string) => {
    if (![...paneBrowsers].some((open) => open(paneId, url))) openLink(url, undefined, 'side');
  };
}

/** The shell's browser panel registers here; returns the unregister function */
export function registerShellBrowser(open: (url: string) => void) {
  shellBrowser = open;
  return () => {
    if (shellBrowser === open) shellBrowser = null;
  };
}

/** System browser, bypassing the built-in one (Electron's window.open is routed back into the app) */
export function openInSystemBrowser(url: string, onRefused?: (url: string) => void) {
  if (platform.openExternal) {
    // main refuses e.g. localhost in production builds; without a fallback the click would do nothing
    platform
      .openExternal(url)
      .then((result) => {
        if (result.success) return;
        if (onRefused) onRefused(url);
        else console.warn(`[links] system browser refused ${url}: ${result.error ?? 'unknown'}`);
      })
      .catch(console.error);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Open a link per the configured target, or per `target` (from the click gesture).
 * `builtin` is the split opener of the pane the link came from; without one, and for 'side', the
 * shell panel opens it.
 */
export function openLink(
  url: string,
  builtin?: (url: string) => void,
  target: LinkTarget = linkTarget
): LinkRoute {
  let route = routeLink(url, target);
  if (route === 'file') {
    // vscode:// asks for VS Code by name, whatever the gesture
    opener()?.file(localPathOf(url)!, '', target !== 'system' || /^vscode:/i.test(url));
    return route;
  }
  if (route === 'blocked') opener()?.blocked(url);
  if (route === 'builtin' && !platform.embedsAnySite && refusesFraming(url)) route = 'system';
  const openBuiltin = (target !== 'side' && builtin) || shellBrowser;
  if (route === 'builtin' && openBuiltin) openBuiltin(url);
  else if (route !== 'blocked') openInSystemBrowser(url, openBuiltin ?? undefined);
  return route;
}

/** Cmd/Ctrl-click or middle click: the gestures that open what is under the pointer */
const isOpenGesture = (e: MouseEvent) =>
  e.button === 1 || (e.button === 0 && (e.metaKey || e.ctrlKey));

/** The directory relative paths in an element's text start from ('' unknown) */
const cwdOf = (el: Element) => el.closest('[data-open-cwd]')?.getAttribute('data-open-cwd') ?? '';

type GestureTarget = { range?: Range } & (
  { url: string } | { file: PathReading & { candidates?: PathReading[]; guess?: boolean } }
);
const toTarget = (link: TextLink, range?: Range): GestureTarget =>
  link.kind === 'url' ? { url: link.url, range } : { file: link, range };

/** What an open gesture on `el` means: a file the element names, a link, or the text under the pointer */
function gestureTarget(el: Element, x: number, y: number): GestureTarget | null {
  const named = el.closest('[data-open-path]')?.getAttribute('data-open-path');
  if (named) return /^https?:/i.test(named) ? { url: named } : { file: splitPosition(named) };
  const anchor = el.closest<HTMLAnchorElement>('a[href]');
  if (anchor) {
    const href = anchor.getAttribute('href') ?? '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      // a link that shows the path it names (Cockpit: vscode://file/… behind it) is that path
      const local = localPathOf(href);
      if (local && splitPosition(anchor.textContent?.trim() ?? '').path === local.path)
        return { file: local };
      // a link within the app (its router) keeps the browser's own handling
      const own =
        anchor.target !== '_blank' && /^https?:/i.test(href) && anchor.origin === location.origin;
      return own ? null : { url: href };
    }
    // relative to the page: a web address, but the app's own file when packaged. An empty one had a
    // scheme markdown refuses; what it says goes to the reader as the link that opens nowhere
    if (anchor.target === '_blank')
      return {
        url: href && /^https?:/i.test(anchor.href) ? anchor.href : anchor.textContent || href,
      };
    const file = anchor.hasAttribute('data-file-link') ? pathOfHref(href) : null;
    return file && { file };
  }
  // a tab's name is its handle: middle click closes the tab
  if (el.closest('[role="tab"]')) return null;
  const found = textLinkAt(el, x, y);
  return found && toTarget(found.link, found.range);
}

/**
 * Cmd-click or middle click on a URL or path in any text of the app: chat, code, tool output,
 * lists, module UIs. Runs before the element's own handler, which then does not see the click.
 */
function openGesture(event: MouseEvent): boolean {
  const el = event.target instanceof Element ? event.target : null;
  if (!el || !isOpenGesture(event)) return false;
  // a drag that marked text ends in a click as well
  if (event.button === 0 && !(getSelection()?.isCollapsed ?? true)) return false;
  const hit = gestureTarget(el, event.clientX, event.clientY);
  if (!hit) return false;
  event.preventDefault();
  event.stopPropagation();
  if ('url' in hit) {
    const pane = el.closest('[data-agent-pane]')?.getAttribute('data-agent-pane');
    openLink(hit.url, paneSplit(pane), linkTargetFor(event, linkTarget, linkKeys));
  } else {
    // Shift or Option on top picks their target, like in a terminal
    const target = linkTargetFor(event, linkTarget, linkKeys, true);
    opener()?.file(hit.file, cwdOf(el), target !== 'system');
  }
  return true;
}

const HOVER = 'agents-link-hover';
const HOVER_CSS = `::highlight(${HOVER}){text-decoration:underline;color:#93c5fd}
html[data-link-hover] *{cursor:pointer !important}`;

/**
 * While Cmd/Ctrl is held the link under the pointer shows as one. A custom highlight marks the
 * characters without touching the page's nodes. Returns the cleanup.
 */
function installLinkHover() {
  const marks = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights;
  const style = document.head.appendChild(document.createElement('style'));
  style.textContent = HOVER_CSS;
  let frame = 0;
  let last: MouseEvent | null = null;
  const clear = () => {
    marks?.delete(HOVER);
    delete document.documentElement.dataset.linkHover;
  };
  const mark = () => {
    frame = 0;
    const el = last?.target;
    const hit = el instanceof Element ? gestureTarget(el, last!.clientX, last!.clientY) : null;
    // a guess may be no path at all: it opens when it is one, but does not promise it
    if (!hit || ('file' in hit && hit.file.guess)) return clear();
    document.documentElement.dataset.linkHover = '';
    const { Highlight } = globalThis as { Highlight?: new (range: Range) => unknown };
    if (marks && Highlight && hit.range) marks.set(HOVER, new Highlight(hit.range));
    else marks?.delete(HOVER);
  };
  const held = (e: MouseEvent | KeyboardEvent) => e.metaKey || e.ctrlKey;
  const update = (e: MouseEvent | KeyboardEvent) => {
    if (e instanceof MouseEvent) last = e;
    if (held(e)) frame ||= requestAnimationFrame(mark);
    else if ('linkHover' in document.documentElement.dataset) clear();
  };
  const events = ['mousemove', 'keydown', 'keyup'] as const;
  for (const type of events) document.addEventListener(type, update, { passive: true });
  window.addEventListener('blur', clear);
  return () => {
    cancelAnimationFrame(frame);
    for (const type of events) document.removeEventListener(type, update);
    window.removeEventListener('blur', clear);
    clear();
    style.remove();
  };
}

/**
 * Document-level click handler: `target="_blank"` http(s) anchors anywhere in the app follow openLink,
 * so the individual components keep plain anchors (copy link, middle-click) without their own logic.
 * Cmd-click and middle click open any URL or path in the text (`openGesture`).
 */
export function interceptAnchorClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button > 1 || openGesture(event)) return;
  const anchor = (event.target as HTMLElement | null)?.closest?.<HTMLAnchorElement>('a[href]');
  // mailto: and friends keep the browser's default handling
  if (!anchor || anchor.target !== '_blank' || !/^https?:/i.test(anchor.href)) return;
  event.preventDefault();
  const pane = anchor.closest('[data-agent-pane]')?.getAttribute('data-agent-pane');
  openLink(anchor.href, paneSplit(pane), linkTargetFor(event, linkTarget, linkKeys));
}

/**
 * Capture phase: rail anchors stop propagation (so the row doesn't toggle), which would hide
 * the click from a bubbling document listener. Returns the cleanup.
 */
export function installAnchorInterception() {
  // the middle button fires auxclick, not click
  document.addEventListener('click', interceptAnchorClick, true);
  document.addEventListener('auxclick', interceptAnchorClick, true);
  const offHover = installLinkHover();
  return () => {
    offHover();
    document.removeEventListener('click', interceptAnchorClick, true);
    document.removeEventListener('auxclick', interceptAnchorClick, true);
  };
}
