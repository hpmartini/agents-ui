// A log remounted with a change of the split tree goes back to the reader's place; that jump is no new content,
// so "New messages" must not show (review R1 of the scroll fix: the pill came after every split).
import { describe, it, expect, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useFollowLog } from '../hooks/useFollowLog';

const ROW = 100;
const originalRect = Element.prototype.getBoundingClientRect;
afterEach(() => {
  Element.prototype.getBoundingClientRect = originalRect;
  document.body.innerHTML = '';
});

function log(rows: number, view = 300) {
  const list = document.createElement('div');
  const content = document.createElement('div');
  for (let i = 0; i < rows; i++) {
    const row = document.createElement('div');
    row.setAttribute('data-chat-key', `r${i}`);
    content.appendChild(row);
  }
  list.appendChild(content);
  document.body.appendChild(list);
  let top = 0;
  const height = rows * ROW;
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => height });
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => view });
  Object.defineProperty(list, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (v: number) => (top = Math.max(0, Math.min(v, height - view))),
  });
  const kids = [...content.children];
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this === list) return new DOMRect(0, 0, 300, view);
    const i = kids.indexOf(this);
    if (i >= 0) return new DOMRect(0, i * ROW - top, 300, ROW);
    return originalRect.call(this);
  };
  return { list, content };
}

describe('useFollowLog restore after a remount', () => {
  it('goes back to the remembered row and does not report new messages', () => {
    const { list, content } = log(20);
    const listRef = { current: list };
    const contentRef = { current: content };
    const memory = { initial: { key: 'r10', char: 0, dy: 0, rowDy: 0 }, save: () => {} };
    const { result } = renderHook(() => useFollowLog(listRef, contentRef, 'm1', memory));
    act(() => result.current.keep());
    expect(list.scrollTop).toBe(10 * ROW);
    expect(result.current.unseen).toBe(false);
  });
});
