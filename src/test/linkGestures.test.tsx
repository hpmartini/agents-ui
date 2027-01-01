// Cmd-click and middle click open every URL and path with the system's own program, wherever the
// text stands (Orkumo contract orkumo-ansicht, AC-1/AC-2). The document handler reads the text under
// the pointer; jsdom has no layout, so `at` places the pointer on a character.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { renderWithAgents, testHost, testTransport } from './agents';
import { AssistantBlock, UserMessage } from '../components/AgentsView/Chat/ChatMessages';
import { ChatFileContext, ChatMarkdown } from '../components/AgentsView/Chat/ChatMarkdown';
import { ChatArtifactsModal } from '../components/AgentsView/Chat/ChatArtifacts';
import { AgentTerminal } from '../components/AgentsView/AgentTerminal';
import {
  configureLinks,
  DEFAULT_LINK_KEYS,
  installAnchorInterception,
  registerShellBrowser,
  setLinkKeys,
} from '../utils/links';
import type { PtySocket } from '../transport';
import type { AgentSession } from '../types';
import type { ILinkProvider } from '@xterm/xterm';

const term = vi.hoisted(() => ({
  text: '',
  providers: [] as unknown[],
  options: null as Record<string, unknown> | null,
}));
vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    cols = 200;
    rows = 24;
    options = {};
    buffer = {
      active: {
        getNullCell: () => ({ getWidth: () => 1, getChars: () => '', c: '' }),
        getLine: (y: number) =>
          y === 0
            ? {
                isWrapped: false,
                length: term.text.length,
                getCell: (x: number, cell: { getWidth: () => number; getChars: () => string }) => {
                  cell.getWidth = () => 1;
                  cell.getChars = () => term.text[x];
                },
              }
            : undefined,
      },
    };
    constructor(options: Record<string, unknown>) {
      term.options = options;
    }
    loadAddon() {}
    registerLinkProvider(p: unknown) {
      term.providers.push(p);
    }
    open() {}
    write() {}
    onData() {}
    onResize() {}
    reset() {}
    focus() {}
    dispose() {}
  },
}));
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
  },
}));
vi.mock('@xterm/addon-web-links', () => ({ WebLinksAddon: class {} }));
vi.mock('@xterm/addon-image', () => ({ ImageAddon: class {} }));
vi.mock('../utils/terminalLinkStyle', () => ({ styleTerminalLinks: () => ({ dispose() {} }) }));
vi.mock('../utils/terminalKeys', () => ({ attachTerminalKeys: () => {} }));

const CWD = '/w/shop';
const openExternal = vi.fn(async (_url: string) => ({ success: true }));
const openFile = vi.fn(async (_path: string, _cwd: string, _options?: object) => ({
  action: 'opened' as string | undefined,
}));
const builtin = vi.fn();
const host = testHost();
let off: (() => void)[] = [];

/** Puts the pointer on the first character of `text` (+ `into`) inside `root` */
function at(text: string, into = 0, root: Element = document.body): Element {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  // the text may be split into several nodes (syntax highlighting): match on the joined text
  const nodes: { node: Text; start: number }[] = [];
  let all = '';
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    nodes.push({ node: n as Text, start: all.length });
    all += (n as Text).data;
  }
  const index = all.indexOf(text);
  if (index < 0) throw new Error(`not shown: ${text}`);
  const hit = nodes.filter((n) => n.start <= index + into).at(-1)!;
  const doc = document as unknown as { caretRangeFromPoint: () => Range };
  doc.caretRangeFromPoint = () => {
    const range = document.createRange();
    range.setStart(hit.node, index + into - hit.start);
    return range;
  };
  return hit.node.parentElement!;
}
const fire = (el: Element, init: MouseEventInit & { type?: string } = {}) => {
  const event = new MouseEvent(init.type ?? 'click', {
    bubbles: true,
    cancelable: true,
    clientX: 5,
    clientY: 5,
    ...init,
  });
  el.dispatchEvent(event);
  return event;
};
const gestures: [string, MouseEventInit & { type?: string }][] = [
  ['Cmd-click', { metaKey: true }],
  ['middle click', { type: 'auxclick', button: 1 }],
];

