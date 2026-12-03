import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dialogKeys, parseAgentDialog } from '../utils/agentDialog';
import { openAskSelects } from '../utils/ompAskForm';
import type { ChatMessage } from '../utils/chatEvents';

const CITIES = ['Berlin', 'Hamburg', 'Muenchen', 'Koeln', 'Frankfurt', 'Stuttgart', 'Dresden'];
const HTML = `<form><label>Ort? <select name="ort">${CITIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
<label>Notiz? <input name="notiz" placeholder="type your answer"></label></form>`;

const ask = (result?: string): ChatMessage => ({
  kind: 'assistant',
  key: 'a1',
  streaming: false,
  blocks: [{ type: 'tool', id: 'x', name: 'ask', input: { html: HTML }, ...(result ? { result } : {}) }],
});

describe('the dropdown options of the omp ask call (M5)', () => {
  it('reads the options of each select with the label around it', () => {
    expect(openAskSelects([ask()])).toEqual([{ label: 'Ort?', options: CITIES }]);
  });

  it('an answered ask offers nothing', () => {
    expect(openAskSelects([ask('{"ort":"Berlin"}')])).toEqual([]);
  });

  it('no ask, no html: nothing', () => {
    expect(openAskSelects([])).toEqual([]);
  });
});

describe('stepping to a chosen option', () => {
  const screen = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'agentDialogs', 'omp-ask-v19-dropdown-mid.txt'),
    'utf8'
  );
  const d = parseAgentDialog(screen, null)!;
  it('sends as many arrow keys as the value is away (3 of 7 → 6)', () => {
    expect(dialogKeys(d, { type: 'dropdownTo', row: 0, to: 6 })).toEqual(['\x1b[C\x1b[C\x1b[C']);
    expect(dialogKeys(d, { type: 'dropdownTo', row: 0, to: 1 })).toEqual(['\x1b[D\x1b[D']);
    expect(dialogKeys(d, { type: 'dropdownTo', row: 0, to: 3 })).toEqual([]);
    expect(dialogKeys(d, { type: 'dropdownTo', row: 0, to: 9 })).toEqual([]);
  });
});
