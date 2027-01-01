/** One reading of a path in text: spaces do not say where it ends, only the file system does */
export interface PathReading {
    path: string;
    line?: number;
    col?: number;
}
export type TextLink = {
    start: number;
    end: number;
} & ({
    kind: 'url';
    url: string;
} | ({
    kind: 'path';
    /** Longer readings of the same text (`My Plan.pdf`), longest first; the first that exists wins */
    candidates?: PathReading[];
    /** The text may just as well be no path at all: a miss is no error */
    guess?: boolean;
} & PathReading));
/** Every URL and path of one line of text, in order */
export declare function findTextLinks(text: string): TextLink[];
/** `path:12:3`, `path#L12` split into path and position */
export declare function splitPosition(text: string): PathReading;
/** The link that covers character `index` of a line of text, null for plain words */
export declare function readTextLink(text: string, index: number): TextLink | null;
/** A `file://` or `vscode://file/` URL's path on this machine, null for anything else */
export declare function localPathOf(url: string): PathReading | null;
/** A markdown link's target that names a file (`docs/My%20File.md#L3`), null for a URL or anchor */
export declare function pathOfHref(href: string | undefined): PathReading | null;
/** The link in the text under a point, and the range of its characters (for the hover mark) */
export declare function textLinkAt(target: Element, x: number, y: number): {
    link: TextLink;
    range: Range;
} | null;
