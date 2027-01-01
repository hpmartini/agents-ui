import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
/** Within this many px of its end a log follows new content */
export const FOLLOW_PX = 40;
/** A scroll up this long after the reader's wheel, key, drag or touch is theirs */
const READER_MS = 1500;
/** After the reader's last wheel up the log is not pinned for this long: their scroll lands first */
const WHEEL_MS = 250;
/** A reconnect's history replays within this; the reader's place waits for it no longer */
const REPLAY_MS = 5000;
/** Frames a jumped-to row gets to lay out its text */
const DRAWN_FRAMES = 10;
const SCROLL_KEYS = new Set(['PageUp', 'ArrowUp', 'Home', ' ']);
/**
 * The newest message row of a log's content: its key and text length ('' when none). Held (queued)
 * messages and hints after the rows carry no key and are no new content.
 */
function tailOf(content) {
    const rows = content?.querySelectorAll(':scope > [data-chat-key]');
    const row = rows?.length ? rows[rows.length - 1] : null;
    return row ? `${row.getAttribute('data-chat-key')}:${row.textContent?.length ?? 0}` : '';
}
/** The top of one character on screen, null when it has no box (empty, hidden) */
function charTop(node, index) {
    const range = node.ownerDocument.createRange();
    const at = Math.min(index, Math.max(0, node.length - 1));
    range.setStart(node, at);
    range.setEnd(node, Math.min(at + 1, node.length));
    const box = range.getBoundingClientRect();
    return box.height ? box.top : null;
}
/** The text position under a point (Chromium / WebKit, Firefox), null when the browser has none */
function caretAt(doc, x, y) {
    const d = doc;
    if (d.caretRangeFromPoint) {
        const r = d.caretRangeFromPoint(x, y);
        return r ? { node: r.startContainer, index: r.startOffset } : null;
    }
    const p = d.caretPositionFromPoint?.(x, y);
    return p ? { node: p.offsetNode, index: p.offset } : null;
}
/**
 * The character the reader sees first in `row` (the log's top at `top`): a new width rewraps a
 * long message, so only a character, not the message's top, keeps the reader's line
 */
function textAnchor(row, top, bottom) {
    const box = row.getBoundingClientRect();
    const end = Math.min(bottom, box.bottom, top + 80);
    for (let y = Math.max(top, box.top) + 2; y < end; y += 4)
        for (const x of [box.left + 24, (box.left + box.right) / 2]) {
            const hit = caretAt(row.ownerDocument, x, y);
            if (!hit || hit.node.nodeType !== Node.TEXT_NODE || !row.contains(hit.node))
                continue;
            const node = hit.node;
            const at = charTop(node, hit.index);
            if (at !== null)
                return { node, index: hit.index, dy: at - top };
        }
    return null;
}
const texts = (row) => row.ownerDocument.createTreeWalker(row, NodeFilter.SHOW_TEXT);
/** The offset of a character in the whole text of its row */
function charOffset(row, node, index) {
    const walk = texts(row);
    let sum = 0;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (n === node)
            return sum + index;
        sum += n.length;
    }
    return sum;
}
/** The text node and index of a row's character offset, null when the row has no text */
function charAt(row, offset) {
    const walk = texts(row);
    let lastNode = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const t = n;
        if (offset < t.length)
            return { node: t, index: offset };
        offset -= t.length;
        lastNode = t;
    }
    return lastNode && { node: lastNode, index: Math.max(0, lastNode.length - 1) };
}
/**
 * Scroll of a chat log (main and thread): at its end (≤ FOLLOW_PX) it follows new content;
 * scrolled up, the first visible row stays where the reader left it through new messages,
 * streaming, images, a smaller log and older pages in front. Only the reader's own scroll
 * (wheel, keys, scrollbar drag, touch) decides between the two, never one of the browser's.
 * `unseen`: content arrived below while scrolled up (the "New messages" button), `toEnd` goes
 * back and follows again.
 * `keep` must run after every content change (layout effect); size changes are observed here.
 * `mount` changes when a new log element mounts: it starts at its end. A hidden log (another tab)
 * comes back where it was; `replay` before a reset whose history comes again keeps the place too.
 * `memory`: a log remounted with a change of the split tree starts at the place its last element had.
 */
