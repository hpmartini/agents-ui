import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FileText, Inbox, Loader2, Plus, Tag, Undo2, X } from 'lucide-react';
import { useLabels } from '../../../labels';
import { entryKey, threadTitle, } from '../../../utils/chatThreads';
import { clampMenuPosition } from '../../../utils/menuPosition';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-blue-400';
const chipBtn = `inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-gray-800 hover:text-white ${focusRing}`;
const MENU_W = 220;
/** null: the host has no topic layer (no chips, no suggestions) */
export const ChatTopicsContext = React.createContext(null);
const nameOf = (threads, id, main) => {
    if (id === 'main')
        return main;
    const thread = threads.find((x) => x.id === id);
    return thread ? threadTitle(thread.name) : id;
};
const targetName = (threads, to, main) => 'thread' in to ? nameOf(threads, to.thread, main) : to.newTopic.name;
/** Runs a topic action; a refusal shows as text next to the control, the view stays */
function useTopicAction() {
    const t = useLabels().terminal;
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState(null);
    const run = async (action) => {
        setBusy(true);
        setFailure(null);
        try {
            await action();
        }
        catch (error) {
            setFailure(t.topicFailed(error instanceof Error ? error.message : String(error)));
        }
        finally {
            setBusy(false);
        }
    };
    return { busy, failure, run };
}
/**
 * The topic of one own message, under it: where the model put it (or that it is still judging,
 * or failed), and one click moves it to another thread, the main chat or a new topic
 */
