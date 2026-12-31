// Review round 2: question reveal across the load race and the same tab, the new-thread draft
// against Main's question, drafts across a send that waits, a merged open thread, task stops
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ChatPane } from '../components/AgentsView/Chat/ChatPane';
import { threadTag, type ChatThread, type ChatThreadOverrides } from '../utils/chatThreads';
import type { ChatHandlers, ChatThreadList } from '../transport';
import type { AgentSession } from '../types';
import { renderWithAgents, testTransport } from './agents';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { readDraftMedia, writeDraftMedia } from '../utils/localDrafts';

const pty = vi.hoisted(() => ({ screen: '', pressed: [] as string[], sent: [] as string[] }));
vi.mock('../components/AgentsView/AgentTerminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/AgentsView/AgentTerminal')>()),
  paneScreen: () => pty.screen,
  paneActiveTab: () => null,
  paneSuggestion: () => null,
  usePaneConnected: () => true,
  pressKeys: (_id: string, keys: string) => {
    pty.pressed.push(keys);
    return true;
  },
  typeIntoPane: (_id: string, text: string) => (pty.sent.push(text), true),
}));

const dialogScreen = fs
  .readFileSync(
    path.join(__dirname, 'fixtures', 'agentDialogs', 'claude-question-single.txt'),
    'utf8'
  )
  .split('\n')
  .filter((l) => l.trim())
  .slice(-40)
  .join('\n');

const PANE: AgentSession = {
  id: 'p1',
  sessionId: 'uuid-1',
  kind: 'interactive',
  cwd: '/work/demo',
  startedAt: 1,
  name: 'orchestrator',
  state: null,
  pinned: false,
  order: null,
  links: [],
  harness: 'claude',
  displayState: 'waiting',
};
const thread = (id: string, task: string): ChatThread => ({
  id,
  name: { project: 'Shop', task },
  tag: threadTag({ project: 'Shop', task }),
  createdAt: 1,
  readAt: 1,
  agents: [],
  closed: false,
  binding: null,
});
const T1 = thread('t1', 'Checkout');
const T2 = thread('t2', 'Cart');
const answer = (id: string, text: string) => ({
  type: 'assistant',
  message: { id, content: [{ type: 'text', text }] },
});
const done = { type: 'result', subtype: 'success', duration_ms: 1 };
const inThread = [
  { type: 'devorbit_user', text: `${T1.tag}\nhow far?`, ts: 2 },
  answer('m1', 'The form is done.'),
  done,
];
const inMain = [
  { type: 'devorbit_user', text: 'status?', ts: 2 },
  answer('m1', 'Shall I deploy?'),
  done,
];
const prose = (text: string) => ({ text, source: 'prose' as const });

const props = (agent: AgentSession, extra: Partial<React.ComponentProps<typeof ChatPane>> = {}) => (
  <ChatPane
    pane={{ ...PANE, harness: agent.harness }}
    agent={agent}
    sessionId="uuid-1"
    active
    focused
    submitKey="mod+enter"
    showSteps={false}
    threadTabs
    onToggleSteps={vi.fn()}
    onFocus={vi.fn()}
    onClose={vi.fn()}
    onShowTerminal={vi.fn()}
    {...extra}
  />
);

function mount(
  opts: {
    screen?: string;
    agent?: Partial<AgentSession>;
    events?: unknown[];
    threads?: ChatThread[];
    fetchThreads?: () => Promise<ChatThreadList>;
    createThread?: () => Promise<ChatThread>;
    uploadAttachment?: () => Promise<{ path: string; kind: 'file' }>;
    pane?: Partial<React.ComponentProps<typeof ChatPane>>;
  } = {}
) {
  pty.screen = opts.screen ?? '';
  pty.pressed = [];
  pty.sent = [];
  const createThread = vi.fn(opts.createThread ?? (async () => T1));
  const fetchThreads = vi.fn(
    opts.fetchThreads ??
      (async () => ({ orchestrator: 'o1', threads: opts.threads ?? [T1], tasks: [] }))
  );
  const transport = testTransport({
    chat: {
      openTranscriptView: vi.fn(async () => ({
        id: 'c1',
        harness: 'claude' as const,
        cwd: '/work/demo',
        name: 'orchestrator',
        sessionId: 'uuid-1',
        model: null,
        running: true,
        startedAt: 1,
      })),
      subscribeToChat: vi.fn((_id: string, h: ChatHandlers) => {
        for (const e of opts.events ?? inThread) h.onEvent(e);
        return () => {};
      }),
      fetchChatHistory: vi.fn(async () => ({ events: [], before: 0, more: false })),
    },
    threads: { fetchThreads, createThread, updateThread: vi.fn(async () => T1) },
    uploads: {
      uploadAttachment: vi.fn(
        opts.uploadAttachment ?? (async () => ({ path: '/a.pdf', kind: 'file' as const }))
      ),
      agentImageUrl: () => null,
      attachmentExtensions: ['pdf'],
    },
  });
  const agent = { ...PANE, ...opts.agent };
  const view = renderWithAgents(props(agent, opts.pane), { transport });
  return {
    ...view,
    createThread,
    update: (
      patch: Partial<AgentSession>,
      pane: Partial<React.ComponentProps<typeof ChatPane>> = opts.pane ?? {}
    ) => view.rerender(props({ ...agent, ...patch }, pane)),
  };
}

const panelOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-panel="${id}"]`) as HTMLElement;
const tabOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-thread-tab="${id}"]`) as HTMLElement;
const selected = () =>
  document
    .querySelector('[data-thread-tab][aria-selected="true"]')
    ?.getAttribute('data-thread-tab');
const composer = () => document.querySelector('textarea') as HTMLTextAreaElement;
const type = (value: string) => fireEvent.change(composer(), { target: { value } });
const openDraft = async () => {
  fireEvent.click(document.querySelector('[data-thread-new]') as HTMLElement);
  fireEvent.click(await screen.findByRole('menuitem', { name: /without a task|Thread without/i }));
  await waitFor(() => expect(selected()).toBe('draft'));
};
const attach = () =>
  fireEvent.change(screen.getByTestId('attachment-input'), {
    target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] },
  });
/** An upload that waits until `finish` is called */
const gate = () => {
  const g = { started: false, finish: () => {} };
  const upload = () =>
    new Promise<{ path: string; kind: 'file' }>((r) => {
      g.started = true;
      g.finish = () => r({ path: '/a.pdf', kind: 'file' });
    });
  return { g, upload };
};
/** Let the upload finish and the send run to its end */
const release = async (g: { finish: () => void }) => {
  g.finish();
  await new Promise((r) => setTimeout(r, 100));
};
const send = () => fireEvent.keyDown(composer(), { key: 'Enter', ctrlKey: true });

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('B1: a question is revealed also on the tab it waits in', () => {
  it('closes the host view for a question of the tab that is open', async () => {
    const onClosePaneView = vi.fn();
    mount({
      events: inMain,
      agent: { question: prose('Shall I deploy?') },
      pane: { paneView: <div data-testid="host-view">Status</div>, onClosePaneView },
    });
    await waitFor(() => expect(onClosePaneView).toHaveBeenCalledTimes(1));
  });
});

describe('M1: the question waits for the thread routing', () => {
  it('a transcript that is in before the thread list: the hint names the thread once it is in', async () => {
    let resolve: (l: ChatThreadList) => void = () => {};
    mount({
      screen: dialogScreen,
      fetchThreads: () => new Promise<ChatThreadList>((r) => (resolve = r)),
    });
    // the transcript is there, the list is not
    await screen.findByText('The form is done.');
    resolve({ orchestrator: 'o1', threads: [T1], tasks: [] });
    await waitFor(() => expect(screen.getByText(/Waiting for you in thread/)).toBeTruthy());
    expect(selected()).toBe('main');
  });
});

describe('M3: Main questions stay out of the new-thread draft', () => {
  it('a Main form is no card in the draft; the draft only offers the jump to Main', async () => {
    mount({ events: inMain, screen: dialogScreen });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    await openDraft();
    const draft = within(panelOf('draft'));
    expect(draft.queryByText('Wohin deployen?')).toBeNull();
    expect(draft.getByText(/Waiting for you in the main chat/)).toBeTruthy();
    fireEvent.click(draft.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(selected()).toBe('main'));
  });

  it('a Main prose question is no banner over the new-thread composer', async () => {
    mount({ events: inMain, agent: { question: prose('Shall I deploy?') } });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    await openDraft();
    expect(document.querySelector('[data-question-banner]')).toBeNull();
    expect(within(panelOf('draft')).getByText(/Waiting for you in the main chat/)).toBeTruthy();
  });
});

describe('m1: a merged open thread selects the surviving tab', () => {
  it('the tab of the target is selected once the open thread is merged into it', async () => {
    const merged: ChatThreadOverrides = { entries: {}, merged: { t2: 't1' } };
    let calls = 0;
    mount({
      events: [
        { type: 'devorbit_user', text: `${T1.tag}\nfirst`, ts: 2 },
        answer('m1', 'One.'),
        done,
        { type: 'devorbit_user', text: `${T2.tag}\nsecond`, ts: 3 },
        answer('m2', 'Two.'),
        done,
      ],
      fetchThreads: async () => ({
        orchestrator: 'o1',
        threads: [T1, T2],
        tasks: [],
        ...(calls++ > 0 ? { overrides: merged } : {}),
      }),
    });
    await waitFor(() => expect(tabOf('t2')).toBeTruthy());
    fireEvent.click(tabOf('t2'));
    await waitFor(() => expect(selected()).toBe('t2'));
    await waitFor(() => expect(tabOf('t2')).toBeNull(), { timeout: 4000 });
    expect(selected()).toBe('t1');
  });
});