export function useFollowLog(listRef, contentRef, mount, memory) {
    const follow = useRef(true);
    // geometry at the last look, and the row the reader sees first with its offset from the top
    const last = useRef({ top: 0, height: 0, client: 0 });
    const anchor = useRef(null);
    const [unseen, setUnseen] = useState(false);
    // when the reader last moved the log (Infinity: dragging). The browser moves it too, e.g. it
    // clamps scrollTop while an input refits at height auto: that is never a scroll up
    const reader = useRef(-Infinity);
    const byReader = () => performance.now() - reader.current < READER_MS;
    // the reader's wheel or drag while following: not pinned until it lands; judged against the
    // geometry when it started, so content arriving meanwhile never reads as their scroll
    const moving = useRef(null);
    const wheelEnd = useRef(undefined);
    // the log had no height (hidden): the browser may have dropped its offset
    const hidden = useRef(false);
    // a reset whose history comes again: the anchored row (by its key) is waited for. Only the
    // reader's input after it began decides meanwhile: a wheel just before is no scroll of the reset
    const replaying = useRef(false);
    const replayAt = useRef(0);
    const readerSinceReplay = () => reader.current > replayAt.current;
    // the place of the previous element, until its row has rendered here (first mount only)
    const [initial] = useState(() => memory?.initial ?? null);
    const pending = useRef(initial);
    const save = useRef(memory?.save);
    save.current = memory?.save;
    // the scrollTop of this hook's own last correction: its scroll event is no new place
    const corrected = useRef(null);
    // the newest row (key and text length) at the last look: new content changes it, a reflow does not
    const tail = useRef('');
    const look = useCallback((el) => {
        last.current = { top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight };
        tail.current = tailOf(contentRef.current);
    }, [contentRef]);
    // a jump (page keys, scrollbar) lands on rows whose text is not laid out yet (content-visibility):
    // the place is then only as exact as the message, until a frame has drawn it
    const redraw = useRef(0);
    const recordRef = useRef(undefined);
    const whenDrawn = useCallback((el) => {
        cancelAnimationFrame(redraw.current);
        const from = anchor.current;
        const look = (frames) => {
            redraw.current = requestAnimationFrame(() => {
                // a scroll or a new anchor meanwhile: that one looks for itself
                if (anchor.current !== from || Math.abs(el.scrollTop - last.current.top) > 1)
                    return;
                const { top, bottom } = el.getBoundingClientRect();
                if (from && textAnchor(from.row, top, bottom))
                    recordRef.current?.(el);
                else if (frames > 1)
                    look(frames - 1);
            });
        };
        look(DRAWN_FRAMES);
    }, []);
    const record = useCallback((el) => {
        look(el);
        corrected.current = null;
        anchor.current = null;
        if (pending.current)
            return;
        if (follow.current)
            return save.current?.(null);
        const { top, bottom } = el.getBoundingClientRect();
        const rows = contentRef.current?.children ?? [];
        for (const row of rows) {
            const box = row.getBoundingClientRect();
            if (box.bottom > top) {
                const text = textAnchor(row, top, bottom);
                anchor.current = { row, offset: box.top - top, text };
                if (!text)
                    whenDrawn(el);
                const key = row.getAttribute('data-chat-key');
                if (key && save.current)
                    save.current({
                        key,
                        char: text ? charOffset(row, text.node, text.index) : 0,
                        dy: text ? text.dy : box.top - top,
                        rowDy: box.top - top,
                    });
                return;
            }
        }
    }, [contentRef, look, whenDrawn]);
    recordRef.current = record;
    /** The reader's move since it started took them out of the zone: let go of the end */
    const judge = useCallback((el) => {
        const m = moving.current;
        if (!m || !follow.current)
            return;
        if (m.gap + (m.top - el.scrollTop) > FOLLOW_PX) {
            follow.current = false;
            moving.current = null;
        }
    }, []);
    /** Shown again after hidden: a scrolled-up log goes back to where it was */
    const shown = useCallback((el) => {
        if (!hidden.current)
            return;
        hidden.current = false;
        if (!follow.current)
            el.scrollTop = last.current.top;
    }, []);
    /** The anchored row again after a reset (a new element with the same key), else null */
    const refind = useCallback(() => {
        const key = anchor.current?.row.getAttribute('data-chat-key');
        if (!key)
            return null;
        return contentRef.current?.querySelector(`[data-chat-key="${CSS.escape(key)}"]`) ?? null;
    }, [contentRef]);
    // rows that were never laid out count with a placeholder height (content-visibility): the first
    // look at a new log would aim at a wrong place for a frame. It is laid out in full once; the
    // browser remembers each row's height from then on
    const laidOut = useRef(null);
    const layOut = useCallback((content) => {
        if (!content || laidOut.current === content || !content.querySelector('[data-chat-key]'))
            return;
        laidOut.current = content;
        content.dataset.fullLayout = '';
        const later = (frames) => requestAnimationFrame(() => frames ? later(frames - 1) : content.removeAttribute('data-full-layout'));
        later(2);
    }, []);
    const keep = useCallback(() => {
        const el = listRef.current;
        if (!el)
            return;
        // hidden (maximised threads, other tab): nothing to measure, the place is kept for later
        if (!el.clientHeight) {
            hidden.current = true;
            return;
        }
        layOut(contentRef.current);
        shown(el);
        const p = pending.current;
        if (p) {
            // a remounted log: its rows are still coming, the place waits for its row
            const row = contentRef.current?.querySelector(`[data-chat-key="${CSS.escape(p.key)}"]`);
            if (!row)
                return;
            pending.current = null;
            follow.current = false;
            const at = charAt(row, p.char);
            anchor.current = {
                row,
                offset: p.rowDy,
                text: at && { node: at.node, index: at.index, dy: p.dy },
            };
            last.current = { ...last.current, top: el.scrollTop };
            // the rows the remount rendered are no new content: measured from here on
            tail.current = tailOf(contentRef.current);
        }
        const prev = last.current;
        const prevTail = tail.current;
        judge(el);
        // the reader's scroll has not landed yet: never pinned meanwhile
        if (follow.current && moving.current)
            return;
        // a key or drag up whose scroll event has not come yet: the position tells, measured against
        // the last look (content arriving since is no distance the reader went)
        if (follow.current &&
            byReader() &&
            el.scrollTop < prev.top - 2 &&
            prev.height - prev.client - el.scrollTop > FOLLOW_PX)
            follow.current = false;
        if (follow.current) {
            replaying.current = false;
            el.scrollTop = el.scrollHeight;
        }
        else {
            const a = anchor.current;
            if (replaying.current && a) {
                // its history is still coming: the place waits for the row and enough height below it
                const kept = a.row.isConnected;
                const row = kept ? a.row : refind();
                if (!row)
                    return;
                a.row = row;
                const off = () => row.getBoundingClientRect().top - el.getBoundingClientRect().top - a.offset;
                el.scrollTop += off();
                // the old row (reset not rendered yet) or too little height yet: the wait goes on
                if (kept || Math.abs(off()) >= 1)
                    return;
                replaying.current = false;
                record(el);
                return;
            }
            if (Math.abs(el.scrollTop - prev.top) > 2 || !a) {
                // moved since the last look (logs have overflow-anchor: none, so only the reader moves
                // them): that is the place to keep
                record(el);
            }
            const now = anchor.current;
            if (now?.row.isConnected) {
                const top = el.getBoundingClientRect().top;
                // the reader's character where it still is, else the top of its message
                const t = now.text;
                const at = t?.node.isConnected ? charTop(t.node, t.index) : null;
                const shift = at !== null ? at - top - t.dy : now.row.getBoundingClientRect().top - top - now.offset;
                if (Math.abs(shift) >= 1) {
                    el.scrollTop += shift;
                    corrected.current = el.scrollTop;
                }
            }
            // a new or longer newest row: new content below. Height is no measure here: a reflow
            // (pane width, split) grows the log too
            if (tailOf(contentRef.current) !== prevTail)
                setUnseen(true);
            // the reader's character stays the anchor: rows just scrolled in (content-visibility) have
            // no layout yet, a new measure now would anchor a row that moves at the next frame
            if (now?.row.isConnected)
                return look(el);
        }
        record(el);
    }, [listRef, contentRef, record, judge, shown, refind, look, layOut]);
    const onScroll = useCallback(() => {
        const el = listRef.current;
        if (!el)
            return;
        if (!el.clientHeight) {
            hidden.current = true;
            return;
        }
        if (pending.current) {
            // the browser's scrolls while the rows come are no place; the reader's own ends the wait
            if (!byReader())
                return;
            pending.current = null;
        }
        // the log was resized or rewrapped since the last look and the reader did not scroll: this is
        // the scroll of the last correction, arriving after a further reflow. The place is corrected
        // first; recording it as it is would anchor the reflowed, uncorrected top
        const l = last.current;
        if (!byReader() &&
            !moving.current &&
            (el.scrollHeight !== l.height || el.clientHeight !== l.client)) {
            keep();
            return;
        }
        shown(el);
        if (moving.current) {
            judge(el);
            // still in the zone: the end is taken again once the wheel is done
            if (follow.current)
                return;
        }
        else if (replaying.current && !readerSinceReplay()) {
            // the reset emptied the log for a moment: no decision until its rows are back
            return;
        }
        else if (el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX) {
            follow.current = true;
            setUnseen(false);
        }
        else if (byReader() &&
            el.scrollTop < last.current.top - 2 &&
            last.current.height - last.current.client - el.scrollTop > FOLLOW_PX) {
            // only the reader's scroll up out of the zone lets go; layout shifts never move the top up
            follow.current = false;
        }
        if (byReader() && (!replaying.current || readerSinceReplay()))
            replaying.current = false;
        // the scroll of this hook's own correction: the anchor stays
        // (a wheel just before the resize does not make it the reader's: they never land on its pixel)
        const own = !follow.current &&
            anchor.current?.row.isConnected &&
            corrected.current !== null &&
            Math.abs(el.scrollTop - corrected.current) <= 1;
        if (own)
            look(el);
        else
            record(el);
    }, [listRef, record, judge, shown, keep, look]);
    // the wheel comes before the scroll it starts: until it lands the log is not pinned, and only
    // leaving the zone (from where the wheel started) lets go of the end
    const onWheel = useCallback((e) => {
        const el = listRef.current;
        reader.current = performance.now();
        if (e.deltaY < 0 && el && el.scrollTop > 0 && follow.current) {
            const l = last.current;
            moving.current ??= { top: l.top, gap: Math.max(0, l.height - l.top - l.client) };
            clearTimeout(wheelEnd.current);
            wheelEnd.current = setTimeout(() => {
                moving.current = null;
                keep();
            }, WHEEL_MS);
        }
    }, [listRef, keep]);
    const toEnd = useCallback(() => {
        follow.current = true;
        moving.current = null;
        replaying.current = false;
        setUnseen(false);
        keep();
    }, [keep]);
    /** Let go of the end without a scroll (a jump to an older prompt) */
    const release = useCallback(() => {
        follow.current = false;
        moving.current = null;
    }, []);
    /** Before a reset whose history comes again (a reconnect): a scrolled-up place waits for its row */
    const replayEnd = useRef(undefined);
    const replay = useCallback(() => {
        replaying.current = !follow.current;
        replayAt.current = performance.now();
        clearTimeout(replayEnd.current);
        // a row that never comes back (it was on an older page) holds the place no longer than this
        replayEnd.current = setTimeout(() => (replaying.current = false), REPLAY_MS);
    }, []);
    useLayoutEffect(() => {
        // the last look was at the old element: its scrollTop must not read as a scroll up
        last.current = { top: 0, height: 0, client: 0 };
        hidden.current = false;
        if (!pending.current)
            return toEnd();
        follow.current = false;
        // a row that never comes (an older page) holds the place no longer than this
        const giveUp = setTimeout(() => {
            if (!pending.current)
                return;
            pending.current = null;
            toEnd();
        }, REPLAY_MS);
        return () => clearTimeout(giveUp);
    }, [mount, toEnd]);
    useEffect(() => () => {
        clearTimeout(wheelEnd.current);
        clearTimeout(replayEnd.current);
        cancelAnimationFrame(redraw.current);
    }, []);
    // before the first paint: an input that grows right after the mount must not show a gap below the
    // end until a passive effect gets its turn (200 ms on a busy machine)
    useLayoutEffect(() => {
        const list = listRef.current;
        const content = contentRef.current;
        if (!list || typeof ResizeObserver === 'undefined')
            return;
        const observer = new ResizeObserver(keep);
        // content: streaming, images, late heights; list: input, status line or pane resized
        observer.observe(list);
        if (content)
            observer.observe(content);
        return () => observer.disconnect();
    }, [mount, keep, listRef, contentRef]);
    useEffect(() => {
        const list = listRef.current;
        if (!list)
            return;
        const now = () => (reader.current = performance.now());
        const hold = () => (reader.current = Infinity);
        const letGo = () => reader.current === Infinity && now();
        const key = (e) => {
            const t = e.target;
            // keys typed into a field are no scroll
            if (SCROLL_KEYS.has(e.key) && !t?.closest('textarea, input, [contenteditable="true"]'))
                now();
        };
        list.addEventListener('pointerdown', hold);
        list.addEventListener('touchstart', hold, { passive: true });
        window.addEventListener('pointerup', letGo);
        window.addEventListener('pointercancel', letGo);
        window.addEventListener('touchend', letGo);
        window.addEventListener('touchcancel', letGo);
        window.addEventListener('keydown', key);
        return () => {
            list.removeEventListener('pointerdown', hold);
            list.removeEventListener('touchstart', hold);
            window.removeEventListener('pointerup', letGo);
            window.removeEventListener('pointercancel', letGo);
            window.removeEventListener('touchend', letGo);
            window.removeEventListener('touchcancel', letGo);
            window.removeEventListener('keydown', key);
        };
    }, [mount, listRef]);
    return { keep, onScroll, onWheel, toEnd, release, replay, unseen };
}
