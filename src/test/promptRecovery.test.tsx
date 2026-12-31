import React, { useRef, useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithAgents } from './agents';
import { ChatComposer } from '../components/AgentsView/Chat/ChatComposer';
import {
  rememberPrompt,
  readPrompts,
  trackPromptEdit,
  type PromptEditTracker,
} from '../utils/promptVersions';

const scope = 'recovery-regression';
function Composer({ initial = 'a'.repeat(100) }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <ChatComposer
      chatId={null}
      value={value}
      onChange={setValue}
      onSubmit={() => {}}
      onStop={() => {}}
      busy={false}
      disabled={false}
      submitKey="mod+enter"
      history={[]}
      commands={[]}
      agents={[]}
      inputRef={useRef<HTMLTextAreaElement>(null)}
      recoveryScope={scope}
    />
  );
}

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});
const open = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Restore prompt' }));
  return within(screen.getByRole('group', { name: 'Restore prompt' }));
};

it('keeps an older version through 100 consecutive deletes and IME updates', () => {
  rememberPrompt(scope, 'Important older recovery');
  renderWithAgents(<Composer />);
  const field = screen.getByRole('textbox');
  for (let n = 99; n >= 0; n--) {
    fireEvent.input(field, {
      inputType: 'deleteContentBackward',
      target: { value: 'a'.repeat(n) },
    });
  }
  fireEvent.compositionStart(field);
  fireEvent.input(field, { inputType: 'insertCompositionText', target: { value: 'k' } });
  fireEvent.input(field, { inputType: 'insertCompositionText', target: { value: 'か' } });
  fireEvent.compositionEnd(field, { data: 'か' });
  const recovery = open();
  expect(recovery.getByRole('button', { name: 'Important older recovery' })).toBeVisible();
  expect(recovery.queryByRole('button', { name: 'k' })).toBeNull();
});

it('keeps deleted paragraphs of a long prompt without filling the list', () => {
  const type = (tracker: PromptEditTracker, before: string, after: string, inputType: string) => {
    trackPromptEdit(tracker, 'long', before, after, { inputType });
    return after;
  };
  rememberPrompt('long', 'older prompt');
  const tracker: PromptEditTracker = {};
  const paragraph = 'This paragraph matters and is selected and deleted by mistake. '.repeat(3);
  const start = 'Some text before it. '.repeat(60);
  let value = type(tracker, '', start + paragraph, 'insertFromPaste');
  value = type(tracker, value, start, 'deleteContentBackward');
  value = type(tracker, value, start + 'A longer replacement. '.repeat(20), 'insertText');
  value = type(tracker, value, '', 'deleteContentBackward');
  expect(readPrompts('long')).toContain(start + paragraph);
  for (let i = 0; i < 30; i++) {
    value = type(tracker, value, start + `${i} `.repeat(60), 'insertText');
    value = type(tracker, value, start, 'deleteContentBackward');
  }
  expect(readPrompts('long')).toContain('older prompt');
  expect(readPrompts('long').length).toBeLessThanOrEqual(8);
});

it('excludes credential-shaped text and expires versions after seven days', () => {
  vi.useFakeTimers();
  rememberPrompt(scope, 'expired draft');
  vi.setSystemTime(Date.now() + 7 * 86400000);
  renderWithAgents(<Composer />);
  expect(open().getByText('No previous prompt versions.')).toBeVisible();
});

it.each([
  ['40,000 characters', 'a'.repeat(40000)],
  ['300,000 characters', 'b'.repeat(300000)],
  ['key-like prose', 'The token: expiresAt field is wrong'],
])('backs up the current draft before restoring (%s)', (_case, initial) => {
  rememberPrompt(scope, 'previous prompt');
  renderWithAgents(<Composer initial={initial} />);
  fireEvent.click(open().getByRole('button', { name: 'previous prompt' }));
  expect(screen.getByRole('textbox')).toHaveValue('previous prompt');
  expect(readPrompts(scope)).toContain(initial);
});

it('stores normal examples verbatim and redacts only a recognized key value', () => {
  const examples = [
    'Refactor the login flow. The token: expiresAt field is wrong and must be renamed. ' +
      'x'.repeat(2000),
    'Use Bearer authentication for the API client and add tests. ' + 'y'.repeat(2000),
    'Explain why password: hashedValue is logged in auth.ts',
    'Bitte das Feld secret=process.env.APP_SECRET aus der Config entfernen',
    'Install sk-learn-pipeline helpers',
  ];
  for (const example of examples) rememberPrompt(scope, example);
  const syntheticKey = 'ghp_' + 'A'.repeat(36);
  rememberPrompt(scope, `Rotate ${syntheticKey} before release`);
  expect(readPrompts(scope)).toEqual([
    'Rotate [Schlüssel entfernt] before release',
    ...examples.reverse(),
  ]);
  expect(localStorage.getItem('agents-ui:prompt-recovery:v2')).not.toContain(syntheticKey);
});

it('evicts only older checkpoints in the current scope on an actual quota error', () => {
  rememberPrompt('other-pane', 'leave this alone');
  rememberPrompt(scope, 'obsolete text');
  rememberPrompt(scope, 'previous prompt');
  renderWithAgents(<Composer initial="retain the current text" />);
  const entry = open().getByRole('button', { name: 'previous prompt' });
  const write = Storage.prototype.setItem;
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    if (value.includes('obsolete text') && value.includes('retain the current text'))
      throw new DOMException('Full', 'QuotaExceededError');
    write.call(this, key, value);
  });
  try {
    fireEvent.click(entry);
    expect(screen.getByRole('textbox')).toHaveValue('previous prompt');
    expect(readPrompts(scope)).toEqual(['retain the current text', 'previous prompt']);
    expect(readPrompts('other-pane')).toEqual(['leave this alone']);
    expect(screen.getByRole('status')).toHaveTextContent('Storage was full');
  } finally {
    setItem.mockRestore();
  }
});

it('preserves the current draft when the recovery store is full', () => {
  rememberPrompt(scope, 'previous prompt');
  renderWithAgents(<Composer initial="do not lose this" />);
  const entry = open().getByRole('button', { name: 'previous prompt' });
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  try {
    fireEvent.click(entry);
    expect(screen.getByRole('textbox')).toHaveValue('do not lose this');
    expect(screen.getByRole('status')).toBeVisible();
  } finally {
    setItem.mockRestore();
  }
});

it('removes one version and then the whole history through the menu', () => {
  rememberPrompt(scope, 'Keep for now');
  rememberPrompt(scope, 'Remove this');
  renderWithAgents(<Composer />);
  const recovery = open();
  fireEvent.click(recovery.getAllByRole('button', { name: 'Delete version' })[0]);
  expect(recovery.queryByRole('button', { name: 'Remove this' })).toBeNull();
  expect(recovery.getByRole('button', { name: 'Keep for now' })).toBeVisible();
  fireEvent.click(recovery.getByRole('button', { name: 'Clear history' }));
  expect(recovery.getByText('No previous prompt versions.')).toBeVisible();
});
