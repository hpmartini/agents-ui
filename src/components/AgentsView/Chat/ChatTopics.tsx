import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FileText, Inbox, Loader2, Plus, Tag, Undo2, X } from 'lucide-react';
import { useLabels } from '../../../labels';
import {
  entryKey,
  threadTitle,
  type ChatThread,
  type ChatThreadMail,
  type ChatTopicStep,
  type ChatTopicSuggestion,
  type ChatTopicTarget,
  type ChatTopics,
} from '../../../utils/chatThreads';
import { clampMenuPosition } from '../../../utils/menuPosition';

const focusRing = 'focus-visible:outline-2 focus-visible:outline-blue-400';
const chipBtn = `inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-gray-800 hover:text-white ${focusRing}`;
const MENU_W = 220;

/** The host's topic layer and its actions, for the chips and bars of one chat pane */
export interface ChatTopicsValue {
  topics: ChatTopics;
  threads: ChatThread[];
  assign: (key: string, to: string | { name: string }) => Promise<void>;
  answer: (id: string, action: 'apply' | 'dismiss') => Promise<void>;
  step: ChatTopicStep | null;
  undo?: (id: string) => Promise<void>;
  clearStep: () => void;
}

/** null: the host has no topic layer (no chips, no suggestions) */
export const ChatTopicsContext = React.createContext<ChatTopicsValue | null>(null);

const nameOf = (threads: ChatThread[], id: string, main: string) => {
  if (id === 'main') return main;
  const thread = threads.find((x) => x.id === id);
  return thread ? threadTitle(thread.name) : id;
};

const targetName = (threads: ChatThread[], to: ChatTopicTarget, main: string) =>
  'thread' in to ? nameOf(threads, to.thread, main) : to.newTopic.name;

