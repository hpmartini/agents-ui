import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MessageCircleQuestion, SquareTerminal } from 'lucide-react';
import type { BtwEntry } from '../../../transport';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { relativeTime } from '../../../utils/chatHistory';
import { onBtwSaved } from '../../../utils/btwEvents';
import { isOfBtwRun } from '../../../utils/btwRunning';
import { pollWhileVisible } from '../../../utils/visiblePoll';
import { CopyButton } from './ChatMarkdown';
import type { BtwPane } from './useBtwPane';

const focusRing = 'focus-visible:outline-2 focus-visible:outline-blue-400';

/** While the tab is open: a capture in another window lands on the server only */
const PANEL_POLL_MS = 4000;

export type BtwState =
  { state: 'loading' } | { state: 'ready'; entries: BtwEntry[] } | { state: 'error' };

/** Last list per session: the window opens on what the footer button already counted */
const lastLoaded = new Map<string, BtwEntry[]>();
const initial = (sessionId: string | null): BtwState => {
  const entries = sessionId ? lastLoaded.get(sessionId) : undefined;
  return entries ? { state: 'ready', entries } : { state: 'loading' };
};

/**
 * The session's saved /btw answers, newest first; refetched when this window saves one.
 * `null` while the host has no btw store or the pane has no transcript yet.
 */
export function useBtwEntries(sessionId: string | null, poll = false): BtwState | null {
  const api = useTransport().artifacts;
  const fetchBtw = api?.fetchBtw;
  const [result, setResult] = useState<BtwState>(() => initial(sessionId));
  useEffect(() => {
    if (!sessionId || !fetchBtw) return;
    let cancelled = false;
    const load = () =>
      fetchBtw(sessionId)
        .then((list) => {
          const entries = newestFirst(list);
          lastLoaded.set(sessionId, entries);
          if (!cancelled) setResult({ state: 'ready', entries });
        })
        // keep a list already shown: one failed poll is no reason to blank it
        .catch(
          () => !cancelled && setResult((r) => (r.state === 'ready' ? r : { state: 'error' }))
        );
    setResult(initial(sessionId));
    void load();
    const offSaved = onBtwSaved((id) => id === sessionId && void load());
    const offPoll = poll ? pollWhileVisible(load, PANEL_POLL_MS, { immediate: false }) : undefined;
    return () => {
      cancelled = true;
      offSaved();
      offPoll?.();
    };
  }, [fetchBtw, sessionId, poll]);
  if (!sessionId || !fetchBtw) return null;
  return result;
}

const newestFirst = (entries: BtwEntry[]) => [...entries].sort((a, b) => b.at - a.at);

/** Footer button next to the artifacts one: opens the window on its BTW tab */
export const ChatBtwButton: React.FC<{ btw: BtwState | null; onOpen: () => void }> = ({
  btw,
  onOpen,
}) => {
  const t = useLabels().terminal;
  if (!btw) return null;
  const count = btw.state === 'ready' ? btw.entries.length : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-btw-button
      className={`shrink-0 flex items-center gap-1.5 px-2 py-1 rounded border border-gray-700 text-xs text-gray-300 hover:text-white hover:bg-gray-800 ${focusRing}`}
      title={t.btwButtonTitle}
    >
      <MessageCircleQuestion size={13} aria-hidden className="text-gray-400" />
      <span className="text-gray-100">{t.btwTab}</span>
      {count !== null && count > 0 && <span className="tabular-nums text-gray-400">{count}</span>}
    </button>
  );
};

/** First line of the question, for the list */
const questionLine = (q: string) => q.split('\n')[0] || q;

/** The question Claude is answering right now; always mounted, so its changes are announced */
const BtwRunning: React.FC<{ run: BtwPane['run'] }> = ({ run }) => {
  const t = useLabels().terminal;
  return (
    <div role="status" className="shrink-0">
      {run && (
        <div data-btw-run className="flex items-start gap-2 px-3 py-2 border-b border-gray-800">
          <Loader2
            size={13}
            aria-hidden
            className="mt-0.5 shrink-0 text-blue-300 animate-spin motion-reduce:animate-none"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-gray-100" title={run.question}>
              {questionLine(run.question)}
            </span>
            <span className="block text-[11px] text-gray-400">
              {run.late ? t.btwRunLate : t.btwRunning}
            </span>
          </span>
        </div>
      )}
    </div>
  );
};

