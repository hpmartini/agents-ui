import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  CheckSquare,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDot,
  CircleX,
  Eye,
  ListChecks,
  Loader2,
  SquareTerminal,
  X,
} from 'lucide-react';
import type { ChatBlock, ChatMessage } from '../../../utils/chatEvents';
import { toolSummary } from '../../../utils/chatEvents';
import {
  chatPills,
  chatPlan,
  lastText,
  turnSteps,
  type ChatPill,
} from '../../../utils/chatActivity';
import { hhmm } from '../../../utils/chatThreads';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import type { TerminalLabels } from '../../../labels/terminal';
import { pollWhileVisible } from '../../../utils/visiblePoll';
import { AssistantBlock } from './ChatMessages';

const chip =
  'flex max-w-full items-start gap-1 px-2 py-0.5 rounded-xl border text-[11px] focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors';
const rowChip = 'shrink-0 max-w-[min(18rem,100%)]';
// More pills than the widest pane can show: the row does not build the ones behind "+N more",
// a long session has hundreds
const ROW_MAX = 40;

// A pill reads "Kind · Name · Status": the name gives way first, the kind and the status stay.
const pillBase =
  'flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors';
const pillKind = 'shrink-0 text-gray-500';
const pillName = 'min-w-0 flex-1 truncate font-medium';
const pillStatus = 'shrink-0';

/** One-line label of the latest step: "Bash npm test", "Thinking" */
function stepLabel(block: ChatBlock | undefined, t: TerminalLabels): string {
  if (!block) return t.stepStarting;
  if (block.type === 'thinking') return t.stepThinking;
  if (block.type === 'tool') return `${block.name} ${toolSummary(block.input)}`.trim();
  return '';
}

