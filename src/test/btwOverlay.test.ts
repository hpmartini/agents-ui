import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createBtwCapture,
  mergeBtwAnswer,
  nextBtwEntry,
  parseBtwOverlay,
} from '../utils/btwOverlay';

// Real screen of Claude Code 2.1.347 with a /btw answer open (tmux capture of a --session-id pane)
const screen = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'btw-overlay-claude-2.1.347.txt'),
  'utf8'
);
const numbers = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

describe('parseBtwOverlay', () => {
  it('reads question and the visible answer from the real overlay', () => {
    const overlay = parseBtwOverlay(screen);
    expect(overlay).not.toBeNull();
    expect(overlay?.question).toBe(
      'Welches Wort solltest du dir merken? Nenne es und zähle danach die Zahlen 1 bis 30 je in eigener Zeile auf.'
    );
    expect(overlay?.answer).toBe(['Pinguin', '', ...numbers(1, 24)].join('\n'));
    // the ↓ at the right edge: the answer goes on below
    expect(overlay?.more).toBe(true);
  });

  it('is null without the overlay footer (prompt screen, plain /btw typed in the input)', () => {
    expect(parseBtwOverlay('❯ /btw was ist los\n──────\n  ? for shortcuts')).toBeNull();
    expect(parseBtwOverlay(screen.replace(/↑\/↓ to scroll.*$/m, ''))).toBeNull();
  });

  it('joins a question the TUI wrapped over several lines', () => {
    const wrapped = screen.replace(/ {2}\/btw (.*) Nenne es (.*)$/m, '  /btw $1\n  Nenne es $2');
    expect(parseBtwOverlay(wrapped)?.question).toBe(
      'Welches Wort solltest du dir merken? Nenne es und zähle danach die Zahlen 1 bis 30 je in eigener Zeile auf.'
    );
  });
});

describe('mergeBtwAnswer', () => {
  const first = ['Pinguin', '', ...numbers(1, 24)].join('\n');
  it('appends what scrolling down revealed', () => {
    const scrolled = numbers(5, 30).join('\n');
    expect(mergeBtwAnswer(first, scrolled)).toBe(['Pinguin', '', ...numbers(1, 30)].join('\n'));
  });
  it('keeps the longer text when one contains the other', () => {
    expect(mergeBtwAnswer(first, numbers(3, 9).join('\n'))).toBe(first);
    expect(mergeBtwAnswer('Pinguin', first)).toBe(first);
  });
  it('prepends what scrolling up revealed', () => {
    const later = numbers(5, 30).join('\n');
    expect(mergeBtwAnswer(later, first)).toBe(['Pinguin', '', ...numbers(1, 30)].join('\n'));
  });
});

describe('nextBtwEntry', () => {
  const page1 = {
    question: 'Q',
    answer: ['Pinguin', '', ...numbers(1, 24)].join('\n'),
    more: true,
  };
  const page2 = { question: 'Q', answer: numbers(5, 30).join('\n'), more: false };
  it('starts an entry for a new question', () => {
    expect(nextBtwEntry(null, page1, 100, 'id1')).toEqual({ id: 'id1', at: 100, ...page1 });
  });
  it('merges the next page of the same question; seeing the end clears more', () => {
    const first = nextBtwEntry(null, page1, 100, 'id1');
    expect(nextBtwEntry(first, page2, 200, 'id2')).toEqual({
      id: 'id1',
      at: 100,
      question: 'Q',
      answer: ['Pinguin', '', ...numbers(1, 30)].join('\n'),
      more: false,
    });
  });
  it('returns the same object when nothing changed (no save)', () => {
    const first = nextBtwEntry(null, page1, 100, 'id1');
    expect(nextBtwEntry(first, page1, 200, 'id2')).toBe(first);
  });
  it('starts a new entry for another question', () => {
    const first = nextBtwEntry(null, page1, 100, 'id1');
    expect(nextBtwEntry(first, { ...page2, question: 'R' }, 200, 'id2')?.id).toBe('id2');
  });
});

describe('createBtwCapture', () => {
  it('saves only after the overlay read the same twice, once per change', () => {
    const step = createBtwCapture();
    expect(step(screen, 1, 'a')).toBeNull();
    const saved = step(screen, 2, 'b');
    expect(saved?.question).toMatch(/^Welches Wort/);
    expect(saved?.id).toBe('b');
    expect(step(screen, 3, 'c')).toBeNull();
  });
  it('ignores screens without the overlay and starts a new entry after it closed', () => {
    const step = createBtwCapture();
    expect(step('❯ prompt', 1, 'a')).toBeNull();
    step(screen, 2, 'b');
    expect(step(screen, 3, 'c')?.id).toBe('c');
    step('❯ prompt', 4, 'd');
    step(screen, 5, 'e');
    expect(step(screen, 6, 'f')?.id).toBe('f');
  });
});
