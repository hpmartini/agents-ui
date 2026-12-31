import React from 'react';
import {
  Brain,
  Clock,
  ChevronRight,
  History,
  Wrench,
  CheckCircle2,
  XCircle,
  Sparkles,
  Bot,
  MessagesSquare,
  Quote,
  Reply,
} from 'lucide-react';
import {
  agentMessage,
  toolDiff,
  toolSummary,
  type ChatAnswer,
  type ChatBlock,
  type ChatItem,
  type ResultMessage,
} from '../../../utils/chatEvents';
import { leadingCommand, splitImages } from '../../../utils/chatComposer';
import { hhmm, parseQuote, quoteExcerpt, stripTag } from '../../../utils/chatThreads';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import type { TerminalLabels } from '../../../labels/terminal';
import { ViewActionsContext } from '../../../viewActions';
import { ChatMarkdown, CopyButton } from './ChatMarkdown';

const focusRing = 'focus-visible:outline-2 focus-visible:outline-blue-400';

const Collapsible: React.FC<{
  summary: React.ReactNode;
  children: React.ReactNode;
  open?: boolean;
  tone?: string;
}> = ({ summary, children, open, tone = 'border-gray-800' }) => (
  <details open={open} className={`group my-1.5 rounded-md border ${tone} bg-gray-900/60`}>
    <summary
      className={`flex items-center gap-1.5 px-2 py-1 cursor-pointer select-none text-xs text-gray-300 hover:text-white list-none [&::-webkit-details-marker]:hidden ${focusRing}`}
    >
      <ChevronRight
        size={13}
        aria-hidden
        className="shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
      />
      {summary}
    </summary>
    <div className="px-2 pb-2">{children}</div>
  </details>
);

const DiffView: React.FC<{ lines: { sign: string; text: string }[] }> = ({ lines }) => (
  <pre className="mt-1 max-h-80 w-fit max-w-full overflow-auto rounded bg-gray-950 text-xs leading-snug font-mono">
    {lines.map((l, i) => (
      <div
        key={i}
        className={
          l.sign === '+'
            ? 'bg-emerald-900/40 text-emerald-200'
            : l.sign === '-'
              ? 'bg-red-900/40 text-red-200'
              : 'text-gray-300'
        }
      >
        <span className="select-none px-1.5 text-gray-500">{l.sign}</span>
        {l.text}
      </div>
    ))}
  </pre>
);

/** What Reply puts in the composer: the answer's time and the quoted text */
export interface ChatQuote {
  ts?: number;
  text: string;
}

/** Reply and thread actions of a message list; without a provider answers have no actions */
export interface ChatReplies {
  reply: (quote: ChatQuote) => void;
  openThread?: (answer: ChatAnswer) => void;
}
export const ChatRepliesContext = React.createContext<ChatReplies | null>(null);

const actionBtn = `inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-gray-400 hover:bg-gray-800 hover:text-white ${focusRing}`;

/** The quote of a sent reply, above its text */
export const QuoteBox: React.FC<{ time: string | null; text: string }> = ({ time, text }) => {
  const t = useLabels().terminal;
  return (
    <div
      data-quote
      className="mb-1.5 flex gap-1.5 rounded border border-blue-400/25 bg-blue-500/10 px-2 py-1 text-xs text-blue-100/90"
    >
      <Quote size={11} aria-hidden className="mt-0.5 shrink-0 text-blue-300" />
      <span className="min-w-0">
        <span className="text-blue-300">{time ? `${t.replyTo(time)}: ` : `${t.reply}: `}</span>
        <span className="line-clamp-2">{text}</span>
      </span>
    </div>
  );
};

/** Tags of every thread of the chat's session: only those are hidden in message text */
export const ChatTagsContext = React.createContext<ReadonlySet<string>>(new Set());

/** The chat a message list belongs to: its tool results' images load from there */
export const ChatIdContext = React.createContext<string | null>(null);

