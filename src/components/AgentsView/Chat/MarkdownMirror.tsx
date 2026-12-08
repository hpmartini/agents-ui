import React, {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { markdownSegments, type MarkKind } from '../../../utils/markdownMarks';

// The answer view's Markdown colours (ChatMarkdown), one per run by priority: two colour
// utilities on one span would let the stylesheet order win
const COLOR: [MarkKind, string][] = [
  ['code', 'text-pink-200'],
  ['codeBlock', 'text-gray-200'],
  ['link', 'text-blue-300'],
  ['heading', 'text-gray-50'],
  ['bullet', 'text-gray-500'],
  ['quote', 'text-gray-400'],
  ['delete', 'text-gray-400'],
  ['strong', 'text-gray-50'],
];
// Only styles that keep every glyph's width: the field's own (transparent) text sets the caret
const DECOR: Partial<Record<MarkKind, string>> = {
  // the syntax keeps its element's colour, faded (the app's themes remap the grays)
  marker: 'opacity-50',
  strong: '[-webkit-text-stroke:0.35px_currentColor]',
  heading: '[-webkit-text-stroke:0.35px_currentColor]',
  emphasis: 'italic',
  delete: 'line-through',
  link: 'underline decoration-blue-300/40',
  code: 'rounded-sm bg-gray-800/80',
  codeBlock: 'bg-gray-950',
};

// From this length a parse (~100 ms at 35k chars) waits for a pause in typing
const LONG_DRAFT = 8000;
const PAUSE_MS = 250;

const classes = (kinds: MarkKind[]) =>
  [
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
export const MarkdownMirror: React.FC<{
  value: string;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  disabled: boolean;
}> = ({ value, inputRef, disabled }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  // the parse runs behind the keystroke, a long draft's only once typing pauses; the plain text
  // shows meanwhile, never a stale rendering (its glyphs would sit off the field's)
  const deferred = useDeferredValue(value);
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (value.length < LONG_DRAFT) return;
    const timer = setTimeout(() => setSettled(value), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  const parsed = value.length < LONG_DRAFT ? deferred : settled;
  const segments = useMemo(() => markdownSegments(parsed), [parsed]);

  // follow the field's text box: its size (auto-grow, drag, scrollbar) and its scroll
  const sync = () => {
    const el = inputRef.current;
    const box = boxRef.current;
    const text = textRef.current;
    if (!el || !box || !text) return;
    box.style.width = `${el.clientWidth}px`;
    box.style.height = `${el.clientHeight}px`;
    text.style.transform = `translateY(${-el.scrollTop}px)`;
  };
  // every render: the text may have grown the field or moved its scroll
  useLayoutEffect(sync);
  const syncRef = useRef(sync);
  syncRef.current = sync;
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onChange = () => syncRef.current();
    el.addEventListener('scroll', onChange);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onChange);
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', onChange);
      observer?.disconnect();
    };
  }, [inputRef]);

  return (
    <div
      ref={boxRef}
      aria-hidden
      data-markdown-mirror
      className={`pointer-events-none absolute left-px top-px overflow-hidden ${disabled ? 'opacity-50' : ''}`}
    >
      <div
        ref={textRef}
        className="whitespace-pre-wrap break-words px-2.5 py-2 text-sm leading-6 text-gray-100 [font-kerning:none] [font-variant-ligatures:none]"
      >
        {parsed === value
          ? segments.map((s, i) =>
              s.kinds.length ? (
                <span key={i} className={classes(s.kinds)}>
                  {s.text}
                </span>
              ) : (
                s.text
              )
            )
          : value}
      </div>
    </div>
  );
};
