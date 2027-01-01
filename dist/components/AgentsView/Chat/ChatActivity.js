import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Activity, Bot, CheckSquare, ChevronRight, Circle, CircleCheck, CircleDot, CircleX, Eye, ListChecks, Loader2, SquareTerminal, X, } from 'lucide-react';
import { toolSummary } from '../../../utils/chatEvents';
import { chatPills, chatPlan, lastText, turnSteps, } from '../../../utils/chatActivity';
import { hhmm } from '../../../utils/chatThreads';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { pollWhileVisible } from '../../../utils/visiblePoll';
import { AssistantBlock } from './ChatMessages';
const chip = 'flex max-w-full items-start gap-1 px-2 py-0.5 rounded-xl border text-[11px] focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors';
const rowChip = 'shrink-0 max-w-[min(18rem,100%)]';
// More pills than the widest pane can show: the row does not build the ones behind "+N more",
// a long session has hundreds
const ROW_MAX = 40;
// A pill reads "Kind · Name · Status": the name gives way first, the kind and the status stay.
const pillBase = 'flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors';
const pillKind = 'shrink-0 text-gray-500';
const pillName = 'min-w-0 flex-1 truncate font-medium';
const pillStatus = 'shrink-0';
/** One-line label of the latest step: "Bash npm test", "Thinking" */
function stepLabel(block, t) {
    if (!block)
        return t.stepStarting;
    if (block.type === 'thinking')
        return t.stepThinking;
    if (block.type === 'tool')
        return `${block.name} ${toolSummary(block.input)}`.trim();
    return '';
}
/** Scroll box that keeps to the bottom while new content arrives */
const FollowBox = ({ children, dep, className = '', }) => {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const el = ref.current;
        if (el)
            el.scrollTop = el.scrollHeight;
    }, [dep]);
    return (_jsx("div", { ref: ref, className: `overflow-y-auto ${className}`, children: children }));
};
const ShellView = ({ chatId, shellId }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const chat = useTransport().chat;
    const t = useLabels().terminal;
    useEffect(() => {
        const fetchShell = chat?.fetchChatShell;
        if (!fetchShell)
            return;
        let cancelled = false;
        const load = () => fetchShell(chatId, shellId)
            .then((d) => {
            if (!cancelled) {
                setData(d);
                setError(null);
            }
        })
            .catch((e) => !cancelled && setError(e.message));
        const stop = pollWhileVisible(load, 2000);
        return () => {
            cancelled = true;
            stop();
        };
    }, [chat, chatId, shellId]);
    if (error)
        return _jsx("div", { className: "text-xs text-red-300", children: error });
    if (!data)
        return _jsx("div", { className: "text-xs text-gray-500", children: t.loading });
    return (_jsxs(_Fragment, { children: [_jsx(FollowBox, { dep: data.output, className: "max-h-64 rounded bg-black/60 p-2", children: _jsx("pre", { className: "text-xs font-mono text-gray-200 whitespace-pre-wrap break-all", children: data.output || t.noOutputYet }) }), _jsx("div", { className: "mt-1 text-[10px] text-gray-500", children: t.updatedAt(new Date(data.updatedAt).toLocaleTimeString()) })] }));
};
/** What a pill says about its state: "running 14m", "working · step 4", "done", "failed" */
function pillStatusText(p, t, now) {
    if (p.status === 'running') {
        const elapsed = p.startedAt ? now - p.startedAt : 0;
        return elapsed >= 60_000 ? `${t.pillRunning} · ${t.pillElapsed(elapsed)}` : t.pillRunning;
    }
    if (p.status === 'working')
        return p.steps ? `${t.pillWorking} · ${t.pillStep(p.steps)}` : t.pillWorking;
    return p.status === 'done' ? t.pillDone : t.pillFailed;
}
/** The dot that says at a glance where a pill stands */
function pillStatusIcon(p) {
    if (p.status === 'done')
        return _jsx(CircleCheck, { size: 10, "aria-hidden": true, className: "shrink-0 text-emerald-400" });
    if (p.status === 'failed')
        return _jsx(CircleX, { size: 10, "aria-hidden": true, className: "shrink-0 text-red-400" });
    return _jsx(CircleDot, { size: 10, "aria-hidden": true, className: "shrink-0 text-blue-300" });
}
/** The icon and the word of a pill's kind */
const pillKindIcon = (kind, size, className) => kind === 'shell' ? (_jsx(SquareTerminal, { size: size, "aria-hidden": true, className: className })) : kind === 'monitor' ? (_jsx(Eye, { size: size, "aria-hidden": true, className: className })) : (_jsx(Bot, { size: size, "aria-hidden": true, className: className }));
const pillKindLabel = (kind, t) => kind === 'shell' ? t.pillShell : kind === 'monitor' ? t.pillMonitor : t.pillSubagent;
const pillStatusColor = {
    done: 'text-emerald-400',
    failed: 'text-red-400',
    running: 'text-blue-300',
    working: 'text-blue-300',
};
/**
 * Plan with checkmarks, the pills of the background work, the running turn: above the input, or
 * (`side`) as sections of the pane's side panel
 */
