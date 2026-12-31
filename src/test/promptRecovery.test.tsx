import React, { useRef, useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithAgents } from './agents';
import { ChatComposer } from '../components/AgentsView/Chat/ChatComposer';
import { rememberPrompt } from '../components/PromptRecovery';

const scope = 'recovery-regression';
function Composer() {
  const [value, setValue] = useState('a'.repeat(100));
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

it('excludes credential-shaped text and expires versions after seven days', () => {
  vi.useFakeTimers();
  rememberPrompt(scope, 'expired draft');
  vi.setSystemTime(Date.now() + 7 * 86400000);
  rememberPrompt(scope, 'token=sk-EXAMPLE-123');
  renderWithAgents(<Composer />);
  expect(open().getByText('No previous prompt versions.')).toBeVisible();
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
