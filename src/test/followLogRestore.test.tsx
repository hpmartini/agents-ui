// "New messages" means content arrived below a scrolled-up reader. The jump back to a remounted log's place
// (split change) and a reflow (pane width) are no new content: the pill must not show for them (review R1 of
// the scroll fix: it came after every split and width change).
import { useLayoutEffect } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useFollowLog, type LogPlace } from '../hooks/useFollowLog';

const originalRect = Element.prototype.getBoundingClientRect;
afterEach(() => {
  Element.prototype.getBoundingClientRect = originalRect;
  document.body.innerHTML = '';
});

/** A log of `rows` rows of `rowPx` each; `reflow` changes the row height (a narrower or wider pane) */
function log(rows: number, view = 300) {
  const list = document.createElement('div');
  const content = document.createElement('div');
  const add = (i: number) => {
    const row = document.createElement('div');
    row.setAttribute('data-chat-key', `r${i}`);
    content.appendChild(row);
  };
  for (let i = 0; i < rows; i++) add(i);
  list.appendChild(content);
  document.body.appendChild(list);
  let top = 0;
  let rowPx = 100;
  const height = () => content.children.length * rowPx;
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: height });
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => view });
  Object.defineProperty(list, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (v: number) => (top = Math.max(0, Math.min(v, height() - view))),
  });
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this === list) return new DOMRect(0, 0, 300, view);
    const i = [...content.children].indexOf(this);
    if (i >= 0) return new DOMRect(0, i * rowPx - top, 300, rowPx);
    return originalRect.call(this);
  };
  return {
    list,
    content,
    reflow: (px: number) => (rowPx = px),
    append: () => add(content.children.length),
  };
}

function mounted(l: ReturnType<typeof log>, initial: { key: string } | null) {
  const memory = {
    initial: initial && { key: initial.key, char: 0, dy: 0, rowDy: 0 },
    save: () => {},
  };
  // stable refs, as a component's useRef
  const listRef = { current: l.list };
  const contentRef = { current: l.content };
  return renderHook(() => useFollowLog(listRef, contentRef, 'm1', memory));
}

describe('useFollowLog: "New messages" only for new content', () => {
  it('a remount goes back to the remembered row without the pill', () => {
    const l = log(20);
    const { result } = mounted(l, { key: 'r10' });
    act(() => result.current.keep());
    expect(l.list.scrollTop).toBe(1000);
    expect(result.current.unseen).toBe(false);
  });

  it('a reflow (narrower pane, taller rows) keeps the row without the pill; a new message shows it', () => {
    const l = log(20);
    const { result } = mounted(l, { key: 'r10' });
    act(() => result.current.keep());
    l.reflow(150);
    act(() => result.current.keep());
    expect(l.list.scrollTop).toBe(1500);
    expect(result.current.unseen).toBe(false);
    l.append();
    act(() => result.current.keep());
    expect(result.current.unseen).toBe(true);
  });

  it('a held (queued) message or a hint after the log rows does not hide new content', () => {
    const l = log(20);
    const held = document.createElement('div');
    held.textContent = 'queued: next question';
    l.content.appendChild(held);
    const { result } = mounted(l, { key: 'r10' });
    act(() => result.current.keep());
    expect(result.current.unseen).toBe(false);
    // a new message goes in before the held one
    const row = document.createElement('div');
    row.setAttribute('data-chat-key', 'r20');
    l.content.insertBefore(row, held);
    act(() => result.current.keep());
    expect(result.current.unseen).toBe(true);
  });
});

describe('useFollowLog: size changes right after the mount', () => {
  it('watches the log before the first paint, not only once passive effects run', () => {
    const l = log(20);
    const watched = new Set<Element>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = (el: Element) => void watched.add(el);
        disconnect() {}
      }
    );
    let beforePaint: Element[] = [];
    const listRef = { current: l.list };
    const contentRef = { current: l.content };
    renderHook(() => {
      useFollowLog(listRef, contentRef, 'm1');
      useLayoutEffect(() => void (beforePaint = [...watched]), []);
    });
    vi.unstubAllGlobals();
    expect(beforePaint).toEqual([l.list, l.content]);
  });
});

describe('useFollowLog: the place after a jump', () => {
  it('names the reader’s character once the rows it jumped to are drawn', async () => {
    const l = log(20);
    for (const row of l.content.children) row.textContent = 'one two three';
    const saved: (LogPlace | null)[] = [];
    const listRef = { current: l.list };
    const contentRef = { current: l.content };
    const { result } = renderHook(() =>
      useFollowLog(listRef, contentRef, 'm1', { initial: null, save: (p) => saved.push(p) })
    );
    // rows out of view have no text layout (content-visibility) until a frame has drawn them
    let drawn = false;
    const doc = document as unknown as { caretRangeFromPoint?: unknown };
    doc.caretRangeFromPoint = () => {
      if (!drawn) return null;
      const range = document.createRange();
      range.setStart(l.content.children[5].firstChild!, 4);
      return range;
    };
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 3, 8, 16);
    l.list.dispatchEvent(new Event('pointerdown'));
    l.list.scrollTop = 550;
    act(() => result.current.onScroll());
    expect(saved.at(-1)).toMatchObject({ key: 'r5', char: 0 });
    drawn = true;
    await act(() => new Promise((r) => setTimeout(r, 80)));
    expect(saved.at(-1)).toMatchObject({ key: 'r5', char: 4, dy: 3 });
    delete doc.caretRangeFromPoint;
  });
});
