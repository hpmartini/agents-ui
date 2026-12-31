/**
 * File paths in terminal output as Cmd/Ctrl-clickable links (#188): VS Code, with Shift the default app.
 * Detection is pure; the xterm link provider maps matches back to buffer cells (wide chars, soft wraps).
 */
import type { ILinkProvider, Terminal } from '@xterm/xterm';
export interface FilePathMatch {
    /** String offsets in the scanned text, end exclusive, `:line:col` included */
    start: number;
    end: number;
    path: string;
    line?: number;
    col?: number;
}
export declare function findFilePaths(text: string): FilePathMatch[];
/**
 * Wrapped rows around `y` (0-based) joined into one string, with each char's cell position.
 * Clipped to rows [from, to): reading a scrollback-long wrapped line per row ran the renderer out of heap.
 */
export declare function logicalLine(terminal: Terminal, y: number, from?: number, to?: number): {
    text: string;
    cells: [number, number][];
    start: number;
};
/** A link of a line of text and what a click on it needs */
export interface LineLink {
    start: number;
    end: number;
    /** May be no link at all: it opens when it is one, but is not underlined as one */
    guess?: boolean;
}
/** Link provider for what `find` reads in a line; `activate` gets the click and the match */
export declare function createLineLinkProvider<T extends LineLink>(terminal: Terminal, find: (text: string) => T[], activate: (event: MouseEvent, match: T, text: string) => void): ILinkProvider;
/** Link provider for file paths alone */
export declare const createFileLinkProvider: (terminal: Terminal, activate: (event: MouseEvent, match: FilePathMatch) => void) => ILinkProvider;
