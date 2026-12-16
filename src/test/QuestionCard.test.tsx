import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QuestionCard } from '../components/AgentsView/Chat/QuestionCard';
import { dialogKeys, parseAgentDialog, type AgentDialog } from '../utils/agentDialog';

const dialog = (name: string, activeTab?: string): AgentDialog => {
  const text = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'agentDialogs', `${name}.txt`),
    'utf8'
  );
  const d = parseAgentDialog(text, activeTab);
  if (!d) throw new Error(name);
  return d;
};

const card = (
  name: string,
  props: { sent?: boolean; disabled?: boolean } = {},
  activeTab?: string
) => {
  const onAnswer = vi.fn();
  render(<QuestionCard dialog={dialog(name, activeTab)} onAnswer={onAnswer} {...props} />);
  return onAnswer;
};

describe('QuestionCard', () => {
  it('a question: options with their description, a click answers', () => {
    const onAnswer = card('claude-question-single');
    expect(screen.getByText('Wohin deployen?')).toBeTruthy();
    expect(screen.getByText('Testumgebung')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Prod/ }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'pick', row: 1 });
  });

  it('free text instead of an option', () => {
    const onAnswer = card('claude-question-single');
    fireEvent.click(screen.getByRole('button', { name: 'Type something.' }));
    fireEvent.change(screen.getByLabelText('Other answer'), { target: { value: 'eu-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'text', row: 2, text: 'eu-1' });
  });

  it('Claude 2.1.348: opens a focused editor without sending the option number', () => {
    const d = parseAgentDialog(`────────────────────
  Ask · Ziel

  Wohin deployen?
  ❯ 1. Staging
       Testumgebung
    2. Prod
       Live
    3. Type something else

  ↑/↓ to navigate · enter to select · esc to cancel
────────────────────`)!;
    const onAnswer = vi.fn((answer: Parameters<typeof dialogKeys>[1]) => dialogKeys(d, answer));
    render(<QuestionCard dialog={d} onAnswer={(answer) => { void onAnswer(answer); }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Type something else' }));
    expect(onAnswer).not.toHaveBeenCalled();
    const field = screen.getByRole('textbox', { name: 'Other answer' });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'Version 2 auf eu-1' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onAnswer.mock.results.map((result) => result.value)).toEqual([
      ['\x1b[B\x1b[B', 'Version 2 auf eu-1', '\r'],
    ]);
  });

  it('multi select: checkboxes and a submit button', () => {
    const onAnswer = card('claude-question-tabs-multi');
    const box = screen.getByRole('checkbox', { name: /Käse/ });
    expect(box.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box);
    expect(onAnswer).toHaveBeenCalledWith({ type: 'pick', row: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'pick', row: 3 });
    // answered tabs show as done
    expect(screen.getByRole('button', { name: 'Farbe' }).getAttribute('data-done')).toBe('true');
  });

  it('back to an answered question: tabs are buttons, its pick shows, ←/→ step', () => {
    const onAnswer = card('claude-question-tabs-back', {}, 'Form');
    const tabs = within(screen.getByRole('group', { name: 'Questions' }));
    expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Farbe',
      'Form',
      'Groesse',
      'Review',
    ]);
    // the step on screen is marked and not clickable
    const form = tabs.getByRole('button', { name: 'Form' });
    expect(form.getAttribute('aria-current')).toBe('step');
    expect((form as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(tabs.getByRole('button', { name: 'Farbe' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'tab', tab: 0 });
    fireEvent.click(tabs.getByRole('button', { name: 'Review' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'tab', tab: 3 });
    fireEvent.keyDown(form, { key: 'ArrowLeft' });
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'step', by: -1 });
    expect(screen.getByRole('button', { name: /^Blau/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('multi select before the last question: a Next button moves on', () => {
    const onAnswer = card('claude-question-tabs-multi-next', {}, 'Extras');
    expect(screen.getAllByRole('checkbox').map((b) => b.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'true',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'pick', row: 4 });
  });

  it('omp: several questions in one box, each with its options', () => {
    const onAnswer = card('omp-ask-fields');
    expect(screen.getByText('Welche Formen?')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Kreis' }).getAttribute('aria-checked')).toBe(
      'true'
    );
    expect(screen.getAllByLabelText('Other answer')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /^Gross/ }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'pick', row: 7 });
  });

  it('omp v19 form: the questions are tabs, the open one has its rows', () => {
    const onAnswer = card('omp-ask-v19');
    const tabs = within(screen.getByRole('group', { name: 'Questions' }));
    expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Welche Farbe?',
      'Wohin?',
      'Welche Tools?',
      'Wie lange?',
      'Notiz?',
    ]);
    // the open question shows its rows
    fireEvent.click(screen.getByRole('button', { name: /^Rot/ }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'pick', row: 0 });
    // the other questions are tabs to jump to
    fireEvent.click(tabs.getByRole('button', { name: 'Wohin?' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'tab', tab: 1 });
    // Submit sits behind the last question
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'pick', row: 3 });
  });

  it('omp v19 form: a text question is a free-text row', () => {
    const onAnswer = card('omp-ask-v19-text');
    fireEvent.change(screen.getByLabelText('Notiz?'), { target: { value: 'bald' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'text', row: 0, text: 'bald' });
  });

  it('omp v19 form: a dropdown shows its value, steps through the values and says where the list is', () => {
    const onAnswer = card('omp-ask-v19-dropdown-mid');
    expect(screen.getAllByText('Ort?').length).toBeGreaterThan(0);
    expect(screen.getByText('Muenchen')).toBeTruthy();
    expect(screen.getByText('3 / 7')).toBeTruthy();
    // the other values are only in the terminal
    expect(screen.getByText(/list is only in the terminal/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next value' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'dropdown', row: 0, by: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Previous value' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'dropdown', row: 0, by: -1 });
    fireEvent.click(screen.getByRole('button', { name: 'Use this value' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'pick', row: 0 });
  });

  it('a dropdown does not step past its first value', () => {
    card('omp-ask-v19-dropdown');
    expect(
      (screen.getByRole('button', { name: 'Previous value' }) as HTMLButtonElement).disabled
    ).toBe(true);
  });

  it('omp radio: the picked option shows as pressed', () => {
    const d = dialog('omp-ask-radio');
    d.options[1].selected = true;
    render(<QuestionCard dialog={d} onAnswer={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Prod' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Staging' }).getAttribute('aria-pressed')).toBe(null);
  });

  it('a permission: tool and command, allow, deny with a reason', () => {
    const onAnswer = card('claude-permission-bash');
    expect(screen.getByText('Bash command')).toBeTruthy();
    expect(screen.getByText(/echo 42 > b.txt/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(onAnswer).toHaveBeenCalledWith({ type: 'pick', row: 0 });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'use printf' } });
    fireEvent.click(screen.getByRole('button', { name: 'No, with reason' }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'text', row: 3, text: 'use printf' });
  });

  it('once sent: marked answered, nothing clickable until the dialog moves on', () => {
    const onAnswer = card('claude-question-single', { sent: true });
    expect(screen.getByText(/Answer sent/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Prod/ }));
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe('QuestionCard: omp dropdown with the options known (M5)', () => {
  const CITIES = ['Berlin', 'Hamburg', 'Muenchen', 'Koeln', 'Frankfurt', 'Stuttgart', 'Dresden'];

  it('seven options: a search field, a pick steps to it', () => {
    const onAnswer = vi.fn();
    render(
      <QuestionCard
        dialog={dialog('omp-ask-v19-dropdown-mid')}
        onAnswer={onAnswer}
        dropdownOptions={[{ label: 'Ort?', options: CITIES }]}
      />
    );
    fireEvent.click(document.querySelector('[aria-haspopup]') as HTMLElement);
    fireEvent.change(screen.getByRole('combobox', { name: /Search/ }), { target: { value: 'dres' } });
    fireEvent.click(screen.getByRole('option', { hidden: true }));
    expect(onAnswer).toHaveBeenLastCalledWith({ type: 'dropdownTo', row: 0, to: 7 });
  });

  it('an answer the pane rejected stays in the text field', () => {
    const onAnswer = vi.fn(() => false);
    render(<QuestionCard dialog={dialog('omp-ask-v19-text')} onAnswer={onAnswer} />);
    fireEvent.change(screen.getByLabelText('Notiz?'), { target: { value: 'bald' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((screen.getByLabelText('Notiz?') as HTMLInputElement).value).toBe('bald');
  });
});
