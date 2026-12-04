import { describe, expect, it } from 'vitest';
import { composerStartCwd, railTargetCwd } from '../utils/composer';

const dirs = {
  picked: null,
  opened: null,
  taskCwd: '/home/MAPLE',
  targetCwd: '/proj',
  homeDir: '/home',
};

describe('composerStartCwd', () => {
  it('task starts in the task default, else the rail target', () => {
    expect(composerStartCwd('task', dirs)).toBe('/home/MAPLE');
    expect(composerStartCwd('task', { ...dirs, taskCwd: null })).toBe('/proj');
  });
  it('agent and chat ignore the task default; the directory handed over on open wins', () => {
    expect(composerStartCwd('agent', dirs)).toBe('/home');
    expect(composerStartCwd('chat', dirs)).toBe('/proj');
    expect(composerStartCwd('agent', { ...dirs, opened: '/grp' })).toBe('/grp');
    expect(composerStartCwd('chat', { ...dirs, opened: '/chats' })).toBe('/chats');
  });
  it('a pick in the composer holds for every kind', () => {
    for (const kind of ['task', 'agent', 'chat'] as const)
      expect(composerStartCwd(kind, { ...dirs, picked: '/x', opened: '/grp' })).toBe('/x');
  });
});

describe('railTargetCwd', () => {
  const base = {
    selected: null,
    pickedForSelection: false,
    dispatchCwd: null,
    firstSessionCwd: '/first',
    stateGrouping: true,
    scopeCwd: null,
    defaultCwd: '/default',
  };
  it('the selected agent names the start', () => {
    expect(railTargetCwd({ ...base, selected: { type: 'session' as const, session: { cwd: '/sel' } } })).toBe('/sel');
  });
  it('the state grouping starts at the first agent without a selection', () => {
    expect(railTargetCwd(base)).toBe('/first');
  });
  it('a directory picked for the selection beats the first agent of the state grouping', () => {
    expect(
      railTargetCwd({
        ...base,
        selected: { type: 'session' as const, session: { cwd: '/sel' } },
        pickedForSelection: true,
        dispatchCwd: '/picked',
      })
    ).toBe('/picked');
  });
  it('without a pick the defaults decide', () => {
    expect(railTargetCwd({ ...base, stateGrouping: false })).toBe('/default');
    expect(railTargetCwd({ ...base, stateGrouping: false, scopeCwd: '/scope' })).toBe('/scope');
  });
});