/** Fetches the answers Claude Code still holds in its terminal */
const BtwLoad: React.FC<{ pane: BtwPane }> = ({ pane }) => {
  const t = useLabels().terminal;
  const [error, setError] = useState<string | null>(null);
  const { loading } = pane;
  return (
    <div className="shrink-0 px-3 py-2 border-t border-gray-800">
      <button
        type="button"
        onClick={async () => {
          setError(null);
          setError(await pane.load());
        }}
        disabled={loading !== null || pane.blocked !== null}
        title={t.btwLoadTerminalTitle}
        className={`flex items-center gap-1.5 px-2 py-1 rounded border border-gray-700 text-xs text-gray-300 enabled:hover:text-white enabled:hover:bg-gray-800 disabled:text-gray-500 disabled:cursor-default ${focusRing}`}
      >
        {loading ? (
          <Loader2 size={13} aria-hidden className="animate-spin motion-reduce:animate-none" />
        ) : (
          <SquareTerminal size={13} aria-hidden />
        )}
        <span className="tabular-nums">
          {!loading
            ? t.btwLoadTerminal
            : loading.total > 0
              ? t.btwLoadProgress(loading.done, loading.total)
              : t.loading}
        </span>
      </button>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
};

/** Asks a side question through the pane's terminal */
const BtwAsk: React.FC<{ pane: BtwPane; onAsked: () => void }> = ({ pane, onAsked }) => {
  const t = useLabels().terminal;
  const id = useId();
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = !pane.blocked && !pane.loading && !sending && question.trim() !== '';

  const ask = async () => {
    if (!ready) return;
    setSending(true);
    setError(null);
    const failed = await pane.ask(question.trim());
    setSending(false);
    setError(failed);
    if (failed !== null) return;
    setQuestion('');
    onAsked();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void ask();
      }}
      className="shrink-0 px-3 py-2 border-t border-gray-800"
    >
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="shrink-0 text-xs text-gray-300">
          {t.btwAskLabel}
        </label>
        <input
          id={id}
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t.btwAskPlaceholder}
          autoComplete="off"
          enterKeyHint="send"
          aria-describedby={`${id}-state`}
          className={`min-w-0 flex-1 rounded border border-gray-700 bg-gray-950 px-2 py-1 text-sm text-gray-100 placeholder:text-gray-400 ${focusRing}`}
        />
        <button
          type="submit"
          disabled={!ready}
          className={`shrink-0 rounded px-3 py-1 text-sm bg-blue-600 text-white enabled:hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-400 ${focusRing}`}
        >
          {t.btwAsk}
        </button>
      </div>
      <div id={`${id}-state`}>
        {error ? (
          <p role="alert" className="mt-1.5 text-xs text-red-300">
            {error}
          </p>
        ) : (
          pane.blocked && <p className="mt-1.5 text-xs text-gray-400">{pane.blocked}</p>
        )}
      </div>
    </form>
  );
};

/** List of the saved answers on the left, the selected one on the right; arrows move.
 * With `pane` it also shows the question being answered, asks new ones and loads older answers. */
