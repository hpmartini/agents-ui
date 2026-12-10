import { describe, it, expect } from 'vitest';
import { hiddenTabIds, stripScroll } from '../utils/agentWorkspace';

describe('hiddenTabIds', () => {
  it('lists tabs cut off on either side of the strip', () => {
    const strip = { left: 100, right: 500 };
    const tabs = [
      { id: 'a', left: 40, right: 160 },
      { id: 'b', left: 160, right: 280 },
      { id: 'c', left: 280, right: 500.5 },
      { id: 'd', left: 500, right: 620 },
    ];
    expect(hiddenTabIds(strip, tabs)).toEqual(['a', 'd']);
  });
});

describe('stripScroll', () => {
  const tabs = [
    { left: 0, right: 150, active: false },
    { left: 150, right: 300, active: false },
    { left: 300, right: 450, active: false },
    { left: 450, right: 600, active: true },
  ];
  it('stays at the start while the active tab fits', () => {
    expect(stripScroll(tabs, 600)).toBe(0);
    expect(stripScroll([{ left: 0, right: 150, active: true }, ...tabs.slice(1)], 200)).toBe(0);
  });
  it('starts at a tab edge so the active tab fits whole and no tab is cut on the left', () => {
    expect(stripScroll(tabs, 400)).toBe(300);
    expect(stripScroll(tabs, 320)).toBe(300);
  });
  it('starts at the active tab when it alone is wider than the strip', () => {
    expect(stripScroll(tabs, 100)).toBe(450);
    expect(stripScroll([...tabs, { left: 600, right: 750, active: false }], 100)).toBe(450);
  });
});
