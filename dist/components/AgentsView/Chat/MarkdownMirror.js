import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, } from 'react';
import { markdownMarks, markdownSegments } from '../../../utils/markdownMarks';
// The answer view's Markdown colours (ChatMarkdown), one per run by priority: two colour
// utilities on one span would let the stylesheet order win
const COLOR = [
    ['code', 'text-pink-200'],
    ['codeLang', 'text-blue-300'],
    ['codeBlock', 'text-gray-200'],
    ['link', 'text-blue-300'],
    ['heading', 'text-gray-50'],
    ['bullet', 'text-gray-500'],
    ['quote', 'text-gray-400'],
    ['delete', 'text-gray-400'],
    ['strong', 'text-gray-50'],
];
// Only styles that keep every glyph's width: the field's own (transparent) text sets the caret
const DECOR = {
    // the syntax keeps its element's colour, faded (the app's themes remap the grays)
    marker: 'opacity-50',
    strong: '[-webkit-text-stroke:0.35px_currentColor]',
    heading: '[-webkit-text-stroke:0.35px_currentColor]',
    emphasis: 'italic',
    delete: 'line-through',
    link: 'underline decoration-blue-300/40',
    code: 'rounded-sm bg-gray-800/80',
};
// breathing room above the opening and below the closing fence: within the row's leading, so no
// glyph of the rows around it is covered
const BAND_PAD = 2;
/** Where each block's text sits in `root`, as rows relative to it: one walk for all blocks */
function bandsOf(root, blocks) {
    const range = document.createRange();
    if (!blocks.length || typeof range.getClientRects !== 'function')
        return []; // no layout (jsdom)
    const box = root.getBoundingClientRect();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const out = [];
    let k = 0;
    let offset = 0;
    let from = false;
    for (let n = walker.nextNode(); n && k < blocks.length; n = walker.nextNode()) {
        const len = n.length;
        // a block can start and end in the same text node, the next one too
        while (k < blocks.length) {
            const b = blocks[k];
            if (!from) {
                if (b.start > offset + len)
                    break;
                range.setStart(n, b.start - offset);
                from = true;
            }
            if (b.end > offset + len)
                break;
            range.setEnd(n, b.end - offset);
            const rects = range.getClientRects();
            if (rects.length) {
                const top = rects[0].top - box.top - BAND_PAD;
                out.push({ top, height: rects[rects.length - 1].bottom - box.top + BAND_PAD - top });
            }
            from = false;
            k++;
        }
        offset += len;
    }
    return out;
}
// From this length a parse (~100 ms at 35k chars) waits for a pause in typing
const LONG_DRAFT = 8000;
const PAUSE_MS = 250;
const classes = (kinds) => [
    COLOR.find(([k]) => kinds.includes(k))?.[1],
    ...new Set(kinds.map((k) => DECOR[k]).filter(Boolean)),
]
    .filter(Boolean)
    .join(' ');
/**
 * The composer's Markdown, rendered under its textarea: the field keeps the text, caret,
 * selection, IME and every key (its text is transparent), this layer shows the same characters
 * at the same places, styled. What is sent stays the typed text.
 */
export const MarkdownMirror = ({ value, inputRef, disabled }) => {
    const boxRef = useRef(null);
    const textRef = useRef(null);
    // the parse runs behind the keystroke, a long draft's only once typing pauses; the plain text
    // shows meanwhile, never a stale rendering (its glyphs would sit off the field's)
    const deferred = useDeferredValue(value);
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        if (value.length < LONG_DRAFT)
            return;
        const timer = setTimeout(() => setSettled(value), PAUSE_MS);
        return () => clearTimeout(timer);
    }, [value]);
    const parsed = value.length < LONG_DRAFT ? deferred : settled;
    const marks = useMemo(() => markdownMarks(parsed), [parsed]);
    const segments = useMemo(() => markdownSegments(parsed, marks), [parsed, marks]);
    const blocks = useMemo(() => marks.filter((m) => m.kind === 'codeBlock'), [marks]);
    const [bands, setBands] = useState([]);
    // the blocks' surfaces, measured off the rendered text (its wrapping is the field's). While a
    // long draft shows plain text the last surfaces stay, so a block does not blink while typing
    useLayoutEffect(() => {
        const text = textRef.current;
        if (!text || parsed !== value)
            return;
        const measure = () => {
            const next = bandsOf(text, blocks);
            setBands((prev) => prev.length === next.length &&
                prev.every((p, i) => p.top === next[i].top && p.height === next[i].height)
                ? prev
                : next);
        };
        measure();
        if (!blocks.length || typeof ResizeObserver === 'undefined')
            return;
        const observer = new ResizeObserver(measure);
        observer.observe(text);
        return () => observer.disconnect();
    }, [blocks, parsed, value]);
    // follow the field's text box: its size (auto-grow, drag, scrollbar) and its scroll. Re-subscribed
    // on every render on purpose: the textarea behind the ref can be replaced while this layer stays
    useLayoutEffect(() => {
        const el = inputRef.current;
        const box = boxRef.current;
        const text = textRef.current;
        if (!el || !box || !text)
            return;
        const sync = () => {
            box.style.width = `${el.clientWidth}px`;
            box.style.height = `${el.clientHeight}px`;
            text.style.transform = `translateY(${-el.scrollTop}px)`;
        };
        sync();
        el.addEventListener('scroll', sync);
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
        observer?.observe(el);
        return () => {
            el.removeEventListener('scroll', sync);
            observer?.disconnect();
        };
    });
    return (_jsx("div", { ref: boxRef, "aria-hidden": true, "data-markdown-mirror": true, className: `pointer-events-none absolute left-px top-px overflow-hidden ${disabled ? 'opacity-50' : ''}`, children: _jsxs("div", { ref: textRef, className: "relative isolate whitespace-pre-wrap break-words px-2.5 py-2 text-sm leading-6 text-gray-100 [font-kerning:none] [font-variant-ligatures:none]", children: [bands.map((b, i) => (_jsx("div", { "data-code-band": true, className: "absolute -z-10 left-1 right-1 rounded-md border border-gray-800 bg-gray-950", style: { top: b.top, height: b.height } }, i))), parsed === value
                    ? segments.map((s, i) => s.kinds.length ? (_jsx("span", { className: classes(s.kinds), children: s.text }, i)) : (s.text))
                    : value] }) }));
};