describe('m2: a task stopped from another tab ends in its own tab', () => {
  const tool = (id: string, name: string, input: Record<string, unknown>) => ({
    type: 'assistant',
    message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] },
  });
  const result = (id: string, content: string) => ({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
  });
  it('the shell started in a thread is not running after Main stopped it', async () => {
    mount({
      events: [
        { type: 'devorbit_user', text: `${T1.tag}\nserve it`, ts: 2 },
        tool('b', 'Bash', { command: 'npm run dev', run_in_background: true }),
        result('b', 'Command running in background with ID: b1'),
        done,
        { type: 'devorbit_user', text: 'stop the server', ts: 3 },
        tool('stop', 'TaskStop', { task_id: 'b1' }),
        result('stop', '{"message":"Successfully stopped task: b1"}'),
        done,
      ],
    });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    expect(screen.queryByText('running')).toBeNull();
  });
});

describe('M2: a send clears only the draft it sent', () => {
  const withAnswers = [
    { type: 'devorbit_user', text: 'status?', ts: 2 },
    answer('m1', 'All good.'),
    done,
  ];

  it('an edit typed while the upload runs survives a switch to another tab', async () => {
    const { g, upload } = gate();
    mount({ events: withAnswers, uploadAttachment: upload });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    type('first version');
    attach();
    send();
    await waitFor(() => expect(g.started).toBe(true));
    type('first version, edited');
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    await release(g);
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(composer().value).toBe('first version, edited'));
  });

  it('a promoted new-thread draft that was sent does not come back in its thread', async () => {
    const { g, upload } = gate();
    mount({ events: withAnswers, uploadAttachment: upload });
    await waitFor(() => expect(tabOf('main')).toBeTruthy());
    await openDraft();
    type('new topic');
    attach();
    send();
    // the thread exists, the upload runs: the draft moved into the tab of the thread
    await waitFor(() => expect(selected()).toBe('t1'));
    fireEvent.click(tabOf('main'));
    await waitFor(() => expect(selected()).toBe('main'));
    await release(g);
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    expect(composer().value).toBe('');
  });

  it('a quote chosen in another tab meanwhile is not taken by the send', async () => {
    const { g, upload } = gate();
    mount({
      events: [
        ...inThread,
        { type: 'devorbit_user', text: 'status?', ts: 5 },
        answer('m9', 'Fine.'),
        done,
      ],
      uploadAttachment: upload,
    });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    type('from main');
    attach();
    send();
    await waitFor(() => expect(g.started).toBe(true));
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    fireEvent.click(within(panelOf('t1')).getAllByRole('button', { name: /Reply/ })[0]);
    await waitFor(() => expect(document.querySelector('[data-quote-chip]')).toBeTruthy());
    await release(g);
    expect(document.querySelector('[data-quote-chip]')).toBeTruthy();
  });
});

it('sends a recalled prompt without the live draft attachment or quote', async () => {
  const upload = vi.fn(async () => ({ path: '/only-once.pdf', kind: 'file' as const }));
  mount({ events: inMain, uploadAttachment: upload });
  fireEvent.click(await screen.findByRole('button', { name: /Reply/ }));
  type('live draft');
  attach();
  composer().setSelectionRange(0, 0);
  fireEvent.keyDown(composer(), { key: 'ArrowUp' });
  expect(composer().value).toBe('status?');
  send();
  await waitFor(() => expect(pty.sent).toEqual(['status?']));
  expect(upload).not.toHaveBeenCalled();
  await waitFor(() => expect(composer().value).toBe('live draft'));
  expect(document.querySelector('[data-quote-chip]')).toBeTruthy();
  send();
  await waitFor(() => expect(pty.sent).toHaveLength(2));
  expect(pty.sent[1]).toContain('Shall I deploy?');
  expect(pty.sent[1]).toContain('/only-once.pdf');
  expect(upload).toHaveBeenCalledTimes(1);
});

it('keeps unsent text when /clear changes the transcript ID of the running pane', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const view = mount({ events: inMain });
  type('unsent across clear');
  view.update({}, { sessionId: 'after-clear' });
  expect(composer().value).toBe('unsent across clear');
  send();
  await waitFor(() => expect(composer().value).toBe(''));
  view.update({}, { sessionId: 'another-transcript' });
  expect(composer().value).toBe('');
});