/** Runs a topic action; a refusal shows as text next to the control, the view stays */
function useTopicAction() {
  const t = useLabels().terminal;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(t.topicFailed(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  };
  return { busy, failure, run };
}

/**
 * The topic of one own message, under it: where the model put it (or that it is still judging,
 * or failed), and one click moves it to another thread, the main chat or a new topic
 */
export const TopicChip: React.FC<{ itemKey: string }> = ({ itemKey }) => {
  const ctx = useContext(ChatTopicsContext);
  const t = useLabels().terminal;
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { busy, failure, run } = useTopicAction();
  const key = entryKey({ key: itemKey });
  const entry = ctx?.topics.entries[key];
  useEffect(() => {
    if (!at) return;
    const away = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && e.target !== button.current) close();
    };
    document.addEventListener('mousedown', away);
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => document.removeEventListener('mousedown', away);
  }, [at]);
  if (!ctx || !entry) return null;
  const { threads, assign } = ctx;
  function close() {
    setAt(null);
    setNaming(false);
    setName('');
  }
  const move = (to: string | { name: string }) => {
    close();
    button.current?.focus();
    void run(() => assign(key, to));
  };
  const here = nameOf(threads, entry.thread, t.topicMain);
  const suggested = entry.status === 'suggested' && entry.suggest;
  const label =
    entry.status === 'pending'
      ? t.topicPending
      : entry.status === 'unassigned'
        ? t.topicUnassigned
        : suggested
          ? t.topicSuggested(targetName(threads, entry.suggest!, t.topicMain))
          : here;
  const tone =
    entry.status === 'unassigned'
      ? 'text-amber-300'
      : suggested
        ? 'text-blue-300'
        : 'text-gray-400';
  const targets = threads.filter((x) => !x.closed && x.id !== entry.thread);
  const item =
    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-gray-200 hover:bg-blue-500/20 focus:bg-blue-500/20 focus:outline-none';
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      button.current?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return (
    <div
      data-topic-chip={key}
      data-topic-status={entry.status}
      className="-mt-2 mb-3 flex flex-wrap items-center justify-end gap-1"
    >
      <button
        ref={button}
        type="button"
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={t.topicChip(label)}
        title={entry.status === 'unassigned' ? t.topicUnassignedTitle : t.topicMenu}
        onClick={(e) => {
          if (at) return close();
          const r = e.currentTarget.getBoundingClientRect();
          const h = 40 + 32 * (targets.length + 2);
          setAt(
            clampMenuPosition(r.right - MENU_W, r.bottom + 4, MENU_W, h, innerWidth, innerHeight)
          );
        }}
        className={`${chipBtn} ${tone}`}
      >
        {entry.status === 'pending' || busy ? (
          <Loader2 size={11} aria-hidden className="shrink-0 animate-spin" />
        ) : (
          <Tag size={11} aria-hidden className="shrink-0" />
        )}
        <span className="truncate">{label}</span>
      </button>
      {suggested && (
        <button
          type="button"
          data-topic-accept
          disabled={busy}
          onClick={() =>
            void run(() =>
              assign(
                key,
                'thread' in entry.suggest!
                  ? entry.suggest.thread
                  : { name: entry.suggest!.newTopic.name }
              )
            )
          }
          className={`${chipBtn} text-blue-300`}
        >
          <Check size={11} aria-hidden />
          {t.topicAccept}
        </button>
      )}
      {failure && (
        <span role="alert" className="basis-full text-right text-xs text-red-400">
          {failure}
        </span>
      )}
      {at &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={t.topicMenu}
            onKeyDown={onMenuKey}
            style={{ left: at.left, top: at.top, width: MENU_W }}
            className="fixed z-50 max-h-80 overflow-y-auto rounded-lg border border-gray-700 bg-gray-900 py-1 shadow-xl shadow-black/40"
          >
            <div className="px-3 pb-1 pt-0.5 text-[11px] text-gray-400">{t.topicMenu}</div>
            {entry.thread !== 'main' && (
              <button
                role="menuitem"
                type="button"
                tabIndex={-1}
                onClick={() => move('main')}
                className={item}
              >
                {t.topicMain}
              </button>
            )}
            {targets.map((thread) => (
              <button
                key={thread.id}
                role="menuitem"
                type="button"
                tabIndex={-1}
                data-topic-target={thread.id}
                onClick={() => move(thread.id)}
                className={item}
              >
                <span className="truncate">{threadTitle(thread.name)}</span>
              </button>
            ))}
            {naming ? (
              <input
                autoFocus
                aria-label={t.topicNewField}
                placeholder={t.topicNewField}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setNaming(false);
                  } else if (e.key === 'Enter' && name.trim()) {
                    e.preventDefault();
                    move({ name: name.trim() });
                  }
                }}
                className="mx-2 my-1 w-[calc(100%-1rem)] rounded border border-gray-700 bg-gray-950 px-2 py-1 text-sm text-gray-100 placeholder:text-gray-500 focus:border-blue-400 focus:outline-none"
              />
            ) : (
              <button
                role="menuitem"
                type="button"
                tabIndex={-1}
                data-topic-new
                onClick={() => setNaming(true)}
                className={item}
              >
                <Plus size={12} aria-hidden />
                {t.topicNew}
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

const involves = (s: ChatTopicSuggestion, thread: string) =>
  s.thread === thread || (s.kind === 'merge' && s.into === thread);

/**
 * Split and merge suggestions of the host's topic layer for one tab (`thread`: its id or 'main');
 * nothing moves before the click, and every click can be undone
 */
export const TopicSuggestions: React.FC<{ thread: string }> = ({ thread }) => {
  const ctx = useContext(ChatTopicsContext);
  const t = useLabels().terminal;
  const { busy, failure, run } = useTopicAction();
  if (!ctx) return null;
  const shown = ctx.topics.suggestions.filter((s) => involves(s, thread));
  if (!shown.length && !failure) return null;
  return (
    <div className="mb-2 flex flex-col gap-1.5" data-topic-suggestions={thread}>
      {shown.map((s) => (
        <div
          key={s.id}
          data-topic-suggestion={s.kind}
          className="flex flex-wrap items-center gap-2 rounded-md border border-blue-400/30 bg-blue-500/10 px-2 py-1.5 text-xs text-blue-100"
        >
          <span className="min-w-0 flex-1">
            {s.kind === 'split'
              ? t.topicSuggestSplit(s.keys.length, targetName(ctx.threads, s.to, t.topicMain))
              : t.topicSuggestMerge(
                  nameOf(ctx.threads, s.thread, t.topicMain),
                  nameOf(ctx.threads, s.into, t.topicMain)
                )}
          </span>
          <button
            type="button"
            disabled={busy}
            data-topic-apply
            onClick={() => void run(() => ctx.answer(s.id, 'apply'))}
            className={`${chipBtn} bg-blue-500/20 text-blue-100`}
          >
            {s.kind === 'split' ? t.topicSplit : t.topicMerge}
          </button>
          <button
            type="button"
            disabled={busy}
            data-topic-dismiss
            onClick={() => void run(() => ctx.answer(s.id, 'dismiss'))}
            className={`${chipBtn} text-gray-300`}
          >
            {t.topicDismiss}
          </button>
        </div>
      ))}
      {failure && (
        <span role="alert" className="text-xs text-red-400">
          {failure}
        </span>
      )}
    </div>
  );
};

/** What the last topic click did, with the one click that takes it back */
export const TopicStepNote: React.FC = () => {
  const ctx = useContext(ChatTopicsContext);
  const t = useLabels().terminal;
  const { busy, failure, run } = useTopicAction();
  if (!ctx?.step) return null;
  const { step, undo, clearStep } = ctx;
  return (
    <div
      role="status"
      data-topic-step={step.kind}
      className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-200"
    >
      <span className="min-w-0 flex-1 truncate">
        {t.topicStepDone(step.kind, nameOf(ctx.threads, step.to, t.topicMain))}
      </span>
      {undo && (
        <button
          type="button"
          data-topic-undo
          disabled={busy}
          onClick={() => void run(() => undo(step.id))}
          className={`${chipBtn} text-blue-300`}
        >
          <Undo2 size={11} aria-hidden />
          {t.topicUndo}
        </button>
      )}
      <button
        type="button"
        aria-label={t.close}
        onClick={clearStep}
        className={`${chipBtn} text-gray-400`}
      >
        <X size={11} aria-hidden />
      </button>
      {failure && (
        <span role="alert" className="basis-full text-red-400">
          {failure}
        </span>
      )}
    </div>
  );
};

/** The topic id of a thread (= Postfach `--thema` = handoff file) and its Postfach messages */
export const TopicMail: React.FC<{ thread: ChatThread }> = ({ thread }) => {
  const t = useLabels().terminal;
  if (!thread.slug) return null;
  return (
    <div className="mb-2 flex flex-col gap-1.5" data-topic-mail={thread.slug}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
        <span>{t.topicId(thread.slug)}</span>
        {thread.handoff && (
          <span className="inline-flex min-w-0 items-center gap-1" title={thread.handoff}>
            <FileText size={11} aria-hidden className="shrink-0" />
            <span className="truncate">{t.topicHandoff}</span>
          </span>
        )}
      </div>
      {thread.mail?.map((m: ChatThreadMail) => (
        <div
          key={m.id}
          data-topic-mail-item={m.id}
          className="rounded-md border border-gray-800 bg-gray-900/60 p-2"
        >
          <div className="mb-1 flex items-center gap-1 text-[11px] text-gray-400">
            <Inbox size={11} aria-hidden className="shrink-0" />
            <span className="truncate">{t.topicMailFrom(m.type, m.from)}</span>
            <time className="ml-auto shrink-0" dateTime={m.ts}>
              {new Date(m.ts).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
            </time>
          </div>
          <div className="line-clamp-4 whitespace-pre-wrap text-xs text-gray-300">{m.text}</div>
        </div>
      ))}
    </div>
  );
};
