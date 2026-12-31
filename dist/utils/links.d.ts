import { type PathReading } from './textLinks';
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
export declare const DEFAULT_LINK_KEYS: LinkKeys;
export type LinkRoute = 'builtin' | 'system' | 'file' | 'blocked';
/**
 * Pure decision: only http(s) ever reaches the built-in browser. A `file://` (or `vscode://file/`)
 * URL is a path on this machine and takes the way of every path; any other scheme opens nowhere.
 */
export declare function routeLink(url: string, target: LinkTarget): LinkRoute;
/**
 * Target of a click gesture. Precedence: middle button, Cmd/Ctrl, Option, Shift. In a terminal
 * every click on a link holds Cmd/Ctrl (a plain click selects text), so Option and Shift go first
 */
export declare function linkTargetFor(e: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
}, click: LinkTarget, keys: LinkKeys, terminal?: boolean): LinkTarget;
/** What the host platform adds to link handling; registered once at startup */
export interface LinkPlatform {
    /** Opens `url` in the system browser (Electron: shell.openExternal); resolves `success: false` when refused */
    openExternal?: (url: string) => Promise<{
        success: boolean;
        error?: string;
    }>;
    /** The built-in browser shows sites that refuse framing (Electron BrowserView, not an iframe) */
    embedsAnySite?: boolean;
}
/** Registers the host platform's link handling; replaces the previous registration */
export declare function configureLinks(next: LinkPlatform): void;
/** Whether the built-in browser shows sites that refuse framing (see `configureLinks`) */
export declare const getEmbedsAnySite: () => boolean;
/** Opens a clicked path (`useLinkOpener`); `target` 'system' is the default program, else VS Code */
export interface LinkOpener {
    file: (at: PathReading & {
        candidates?: PathReading[];
        guess?: boolean;
    }, cwd: string, editor: boolean) => void;
    /** A link that opens nowhere: tell the reader why */
    blocked: (url: string) => void;
}
/** The provider's opener; the one registered last answers. Returns the unregister function */
export declare function registerLinkOpener(opener: LinkOpener): () => void;
/** URL of the shell browser panel */
export declare const SHELL_BROWSER_KEY = "devOrbitShellBrowser";
export declare const getLinkTarget: () => LinkTarget;
export declare function setLinkTarget(target: LinkTarget): void;
export declare const getLinkKeys: () => LinkKeys;
export declare function setLinkKeys(keys: Partial<LinkKeys> | undefined): void;
/** An agent workspace registers here; returns the unregister function */
export declare function registerPaneBrowser(open: (paneId: string, url: string) => boolean): () => void;
/** The shell's browser panel registers here; returns the unregister function */
export declare function registerShellBrowser(open: (url: string) => void): () => void;
/** System browser, bypassing the built-in one (Electron's window.open is routed back into the app) */
export declare function openInSystemBrowser(url: string, onRefused?: (url: string) => void): void;
/**
 * Open a link per the configured target, or per `target` (from the click gesture).
 * `builtin` is the split opener of the pane the link came from; without one, and for 'side', the
 * shell panel opens it.
 */
export declare function openLink(url: string, builtin?: (url: string) => void, target?: LinkTarget): LinkRoute;
/**
 * Document-level click handler: `target="_blank"` http(s) anchors anywhere in the app follow openLink,
 * so the individual components keep plain anchors (copy link, middle-click) without their own logic.
 * Cmd-click and middle click open any URL or path in the text (`openGesture`).
 */
export declare function interceptAnchorClick(event: MouseEvent): void;
/**
 * Capture phase: rail anchors stop propagation (so the row doesn't toggle), which would hide
 * the click from a bubbling document listener. Returns the cleanup.
 */
export declare function installAnchorInterception(): () => void;