it('does not resurrect a sent draft if /clear changes the ID during an upload', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const { g, upload } = gate();
  const view = mount({ events: inMain, uploadAttachment: upload });
  await waitFor(() => expect(screen.getByTestId('attachment-input')).toBeEnabled());
  type('send exactly once');
  attach();
  send();
  await waitFor(() => expect(g.started).toBe(true));
  view.update({}, { sessionId: 'after-clear-during-upload' });
  await release(g);
  await waitFor(() => expect(composer().value).toBe(''));
  expect(pty.sent).toHaveLength(1);
});

it('warns and holds a second window when its unchanged draft was already sent', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const first = mount({ events: inMain });
  const second = mount({ events: inMain });
  const one = within(first.container).getByRole('textbox');
  const two = within(second.container).getByRole('textbox');
  await waitFor(() => expect(within(second.container).getByTestId('attachment-input')).toBeEnabled());
  fireEvent.change(one, { target: { value: 'shared message' } });
  fireEvent.change(two, { target: { value: 'shared message' } });
  fireEvent.keyDown(one, { key: 'Enter', metaKey: true });
  await waitFor(() => expect(one).toHaveValue(''));
  fireEvent.keyDown(two, { key: 'Enter', metaKey: true });
  await waitFor(() => expect(within(second.container).getByText(/already sent in another window/i)).toBeVisible());
  expect(pty.sent).toEqual(['shared message']);
  expect(two).toHaveValue('shared message');
});

it('leaves stored media untouched when its IndexedDB read fails', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const scope = `chat:${JSON.stringify(['', PANE.harness, PANE.id, PANE.startedAt])}`;
  const record = { activeTab: null, text: '', images: [new Blob(['attachment'])], quote: null, drafts: new Map() };
  await writeDraftMedia(scope, record);
  const get = IDBObjectStore.prototype.get;
  const spy = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
    if (key === 'agents-ui:draft-media:' + scope) throw new DOMException('Read failed', 'UnknownError');
    return get.call(this, key);
  });
  try {
    mount({ events: inMain });
    await screen.findByText('The browser could not save this draft locally.');
    type('still editable');
    await waitFor(() => expect(screen.getByTestId('attachment-input')).toBeEnabled());
  } finally {
    spy.mockRestore();
  }
  expect((await readDraftMedia<typeof record>(scope))?.images).toHaveLength(1);
});

describe('M4: the New thread menu is sized by the space below it', () => {
  it('gets the viewport height below its top, not a share of the tab strip', async () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        top: 40,
        bottom: 40,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 40,
        toJSON: () => ({}),
      });
    vi.stubGlobal('innerHeight', 600);
    try {
      mount({ events: inMain });
      await waitFor(() => expect(tabOf('main')).toBeTruthy());
      fireEvent.click(document.querySelector('[data-thread-new]') as HTMLElement);
      const menu = await screen.findByRole('menu', { name: /New thread/ });
      expect(menu.style.maxHeight).toBe('552px');
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe('M5: the options of an omp dropdown come from the ask call', () => {
  it('a seven-option dropdown is searchable; the pick steps to the option on the live screen', async () => {
    const html = `<form><label>Ort? <select name="ort">${[
      'Berlin',
      'Hamburg',
      'Muenchen',
      'Koeln',
      'Frankfurt',
      'Stuttgart',
      'Dresden',
    ]
      .map((c) => `<option>${c}</option>`)
      .join('')}</select></label></form>`;
    mount({
      agent: { harness: 'omp' },
      screen: fs.readFileSync(
        path.join(__dirname, 'fixtures', 'agentDialogs', 'omp-ask-v19-dropdown-mid.txt'),
        'utf8'
      ),
      events: [
        ...inThread.slice(0, 1),
        {
          type: 'assistant',
          message: {
            id: 'a',
            content: [{ type: 'tool_use', id: 'ask1', name: 'ask', input: { html } }],
          },
        },
      ],
    });
    await waitFor(() => expect(tabOf('t1')).toBeTruthy());
    fireEvent.click(tabOf('t1'));
    await waitFor(() => expect(selected()).toBe('t1'));
    const panel = within(panelOf('t1'));
    fireEvent.click(
      await waitFor(() => panel.getByRole('button', { name: /Ort\?/, expanded: false }))
    );
    fireEvent.change(screen.getByRole('combobox', { name: /Search/ }), {
      target: { value: 'dres' },
    });
    fireEvent.click(screen.getByRole('option', { hidden: true }));
    // value 3 of 7 on the screen: four steps to the right
    await waitFor(() => expect(pty.pressed).toEqual(['\x1b[C\x1b[C\x1b[C\x1b[C']));
  });
});
