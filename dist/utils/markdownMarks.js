import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
const INLINE = {
    strong: 'strong',
    emphasis: 'emphasis',
    delete: 'delete',
    link: 'link',
    heading: 'heading',
};
// micromark is quadratic in container nesting: a pasted `- - - …` or `> > > …` line would block
// the field for seconds, so a text nested this deep stays unstyled (each step eats its own blanks)
const DEEP = /^(?:[ \t]*(?:>|(?:[*+-]|\d{1,9}[.)])[ \t])){16}/m;
const startOf = (n) => n.position?.start.offset;
const endOf = (n) => n.position?.end.offset;
/** Marks for the Markdown in `text` (CommonMark + GFM), as offsets into it; the text is not changed */
export function markdownMarks(text) {
    const marks = [];
    if (DEEP.test(text))
        return marks;
    const add = (start, end, kind) => {
        if (start !== undefined && end !== undefined && end > start)
            marks.push({ start, end, kind });
    };
    const visit = (node) => {
        const start = startOf(node);
        const end = endOf(node);
        const children = 'children' in node ? node.children : [];
        const first = children[0];
        const last = children[children.length - 1];
        const kind = INLINE[node.type];
        if (kind) {
            add(start, end, kind);
            // the syntax around the content: `**`, `[` + `](url)`, `# `
            if (first && last) {
                add(start, startOf(first), 'marker');
                add(endOf(last), end, 'marker');
            }
            else
                add(start, end, 'marker');
        }
        else if (node.type === 'inlineCode' && start !== undefined && end !== undefined) {
            add(start, end, 'code');
            const ticks = text.slice(start, end).match(/^`+/)?.[0].length ?? 0;
            add(start, start + ticks, 'marker');
            add(end - ticks, end, 'marker');
        }
        else if (node.type === 'code' && start !== undefined && end !== undefined) {
            add(start, end, 'codeBlock');
            const block = text.slice(start, end);
            const opening = block.match(/^( {0,3}(`{3,}|~{3,})[ \t]*)([^\s`]*)/);
            const fence = opening?.[2];
            if (opening && fence) {
                const open = block.indexOf('\n');
                add(start, open === -1 ? end : start + open, 'marker');
                // the info string's language (```ts), tinted like the answer view's block label
                add(start + opening[1].length, start + opening[0].length, 'codeLang');
                const close = block.lastIndexOf('\n');
                if (close > 0 &&
                    block
                        .slice(close + 1)
                        .trim()
                        .startsWith(fence))
                    add(start + close + 1, end, 'marker');
            }
        }
        else if (node.type === 'listItem') {
            add(start, first ? startOf(first) : end, 'bullet');
        }
        else if (node.type === 'blockquote' && start !== undefined && end !== undefined) {
            add(start, end, 'quote');
            const re = /^[ \t]*>/gm;
            const block = text.slice(start, end);
            for (let m = re.exec(block); m; m = re.exec(block))
                add(start + m.index, start + m.index + m[0].length, 'marker');
        }
        else if (node.type === 'thematicBreak') {
            add(start, end, 'marker');
        }
        for (const child of children)
            visit(child);
    };
    visit(fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }));
    return marks;
}
/** `text` cut at every mark boundary; each segment lists the marks covering it */
export function markdownSegments(text, marks = markdownMarks(text)) {
    const cuts = new Set([0, text.length]);
    for (const m of marks)
        cuts.add(m.start).add(m.end);
    const points = [...cuts].sort((a, b) => a - b);
    const byStart = [...marks].sort((a, b) => a.start - b.start);
    // sweep: only the marks open at a cut are checked (nesting depth, not all marks)
    let open = [];
    let next = 0;
    const segments = [];
    for (let i = 0; i < points.length - 1; i++) {
        const [from, to] = [points[i], points[i + 1]];
        open = open.filter((m) => m.end > from);
        while (next < byStart.length && byStart[next].start <= from)
            open.push(byStart[next++]);
        const kinds = open.filter((m) => m.end >= to).map((m) => m.kind);
        segments.push({ text: text.slice(from, to), kinds });
    }
    return segments;
}
