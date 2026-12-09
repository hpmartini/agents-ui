import { describe, it, expect } from 'vitest';
import { hiddenTabIds } from '../utils/agentWorkspace';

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
