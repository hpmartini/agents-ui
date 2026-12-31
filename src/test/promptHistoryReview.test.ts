import { afterEach, expect, it, vi } from 'vitest';
import {
  trackPromptEdit,
  rememberPrompt,
  readPrompts,
  type PromptEditTracker,
} from '../utils/promptVersions';
afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

it('B1 typing with typo corrections keeps older version', () => {
  vi.useFakeTimers();
  const s = 'b1';
  rememberPrompt(s, 'WICHTIGER ALTER PROMPT');
  const tr: PromptEditTracker = {};
  let v = '';
  for (let i = 0; i < 25; i++) {
    vi.advanceTimersByTime(1600);
    // type a word with a typo, backspace once, fix
    for (const ch of `wort${i}x`) {
      const n = v + ch;
      trackPromptEdit(tr, s, v, n, { inputType: 'insertText' });
      v = n;
    }
    const n = v.slice(0, -1);
    trackPromptEdit(tr, s, v, n, { inputType: 'deleteContentBackward' });
    v = n;
    const m = v + ' ';
    trackPromptEdit(tr, s, v, m, { inputType: 'insertText' });
    v = m;
  }
  const list = readPrompts(s);
  expect(list).toEqual(['WICHTIGER ALTER PROMPT']);
});

it('B1 slow backspaces (>1.5s apart) keep older version', () => {
  vi.useFakeTimers();
  const s = 'b1slow';
  const older = Array.from({ length: 19 }, (_, i) => `Independent prompt ${i}`);
  for (const prompt of older) rememberPrompt(s, prompt);
  const tr: PromptEditTracker = {};
  let v = 'x'.repeat(100);
  for (let i = 0; i < 100; i++) {
    vi.advanceTimersByTime(1600);
    const n = v.slice(0, -1);
    trackPromptEdit(tr, s, v, n, { inputType: 'deleteContentBackward' });
    v = n;
  }
  const list = readPrompts(s);
  expect(list).toEqual(['x'.repeat(100), ...older.reverse()]);
});

it('B1 IME: composition delete steps', () => {
  const s = 'ime';
  rememberPrompt(s, 'WICHTIGER ALTER PROMPT');
  const tr: PromptEditTracker = {};
  let v = '';
  for (let i = 0; i < 30; i++) {
    // composition: k -> か -> commit
    trackPromptEdit(tr, s, v, v + 'k', { inputType: 'insertCompositionText', composing: true });
    trackPromptEdit(tr, s, v + 'k', v + 'か', {
      inputType: 'insertCompositionText',
      composing: true,
    });
    trackPromptEdit(tr, s, v + 'か', v + 'か', { inputType: 'insertCompositionText' });
    v = v + 'か';
  }
  expect(readPrompts(s)).toContain('WICHTIGER ALTER PROMPT');
});
