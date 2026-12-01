import { describe, it, expect } from 'vitest';
import { isNextNeedsYouKey } from '../components/AgentsView/AgentsView';

const key = (init: Partial<KeyboardEvent>, target?: HTMLElement) => {
  const e = new KeyboardEvent('keydown', { code: 'KeyN', key: 'n', ...init });
  if (target) Object.defineProperty(e, 'target', { value: target });
  return e;
};

describe('next agent that needs you (#rd-rail)', () => {
  it('is the plain N key', () => {
    expect(isNextNeedsYouKey(key({}))).toBe(true);
    expect(isNextNeedsYouKey(key({ ctrlKey: true }))).toBe(false);
    expect(isNextNeedsYouKey(key({ metaKey: true }))).toBe(false);
    expect(isNextNeedsYouKey(key({ altKey: true }))).toBe(false);
    expect(isNextNeedsYouKey(key({ shiftKey: true }))).toBe(false);
  });

  it('does not fire in a text field, a select, an editable element or a terminal', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const term = document.createElement('div');
    term.className = 'xterm';
    const inTerm = term.appendChild(document.createElement('textarea'));
    expect(isNextNeedsYouKey(key({}, input))).toBe(false);
    expect(isNextNeedsYouKey(key({}, textarea))).toBe(false);
    expect(isNextNeedsYouKey(key({}, select))).toBe(false);
    expect(isNextNeedsYouKey(key({}, editable))).toBe(false);
    expect(isNextNeedsYouKey(key({}, inTerm))).toBe(false);
  });
});
