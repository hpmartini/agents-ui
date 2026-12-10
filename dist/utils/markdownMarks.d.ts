/** What a stretch of the composer's text is, for its live rendering */
export type MarkKind = 'strong' | 'emphasis' | 'delete' | 'code' | 'codeBlock' | 'codeLang' | 'heading' | 'link' | 'quote' | 'bullet' | 'marker';
export interface Mark {
    start: number;
    end: number;
    kind: MarkKind;
}
/** A run of the text with the marks that cover all of it; the runs join to the text unchanged */
export interface Segment {
    text: string;
    kinds: MarkKind[];
}
/** Marks for the Markdown in `text` (CommonMark + GFM), as offsets into it; the text is not changed */
export declare function markdownMarks(text: string): Mark[];
/** `text` cut at every mark boundary; each segment lists the marks covering it */
export declare function markdownSegments(text: string, marks?: Mark[]): Segment[];