export const TopicChip = ({ itemKey }) => {
    const ctx = useContext(ChatTopicsContext);
    const t = useLabels().terminal;
    const [at, setAt] = useState(null);
    const [naming, setNaming] = useState(false);
    const [name, setName] = useState('');
    const menu = useRef(null);
    const button = useRef(null);
    const { busy, failure, run } = useTopicAction();
    const key = entryKey({ key: itemKey });
    const entry = ctx?.topics.entries[key];
    useEffect(() => {
        if (!at)
            return;
        const away = (e) => {
            if (!menu.current?.contains(e.target) && e.target !== button.current)
                close();
        };
        document.addEventListener('mousedown', away);
        menu.current?.querySelector('[role="menuitem"]')?.focus();
        return () => document.removeEventListener('mousedown', away);
    }, [at]);
    if (!ctx || !entry)
        return null;
    const { threads, assign } = ctx;
    function close() {
        setAt(null);
        setNaming(false);
        setName('');
    }
    const move = (to) => {
        close();
        button.current?.focus();
        void run(() => assign(key, to));
    };
    const here = nameOf(threads, entry.thread, t.topicMain);
    const suggested = entry.status === 'suggested' && entry.suggest;
    const label = entry.status === 'pending'
        ? t.topicPending
        : entry.status === 'unassigned'
            ? t.topicUnassigned
            : suggested
                ? t.topicSuggested(targetName(threads, entry.suggest, t.topicMain))
                : here;
    const tone = entry.status === 'unassigned'
        ? 'text-amber-300'
        : suggested
            ? 'text-blue-300'
            : 'text-gray-400';
    const targets = threads.filter((x) => !x.closed && x.id !== entry.thread);
    const item = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-gray-200 hover:bg-blue-500/20 focus:bg-blue-500/20 focus:outline-none';
    const onMenuKey = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
            button.current?.focus();
            return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')
            return;
        e.preventDefault();
        const all = [...(menu.current?.querySelectorAll('[role="menuitem"]') ?? [])];
        const i = all.indexOf(document.activeElement);
        all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    };
    return (_jsxs("div", { "data-topic-chip": key, "data-topic-status": entry.status, className: "-mt-2 mb-3 flex flex-wrap items-center justify-end gap-1", children: [_jsxs("button", { ref: button, type: "button", disabled: busy, "aria-haspopup": "menu", "aria-expanded": !!at, "aria-label": t.topicChip(label), title: entry.status === 'unassigned' ? t.topicUnassignedTitle : t.topicMenu, onClick: (e) => {
                    if (at)
                        return close();
                    const r = e.currentTarget.getBoundingClientRect();
                    const h = 40 + 32 * (targets.length + 2);
                    setAt(clampMenuPosition(r.right - MENU_W, r.bottom + 4, MENU_W, h, innerWidth, innerHeight));
                }, className: `${chipBtn} ${tone}`, children: [entry.status === 'pending' || busy ? (_jsx(Loader2, { size: 11, "aria-hidden": true, className: "shrink-0 animate-spin" })) : (_jsx(Tag, { size: 11, "aria-hidden": true, className: "shrink-0" })), _jsx("span", { className: "truncate", children: label })] }), suggested && (_jsxs("button", { type: "button", "data-topic-accept": true, disabled: busy, onClick: () => void run(() => assign(key, 'thread' in entry.suggest
                    ? entry.suggest.thread
                    : { name: entry.suggest.newTopic.name })), className: `${chipBtn} text-blue-300`, children: [_jsx(Check, { size: 11, "aria-hidden": true }), t.topicAccept] })), failure && (_jsx("span", { role: "alert", className: "basis-full text-right text-xs text-red-400", children: failure })), at &&
                createPortal(_jsxs("div", { ref: menu, role: "menu", "aria-label": t.topicMenu, onKeyDown: onMenuKey, style: { left: at.left, top: at.top, width: MENU_W }, className: "fixed z-50 max-h-80 overflow-y-auto rounded-lg border border-gray-700 bg-gray-900 py-1 shadow-xl shadow-black/40", children: [_jsx("div", { className: "px-3 pb-1 pt-0.5 text-[11px] text-gray-400", children: t.topicMenu }), entry.thread !== 'main' && (_jsx("button", { role: "menuitem", type: "button", tabIndex: -1, onClick: () => move('main'), className: item, children: t.topicMain })), targets.map((thread) => (_jsx("button", { role: "menuitem", type: "button", tabIndex: -1, "data-topic-target": thread.id, onClick: () => move(thread.id), className: item, children: _jsx("span", { className: "truncate", children: threadTitle(thread.name) }) }, thread.id))), naming ? (_jsx("input", { autoFocus: true, "aria-label": t.topicNewField, placeholder: t.topicNewField, value: name, onChange: (e) => setName(e.target.value), onKeyDown: (e) => {
                                e.stopPropagation();
                                if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setNaming(false);
                                }
                                else if (e.key === 'Enter' && name.trim()) {
                                    e.preventDefault();
                                    move({ name: name.trim() });
                                }
                            }, className: "mx-2 my-1 w-[calc(100%-1rem)] rounded border border-gray-700 bg-gray-950 px-2 py-1 text-sm text-gray-100 placeholder:text-gray-500 focus:border-blue-400 focus:outline-none" })) : (_jsxs("button", { role: "menuitem", type: "button", tabIndex: -1, "data-topic-new": true, onClick: () => setNaming(true), className: item, children: [_jsx(Plus, { size: 12, "aria-hidden": true }), t.topicNew] }))] }), document.body)] }));
};
const involves = (s, thread) => s.thread === thread || (s.kind === 'merge' && s.into === thread);
/**
 * Split and merge suggestions of the host's topic layer for one tab (`thread`: its id or 'main');
 * nothing moves before the click, and every click can be undone
 */