/** A tool result's screenshots, loaded only once the step is open and in view */
const ResultImages: React.FC<{ refs: string[] }> = ({ refs }) => {
  const chatId = React.useContext(ChatIdContext);
  const chat = useTransport().chat;
  const t = useLabels().terminal;
  const imageUrl = chat?.chatImageUrl;
  if (!chatId || !imageUrl) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {refs.map((ref) => {
        const url = imageUrl(chatId, ref);
        return (
          <a key={ref} href={url} target="_blank" rel="noreferrer" title={t.openImage}>
            <img
              src={url}
              alt={t.toolResultImage}
              loading="lazy"
              className="h-32 w-48 rounded border border-gray-800 bg-gray-900 object-contain hover:opacity-90"
            />
          </a>
        );
      })}
    </div>
  );
};

const ToolBlock: React.FC<{ block: Extract<ChatBlock, { type: 'tool' }> }> = ({ block }) => {
  const diff = toolDiff(block.name, block.input);
  const pending = block.result === undefined;
  const t = useLabels().terminal;
  return (
    <Collapsible
      tone={block.isError ? 'border-red-800/70' : 'border-gray-800'}
      summary={
        <>
          <Wrench size={12} aria-hidden className="shrink-0 text-gray-400" />
          <span className="font-medium text-gray-100">{block.name}</span>
          <span className="font-mono text-gray-400 truncate min-w-0">
            {toolSummary(block.input)}
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-gray-500">
            {pending
              ? t.toolRunning
              : block.isError
                ? t.toolError
                : diff
                  ? t.diffLines(diff.length)
                  : ''}
          </span>
        </>
      }
    >
      {diff ? (
        <DiffView lines={diff} />
      ) : (
        <pre className="mt-1 max-h-48 overflow-auto rounded bg-gray-950 p-2 text-xs font-mono text-gray-300">
          {JSON.stringify(block.input, null, 2)}
        </pre>
      )}
      {block.result !== undefined && (
        <pre
          className={`mt-1.5 max-h-64 overflow-auto rounded p-2 text-xs font-mono whitespace-pre-wrap ${block.isError ? 'bg-red-950/40 text-red-200' : 'bg-gray-950 text-gray-400'}`}
        >
          {block.result || t.noOutput}
        </pre>
      )}
      {block.images && <ResultImages refs={block.images} />}
    </Collapsible>
  );
};

/** Memoized: a turn of hundreds of steps renders the step that is new, not all of them per line */
export const AssistantBlock: React.FC<{ block: ChatBlock }> = React.memo(({ block }) => {
  const t = useLabels().terminal;
  if (!block) return null;
  if (block.type === 'text') return block.text ? <ChatMarkdown text={block.text} /> : null;
  if (block.type === 'thinking')
    return (
      <Collapsible
        summary={
          <>
            <Brain size={12} aria-hidden className="text-purple-300" /> {t.thinking}
          </>
        }
      >
        <div className="text-xs text-gray-400 whitespace-pre-wrap">
          {block.text || t.thinkingHidden}
        </div>
      </Collapsible>
    );
  return <ToolBlock block={block} />;
});
AssistantBlock.displayName = 'AssistantBlock';

/** Message another agent sent with `orkumo send`: not the user's bubble, the sender links to it; `queued`: held until the agent's turn ends */
const AgentMessage: React.FC<{
  id: string | null;
  name: string | null;
  body: string;
  queued?: boolean;
}> = ({ id, name, body, queued }) => {
  const actions = React.useContext(ViewActionsContext);
  const t = useLabels().terminal;
  const label = name || id || t.unknownAgent;
  const text = stripTag(body, React.useContext(ChatTagsContext));
  return (
    <div
      className="flex flex-col items-start my-3"
      data-agent-message
      data-queued={queued || undefined}
    >
      <div
        className={`max-w-[60ch] rounded-lg border bg-violet-950/40 px-3 py-2 text-sm text-gray-100 ${
          queued ? 'border-dashed border-violet-700/70' : 'border-violet-800/60'
        }`}
      >
        <div className="mb-1 flex items-center gap-1.5 text-xs text-violet-300">
          <Bot size={12} aria-hidden />
          <span>{t.messageFrom}</span>
          {id && actions ? (
            <button
              type="button"
              onClick={() => actions.openAgent(id)}
              title={t.openAgent(id)}
              className="font-medium text-violet-200 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-blue-400"
            >
              {label}
            </button>
          ) : (
            <span className="font-medium text-violet-200">{label}</span>
          )}
        </div>
        <div className="whitespace-pre-wrap break-words">{text}</div>
      </div>
    </div>
  );
};

