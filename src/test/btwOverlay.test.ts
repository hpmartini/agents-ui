import fs from 'node:fs';
import path from 'node:path';
import { Terminal } from '@xterm/xterm';
import { describe, expect, it } from 'vitest';
import {
  createBtwCapture,
  mergeBtwAnswer,
  nextBtwEntry,
  parseBtwOverlay,
  readBtwOverlay,
} from '../utils/btwOverlay';

// Real screens of Claude Code 2.1.347 with a /btw overlay open (tmux captures)
const fixture = (name: string) =>
  fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8').trimEnd();
const screen = fixture('btw-overlay-claude-2.1.347.txt');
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

// Every footer but the scrollable one without history went unread: no answer was ever saved
describe('the overlay forms of Claude Code 2.1.347', () => {
  const gamma =
    'Antworte nur mit Gamma und wiederhole danach diese Frage woertlich, sie ist absichtlich laenger als eine Zei…';
  it('a short answer (no scroll key)', () => {
    expect(parseBtwOverlay(fixture('btw-short-claude-2.1.347.txt'))).toEqual({
      question: 'Welches Wort solltest du dir merken?',
      answer: 'Pinguin',
      more: false,
      pending: false,
      count: 1,
    });
  });
  it('with history: each question is its own, the newest one shows', () => {
    const overlay = parseBtwOverlay(fixture('btw-history-claude-2.1.347.txt'));
    expect(overlay).toMatchObject({ question: gamma, count: 3, pending: false, more: false });
    expect(overlay?.answer).toMatch(/^Gamma/);
  });
  it('with history and a long answer', () => {
    expect(parseBtwOverlay(fixture('btw-history-long-claude-2.1.347.txt'))).toMatchObject({
      question: 'Zaehle von 1 bis 60, jede Zahl in eigener Zeile.',
      count: 2,
      more: true,
    });
  });
  it('an answer still being written is pending', () => {
    expect(parseBtwOverlay(fixture('btw-pending-claude-2.1.347.txt'))).toMatchObject({
      question: 'Zaehle von 1 bis 40, jede Zahl in eigener Zeile.',
      count: 4,
      pending: true,
    });
  });
  it('an older question browsed to: the bold one, not the newest', async () => {
    const term = new Terminal({ cols: 120, rows: 12, allowProposedApi: true });
    const raw = fixture('btw-history-older-claude-2.1.347.ansi').replaceAll('\n', '\r\n');
    await new Promise<void>((done) => term.write(raw, done));
    expect(readBtwOverlay(term)).toMatchObject({
      question: 'Antworte nur mit Beta.',
      answer: 'Beta',
      count: 3,
    });
    term.dispose();
  });
  // A background job's pane (`claude attach`) adds "· ← N agents" to the footer, wrapped beside it
  it.each([
    [140, /^Green, when mixing paint or pigments\. .* roughly white instead\.$/],
    [90, /^Green, .* blue and yellow\ngive roughly white instead\.$/],
    [70, /^Green, .* \(additive\nmixing\), .* instead\.$/],
    [48, /^Green, .* With\nlight .* yellow\ngive roughly white instead\.$/],
  ])('a background job, %i columns wide', (width, answer) => {
    const overlay = parseBtwOverlay(fixture(`btw-job-${width}-claude-2.1.347.txt`));
    expect(overlay).toMatchObject({ count: 2, pending: false, more: false });
    expect(overlay?.question).toMatch(/^Which colour do you get from blue an/);
    expect(overlay?.answer).toMatch(answer);
  });
  it('an answer that quotes /btw lines and an overlay footer stays the answer', () => {
    const quoting = fixture('btw-short-claude-2.1.347.txt').replace(
      '    Pinguin',
      '    /btw so fragst du\n    esc to close'
    );
    expect(parseBtwOverlay(quoting)).toMatchObject({
      question: 'Welches Wort solltest du dir merken?',
      answer: '/btw so fragst du\nesc to close',
    });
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
  const overlay = parseBtwOverlay(screen);
  it('saves only after the overlay read the same twice, once per change', () => {
    const step = createBtwCapture();
    expect(step(overlay, 1, 'a')).toBeNull();
    const saved = step(overlay, 2, 'b');
    expect(saved?.question).toMatch(/^Welches Wort/);
    expect(saved?.id).toBe('b');
    expect(step(overlay, 3, 'c')).toBeNull();
  });
  it('ignores screens without the overlay and starts a new entry after it closed', () => {
    const step = createBtwCapture();
    expect(step(null, 1, 'a')).toBeNull();
    step(overlay, 2, 'b');
    expect(step(overlay, 3, 'c')?.id).toBe('c');
    step(null, 4, 'd');
    step(overlay, 5, 'e');
    expect(step(overlay, 6, 'f')?.id).toBe('f');
  });
  it('waits for the complete answer', () => {
    const step = createBtwCapture();
    const pending = parseBtwOverlay(fixture('btw-pending-claude-2.1.347.txt'));
    step(pending, 1, 'a');
    expect(step(pending, 2, 'b')).toBeNull();
    const done = pending && { ...pending, pending: false, answer: '1' };
    step(done, 3, 'c');
    expect(step(done, 4, 'd')).toEqual({
      id: 'd',
      at: 4,
      question: 'Zaehle von 1 bis 40, jede Zahl in eigener Zeile.',
      answer: '1',
      more: false,
    });
  });
});
