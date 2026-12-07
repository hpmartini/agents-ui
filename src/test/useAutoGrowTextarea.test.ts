import { afterEach, describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { fitHeight, useAutoGrowTextarea } from '../hooks/useAutoGrowTextarea';

describe('fitHeight (prompt field)', () => {
  const box = { min: 42, max: 320, pinned: null };
  it.each([
    [0, 42, false], // measured while hidden: still one full line, never padding-only
    [66, 66, false],
    [320, 320, false],
    [500, 320, true], // past the cap: scrollbar instead of clipped text
  ])('content %i -> height %i, scroll %s', (content, height, scroll) => {
    expect(fitHeight(content, box)).toEqual({ height, scroll });
  });

  it('a dragged (pinned) height wins, scrolls when the text is taller', () => {
    expect(fitHeight(66, { ...box, pinned: 200 })).toEqual({ height: 200, scroll: false });
    expect(fitHeight(500, { ...box, pinned: 200 })).toEqual({ height: 200, scroll: true });
    expect(fitHeight(66, { ...box, pinned: 10 })).toEqual({ height: 42, scroll: true });
  });
});

describe('useAutoGrowTextarea cap', () => {
  // the content is measured on a copy beside the field: jsdom has no layout, so every textarea
  // reports the content height; the field is attached for its copy to have a place
  const sized = (el: HTMLTextAreaElement, content: number) => {
    Object.defineProperty(el, 'clientWidth', { value: 300 });
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(content);
    document.body.append(el);
  };
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('typed text grows the field only up to pinMax (40 % of a short pane), then scrolls', () => {
    const el = document.createElement('textarea');
    sized(el, 480);
    el.value = 'many\nlines';
    const ref = { current: el };
    renderHook(() => useAutoGrowTextarea(ref, el.value, { min: 42, max: 320, pinMax: () => 144 }));
    expect(el.style.height).toBe('144px');
    expect(el.style.overflowY).toBe('auto');
  });

  it('an empty field shows its whole placeholder, even above pinMax', () => {
    const el = document.createElement('textarea');
    sized(el, 66);
    renderHook(() =>
      useAutoGrowTextarea({ current: el }, '', { min: 42, max: 320, pinMax: () => 42 })
    );
    expect(el.style.height).toBe('66px');
    expect(el.style.overflowY).toBe('hidden');
  });
});

describe('useAutoGrowTextarea measuring', () => {
  it('never sets the field itself to height auto and leaves no copy behind', () => {
    const el = document.createElement('textarea');
    el.id = 'field';
    Object.defineProperty(el, 'clientWidth', { value: 300 });
    document.body.append(el);
    const heights: string[] = [];
    const style = el.style;
    const set = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'height');
    Object.defineProperty(style, 'height', {
      get: () => set?.get?.call(style),
      set: (v: string) => (heights.push(v), set?.set?.call(style, v)),
    });
    renderHook(() => useAutoGrowTextarea({ current: el }, 'a\nb', { min: 42, max: 320 }));
    expect(heights).not.toContain('auto');
    expect(document.querySelectorAll('textarea')).toHaveLength(1);
    document.body.replaceChildren();
  });
});