export const UserMessage: React.FC<{ text: string; queued?: boolean }> = ({ text, queued }) => {
  const fromAgent = agentMessage(text);
  if (fromAgent) return <AgentMessage {...fromAgent} queued={queued} />;
  return <OwnMessage text={text} queued={queued} />;
};

const OwnMessage: React.FC<{ text: string; queued?: boolean }> = ({ text, queued }) => {
  const { text: typed, images } = splitImages(stripTag(text, React.useContext(ChatTagsContext)));
  // a reply: its quote as a box, the user's text below
  const quote = parseQuote(typed);
  const body = quote ? quote.body : typed;
  // `/skill args`: the command as a chip, its text after it
  const command = leadingCommand(body);
  const uploads = useTransport().uploads;
  const chatId = React.useContext(ChatIdContext) ?? undefined;
  const t = useLabels().terminal;
  // from the chat's instance: in cluster mode the image is stored where the agent runs
  const previews = images.map((p) => ({ path: p, url: uploads?.agentImageUrl(p, chatId) ?? null }));
  return (
    <div className="flex flex-col items-end my-3" data-queued={queued || undefined}>
      <div
        className={`max-w-[60ch] rounded-lg px-3 py-2 text-sm text-gray-100 whitespace-pre-wrap break-words border ${
          queued
            ? 'bg-blue-900/25 border-dashed border-blue-700/70'
            : 'bg-blue-900/50 border-blue-800/60'
        }`}
      >
        {quote && <QuoteBox time={quote.time} text={quote.quote} />}
        {command ? (
          <>
            <span
              data-command
              className="mr-1.5 inline-block rounded border border-blue-400/40 bg-blue-500/15 px-1.5 py-px font-mono text-xs text-blue-200"
            >
              {command.command}
            </span>
            {command.rest}
          </>
        ) : (
          body
        )}
        {previews.length > 0 && (
          <div className={`flex flex-wrap gap-1.5 ${body ? 'mt-2' : ''}`}>
            {previews.map(({ path, url }) =>
              url ? (
                <a
                  key={path}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  title={path}
                  data-open-path={path}
                >
                  <img
                    src={url}
                    alt={t.attachedImage}
                    loading="lazy"
                    className="h-20 max-w-[10rem] rounded border border-blue-800/60 object-cover hover:opacity-90"
                  />
                </a>
              ) : (
                <span
                  key={path}
                  className="text-xs text-blue-200/80 font-mono"
                  data-open-path={path}
                >
                  {t.imageRef(path)}
                </span>
              )
            )}
          </div>
        )}
      </div>
      {queued && (
        <span className="mt-1 flex items-center gap-1 text-[11px] text-blue-300/80">
          <Clock size={11} aria-hidden /> {t.queuedNote}
        </span>
      )}
    </div>
  );
};

