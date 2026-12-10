import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dialogKeys, parseAgentDialog } from '../utils/agentDialog';

const screen = (name: string) =>
  fs
    .readFileSync(path.join(__dirname, 'fixtures', 'agentDialogs', `${name}.txt`), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .slice(-40)
    .join('\n');
const parse = (name: string) => {
  const dialog = parseAgentDialog(screen(name));
  if (!dialog) throw new Error(`no dialog in ${name}`);
  return dialog;
};
// eslint-disable-next-line no-control-regex -- the test looks for leftover control characters
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

describe('omp form: a dropdown is a control of its own', () => {
  it('reads the value and the position behind the label; the options are not on the screen', () => {
    const d = parse('omp-ask-v19-dropdown');
    expect(d.tab).toBe(0);
    expect(d.options.map((o) => o.role)).toEqual(['dropdown', 'submit']);
    expect(d.options[0]).toMatchObject({
      label: 'Ort?',
      dropdown: { value: 'Berlin', at: 1, of: 7 },
    });
    const mid = parse('omp-ask-v19-dropdown-mid');
    expect(mid.options[0].dropdown).toEqual({ value: 'Muenchen', at: 3, of: 7 });
  });

  it('←/→ step through the values, Enter confirms the value on screen', () => {
    const d = parse('omp-ask-v19-dropdown');
    expect(dialogKeys(d, { type: 'dropdown', row: 0, by: 1 })).toEqual(['\x1b[C']);
    expect(dialogKeys(d, { type: 'dropdown', row: 0, by: -1 })).toEqual(['\x1b[D']);
    expect(dialogKeys(d, { type: 'pick', row: 0 })).toEqual(['\r']);
  });
});

describe('form answers are text, not terminal input', () => {
  it('strips control characters from the text and sends text and Enter apart', () => {
    const d = parse('omp-ask-v19-text');
    const chunks = dialogKeys(d, {
      type: 'text',
      row: 0,
      text: 'a\x03b\x1b[Bc\u009bd\x7fe\tf\r\ng',
    });
    expect(chunks).toHaveLength(2);
    expect(CONTROL.test(chunks[0])).toBe(false);
    expect(chunks[0]).toContain('a');
    expect(chunks[0]).toContain('g');
    expect(chunks[1]).toBe('\r');
  });

  it('sends the cursor moves of an Other row apart from its text', () => {
    const d = parse('omp-ask-v19');
    const chunks = dialogKeys(d, { type: 'text', row: 2, text: 'Gelb\x03' });
    expect(chunks).toEqual([`${'\x1b[B'.repeat(2)}`, 'Gelb', '\r']);
  });
});