export const ChatActivity = React.memo(function ChatActivity({ chatId, messages, sub, busy, endedTasks, showPlan = true, showWork = true, side = false, }) {
    const t = useLabels().terminal;
    // Without fetchChatShell a shell pill shows no output: the transport cannot ask for it
    const canPeekShell = !!useTransport().chat?.fetchChatShell;
    const uid = useId();
    const plan = useMemo(() => chatPlan(messages), [messages]);
    const pills = useMemo(() => chatPills(messages, sub, endedTasks), [messages, sub, endedTasks]);
    const steps = useMemo(() => turnSteps(messages), [messages]);
    const [planOpen, setPlanOpen] = useState(true);
    const [workOpen, setWorkOpen] = useState(false);
    const [openKey, setOpenKey] = useState(null);
    const [allOpen, setAllOpen] = useState(false);
    const [doneOpen, setDoneOpen] = useState(false);
    const [workListOpen, setWorkListOpen] = useState(true);
    const [now, setNow] = useState(() => Date.now());
    // The minutes of a running pill pass: refresh them once a minute
    const ticking = pills.some((p) => p.status === 'running' && p.startedAt > 0);
    useEffect(() => {
        if (!ticking)
            return;
        const id = setInterval(() => setNow(Date.now()), 60_000);
        return () => clearInterval(id);
    }, [ticking]);
    const pillKey = (p) => `${p.kind}-${p.id}`;
    const pillDomId = (p) => `${uid}-${pillKey(p).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const open = pills.find((p) => pillKey(p) === openKey) ?? null;
    const openElapsed = open?.startedAt ? now - open.startedAt : 0;
    // The pill that had the card open gets the focus back when it closes
    const focusId = useRef(null);
    const hidePill = () => {
        focusId.current = open ? pillDomId(open) : null;
        setOpenKey(null);
    };
    useLayoutEffect(() => {
        if (!focusId.current)
            return;
        document.getElementById(focusId.current)?.focus();
        focusId.current = null;
    }, [openKey]);
    // In the narrow side panel a card opens below its rows, often past the panel's fold
    const cardRef = useRef(null);
    useEffect(() => {
        if (side && openKey)
            cardRef.current?.scrollIntoView?.({ block: 'nearest' });
    }, [side, openKey]);
    // The item being worked on (else the last): the capped list in the side panel keeps it in view
    const currentIndex = Math.max(0, plan.findIndex((item) => item.status !== 'completed'), plan.every((item) => item.status === 'completed') ? plan.length - 1 : 0);
    const planRef = useRef(null);
    useEffect(() => {
        const list = planRef.current;
        const item = list?.querySelector('[data-current]');
        if (!list || !item)
            return;
        // set on the list itself: scrollIntoView would move the panel and the page too
        const top = item.offsetTop;
        if (top < list.scrollTop)
            list.scrollTop = top;
        else if (top + item.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = top + item.offsetHeight - list.clientHeight;
    }, [currentIndex, plan.length, planOpen]);
    // A finished pill waits in the row until the next turn starts, then files itself away
    const finished = (p) => p.status === 'done' || p.status === 'failed';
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
    const rowRef = useRef(null);
    const [fit, setFit] = useState(Infinity);
    useLayoutEffect(() => {
        const row = rowRef.current;
        if (!row || allOpen)
            return setFit(Infinity);
        const measure = () => {
            const n = [...row.children].findIndex((c) => c.offsetLeft + c.offsetWidth > row.clientWidth);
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
    if (!hasPlan && !hasWork && !hasTurn)
        return null;
    const running = pills.filter((p) => !finished(p)).length;
    const pill = (p, inRow, hide = false) => {
        const isOpen = openKey === pillKey(p);
        // the side panel is narrow: name on its own line, kind and status below it
        if (side)
            return (_jsxs("button", { id: pillDomId(p), "data-pill": p.kind, type: "button", "aria-expanded": isOpen, onClick: () => (isOpen ? hidePill() : setOpenKey(pillKey(p))), title: p.title, className: `block w-full rounded-md border px-2 py-1 text-left text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 ${isOpen ? 'border-blue-400 bg-blue-500/15 text-white' : 'border-gray-800 bg-gray-900/60 text-gray-300 hover:border-gray-600'}`, children: [_jsxs("span", { className: "flex items-center gap-1.5", children: [pillKindIcon(p.kind, 12, 'shrink-0 text-gray-500'), _jsx("span", { className: pillName, children: p.name })] }), _jsxs("span", { className: "mt-0.5 flex items-center gap-1 pl-[18px]", children: [_jsx("span", { className: pillKind, children: pillKindLabel(p.kind, t) }), _jsxs("span", { className: `${pillStatus} ml-auto flex items-center gap-1 ${pillStatusColor[p.status]}`, children: [pillStatusIcon(p), pillStatusText(p, t, now)] })] })] }, pillKey(p)));
        return (_jsxs("button", { id: pillDomId(p), "data-pill": p.kind, type: "button", tabIndex: hide ? -1 : undefined, "aria-expanded": isOpen, onClick: () => (isOpen ? hidePill() : setOpenKey(pillKey(p))), title: p.title, className: `${pillBase} ${inRow ? rowChip : ''} ${hide ? 'invisible' : ''} ${isOpen ? 'border-blue-400 text-white bg-blue-500/15' : 'border-gray-700 text-gray-300 hover:border-gray-500'}`, children: [pillKindIcon(p.kind, 11, 'shrink-0 text-gray-500'), _jsx("span", { className: pillKind, children: pillKindLabel(p.kind, t) }), _jsx("span", { className: pillName, children: p.name }), _jsxs("span", { className: `${pillStatus} flex items-center gap-1 ${pillStatusColor[p.status]}`, children: [pillStatusIcon(p), pillStatusText(p, t, now)] })] }, pillKey(p)));
    };
    const planList = (cls) => (_jsx("ul", { ref: planRef, className: `relative overflow-y-auto space-y-0.5 ${cls}`, "aria-label": t.plan, children: plan.map((item, i) => (_jsxs("li", { "data-current": i === currentIndex || undefined, className: "flex items-start gap-1.5 text-xs", children: [item.status === 'completed' ? (_jsx(CheckSquare, { size: 13, "aria-label": t.planDone, className: "mt-px shrink-0 text-emerald-400" })) : item.status === 'in_progress' ? (_jsx(CircleDot, { size: 13, "aria-label": t.planInProgress, className: "mt-px shrink-0 text-blue-300" })) : (_jsx(Circle, { size: 13, "aria-label": t.planOpen, className: "mt-px shrink-0 text-gray-500" })), _jsx("span", { className: item.status === 'completed'
                        ? 'text-gray-500 line-through'
                        : item.status === 'in_progress'
                            ? 'text-gray-100 font-medium'
                            : 'text-gray-300', children: item.subject })] }, item.id))) }));
    const card = open && (_jsxs("div", { ref: cardRef, role: "region", "aria-labelledby": pillDomId(open), className: "max-w-[60ch] rounded-md border border-gray-700 bg-gray-900/90 p-2", children: [_jsxs("div", { className: "mb-1 flex items-center gap-1.5 text-xs text-gray-300", children: [pillKindIcon(open.kind, 12, 'shrink-0 text-gray-500'), _jsxs("span", { className: "min-w-0 truncate font-medium text-gray-100", children: [pillKindLabel(open.kind, t), " ", _jsxs("span", { className: "text-gray-300", children: ["\u00B7 ", open.name] })] }), _jsxs("span", { className: `${pillStatus} ml-auto flex items-center gap-1 ${pillStatusColor[open.status]}`, children: [pillStatusIcon(open), pillStatusText(open, t, now)] }), _jsx("button", { type: "button", onClick: hidePill, className: "shrink-0 rounded p-0.5 text-gray-400 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400", "aria-label": t.close, children: _jsx(X, { size: 12 }) })] }), _jsx("div", { className: "max-h-[40vh] overflow-y-auto", children: open.kind !== 'subagent' ? (_jsxs(_Fragment, { children: [_jsxs("dl", { className: "grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs", children: [_jsx("dt", { className: "text-gray-500", children: t.pillCommand }), _jsx("dd", { className: "min-w-0 font-mono text-gray-200 break-all", children: open.command }), open.startedAt > 0 && (_jsxs(_Fragment, { children: [_jsx("dt", { className: "text-gray-500", children: t.pillStarted }), _jsx("dd", { className: "text-gray-300", children: hhmm(open.startedAt) })] })), open.status === 'running' && openElapsed >= 60_000 && (_jsxs(_Fragment, { children: [_jsx("dt", { className: "text-gray-500", children: t.pillDuration }), _jsx("dd", { className: "text-gray-300", children: t.pillElapsed(openElapsed) })] }))] }), canPeekShell && open.kind === 'shell' && (_jsxs(_Fragment, { children: [_jsx("div", { className: "mt-1.5 text-[10px] text-gray-500", children: t.pillOutput }), _jsx(ShellView, { chatId: chatId, shellId: open.id })] }))] })) : (_jsxs(_Fragment, { children: [_jsxs("dl", { className: "grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs", children: [_jsx("dt", { className: "text-gray-500", children: t.pillType }), _jsx("dd", { className: "text-gray-300", children: open.agentType }), open.startedAt > 0 && (_jsxs(_Fragment, { children: [_jsx("dt", { className: "text-gray-500", children: t.pillStarted }), _jsx("dd", { className: "text-gray-300", children: hhmm(open.startedAt) })] }))] }), open.steps > 0 && (_jsxs(_Fragment, { children: [_jsx("div", { className: "mt-1.5 text-[10px] text-gray-500", children: t.pillSteps }), _jsx("ul", { className: "mt-0.5 space-y-0.5 text-xs text-gray-300", children: open.blocks
                                        .filter((b) => b?.type === 'tool' || b?.type === 'thinking')
                                        .slice(-4)
                                        .map((b, i) => (_jsx("li", { className: "truncate", children: stepLabel(b, t) }, i))) })] })), !open.result && (lastText(open.blocks) || open.steps === 0) && (_jsx("p", { className: "mt-1.5 line-clamp-6 text-xs text-gray-300 [overflow-wrap:anywhere]", children: lastText(open.blocks) || t.noSubagentOutput })), open.result && (_jsxs(_Fragment, { children: [_jsx("div", { className: "mt-1.5 text-[10px] text-gray-500", children: t.pillResult }), _jsx("p", { className: "mt-0.5 text-xs text-gray-200 [overflow-wrap:anywhere]", children: open.result })] }))] })) })] }, "card"));
    const doneToggle = filed.length > 0 && (_jsxs("button", { type: "button", onClick: () => setDoneOpen((o) => !o), "aria-expanded": doneOpen, className: `${chip} shrink-0 border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200`, children: [_jsx(Bot, { size: 11, "aria-hidden": true, className: "mt-0.5 shrink-0 text-emerald-400" }), t.agentsDone(filed.length)] }));
    // a section of the side panel: a head like the thread list's (name, count, fold) over its body
    const sectionHead = (icon, name, count, isOpen, toggle) => (_jsxs("button", { type: "button", onClick: toggle, "aria-expanded": isOpen, className: "sticky top-0 z-10 flex h-8 w-full shrink-0 items-center gap-1.5 bg-gray-900 pl-2 pr-3 text-xs text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-400", children: [_jsx(ChevronRight, { size: 13, "aria-hidden": true, className: `shrink-0 text-gray-500 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}` }), icon, _jsx("span", { className: "min-w-0 truncate font-medium", children: name }), _jsx("span", { className: "ml-auto shrink-0 text-gray-500 tabular-nums", children: count })] }));
    if (side)
        return (_jsxs("div", { "data-side-activity": true, className: "flex min-h-0 flex-col overflow-y-auto", onKeyDown: (e) => e.key === 'Escape' && open && hidePill(), children: [hasPlan && (_jsxs("section", { "data-plan": true, "aria-label": t.plan, className: "border-b border-gray-800", children: [sectionHead(_jsx(ListChecks, { size: 13, "aria-hidden": true, className: "shrink-0 text-emerald-400" }), t.plan, `${planDone}/${plan.length}`, planOpen, () => setPlanOpen((o) => !o)), planOpen && planList('max-h-40 px-3 pb-2')] })), hasWork && (_jsxs("section", { "data-background": true, "aria-label": t.background, className: "border-b border-gray-800", children: [sectionHead(_jsx(Activity, { size: 13, "aria-hidden": true, className: "shrink-0 text-blue-300" }), t.background, running > 0 ? t.backgroundRunning(running) : String(pills.length), workListOpen, () => setWorkListOpen((o) => !o)), workListOpen && (_jsxs("div", { className: "space-y-1.5 px-2 pb-2", children: [(rowPills.length > 0 || justFinished.length > 0) && (_jsx("ul", { className: "space-y-1", children: [...rowPills, ...justFinished].map((p) => (_jsx("li", { children: pill(p, false) }, pillKey(p)))) })), card, doneToggle, doneOpen && filed.length > 0 && (_jsx("ul", { role: "group", "aria-label": t.agentsDone(filed.length), className: "space-y-1", children: [...filed].reverse().map((p) => (_jsx("li", { children: pill(p, false) }, pillKey(p)))) }))] }))] }))] }));
    return (_jsxs("div", { "data-chat-activity": true, className: "mb-2 space-y-1.5", onKeyDown: (e) => e.key === 'Escape' && open && hidePill(), children: [hasPlan && (_jsxs("div", { "data-plan": true, className: "rounded-md border border-gray-800 bg-gray-900/70", children: [_jsxs("button", { type: "button", onClick: () => setPlanOpen((o) => !o), "aria-expanded": planOpen, className: "flex w-full items-center gap-1.5 px-2 py-1 text-xs text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400", children: [_jsx(ChevronRight, { size: 13, "aria-hidden": true, className: `transition-transform motion-reduce:transition-none ${planOpen ? 'rotate-90' : ''}` }), _jsx(ListChecks, { size: 13, "aria-hidden": true, className: "text-emerald-400" }), t.plan, _jsxs("span", { className: "text-gray-500 tabular-nums", children: [planDone, "/", plan.length] })] }), planOpen && planList('max-h-40 px-2 pb-1.5')] }, "plan")), card, hasWork && (chips.length > 0 || filed.length > 0) && (_jsxs("div", { className: "flex items-start gap-1.5", children: [_jsx("div", { ref: rowRef, className: `relative flex min-w-0 flex-1 gap-1.5 ${allOpen ? 'max-h-24 flex-wrap overflow-y-auto' : 'overflow-hidden'}`, children: built.map((p, i) => pill(p, true, i >= fit)) }), (hidden > 0 || allOpen) && (_jsx("button", { type: "button", onClick: () => setAllOpen((o) => !o), "aria-expanded": allOpen, className: `${chip} shrink-0 border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200`, children: allOpen ? t.chipsLess : t.chipsMore(hidden) })), doneToggle] }, "row")), hasWork && doneOpen && filed.length > 0 && (_jsx("div", { role: "group", "aria-label": t.agentsDone(filed.length), className: "flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-gray-800 bg-gray-900/70 p-1.5", children: [...filed].reverse().map((p) => pill(p, false)) }, "done")), hasTurn && (_jsxs("div", { className: "rounded-md border border-blue-900/60 bg-gray-900/70", children: [_jsxs("button", { type: "button", onClick: () => setWorkOpen((o) => !o), "aria-expanded": workOpen, className: "flex w-full items-center gap-1.5 px-2 py-1 text-xs text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400", children: [_jsx(ChevronRight, { size: 13, "aria-hidden": true, className: `shrink-0 transition-transform motion-reduce:transition-none ${workOpen ? 'rotate-90' : ''}` }), _jsx(Loader2, { size: 12, "aria-hidden": true, className: "shrink-0 animate-spin motion-reduce:animate-none text-blue-300" }), _jsx("span", { className: "truncate min-w-0 font-mono text-gray-400", children: stepLabel(steps[steps.length - 1], t) }), _jsx("span", { className: "ml-auto shrink-0 text-gray-500 tabular-nums", children: t.stepCount(steps.length) })] }), workOpen && (_jsx(FollowBox, { dep: steps, className: "max-h-64 px-2 pb-1", children: steps.map((b, i) => (_jsx(AssistantBlock, { block: b }, i))) }))] }, "busy"))] }));
});
