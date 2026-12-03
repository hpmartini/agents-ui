import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { STORAGE_KEY, useRailPreferences } from '../hooks/useRailPreferences';

describe('stored favourite groups from the old state mode', () => {
  beforeEach(() => localStorage.clear());

  it('maps the old state keys to the new ones and drops the removed groups', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        modes: {},
        favoriteGroups: [
          'needs-input',
          'review',
          'working',
          'completed',
          'app',
          'interactive',
          'project:/x',
          'needs-you',
        ],
      })
    );
    const { result } = renderHook(() => useRailPreferences('state'));
    expect([...result.current.favoriteGroups].sort()).toEqual(
      ['finished', 'needs-you', 'project:/x', 'running'].sort()
    );
  });
});
