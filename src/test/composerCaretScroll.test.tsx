import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { useRef, useState } from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithAgents as render } from './agents';
import { ChatComposer } from '../components/AgentsView/Chat/ChatComposer';

// Enter / Tab in a list taller than the field: the field's scroll follows the caret, not the end

function Composer() {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  return (
    <ChatComposer
      chatId={null}
      value={value}
      onChange={setValue}
      onSubmit={() => {}}
      onStop={() => {}}
      busy={false}
      disabled={false}
      submitKey="enter"
      history={[]}
      commands={[]}
      agents={[]}
      inputRef={inputRef}
    />
  );
}

const LINE = 24;
const LIST = Array.from({ length: 40 }, (_, i) => `- item ${i + 1}`).join('\n');
let top = 0;

/** jsdom has no layout: 24 px per line, a 120 px window, scrollTop clamped like a browser */
function layout() {
  const proto = HTMLTextAreaElement.prototype;
  const content = (el: HTMLTextAreaElement) => el.value.split('\n').length * LINE;
  vi.spyOn(proto, 'clientWidth', 'get').mockReturnValue(300);
  vi.spyOn(proto, 'clientHeight', 'get').mockReturnValue(120);
  vi.spyOn(proto, 'offsetHeight', 'get').mockReturnValue(120);
  vi.spyOn(proto, 'scrollHeight', 'get').mockImplementation(function (this: HTMLTextAreaElement) {
    return content(this);
  });
  vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(() => top);
  vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (
    this: Element,
    v: number
  ) {
    if (this instanceof HTMLTextAreaElement) top = Math.max(0, Math.min(v, content(this) - 120));
  });
}

/** caret at the end of line `line` (0-based), field scrolled to show it at the top */
function caretAt(el: HTMLTextAreaElement, line: number) {
  const pos = el.value
    .split('\n')
    .slice(0, line + 1)
    .join('\n').length;
  el.focus();
  el.setSelectionRange(pos, pos);
  top = line * LINE;
}

const input = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
const caretLineTop = (el: HTMLTextAreaElement) =>
  (el.value.slice(0, el.selectionStart).split('\n').length - 1) * LINE;

describe('the field scrolls with the caret in a list', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    top = 0;
  });

  for (const key of ['Enter', 'Tab'] as const)
    it(`${key} on line 3 keeps the caret in view instead of jumping to the end`, () => {
      layout();
      render(<Composer />);
      fireEvent.change(input(), { target: { value: LIST } });
      caretAt(input(), 2);
      fireEvent.keyDown(input(), { key, shiftKey: key === 'Enter' });
      const caret = caretLineTop(input());
      expect(input().value).not.toBe(LIST); // the list edit ran
      expect(caret).toBeGreaterThanOrEqual(top);
      expect(caret + LINE).toBeLessThanOrEqual(top + 120);
    });

  it('Enter on the last visible line scrolls by that line only', () => {
    layout();
    render(<Composer />);
    fireEvent.change(input(), { target: { value: LIST } });
    caretAt(input(), 4);
    top = 0; // lines 0–4 visible, the caret on the last
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true });
    expect(caretLineTop(input())).toBe(5 * LINE);
    expect(top).toBe(LINE);
  });

  it('Home again and again from the end keeps the caret line in view', () => {
    layout();
    render(<Composer />);
    fireEvent.change(input(), { target: { value: LIST } });
    caretAt(input(), 39);
    top = 40 * LINE - 120; // at the end
    for (let i = 0; i < 40; i++) {
      fireEvent.keyDown(input(), { key: 'Home' });
      const caret = caretLineTop(input());
      expect(caret).toBeGreaterThanOrEqual(top);
      expect(caret + LINE).toBeLessThanOrEqual(top + 120);
    }
    expect(input().selectionStart).toBe(0);
  });

  it('End again and again from the top keeps the caret line in view', () => {
    layout();
    render(<Composer />);
    fireEvent.change(input(), { target: { value: LIST } });
    caretAt(input(), 0);
    input().setSelectionRange(0, 0);
    top = 0;
    for (let i = 0; i < 40; i++) {
      fireEvent.keyDown(input(), { key: 'End' });
      const caret = caretLineTop(input());
      expect(caret).toBeGreaterThanOrEqual(top);
      expect(caret + LINE).toBeLessThanOrEqual(top + 120);
    }
    expect(input().selectionStart).toBe(LIST.length);
  });
});