export const BtwPanel: React.FC<{
  btw: BtwState;
  listRef: React.RefObject<HTMLDivElement | null>;
  pane?: BtwPane;
}> = ({ btw, listRef, pane }) => {
  const t = useLabels().terminal;
  const run = pane?.run ?? null;
  // the question being answered stands above the list, not in it as "not recorded"
  const entries =
    btw.state === 'ready'
      ? btw.entries.filter((e) => !(e.missing && run && isOfBtwRun(run, e)))
      : [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;
  const detailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
    if (detailRef.current) detailRef.current.scrollTop = 0;
  }, [selected?.id, listRef]);

  const move = (delta: number | 'first' | 'last') => {
    if (entries.length === 0) return;
    const index = selected ? entries.indexOf(selected) : -1;
    const next =
      delta === 'first'
        ? 0
        : delta === 'last'
          ? entries.length - 1
          : Math.min(entries.length - 1, Math.max(0, index + delta));
    setSelectedId(entries[next].id);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 grid grid-cols-[minmax(14rem,20rem)_1fr]">
        <div className="min-h-0 flex flex-col border-r border-gray-800">
          <BtwRunning run={run} />
          <div
            ref={listRef}
            role="listbox"
            aria-label={t.btwTab}
            tabIndex={0}
            aria-busy={btw.state === 'loading'}
            aria-activedescendant={selected ? `btw-${selected.id}` : undefined}
            onKeyDown={(e) => {
              const keys: Record<string, number | 'first' | 'last'> = {
                ArrowDown: 1,
                ArrowUp: -1,
                Home: 'first',
                End: 'last',
              };
              if (!(e.key in keys)) return;
              e.preventDefault();
              move(keys[e.key]);
            }}
            className="flex-1 min-h-0 overflow-y-auto thin-scrollbar py-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400"
          >
            {btw.state === 'loading' && (
              <p className="flex items-center gap-2 px-3 py-4 text-xs text-gray-400">
                <Loader2
                  size={13}
                  aria-hidden
                  className="animate-spin motion-reduce:animate-none"
                />
                {t.loading}
              </p>
            )}
            {btw.state === 'error' && (
              <p role="alert" className="px-3 py-4 text-xs text-red-300">
                {t.btwLoadFailed}
              </p>
            )}
            {btw.state === 'ready' && entries.length === 0 && (
              <p className="px-3 py-4 text-xs text-gray-500">{t.btwEmpty}</p>
            )}
            {entries.map((e) => {
              const isSelected = e === selected;
              return (
                <div
                  key={e.id}
                  id={`btw-${e.id}`}
                  role="option"
                  aria-selected={isSelected}
                  data-btw-entry
                  title={e.question}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => {
                    setSelectedId(e.id);
                    listRef.current?.focus({ preventScroll: true });
                  }}
                  className={`flex items-start gap-2 mx-1 px-2 py-1.5 rounded cursor-pointer ${
                    isSelected ? 'bg-blue-500/15 text-gray-50' : 'text-gray-300 hover:bg-gray-800'
                  }`}
                >
                  <MessageCircleQuestion
                    size={13}
                    aria-hidden
                    className={`mt-0.5 shrink-0 ${isSelected ? 'text-blue-300' : 'text-gray-500'}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs">{questionLine(e.question)}</span>
                    <span className="block truncate text-[11px] text-gray-500">
                      {e.missing ? t.btwMissing : e.more ? t.btwTruncated : ' '}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] text-gray-500 tabular-nums">
                    {relativeTime(e.at, undefined, t.justNow)}
                  </span>
                </div>
              );
            })}
          </div>
          {pane && <BtwLoad pane={pane} />}
        </div>

        <div className="min-w-0 min-h-0 flex flex-col">
          {selected ? (
            <>
              <div className="flex items-center gap-2 min-h-10 px-3 py-1.5 border-b border-gray-800 shrink-0">
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-gray-100 break-words">{selected.question}</div>
                  <div className="text-[11px] text-gray-500">
                    /btw · {new Date(selected.at).toLocaleString()}
                  </div>
                </div>
                {!selected.missing && (
                  <CopyButton text={selected.answer} className="!text-xs !px-2 !py-1" />
                )}
              </div>
              <div
                ref={detailRef}
                className="flex-1 min-h-0 overflow-auto thin-scrollbar bg-gray-950"
              >
                <div className="px-5 py-4 max-w-3xl">
                  {selected.missing ? (
                    <p className="text-xs text-gray-400">{t.btwMissingNote}</p>
                  ) : (
                    <>
                      {/* screen text Claude Code already rendered: markdown again would merge its lines */}
                      <pre
                        data-testid="btw-answer"
                        className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-gray-200"
                      >
                        {selected.answer}
                      </pre>
                    </>
                  )}
                  {selected.more && (
                    <p className="mt-4 text-xs text-gray-500">{t.btwTruncatedNote}</p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-sm text-gray-500">
              {t.nothingToPreview}
            </div>
          )}
        </div>
      </div>
      {pane && <BtwAsk pane={pane} onAsked={() => setSelectedId(null)} />}
    </div>
  );
};