/** Scroll box that keeps to the bottom while new content arrives */
const FollowBox: React.FC<{ children: React.ReactNode; dep: unknown; className?: string }> = ({
  children,
  dep,
  className = '',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return (
    <div ref={ref} className={`overflow-y-auto ${className}`}>
      {children}
    </div>
  );
};

const ShellView: React.FC<{ chatId: string; shellId: string }> = ({ chatId, shellId }) => {
  const [data, setData] = useState<{ output: string; updatedAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chat = useTransport().chat;
  const t = useLabels().terminal;
  useEffect(() => {
    const fetchShell = chat?.fetchChatShell;
    if (!fetchShell) return;
    let cancelled = false;
    const load = () =>
      fetchShell(chatId, shellId)
        .then((d) => {
          if (!cancelled) {
            setData(d);
            setError(null);
          }
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    const stop = pollWhileVisible(load, 2000);
    return () => {
      cancelled = true;
      stop();
    };
  }, [chat, chatId, shellId]);
  if (error) return <div className="text-xs text-red-300">{error}</div>;
  if (!data) return <div className="text-xs text-gray-500">{t.loading}</div>;
  return (
    <>
      <FollowBox dep={data.output} className="max-h-64 rounded bg-black/60 p-2">
        <pre className="text-xs font-mono text-gray-200 whitespace-pre-wrap break-all">
          {data.output || t.noOutputYet}
        </pre>
      </FollowBox>
      <div className="mt-1 text-[10px] text-gray-500">
        {t.updatedAt(new Date(data.updatedAt).toLocaleTimeString())}
      </div>
    </>
  );
};

interface ChatActivityProps {
  chatId: string;
  messages: ChatMessage[];
  sub: Record<string, ChatBlock[]>;
  busy: boolean;
  /** Ids of background tasks that reported their end (ChatState.endedTasks) */
  endedTasks?: string[];
  /** The plan here; false: it stands in the other place (side panel or conversation) */
  showPlan?: boolean;
  /** The shells, monitors and sub-agents here; false: in the other place */
  showWork?: boolean;
  /** As sections of the pane's side panel instead of the strip above the input (no turn row) */
  side?: boolean;
}

/** What a pill says about its state: "running 14m", "working · step 4", "done", "failed" */
function pillStatusText(p: ChatPill, t: TerminalLabels, now: number): string {
  if (p.status === 'running') {
    const elapsed = p.startedAt ? now - p.startedAt : 0;
    return elapsed >= 60_000 ? `${t.pillRunning} · ${t.pillElapsed(elapsed)}` : t.pillRunning;
  }
  if (p.status === 'working')
    return p.steps ? `${t.pillWorking} · ${t.pillStep(p.steps)}` : t.pillWorking;
  return p.status === 'done' ? t.pillDone : t.pillFailed;
}

/** The dot that says at a glance where a pill stands */
function pillStatusIcon(p: ChatPill) {
  if (p.status === 'done')
    return <CircleCheck size={10} aria-hidden className="shrink-0 text-emerald-400" />;
  if (p.status === 'failed')
    return <CircleX size={10} aria-hidden className="shrink-0 text-red-400" />;
  return <CircleDot size={10} aria-hidden className="shrink-0 text-blue-300" />;
}

/** The icon and the word of a pill's kind */
const pillKindIcon = (kind: ChatPill['kind'], size: number, className: string) =>
  kind === 'shell' ? (
    <SquareTerminal size={size} aria-hidden className={className} />
  ) : kind === 'monitor' ? (
    <Eye size={size} aria-hidden className={className} />
  ) : (
    <Bot size={size} aria-hidden className={className} />
  );
const pillKindLabel = (kind: ChatPill['kind'], t: TerminalLabels) =>
  kind === 'shell' ? t.pillShell : kind === 'monitor' ? t.pillMonitor : t.pillSubagent;

const pillStatusColor: Record<ChatPill['status'], string> = {
  done: 'text-emerald-400',
  failed: 'text-red-400',
  running: 'text-blue-300',
  working: 'text-blue-300',
};

/**
 * Plan with checkmarks, the pills of the background work, the running turn: above the input, or
 * (`side`) as sections of the pane's side panel
 */
export const ChatActivity = React.memo(function ChatActivity({
  chatId,
  messages,
  sub,
  busy,
  endedTasks,
  showPlan = true,
  showWork = true,
  side = false,
}: ChatActivityProps) {
  const t = useLabels().terminal;
  // Without fetchChatShell a shell pill shows no output: the transport cannot ask for it
  const canPeekShell = !!useTransport().chat?.fetchChatShell;
  const uid = useId();
  const plan = useMemo(() => chatPlan(messages), [messages]);
  const pills = useMemo(() => chatPills(messages, sub, endedTasks), [messages, sub, endedTasks]);
  const steps = useMemo(() => turnSteps(messages), [messages]);
  const [planOpen, setPlanOpen] = useState(true);
  const [workOpen, setWorkOpen] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [workListOpen, setWorkListOpen] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  // The minutes of a running pill pass: refresh them once a minute
  const ticking = pills.some((p) => p.status === 'running' && p.startedAt > 0);
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [ticking]);

  const pillKey = (p: ChatPill) => `${p.kind}-${p.id}`;
  const pillDomId = (p: ChatPill) => `${uid}-${pillKey(p).replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  const open = pills.find((p) => pillKey(p) === openKey) ?? null;
  const openElapsed = open?.startedAt ? now - open.startedAt : 0;

  // The pill that had the card open gets the focus back when it closes
  const focusId = useRef<string | null>(null);
  const hidePill = () => {
    focusId.current = open ? pillDomId(open) : null;
    setOpenKey(null);
  };
  useLayoutEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  }, [openKey]);
  // In the narrow side panel a card opens below its rows, often past the panel's fold
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (side && openKey) cardRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [side, openKey]);
  // The item being worked on (else the last): the capped list in the side panel keeps it in view
  const currentIndex = Math.max(
    0,
    plan.findIndex((item) => item.status !== 'completed'),
    plan.every((item) => item.status === 'completed') ? plan.length - 1 : 0
  );
  const planRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = planRef.current;
    const item = list?.querySelector<HTMLElement>('[data-current]');
    if (!list || !item) return;
    // set on the list itself: scrollIntoView would move the panel and the page too
    const top = item.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top + item.offsetHeight - list.clientHeight;
  }, [currentIndex, plan.length, planOpen]);

  // A finished pill waits in the row until the next turn starts, then files itself away
  const finished = (p: ChatPill) => p.status === 'done' || p.status === 'failed';
  const rowPills = pills.filter((p) => !finished(p));
  const justFinished = pills.filter((p) => finished(p) && p.current);
  const filed = pills.filter((p) => finished(p) && !p.current);
  const chips = [...rowPills, ...justFinished];
  // the row refits when a pill is added or removed and when a label changes its width ("running"
  // → "running · 1m", a step more): the labels are part of the key
  const chipKey = pills
    .map((p) => `${pillKey(p)}:${pillStatusText(p, t, now)}:${p.name}`)
    .join('|');
  const planDone = plan.filter((item) => item.status === 'completed').length;

  // One row: pills past its right edge hide (keeping their place) behind "+N more"
  const rowRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(Infinity);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || allOpen) return setFit(Infinity);
    const measure = () => {
      const n = [...row.children].findIndex(
        (c) => (c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth > row.clientWidth
      );
      setFit(n < 0 ? Infinity : n);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [chipKey, allOpen]);
  const built = allOpen ? chips : chips.slice(0, ROW_MAX);
  const hidden = chips.length - Math.min(fit, built.length);

  const hasPlan = showPlan && plan.length > 0;
  const hasWork = showWork && pills.length > 0;
  const hasTurn = !side && busy;
  if (!hasPlan && !hasWork && !hasTurn) return null;
  const running = pills.filter((p) => !finished(p)).length;

  const pill = (p: ChatPill, inRow: boolean, hide = false) => {
    const isOpen = openKey === pillKey(p);
    // the side panel is narrow: name on its own line, kind and status below it
    if (side)
      return (
        <button
          key={pillKey(p)}
          id={pillDomId(p)}
          data-pill={p.kind}
          type="button"
          aria-expanded={isOpen}
          onClick={() => (isOpen ? hidePill() : setOpenKey(pillKey(p)))}
          title={p.title}
          className={`block w-full rounded-md border px-2 py-1 text-left text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 ${isOpen ? 'border-blue-400 bg-blue-500/15 text-white' : 'border-gray-800 bg-gray-900/60 text-gray-300 hover:border-gray-600'}`}
        >
          <span className="flex items-center gap-1.5">
            {pillKindIcon(p.kind, 12, 'shrink-0 text-gray-500')}
            <span className={pillName}>{p.name}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-1 pl-[18px]">
            <span className={pillKind}>{pillKindLabel(p.kind, t)}</span>
            <span
              className={`${pillStatus} ml-auto flex items-center gap-1 ${pillStatusColor[p.status]}`}
            >
              {pillStatusIcon(p)}
              {pillStatusText(p, t, now)}
            </span>
          </span>
        </button>
      );
    return (
      <button
        key={pillKey(p)}
        id={pillDomId(p)}
        data-pill={p.kind}
        type="button"
        tabIndex={hide ? -1 : undefined}
        aria-expanded={isOpen}
        onClick={() => (isOpen ? hidePill() : setOpenKey(pillKey(p)))}
        title={p.title}
        className={`${pillBase} ${inRow ? rowChip : ''} ${hide ? 'invisible' : ''} ${isOpen ? 'border-blue-400 text-white bg-blue-500/15' : 'border-gray-700 text-gray-300 hover:border-gray-500'}`}
      >
        {pillKindIcon(p.kind, 11, 'shrink-0 text-gray-500')}
        <span className={pillKind}>{pillKindLabel(p.kind, t)}</span>
        <span className={pillName}>{p.name}</span>
        <span className={`${pillStatus} flex items-center gap-1 ${pillStatusColor[p.status]}`}>
          {pillStatusIcon(p)}
          {pillStatusText(p, t, now)}
        </span>
      </button>
    );
  };

  const planList = (cls: string) => (
    <ul ref={planRef} className={`relative overflow-y-auto space-y-0.5 ${cls}`} aria-label={t.plan}>
      {plan.map((item, i) => (
        <li
          key={item.id}
          data-current={i === currentIndex || undefined}
          className="flex items-start gap-1.5 text-xs"
        >
          {item.status === 'completed' ? (
            <CheckSquare
              size={13}
              aria-label={t.planDone}
              className="mt-px shrink-0 text-emerald-400"
            />
          ) : item.status === 'in_progress' ? (
            <CircleDot
              size={13}
              aria-label={t.planInProgress}
              className="mt-px shrink-0 text-blue-300"
            />
          ) : (
            <Circle size={13} aria-label={t.planOpen} className="mt-px shrink-0 text-gray-500" />
          )}
          <span
            className={
              item.status === 'completed'
                ? 'text-gray-500 line-through'
                : item.status === 'in_progress'
                  ? 'text-gray-100 font-medium'
                  : 'text-gray-300'
            }
          >
            {item.subject}
          </span>
        </li>
      ))}
    </ul>
  );

  const card = open && (
    <div
      key="card"
      ref={cardRef}
      role="region"
      aria-labelledby={pillDomId(open)}
      className="max-w-[60ch] rounded-md border border-gray-700 bg-gray-900/90 p-2"
    >
      <div className="mb-1 flex items-center gap-1.5 text-xs text-gray-300">
        {pillKindIcon(open.kind, 12, 'shrink-0 text-gray-500')}
        <span className="min-w-0 truncate font-medium text-gray-100">
          {pillKindLabel(open.kind, t)} <span className="text-gray-300">· {open.name}</span>
        </span>
        <span
          className={`${pillStatus} ml-auto flex items-center gap-1 ${pillStatusColor[open.status]}`}
        >
          {pillStatusIcon(open)}
          {pillStatusText(open, t, now)}
        </span>
        <button
          type="button"
          onClick={hidePill}
          className="shrink-0 rounded p-0.5 text-gray-400 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
          aria-label={t.close}
        >
          <X size={12} />
        </button>
      </div>
      <div className="max-h-[40vh] overflow-y-auto">
        {open.kind !== 'subagent' ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs">
              <dt className="text-gray-500">{t.pillCommand}</dt>
              <dd className="min-w-0 font-mono text-gray-200 break-all">{open.command}</dd>
              {open.startedAt > 0 && (
                <>
                  <dt className="text-gray-500">{t.pillStarted}</dt>
                  <dd className="text-gray-300">{hhmm(open.startedAt)}</dd>
                </>
              )}
              {open.status === 'running' && openElapsed >= 60_000 && (
                <>
                  <dt className="text-gray-500">{t.pillDuration}</dt>
                  <dd className="text-gray-300">{t.pillElapsed(openElapsed)}</dd>
                </>
              )}
            </dl>
            {canPeekShell && open.kind === 'shell' && (
              <>
                <div className="mt-1.5 text-[10px] text-gray-500">{t.pillOutput}</div>
                <ShellView chatId={chatId} shellId={open.id} />
              </>
            )}
          </>
        ) : (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs">
              <dt className="text-gray-500">{t.pillType}</dt>
              <dd className="text-gray-300">{open.agentType}</dd>
              {open.startedAt > 0 && (
                <>
                  <dt className="text-gray-500">{t.pillStarted}</dt>
                  <dd className="text-gray-300">{hhmm(open.startedAt)}</dd>
                </>
              )}
            </dl>
            {open.steps > 0 && (
              <>
                <div className="mt-1.5 text-[10px] text-gray-500">{t.pillSteps}</div>
                <ul className="mt-0.5 space-y-0.5 text-xs text-gray-300">
                  {open.blocks
                    .filter((b) => b?.type === 'tool' || b?.type === 'thinking')
                    .slice(-4)
                    .map((b, i) => (
                      <li key={i} className="truncate">
                        {stepLabel(b, t)}
                      </li>
                    ))}
                </ul>
              </>
            )}
            {!open.result && (lastText(open.blocks) || open.steps === 0) && (
              <p className="mt-1.5 line-clamp-6 text-xs text-gray-300 [overflow-wrap:anywhere]">
                {lastText(open.blocks) || t.noSubagentOutput}
              </p>
            )}
            {open.result && (
              <>
                <div className="mt-1.5 text-[10px] text-gray-500">{t.pillResult}</div>
                <p className="mt-0.5 text-xs text-gray-200 [overflow-wrap:anywhere]">
                  {open.result}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );

  const doneToggle = filed.length > 0 && (
    <button
      type="button"
      onClick={() => setDoneOpen((o) => !o)}
      aria-expanded={doneOpen}
      className={`${chip} shrink-0 border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200`}
    >
      <Bot size={11} aria-hidden className="mt-0.5 shrink-0 text-emerald-400" />
      {t.agentsDone(filed.length)}
    </button>
  );

  // a section of the side panel: a head like the thread list's (name, count, fold) over its body
  const sectionHead = (
    icon: React.ReactNode,
    name: string,
    count: React.ReactNode,
    isOpen: boolean,
    toggle: () => void
  ) => (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={isOpen}
      className="sticky top-0 z-10 flex h-8 w-full shrink-0 items-center gap-1.5 bg-gray-900 pl-2 pr-3 text-xs text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-400"
    >
      <ChevronRight
        size={13}
        aria-hidden
        className={`shrink-0 text-gray-500 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`}
      />
      {icon}
      <span className="min-w-0 truncate font-medium">{name}</span>
      <span className="ml-auto shrink-0 text-gray-500 tabular-nums">{count}</span>
    </button>
  );

  if (side)
    return (
      <div
        data-side-activity
        className="flex min-h-0 flex-col overflow-y-auto"
        onKeyDown={(e) => e.key === 'Escape' && open && hidePill()}
      >
        {hasPlan && (
          <section data-plan aria-label={t.plan} className="border-b border-gray-800">
            {sectionHead(
              <ListChecks size={13} aria-hidden className="shrink-0 text-emerald-400" />,
              t.plan,
              `${planDone}/${plan.length}`,
              planOpen,
              () => setPlanOpen((o) => !o)
            )}
            {planOpen && planList('max-h-40 px-3 pb-2')}
          </section>
        )}
        {hasWork && (
          <section data-background aria-label={t.background} className="border-b border-gray-800">
            {sectionHead(
              <Activity size={13} aria-hidden className="shrink-0 text-blue-300" />,
              t.background,
              running > 0 ? t.backgroundRunning(running) : String(pills.length),
              workListOpen,
              () => setWorkListOpen((o) => !o)
            )}
            {workListOpen && (
              <div className="space-y-1.5 px-2 pb-2">
                {(rowPills.length > 0 || justFinished.length > 0) && (
                  <ul className="space-y-1">
                    {[...rowPills, ...justFinished].map((p) => (
                      <li key={pillKey(p)}>{pill(p, false)}</li>
                    ))}
                  </ul>
                )}
                {card}
                {doneToggle}
                {doneOpen && filed.length > 0 && (
                  <ul role="group" aria-label={t.agentsDone(filed.length)} className="space-y-1">
                    {[...filed].reverse().map((p) => (
                      <li key={pillKey(p)}>{pill(p, false)}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    );

  return (
    <div
      data-chat-activity
      className="mb-2 space-y-1.5"
      onKeyDown={(e) => e.key === 'Escape' && open && hidePill()}
    >
      {hasPlan && (
        <div key="plan" data-plan className="rounded-md border border-gray-800 bg-gray-900/70">
          <button
            type="button"
            onClick={() => setPlanOpen((o) => !o)}
            aria-expanded={planOpen}
            className="flex w-full items-center gap-1.5 px-2 py-1 text-xs text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <ChevronRight
              size={13}
              aria-hidden
              className={`transition-transform motion-reduce:transition-none ${planOpen ? 'rotate-90' : ''}`}
            />
            <ListChecks size={13} aria-hidden className="text-emerald-400" />
            {t.plan}
            <span className="text-gray-500 tabular-nums">
              {planDone}/{plan.length}
            </span>
          </button>
          {planOpen && planList('max-h-40 px-2 pb-1.5')}
        </div>
      )}

      {card}

      {hasWork && (chips.length > 0 || filed.length > 0) && (
        <div key="row" className="flex items-start gap-1.5">
          <div
            ref={rowRef}
            className={`relative flex min-w-0 flex-1 gap-1.5 ${allOpen ? 'max-h-24 flex-wrap overflow-y-auto' : 'overflow-hidden'}`}
          >
            {built.map((p, i) => pill(p, true, i >= fit))}
          </div>
          {(hidden > 0 || allOpen) && (
            <button
              type="button"
              onClick={() => setAllOpen((o) => !o)}
              aria-expanded={allOpen}
              className={`${chip} shrink-0 border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200`}
            >
              {allOpen ? t.chipsLess : t.chipsMore(hidden)}
            </button>
          )}
          {doneToggle}
        </div>
      )}

      {hasWork && doneOpen && filed.length > 0 && (
        <div
          key="done"
          role="group"
          aria-label={t.agentsDone(filed.length)}
          className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-gray-800 bg-gray-900/70 p-1.5"
        >
          {[...filed].reverse().map((p) => pill(p, false))}
        </div>
      )}

      {hasTurn && (
        <div key="busy" className="rounded-md border border-blue-900/60 bg-gray-900/70">
          <button
            type="button"
            onClick={() => setWorkOpen((o) => !o)}
            aria-expanded={workOpen}
            className="flex w-full items-center gap-1.5 px-2 py-1 text-xs text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <ChevronRight
              size={13}
              aria-hidden
              className={`shrink-0 transition-transform motion-reduce:transition-none ${workOpen ? 'rotate-90' : ''}`}
            />
            <Loader2
              size={12}
              aria-hidden
              className="shrink-0 animate-spin motion-reduce:animate-none text-blue-300"
            />
            <span className="truncate min-w-0 font-mono text-gray-400">
              {stepLabel(steps[steps.length - 1], t)}
            </span>
            <span className="ml-auto shrink-0 text-gray-500 tabular-nums">
              {t.stepCount(steps.length)}
            </span>
          </button>
          {workOpen && (
            <FollowBox dep={steps} className="max-h-64 px-2 pb-1">
              {steps.map((b, i) => (
                <AssistantBlock key={i} block={b} />
              ))}
            </FollowBox>
          )}
        </div>
      )}
    </div>
  );
});
