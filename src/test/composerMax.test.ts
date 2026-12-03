import { describe, expect, it } from 'vitest';
import { composerMaxHeight } from '../components/AgentsView/Chat/composerMax';

const size = (el: Element, sizes: Record<string, number>) => {
  for (const [key, value] of Object.entries(sizes))
    Object.defineProperty(el, key, { value, configurable: true });
};

/** A pane with the main log (hidden: zero height) before the open thread's log */
function pane(hiddenMain: boolean) {
  const root = document.createElement('div');
  root.setAttribute('data-chat-pane', '');
  root.innerHTML = `
    <div data-thread-panel="main" class="${hiddenMain ? 'hidden' : ''}"><div role="log"></div></div>
    <div data-thread-panel="t1"><div role="log"></div><textarea></textarea></div>`;
  const [main, thread] = [...root.querySelectorAll('[role="log"]')];
  size(root, { clientHeight: 800, scrollHeight: 800 });
  size(main, { clientHeight: hiddenMain ? 0 : 600 });
  size(thread, { clientHeight: 500 });
  const input = root.querySelector('textarea') as HTMLTextAreaElement;
  size(input, { offsetHeight: 60 });
  return input;
}

describe('the composer height limit', () => {
  it('measures the log of the open thread, not the hidden main log before it', () => {
    // field 60 + log 500 − room 100 = 460: the cap is 40 % of the pane
    expect(composerMaxHeight(pane(true))).toBe(320);
  });

  it('the main chat open: its own log counts', () => {
    expect(composerMaxHeight(pane(false))).toBe(320);
  });
});
