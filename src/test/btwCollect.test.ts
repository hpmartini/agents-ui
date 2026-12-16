import { describe, expect, it } from 'vitest';
import type { BtwEntry } from '../transport';
import { collectBtw, type BtwPaneAccess } from '../utils/btwCollect';

const VISIBLE = 2;

/** Claude Code's overlay: newest question first, Tab goes back in time and wraps, ↓ scrolls.
 * A key shows its effect only after `lag` waits, as the TUI does. */
function fakePane(history: { question: string; lines: string[] }[], lag = 3) {
  const state = { open: false, at: 0, top: 0, keys: [] as string[], saved: [] as BtwEntry[] };
  const due: { in: number; run: () => void }[] = [];
  const later = (run: () => void) => due.push({ in: lag, run });
  const pane: BtwPaneAccess = {
    read: () => {
      const entry = history[state.at];
      if (!state.open || !entry) return null;
      return {
        question: entry.question,
        answer: entry.lines.slice(state.top, state.top + VISIBLE).join('\n'),
        more: state.top + VISIBLE < entry.lines.length,
        pending: false,
        count: history.length,
      };
    },
    press: (keys) => {
      state.keys.push(keys);
      later(() => {
        if (keys === '\x1b') state.open = false;
        if (keys === '\t') Object.assign(state, { at: (state.at + 1) % history.length, top: 0 });
        if (keys === '\x1b[B') {
          const last = Math.max(0, (history[state.at]?.lines.length ?? 0) - VISIBLE);
          state.top = Math.min(state.top + 1, last);
        }
      });
      return true;
    },
    type: (text) => {
      state.keys.push(text);
      later(() => (state.open = history.length > 0));
      return true;
    },
    save: async (entry) => void state.saved.push(entry),
    wait: async () => {
      for (const d of due) if (--d.in === 0) d.run();
    },
  };
  return { pane, state };
}

describe('collectBtw', () => {
  it('saves every answer in full, newest first, and closes the overlay', async () => {
    const { pane, state } = fakePane([
      { question: 'newest', lines: ['a'] },
      { question: 'long', lines: ['1', '2', '3', '4', '5'] },
      { question: 'oldest', lines: ['z'] },
    ]);
    const progress: string[] = [];
    const saved = await collectBtw(pane, (done, total) => progress.push(`${done}/${total}`), 1000);
    expect(saved).toBe(3);
    expect(state.saved.map((e) => [e.question, e.answer, e.more, e.at])).toEqual([
      ['newest', 'a', false, 1000],
      ['long', '1\n2\n3\n4\n5', false, 999],
      ['oldest', 'z', false, 998],
    ]);
    expect(progress).toEqual(['0/3', '1/3', '2/3', '3/3']);
    expect(state.keys[0]).toBe('/btw');
    expect(state.keys.at(-1)).toBe('\x1b');
    await pane.wait(0);
    await pane.wait(0);
    await pane.wait(0);
    expect(state.open).toBe(false);
  });

  it('reads two neighbours that look the same', async () => {
    const same = { question: 'again?', lines: ['yes'] };
    const { pane, state } = fakePane([same, same]);
    expect(await collectBtw(pane, () => {}, 1000)).toBe(2);
    expect(state.saved).toHaveLength(2);
  });

  it('saves nothing when no overlay opens', async () => {
    const { pane, state } = fakePane([]);
    expect(await collectBtw(pane, () => {}, 1000)).toBe(0);
    expect(state.keys).toEqual(['/btw']);
  });

  it('closes the overlay when saving fails', async () => {
    const { pane, state } = fakePane([{ question: 'q', lines: ['a'] }]);
    pane.save = () => Promise.reject(new Error('disk full'));
    await expect(collectBtw(pane, () => {}, 1000)).rejects.toThrow('disk full');
    expect(state.keys.at(-1)).toBe('\x1b');
  });
});
