import { describe, expect, it } from 'vitest';
import { heldByThread, threadTag, type ChatThread } from '../utils/chatThreads';

const shop: ChatThread = {
  id: 't1',
  tag: threadTag({ project: 'Shop', task: 'Checkout' }),
  name: { project: 'Shop', task: 'Checkout' },
  createdAt: 0,
  readAt: 0,
  agents: [],
  closed: false,
};

describe('the held messages of the tabs', () => {
  it('go to the thread their tag names, the others to the main chat', () => {
    const held = [
      { id: 'h1', text: `${shop.tag}\nhow far?` },
      { id: 'h2', text: 'just a note' },
      { id: 'h3', text: `${shop.tag}\nand now?` },
    ];
    const map = heldByThread(held, [shop]);
    expect(map.get('t1')?.map((h) => h.id)).toEqual(['h1', 'h3']);
    expect(map.get('main')?.map((h) => h.id)).toEqual(['h2']);
  });

  it('a tag of an unknown thread is the main chat', () => {
    const held = [{ id: 'h1', text: '[Thread: Shop · Payments]\nhow far?' }];
    expect(heldByThread(held, [shop]).get('main')?.map((h) => h.id)).toEqual(['h1']);
  });

  it('no held message, no tab', () => {
    expect(heldByThread([], [shop]).size).toBe(0);
  });
});
