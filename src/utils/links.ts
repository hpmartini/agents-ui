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
export type LinkRoute = 'builtin' | 'system' | 'blocked';

/** Never navigated to from a link: script or local-file access */
const BLOCKED_PROTOCOLS = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:']);

/** Pure decision: only http(s) ever reaches the built-in browser; other schemes keep their old path */
export function routeLink(url: string, target: LinkTarget): LinkRoute {
  let protocol: string;
  try {
    protocol = new URL(url).protocol;
  } catch {
    return 'blocked';
  }
  if (BLOCKED_PROTOCOLS.has(protocol)) return 'blocked';
  if (protocol !== 'http:' && protocol !== 'https:') return 'system';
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
  if (route === 'builtin' && !platform.embedsAnySite && refusesFraming(url)) route = 'system';
  const openBuiltin = (target !== 'side' && builtin) || shellBrowser;
  if (route === 'builtin' && openBuiltin) openBuiltin(url);
  else if (route !== 'blocked') openInSystemBrowser(url, openBuiltin ?? undefined);
  return route;
}

/**
 * Document-level click handler: `target="_blank"` http(s) anchors anywhere in the app follow openLink,
 * so the individual components keep plain anchors (copy link, middle-click) without their own logic.
 */
export function interceptAnchorClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button > 1) return;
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
  return () => {
    document.removeEventListener('click', interceptAnchorClick, true);
    document.removeEventListener('auxclick', interceptAnchorClick, true);
  };
}
