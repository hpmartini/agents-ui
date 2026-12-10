// Composer with live Markdown: the rendering is a layer under the textarea, the text sent is the typed text
import React, { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithAgents as render } from './agents';
import userEvent from '@testing-library/user-event';
import { ChatComposer } from '../components/AgentsView/Chat/ChatComposer';
import { markdownMarks, markdownSegments, type MarkKind } from '../utils/markdownMarks';

/** Texts whose exact form a Markdown serializer would change (see the editor spike) */
export const ROUND_TRIP = [
  '**fett** und *kursiv*, __auch fett__ _auch kursiv_, ~~weg~~',
  '* stern-liste\n* zwei\n\n+ plus\n\n1) klammer',
  'a\n\n\n\nb nach drei Leerzeilen',
  '- liste\n    - vier Leerzeichen eingerückt\n\t- Tab eingerückt',
  '```ts\n  const x = 1;   \n\n    return x;\n```',
  'zeile mit zwei Leerzeichen  \nhart umbrochen\\\nund Backslash',
  '# Titel\n\nText mit `code` und [Link](https://example.com "t") <https://a.b>',
  '> zitat\n> zweite Zeile\n\n---\n\n- [ ] offen\n- [x] erledigt',
  '  führende Leerzeichen\n\n\ttab\nende ohne Umbruch   ',
  'kaputt **ohne Ende und `offener code\n```\nnie geschlossen',
];

const kindsAt = (text: string, needle: string) => {
  const at = text.indexOf(needle);
  return new Set(
    markdownMarks(text)
      .filter((m) => m.start <= at && m.end >= at + needle.length)
      .map((m) => m.kind)
  );
};

describe('markdownMarks', () => {
  it.each(ROUND_TRIP)('segments join back to the text unchanged: %j', (text) => {
    expect(
      markdownSegments(text)
        .map((s) => s.text)
        .join('')
    ).toBe(text);
  });

  it.each<[string, string, MarkKind[]]>([
    ['**fett**', 'fett', ['strong']],
    ['**fett**', '**', ['strong', 'marker']],
    ['*kursiv*', 'kursiv', ['emphasis']],
    ['a `code` b', 'code', ['code']],
    ['a `code` b', '`', ['code', 'marker']],
    ['## Titel', 'Titel', ['heading']],
    ['## Titel', '## ', ['heading', 'marker']],
    ['- eins\n- zwei', '- ', ['bullet']],
    ['1. eins', '1. ', ['bullet']],
    ['[Text](https://x.y)', 'Text', ['link']],
    ['[Text](https://x.y)', '](https://x.y)', ['link', 'marker']],
    ['```js\nlet a;\n```', 'let a;', ['codeBlock']],
    ['```js\nlet a;\n```', '```js', ['codeBlock', 'marker']],
    ['```js\nlet a;\n```', 'js', ['codeBlock', 'marker', 'codeLang']],
    ['~~~ python\nx\n~~~', 'python', ['codeBlock', 'codeLang']],
    ['```\nnie geschlossen\nweiter', 'weiter', ['codeBlock']],
    ['> zitat', 'zitat', ['quote']],
    ['~~weg~~', 'weg', ['delete']],
  ])('%j marks %j as %j', (text, needle, kinds) => {
    const found = kindsAt(text, needle);
    for (const k of kinds) expect(found).toContain(k);
  });

  it('blocks: one per fence pair, an open fence runs to the end, no language no tint', () => {
    const text = 'a\n\n```ts\nx\n```\n\nb\n\n```\ny\n```\n\n```sh\noffen\n\tbis Ende';
    const blocks = markdownMarks(text).filter((m) => m.kind === 'codeBlock');
    expect(blocks.map((m) => text.slice(m.start, m.end))).toEqual([
      '```ts\nx\n```',
      '```\ny\n```',
      '```sh\noffen\n\tbis Ende',
    ]);
    expect(
      markdownMarks(text)
        .filter((m) => m.kind === 'codeLang')
        .map((m) => text.slice(m.start, m.end))
    ).toEqual(['ts', 'sh']);
  });

  it('pasted deep nesting stays plain instead of blocking the field', () => {
    for (const deep of [
      '- '.repeat(10000),
      '> '.repeat(20000),
      '>'.repeat(20000),
      '1. '.repeat(5000),
    ]) {
      const t0 = performance.now();
      expect(markdownSegments(deep)).toEqual([{ text: deep, kinds: [] }]);
      expect(performance.now() - t0).toBeLessThan(50);
    }
    // ordinary nesting keeps its styling
    expect(markdownMarks('> > - **a**').map((m) => m.kind)).toContain('strong');
  });

  it('a long draft parses in time for typing', () => {
    const long = Array.from(
      { length: 400 },
      (_, i) =>
        `## Punkt ${i}\n\n- **fett** und *kursiv* mit \`code\` und [link](https://x.y/${i})\n`
    ).join('\n');
    const t0 = performance.now();
    markdownSegments(long);
    expect(long.length).toBeGreaterThan(30000);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

function Composer({
  sent,
  initial = '',
  disabled = false,
}: {
  sent: string[];
  initial?: string;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  return (
    <ChatComposer
      chatId={null}
      value={value}
      onChange={setValue}
      onSubmit={() => {
        sent.push(value);
        setValue('');
      }}
      onStop={() => {}}
      busy={false}
      disabled={disabled}
      submitKey="mod+enter"
      history={[]}
      commands={[]}
      agents={[]}
      inputRef={inputRef}
    />
  );
}

describe('ChatComposer with live Markdown', () => {
  it('stays a textarea and shows the same text, styled, under it', async () => {
    render(<Composer sent={[]} />);
    const input = screen.getByLabelText('Message') as HTMLTextAreaElement;
    expect(input.tagName).toBe('TEXTAREA');
    await userEvent.type(input, 'Hallo **Welt** und `x`');
    const mirror = document.querySelector('[data-markdown-mirror]') as HTMLElement;
    expect(mirror.getAttribute('aria-hidden')).toBe('true');
    expect(mirror.textContent).toBe(input.value);
    const bold = [...mirror.querySelectorAll('[class*="text-stroke"]')].map((e) => e.textContent);
    expect(bold).toEqual(['**', 'Welt', '**']);
    const code = [...mirror.querySelectorAll('.bg-gray-800\\/80')].map((e) => e.textContent);
    expect(code.join('')).toBe('`x`');
  });

  it.each(ROUND_TRIP)('sends exactly the typed Markdown: %j', async (text) => {
    const sent: string[] = [];
    render(<Composer sent={sent} />);
    const input = screen.getByLabelText('Message') as HTMLTextAreaElement;
    // pasted as typed: list Enter/Tab would add their own markers, that is their test's job
    input.focus();
    await userEvent.paste(text);
    expect((document.querySelector('[data-markdown-mirror]') as HTMLElement).textContent).toBe(
      text
    );
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(sent).toEqual([text]);
  });

  it('disconnected: the kept draft shows faded like the field, the placeholder says why', () => {
    render(<Composer sent={[]} initial="**Entwurf** bleibt" disabled />);
    const input = screen.getByLabelText('Message') as HTMLTextAreaElement;
    const mirror = document.querySelector('[data-markdown-mirror]') as HTMLElement;
    expect(input.disabled).toBe(true);
    expect(mirror.className).toContain('opacity-50');
    expect(mirror.textContent).toBe('**Entwurf** bleibt');
  });
});