/** 12.3 s · 4 min 12 s · 1 h 5 min */
export function formatDuration(ms: number): string {
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min ${Math.round(s % 60)} s`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

function resultLabel(result: ResultMessage, t: TerminalLabels): string {
  if (result.ok) return t.resultDone;
  return result.subtype === 'error_during_execution'
    ? t.resultInterrupted
    : t.resultError(result.subtype);
}

const ResultMark: React.FC<{ result: ResultMessage }> = ({ result }) => {
  const t = useLabels().terminal;
  return (
    <>
      {result.ok ? (
        <CheckCircle2 size={12} aria-hidden className="text-emerald-500" />
      ) : (
        <XCircle size={12} aria-hidden className="text-red-400" />
      )}
      <span className={result.ok ? 'text-gray-400' : 'text-red-300'}>{resultLabel(result, t)}</span>
      {result.durationMs !== null && (
        <span className="tabular-nums">· {formatDuration(result.durationMs)}</span>
      )}
    </>
  );
};

const Working: React.FC = () => (
  <span className="flex items-center gap-1.5 text-blue-300" role="status">
    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse motion-reduce:animate-none" />
    {useLabels().terminal.working}
  </span>
);

interface AnswerCardProps {
  answer: ChatAnswer | null;
  showSteps: boolean;
  /** The agent is still on this turn */
  live: boolean;
  /** Harness name for the header ("Claude Code", "omp") */
  harness: string;
  /** Session model, when the messages do not name theirs */
  model: string | null;
}

/**
 * One turn's answer: the assistant messages between a prompt and its result in one card,
 * left-aligned (the prompt sits right). Text renders as markdown; thinking and tool calls stay
 * collapsible inside while steps are shown. `answer` null: the agent works on a prompt and has
 * not written yet.
 */
const AnswerCard: React.FC<AnswerCardProps> = ({ answer, showSteps, live, harness, model }) => {
  const t = useLabels().terminal;
  const replies = React.useContext(ChatRepliesContext);
  const tags = React.useContext(ChatTagsContext);
  const card = React.useRef<HTMLElement>(null);
  const [selected, setSelected] = React.useState('');
  const parts = answer?.parts ?? [];
  // a tag line opening any text is never shown (any thread's, also after tool calls)
  const blocks = parts
    .flatMap((m) => m.blocks)
    .filter(Boolean)
    .map((b) => (b.type === 'text' ? { ...b, text: stripTag(b.text, tags) } : b));
  const visible = showSteps ? blocks : blocks.filter((b) => b.type === 'text');
  const hasBody = visible.some((b) => b.type !== 'text' || b.text);
  const steps = blocks.filter((b) => b.type === 'tool').length;
  const text = blocks
    .filter((b): b is Extract<ChatBlock, { type: 'text' }> => b.type === 'text' && !!b.text)
    .map((b) => b.text)
    .join('\n\n');
  const named = [...parts].reverse().find((m) => m.model)?.model;
  const shownModel = (named ?? model ?? '').replace(/^.*\//, '');
  const result = answer?.result ?? null;
  const working = live || parts.some((m) => m.streaming);
  const ts = parts[0]?.ts;
  const canReply = !!replies && !!answer && !!text && !working;
  // a selection inside this card is what Reply quotes; else its first lines
  const readSelection = () => {
    if (!canReply) return;
    const sel = window.getSelection();
    const inside = sel && !sel.isCollapsed && card.current?.contains(sel.anchorNode);
    setSelected(inside ? sel.toString().trim() : '');
  };
  // a turn without text, steps to show or a failure is an empty bubble: it draws nothing (its
  // steps still feed the pills above the composer)
  if (!hasBody && !working && !text && !(result && !result.ok)) return null;
  return (
    <article
      ref={card}
      onMouseUp={readSelection}
      onKeyUp={readSelection}
      className="group my-3 max-w-[110ch] rounded-lg border border-gray-800 bg-gray-900/40 text-sm"
      aria-label={t.answerFrom(harness)}
      aria-busy={working || undefined}
    >
      {/* A framed card (af302e1 dropped the frame, Orkumo rc.88): header and footer span the
          card, the prose inside keeps its 60ch reading column, wide blocks grow to 110ch */}
      <header
        className={`flex items-center gap-1.5 h-7 px-3 text-[11px] text-gray-500 min-w-0 ${hasBody ? 'border-b border-gray-800/80' : ''}`}
      >
        <Sparkles size={12} aria-hidden className="shrink-0 text-blue-300" />
        <span className="shrink-0 font-medium text-gray-300">{harness}</span>
        {shownModel && <span className="truncate font-mono">{shownModel}</span>}
        <span className="flex-1" />
        {canReply && (
          <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none">
            <button
              type="button"
              className={actionBtn}
              // the click must not clear the selection it quotes
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                replies.reply({
                  ts,
                  text: selected ? quoteExcerpt(selected) : quoteExcerpt(text),
                });
                setSelected('');
              }}
            >
              <Reply size={12} aria-hidden />
              {selected ? t.replyToSelection : t.reply}
            </button>
            {replies.openThread && (
              <button
                type="button"
                className={actionBtn}
                onClick={() => replies.openThread?.(answer)}
              >
                <MessagesSquare size={12} aria-hidden />
                {t.openThread}
              </button>
            )}
          </span>
        )}
        {!showSteps && steps > 0 && (
          <span className="shrink-0" title={t.answerStepsTitle}>
            {t.answerSteps(steps)}
          </span>
        )}
        {ts !== undefined && <span className="shrink-0 tabular-nums">{hhmm(ts)}</span>}
      </header>
      {hasBody && (
        <div className="px-3 py-1">
          {visible.map((b, i) => (
            <AssistantBlock key={i} block={b} />
          ))}
        </div>
      )}
      {(working || result || text) && (
        <footer
          className={`flex items-center gap-1.5 h-7 px-3 text-[11px] text-gray-500 ${hasBody ? 'border-t border-gray-800/80' : ''}`}
        >
          {working ? <Working /> : result ? <ResultMark result={result} /> : null}
          <span className="flex-1" />
          {text && !working && <CopyButton text={text} label={t.copyAnswer} />}
        </footer>
      )}
    </article>
  );
};

const sameAnswer = (a: ChatAnswer | null, b: ChatAnswer | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.result === b.result &&
    a.parts.length === b.parts.length &&
    a.parts.every((m, i) => m === b.parts[i]));

/** Answers are regrouped on every event: memoized on their parts, not the group object */
const MemoAnswerCard = React.memo(
  AnswerCard,
  (prev, next) =>
    prev.showSteps === next.showSteps &&
    prev.live === next.live &&
    prev.harness === next.harness &&
    prev.model === next.model &&
    sameAnswer(prev.answer, next.answer)
);

export const ChatItemView: React.FC<{
  item: ChatItem | null;
  showSteps: boolean;
  live?: boolean;
  harness: string;
  model: string | null;
}> = ({ item, showSteps, live = false, harness, model }) => {
  if (!item || item.kind === 'answer')
    return (
      <MemoAnswerCard
        answer={item}
        showSteps={showSteps}
        live={live}
        harness={harness}
        model={model}
      />
    );
  return <PlainItem item={item} />;
};

const PlainItem: React.FC<{ item: Exclude<ChatItem, ChatAnswer> }> = React.memo(({ item }) => {
  const t = useLabels().terminal;
  switch (item.kind) {
    case 'user':
      return <UserMessage text={item.text} queued={item.queued} />;
    case 'recap':
      return (
        <div className="my-3 flex gap-2 rounded-md border border-gray-800 bg-gray-900/60 px-3 py-2 text-sm text-gray-300">
          <History size={14} aria-hidden className="mt-0.5 shrink-0 text-gray-500" />
          <div>
            <span className="text-gray-500">{t.recapInline}</span>
            {item.text}
          </div>
        </div>
      );
    case 'result':
      // A result without an answer before it (an interrupted turn that wrote nothing)
      return (
        <div className="my-2 flex items-center gap-1.5 text-[11px] text-gray-500">
          <ResultMark result={item} />
        </div>
      );
    case 'divider':
      return (
        <div
          role="separator"
          aria-label={t.contextDivider(item.reason, item.ts ? hhmm(item.ts) : null)}
          className="my-4 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-gray-400"
        >
          <span aria-hidden className="h-px flex-1 bg-gray-700" />
          <span>{t.contextDivider(item.reason, item.ts ? hhmm(item.ts) : null)}</span>
          <span aria-hidden className="h-px flex-1 bg-gray-700" />
        </div>
      );
    case 'notice':
      return (
        <div className={`my-2 text-xs ${item.tone === 'error' ? 'text-red-300' : 'text-gray-400'}`}>
          {item.text}
        </div>
      );
  }
});
PlainItem.displayName = 'PlainItem';
