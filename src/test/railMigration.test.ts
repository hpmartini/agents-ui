import { describe, it, expect, beforeEach } from 'vitest';
import { createLocalSettings } from '../settings';

const KEY = 'test.agentViewSettings';

describe('local view settings (#rd-rail)', () => {
  beforeEach(() => localStorage.clear());

  it('moves a stored project grouping to the state grouping once', async () => {
    localStorage.setItem(KEY, JSON.stringify({ grouping: 'project' }));
    const settings = createLocalSettings(KEY);
    const stored = await settings.fetchAgentViewSettings();
    expect(stored.grouping).toBe('state');
    expect(stored.groupingRev).toBe(2);
  });

  it('keeps a project grouping the user picked afterwards', async () => {
    localStorage.setItem(KEY, JSON.stringify({ grouping: 'project' }));
    const settings = createLocalSettings(KEY);
    await settings.updateAgentViewSettings({ grouping: 'project' });
    const again = createLocalSettings(KEY);
    expect((await again.fetchAgentViewSettings()).grouping).toBe('project');
  });

  it('groups by state by default', async () => {
    const settings = createLocalSettings(null);
    expect((await settings.fetchAgentViewSettings()).grouping).toBe('state');
  });
});