export const TopicSuggestions = ({ thread }) => {
    const ctx = useContext(ChatTopicsContext);
    const t = useLabels().terminal;
    const { busy, failure, run } = useTopicAction();
    if (!ctx)
        return null;
    const shown = ctx.topics.suggestions.filter((s) => involves(s, thread));
    if (!shown.length && !failure)
        return null;
    return (_jsxs("div", { className: "mb-2 flex flex-col gap-1.5", "data-topic-suggestions": thread, children: [shown.map((s) => (_jsxs("div", { "data-topic-suggestion": s.kind, className: "flex flex-wrap items-center gap-2 rounded-md border border-blue-400/30 bg-blue-500/10 px-2 py-1.5 text-xs text-blue-100", children: [_jsx("span", { className: "min-w-0 flex-1", children: s.kind === 'split'
                            ? t.topicSuggestSplit(s.keys.length, targetName(ctx.threads, s.to, t.topicMain))
                            : t.topicSuggestMerge(nameOf(ctx.threads, s.thread, t.topicMain), nameOf(ctx.threads, s.into, t.topicMain)) }), _jsx("button", { type: "button", disabled: busy, "data-topic-apply": true, onClick: () => void run(() => ctx.answer(s.id, 'apply')), className: `${chipBtn} bg-blue-500/20 text-blue-100`, children: s.kind === 'split' ? t.topicSplit : t.topicMerge }), _jsx("button", { type: "button", disabled: busy, "data-topic-dismiss": true, onClick: () => void run(() => ctx.answer(s.id, 'dismiss')), className: `${chipBtn} text-gray-300`, children: t.topicDismiss })] }, s.id))), failure && (_jsx("span", { role: "alert", className: "text-xs text-red-400", children: failure }))] }));
};
/** What the last topic click did, with the one click that takes it back */
export const TopicStepNote = () => {
    const ctx = useContext(ChatTopicsContext);
    const t = useLabels().terminal;
    const { busy, failure, run } = useTopicAction();
    if (!ctx?.step)
        return null;
    const { step, undo, clearStep } = ctx;
    return (_jsxs("div", { role: "status", "data-topic-step": step.kind, className: "mb-2 flex flex-wrap items-center gap-2 rounded-md border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-200", children: [_jsx("span", { className: "min-w-0 flex-1 truncate", children: t.topicStepDone(step.kind, nameOf(ctx.threads, step.to, t.topicMain)) }), undo && (_jsxs("button", { type: "button", "data-topic-undo": true, disabled: busy, onClick: () => void run(() => undo(step.id)), className: `${chipBtn} text-blue-300`, children: [_jsx(Undo2, { size: 11, "aria-hidden": true }), t.topicUndo] })), _jsx("button", { type: "button", "aria-label": t.close, onClick: clearStep, className: `${chipBtn} text-gray-400`, children: _jsx(X, { size: 11, "aria-hidden": true }) }), failure && (_jsx("span", { role: "alert", className: "basis-full text-red-400", children: failure }))] }));
};
/** The topic id of a thread (= Postfach `--thema` = handoff file) and its Postfach messages */
export const TopicMail = ({ thread }) => {
    const t = useLabels().terminal;
    if (!thread.slug)
        return null;
    return (_jsxs("div", { className: "mb-2 flex flex-col gap-1.5", "data-topic-mail": thread.slug, children: [_jsxs("div", { className: "flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400", children: [_jsx("span", { children: t.topicId(thread.slug) }), thread.handoff && (_jsxs("span", { className: "inline-flex min-w-0 items-center gap-1", title: thread.handoff, children: [_jsx(FileText, { size: 11, "aria-hidden": true, className: "shrink-0" }), _jsx("span", { className: "truncate", children: t.topicHandoff })] }))] }), thread.mail?.map((m) => (_jsxs("div", { "data-topic-mail-item": m.id, className: "rounded-md border border-gray-800 bg-gray-900/60 p-2", children: [_jsxs("div", { className: "mb-1 flex items-center gap-1 text-[11px] text-gray-400", children: [_jsx(Inbox, { size: 11, "aria-hidden": true, className: "shrink-0" }), _jsx("span", { className: "truncate", children: t.topicMailFrom(m.type, m.from) }), _jsx("time", { className: "ml-auto shrink-0", dateTime: m.ts, children: new Date(m.ts).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) })] }), _jsx("div", { className: "line-clamp-4 whitespace-pre-wrap text-xs text-gray-300", children: m.text })] }, m.id)))] }));
};