beforeEach(() => {
  vi.clearAllMocks();
  term.providers = [];
  // every character box contains the pointer
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10);
  Range.prototype.getClientRects = () => [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList;
  configureLinks({ openExternal });
  setLinkKeys(DEFAULT_LINK_KEYS);
  off = [installAnchorInterception(), registerShellBrowser(builtin)];
});
afterEach(() => {
  off.forEach((f) => f());
  configureLinks({});
});

/** A PTY that never connects */
const socket = () =>
  ({
    readyState: 0,
    send() {},
    close() {},
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as PtySocket;
const show = (ui: React.ReactElement) =>
  renderWithAgents(
    <div data-open-cwd={CWD}>
      <ChatFileContext.Provider value={CWD}>{ui}</ChatFileContext.Provider>
    </div>,
    { transport: testTransport({ files: { openFile }, pty: { attach: () => socket() } }), host }
  );
/** The file went to the system's default program: no editor, no reveal asked for */
const openedInSystem = async (path: string, cwd = CWD) => {
  await waitFor(() => expect(openFile).toHaveBeenCalledTimes(1));
  const [p, c, options] = openFile.mock.calls[0];
  expect([p, c]).toEqual([path, cwd]);
  expect(options).not.toMatchObject({ editor: true });
  return options as { line?: number; col?: number };
};

describe.each(gestures)('%s', (_name, gesture) => {
  it('chat text: a bare URL and a path with line and column', async () => {
    show(
      <ChatMarkdown text={'See https://example.org/a?b=1. Then /w/shop/src/a.ts:12:3, done.'} />
    );
    fire(at('https://example.org/a', 8), gesture);
    expect(openExternal).toHaveBeenCalledWith('https://example.org/a?b=1');
    fire(at('/w/shop/src/a.ts', 9), gesture);
    expect(await openedInSystem('/w/shop/src/a.ts')).toMatchObject({ line: 12, col: 3 });
    expect(builtin).not.toHaveBeenCalled();
  });

  it('chat text: relative and ~ paths, folders, umlauts', async () => {
    for (const path of ['src/größe.ts', '~/Downloads/Übersicht.pdf', './docs/', '/w/shop/docs']) {
      openFile.mockClear();
      const { unmount } = show(<ChatMarkdown text={`Datei: ${path} liegt da`} />);
      fire(at(path, 3), gesture);
      await openedInSystem(path);
      unmount();
    }
  });

  it('inline code and a markdown link to a file', async () => {
    show(<ChatMarkdown text={'`src/a.ts:7` und [der Bericht](docs/Mein%20Bericht.md)'} />);
    fire(at('src/a.ts:7', 2), gesture);
    expect(await openedInSystem('src/a.ts')).toMatchObject({ line: 7 });
    openFile.mockClear();
    fire(at('der Bericht', 2), gesture);
    await openedInSystem('docs/Mein Bericht.md');
  });

  it('a code block, across its highlighted tokens', async () => {
    show(
      <ChatMarkdown text={'```ts\nimport x from "./lib/a.ts";\n// https://example.org/doc\n```'} />
    );
    fire(at('./lib/a.ts', 3), gesture);
    await openedInSystem('./lib/a.ts');
    fire(at('https://example.org/doc', 12), gesture);
    expect(openExternal).toHaveBeenCalledWith('https://example.org/doc');
  });

  it('a tool call: its input and its output', async () => {
    show(
      <AssistantBlock
        block={{
          type: 'tool',
          id: 't',
          name: 'Bash',
          input: { command: 'cat /w/shop/in.txt' },
          result: 'wrote /w/shop/out dir/b.csv\nhttps://example.org/run/7',
          isError: false,
        }}
      />
    );
    fire(at('"command": "cat /w/shop/in.txt', 18), gesture);
    await openedInSystem('/w/shop/in.txt');
    fire(at('https://example.org/run/7', 12), gesture);
    expect(openExternal).toHaveBeenCalledWith('https://example.org/run/7');
  });

  it('a prompt', async () => {
    show(<UserMessage text={'lies /w/shop/README.md'} />);
    fire(at('/w/shop/README.md', 4), gesture);
    await openedInSystem('/w/shop/README.md');
  });

  it('a path with spaces: the longer readings go along, the server takes the one that exists', async () => {
    show(<ChatMarkdown text={'Offen: /w/shop/Mein Plan 2.pdf und mehr'} />);
    fire(at('/w/shop/Mein Plan 2.pdf', 2), gesture);
    const options = (await openedInSystem('/w/shop/Mein')) as { candidates?: { path: string }[] };
    expect(options.candidates?.map((c) => c.path)).toContain('/w/shop/Mein Plan 2.pdf');
  });

  it('the Cockpit: a module that mounts plain elements beside the agents view', async () => {
    show(<div />);
    render(
      <section>
        <button type="button">Beleg /w/belege/ac-1.png, siehe https://example.org/b</button>
        <a href="vscode://file/w/shop/src/a.ts:9">Quelle</a>
      </section>
    );
    fire(at('/w/belege/ac-1.png', 5), gesture);
    await openedInSystem('/w/belege/ac-1.png', '');
    fire(at('https://example.org/b', 10), gesture);
    expect(openExternal).toHaveBeenCalledWith('https://example.org/b');
    openFile.mockClear();
    fire(screen.getByText('Quelle'), gesture);
    await waitFor(() => expect(openFile).toHaveBeenCalledTimes(1));
    // vscode://file names a file in VS Code: through the same checks as every other file
    expect(openFile.mock.calls[0]).toEqual([
      '/w/shop/src/a.ts',
      '',
      expect.objectContaining({ editor: true, line: 9 }),
    ]);
  });

  it('file:// links open the file, mailto the mail program', async () => {
    show(<ChatMarkdown text={'file:///w/shop/a%20b.md und mailto:a@example.org'} />);
    fire(at('file:///w/shop', 9), gesture);
    await openedInSystem('/w/shop/a b.md', '');
    fire(at('mailto:a@example.org', 9), gesture);
    expect(openExternal).toHaveBeenCalledWith('mailto:a@example.org');
  });

  it('localhost goes to the system browser like any other URL', () => {
    show(<ChatMarkdown text={'Vorschau: http://localhost:5173/x'} />);
    fire(at('http://localhost:5173/x', 9), gesture);
    expect(openExternal).toHaveBeenCalledWith('http://localhost:5173/x');
    expect(builtin).not.toHaveBeenCalled();
  });

  it('terminal: a path, and a file:// hyperlink', async () => {
    term.text = 'saved /w/shop/out.csv:4 ok';
    const session = { id: 'p1', cwd: CWD, name: 'p', kind: 'background' } as AgentSession;
    show(
      <AgentTerminal
        session={{ ...session, links: [], startedAt: 1 } as unknown as AgentSession}
        visible
        active
        focused={false}
        onFocus={vi.fn()}
        onClose={vi.fn()}
      />
    );
    await waitFor(() => expect(term.providers.length).toBeGreaterThan(0));
    let links: { text: string; activate: (e: MouseEvent, t: string) => void }[] = [];
    for (const p of term.providers as ILinkProvider[])
      p.provideLinks(1, (l) => (links = [...links, ...((l ?? []) as typeof links)]));
    const link = links.find((l) => l.text.includes('out.csv'))!;
    const init = { button: gesture.button ?? 0, metaKey: gesture.metaKey ?? false };
    link.activate(new MouseEvent('mouseup', init), link.text);
    expect(await openedInSystem('/w/shop/out.csv')).toMatchObject({ line: 4 });
    openFile.mockClear();
    const handler = term.options!.linkHandler as {
      allowNonHttpProtocols?: boolean;
      activate: (e: MouseEvent, uri: string) => void;
    };
    expect(handler.allowNonHttpProtocols).toBe(true);
    handler.activate(new MouseEvent('mouseup', init), 'file:///w/shop/b.md');
    await openedInSystem('/w/shop/b.md', '');
  });

  it.each(['javascript:alert(1)', 'smb://server/share', 'file://server/share/a.md', 'x-apple:run'])(
    'does not open %s and says so',
    async (url) => {
      show(<div />);
      render(<a href={url}>Ziel</a>);
      const event = fire(screen.getByText('Ziel'), gesture);
      expect(event.defaultPrevented).toBe(true);
      expect(openExternal).not.toHaveBeenCalled();
      expect(openFile).not.toHaveBeenCalled();
      await waitFor(() => expect(host.toast.error).toHaveBeenCalledTimes(1));
    }
  );

  it('a missing file is reported', async () => {
    openFile.mockRejectedValueOnce(new Error('File not found: /w/shop/weg.md'));
    show(<ChatMarkdown text={'Datei /w/shop/weg.md fehlt'} />);
    fire(at('/w/shop/weg.md', 4), gesture);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(expect.stringContaining('/w/shop/weg.md'))
    );
  });

  it('something launchable shown in Finder is explained', async () => {
    openFile.mockResolvedValueOnce({ action: 'revealed' });
    show(<ChatMarkdown text={'Skript /w/shop/run.command da'} />);
    fire(at('/w/shop/run.command', 4), gesture);
    await waitFor(() =>
      expect(host.toast.info).toHaveBeenCalledWith(expect.stringContaining('/w/shop/run.command'))
    );
  });

  it('the list of a session’s files: a name opens its file, a page its URL', async () => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    const url = 'https://claude.ai/artifact/A1';
    show(
      <ChatArtifactsModal
        chatId={null}
        cwd={CWD}
        title="x"
        onClose={() => {}}
        artifacts={{
          pages: [
            {
              url,
              source: 'published',
              title: 'KPI',
              label: null,
              description: null,
              version: 1,
              updatedAt: 1,
              file: null,
              type: 'Page',
            },
          ],
          files: [
            {
              path: '/w/shop/docs/plan.pdf',
              name: 'plan.pdf',
              kind: 'file',
              action: 'created',
              size: 1,
              mtime: 1,
              exists: true,
            },
          ],
        }}
      />
    );
    const [page, file] = screen.getAllByRole('option');
    fire(file.querySelector('span span')!, gesture);
    await waitFor(() => expect(openFile).toHaveBeenCalledTimes(1));
    expect(openFile.mock.calls[0][0]).toBe('/w/shop/docs/plan.pdf');
    expect(openFile.mock.calls[0][2]).not.toMatchObject({ editor: true });
    fire(page.querySelector('span span')!, gesture);
    expect(openExternal).toHaveBeenCalledWith(url);
  });

  it('a module’s link that shows the path itself opens it like any path', async () => {
    // as the Cockpit module renders one
    show(
      <a href="vscode://file/w/shop/docs/B%C3%BCro.pdf:9" data-file="/w/shop/docs/Büro.pdf">
        /w/shop/docs/Büro.pdf:9
      </a>
    );
    fire(at('Büro.pdf', 3), gesture);
    expect(await openedInSystem('/w/shop/docs/Büro.pdf')).toMatchObject({ line: 9 });
  });

  it('a link whose scheme was removed names itself, it never opens the app’s own page', () => {
    // markdown empties the href, which resolves to the page itself: file://…/index.html when packaged
    show(<ChatMarkdown text={'Die [Einstellungen](x-apple.systempreferences:x) hier'} />);
    const link = at('Einstellungen', 3);
    expect(link.closest('a')?.getAttribute('href')).toBe('');
    fire(link, gesture);
    expect(openFile).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
    expect(host.toast.error).toHaveBeenCalledWith(expect.stringContaining('Einstellungen'));
  });

  it('plain words open nothing and keep their click', () => {
    show(<ChatMarkdown text={'Nur ein Satz und/oder zwei.'} />);
    const event = fire(at('Satz', 2), gesture);
    expect(event.defaultPrevented).toBe(false);
    expect(openFile).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('a relative folder opens; words with a slash that are none stay silent', async () => {
    show(<ChatMarkdown text={'Bilder in docs/bilder, hell und/oder dunkel.'} />);
    fire(at('docs/bilder', 6), gesture);
    expect(await openedInSystem('docs/bilder')).toMatchObject({ guess: true });
    openFile.mockReset();
    openFile.mockRejectedValueOnce(Object.assign(new Error('File not found'), { status: 404 }));
    fire(at('und/oder', 4), gesture);
    await waitFor(() => expect(openFile).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r));
    expect(host.toast.error).not.toHaveBeenCalled();
    openFile.mockReset();
    openFile.mockResolvedValue({ action: 'opened' });
  });

  it('a click on a later word of a path with spaces means the whole path first', async () => {
    show(<ChatMarkdown text={'Siehe /tmp/Mein Büro/Plan.md bitte'} />);
    fire(at('Büro/Plan.md', 2), gesture);
    await waitFor(() => expect(openFile).toHaveBeenCalledTimes(1));
    const options = openFile.mock.calls[0][2] as { candidates?: { path: string }[] };
    // the server takes the first that exists: the whole path stands before `Büro/Plan.md`
    expect(options.candidates?.map((c) => c.path)).toContain('/tmp/Mein Büro/Plan.md');
    expect(openFile.mock.calls[0][0]).toBe('Büro/Plan.md');
  });

  it('a relative folder with spaces: a click on either word means the whole folder', async () => {
    show(<ChatMarkdown text={'Ablage docs/Mein Büro ist fertig'} />);
    for (const word of ['docs/Mein', 'Büro']) {
      openFile.mockClear();
      fire(at(word, 2), gesture);
      await waitFor(() => expect(openFile).toHaveBeenCalledTimes(1));
      const [path, , options] = openFile.mock.calls[0] as unknown as [
        string,
        unknown,
        { candidates?: { path: string }[] },
      ];
      // tried in this order, `path` last
      const readings = [...(options.candidates ?? []).map((c) => c.path), path];
      expect(readings).toContain('docs/Mein Büro');
      expect(readings.at(-1)).toBe(word === 'Büro' ? 'docs/Mein Büro' : 'docs/Mein');
    }
  });

  it.each(['data:text/plain,Hallo', 'javascript:alert(1)'])(
    'a blocked scheme without slashes is refused aloud: %s',
    (url) => {
      show(<ChatMarkdown text={`Adresse ${url} hier`} />);
      fire(at(url, 8), gesture);
      expect(openExternal).not.toHaveBeenCalled();
      expect(openFile).not.toHaveBeenCalled();
      expect(host.toast.error).toHaveBeenCalledWith(expect.stringContaining(url));
    }
  );

  it('a word with a colon is no address', () => {
    show(<ChatMarkdown text={'Feld data:null und javascript: aus'} />);
    fire(at('data:null', 6), gesture);
    fire(at('javascript:', 4), gesture);
    expect(host.toast.error).not.toHaveBeenCalled();
  });

  it('a blocked scheme in plain text is refused aloud', () => {
    show(<ChatMarkdown text={'Freigabe smb://server/share hier'} />);
    fire(at('smb://server/share', 8), gesture);
    expect(openExternal).not.toHaveBeenCalled();
    expect(openFile).not.toHaveBeenCalled();
    expect(host.toast.error).toHaveBeenCalledWith(expect.stringContaining('smb://server/share'));
  });
});

describe('what stays as it was', () => {
  it('a plain click on text opens nothing, on inline code neither', () => {
    show(<ChatMarkdown text={'`src/a.ts` und https://example.org und /w/shop/b.ts'} />);
    for (const text of ['src/a.ts', '/w/shop/b.ts']) fire(at(text, 2));
    expect(openFile).not.toHaveBeenCalled();
    fire(at('https://example.org', 9));
    expect(builtin).toHaveBeenCalledWith('https://example.org/');
  });

  it('a plain click on a link to a file opens it in VS Code', async () => {
    show(<ChatMarkdown text={'[Quelle](src/a.ts)'} />);
    fire(at('Quelle', 2));
    await waitFor(() =>
      expect(openFile).toHaveBeenCalledWith(
        'src/a.ts',
        CWD,
        expect.objectContaining({ editor: true })
      )
    );
  });

  it('the setting decides: Cmd-click on a path set to the built-in side opens VS Code', async () => {
    setLinkKeys({ cmd: 'builtin' });
    show(<ChatMarkdown text={'Datei /w/shop/a.ts:3 da'} />);
    fire(at('/w/shop/a.ts', 3), { metaKey: true });
    await waitFor(() =>
      expect(openFile).toHaveBeenCalledWith(
        '/w/shop/a.ts',
        CWD,
        expect.objectContaining({ editor: true, line: 3 })
      )
    );
  });

  it('a tab named like a path keeps its middle click (it closes the tab)', () => {
    show(<div role="tab">fix /w/shop/a.ts</div>);
    const event = fire(at('/w/shop/a.ts', 3), { type: 'auxclick', button: 1 });
    expect(event.defaultPrevented).toBe(false);
    expect(openFile).not.toHaveBeenCalled();
  });

  it('text fields keep Cmd-click and middle click', () => {
    show(<textarea defaultValue="/w/shop/a.ts" />);
    fire(screen.getByRole('textbox'), { metaKey: true });
    expect(openFile).not.toHaveBeenCalled();
  });
});
