import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MessageCircleQuestion, SquareTerminal } from 'lucide-react';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { relativeTime } from '../../../utils/chatHistory';
import { onBtwSaved } from '../../../utils/btwEvents';
import { isOfBtwRun } from '../../../utils/btwRunning';
import { pollWhileVisible } from '../../../utils/visiblePoll';
import { CopyButton } from './ChatMarkdown';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-blue-400';
/** While the tab is open: a capture in another window lands on the server only */
const PANEL_POLL_MS = 4000;
/** Last list per session: the window opens on what the footer button already counted */
const lastLoaded = new Map();
const initial = (sessionId) => {
    const entries = sessionId ? lastLoaded.get(sessionId) : undefined;
    return entries ? { state: 'ready', entries } : { state: 'loading' };
};
/**
 * The session's saved /btw answers, newest first; refetched when this window saves one.
 * `null` while the host has no btw store or the pane has no transcript yet.
 */
export function useBtwEntries(sessionId, poll = false) {
    const api = useTransport().artifacts;
    const fetchBtw = api?.fetchBtw;
    const [result, setResult] = useState(() => initial(sessionId));
    useEffect(() => {
        if (!sessionId || !fetchBtw)
            return;
        let cancelled = false;
        const load = () => fetchBtw(sessionId)
            .then((list) => {
            const entries = newestFirst(list);
            lastLoaded.set(sessionId, entries);
            if (!cancelled)
                setResult({ state: 'ready', entries });
        })
            // keep a list already shown: one failed poll is no reason to blank it
            .catch(() => !cancelled && setResult((r) => (r.state === 'ready' ? r : { state: 'error' })));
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
    if (!sessionId || !fetchBtw)
        return null;
    return result;
}
const newestFirst = (entries) => [...entries].sort((a, b) => b.at - a.at);
/** Footer button next to the artifacts one: opens the window on its BTW tab */
export const ChatBtwButton = ({ btw, onOpen, }) => {
    const t = useLabels().terminal;
    if (!btw)
        return null;
    const count = btw.state === 'ready' ? btw.entries.length : null;
    return (_jsxs("button", { type: "button", onClick: onOpen, "data-btw-button": true, className: `shrink-0 flex items-center gap-1.5 px-2 py-1 rounded border border-gray-700 text-xs text-gray-300 hover:text-white hover:bg-gray-800 ${focusRing}`, title: t.btwButtonTitle, children: [_jsx(MessageCircleQuestion, { size: 13, "aria-hidden": true, className: "text-gray-400" }), _jsx("span", { className: "text-gray-100", children: t.btwTab }), count !== null && count > 0 && _jsx("span", { className: "tabular-nums text-gray-400", children: count })] }));
};
/** First line of the question, for the list */
const questionLine = (q) => q.split('\n')[0] || q;
/** The question Claude is answering right now; always mounted, so its changes are announced */
const BtwRunning = ({ run }) => {
    const t = useLabels().terminal;
    return (_jsx("div", { role: "status", className: "shrink-0", children: run && (_jsxs("div", { "data-btw-run": true, className: "flex items-start gap-2 px-3 py-2 border-b border-gray-800", children: [_jsx(Loader2, { size: 13, "aria-hidden": true, className: "mt-0.5 shrink-0 text-blue-300 animate-spin motion-reduce:animate-none" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-xs text-gray-100", title: run.question, children: questionLine(run.question) }), _jsx("span", { className: "block text-[11px] text-gray-400", children: run.late ? t.btwRunLate : t.btwRunning })] })] })) }));
};
/** Fetches the answers Claude Code still holds in its terminal */
const BtwLoad = ({ pane }) => {
    const t = useLabels().terminal;
    const [error, setError] = useState(null);
    const { loading } = pane;
    return (_jsxs("div", { className: "shrink-0 px-3 py-2 border-t border-gray-800", children: [_jsxs("button", { type: "button", onClick: async () => {
                    setError(null);
                    setError(await pane.load());
                }, disabled: loading !== null || pane.blocked !== null, title: t.btwLoadTerminalTitle, className: `flex items-center gap-1.5 px-2 py-1 rounded border border-gray-700 text-xs text-gray-300 enabled:hover:text-white enabled:hover:bg-gray-800 disabled:text-gray-500 disabled:cursor-default ${focusRing}`, children: [loading ? (_jsx(Loader2, { size: 13, "aria-hidden": true, className: "animate-spin motion-reduce:animate-none" })) : (_jsx(SquareTerminal, { size: 13, "aria-hidden": true })), _jsx("span", { className: "tabular-nums", children: !loading
                            ? t.btwLoadTerminal
                            : loading.total > 0
                                ? t.btwLoadProgress(loading.done, loading.total)
                                : t.loading })] }), error && (_jsx("p", { role: "alert", className: "mt-1.5 text-xs text-red-300", children: error }))] }));
};
/** Asks a side question through the pane's terminal */
const BtwAsk = ({ pane, onAsked }) => {
    const t = useLabels().terminal;
    const id = useId();
    const [question, setQuestion] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const ready = !pane.blocked && !pane.loading && !sending && question.trim() !== '';
    const ask = async () => {
        if (!ready)
            return;
        setSending(true);
        setError(null);
        const failed = await pane.ask(question.trim());
        setSending(false);
        setError(failed);
        if (failed !== null)
            return;
        setQuestion('');
        onAsked();
    };
    return (_jsxs("form", { onSubmit: (e) => {
            e.preventDefault();
            void ask();
        }, className: "shrink-0 px-3 py-2 border-t border-gray-800", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("label", { htmlFor: id, className: "shrink-0 text-xs text-gray-300", children: t.btwAskLabel }), _jsx("input", { id: id, type: "text", value: question, onChange: (e) => setQuestion(e.target.value), placeholder: t.btwAskPlaceholder, autoComplete: "off", enterKeyHint: "send", "aria-describedby": `${id}-state`, className: `min-w-0 flex-1 rounded border border-gray-700 bg-gray-950 px-2 py-1 text-sm text-gray-100 placeholder:text-gray-400 ${focusRing}` }), _jsx("button", { type: "submit", disabled: !ready, className: `shrink-0 rounded px-3 py-1 text-sm bg-blue-600 text-white enabled:hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-400 ${focusRing}`, children: t.btwAsk })] }), _jsx("div", { id: `${id}-state`, children: error ? (_jsx("p", { role: "alert", className: "mt-1.5 text-xs text-red-300", children: error })) : (pane.blocked && _jsx("p", { className: "mt-1.5 text-xs text-gray-400", children: pane.blocked })) })] }));
};
/** List of the saved answers on the left, the selected one on the right; arrows move.
 * With `pane` it also shows the question being answered, asks new ones and loads older answers. */
export const BtwPanel = ({ btw, listRef, pane }) => {
    const t = useLabels().terminal;
    const run = pane?.run ?? null;
    // the question being answered stands above the list, not in it as "not recorded"
    const entries = btw.state === 'ready'
        ? btw.entries.filter((e) => !(e.missing && run && isOfBtwRun(run, e)))
        : [];
    const [selectedId, setSelectedId] = useState(null);
    const selected = entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;
    const detailRef = useRef(null);
    useEffect(() => {
        listRef.current
            ?.querySelector('[aria-selected="true"]')
            ?.scrollIntoView({ block: 'nearest' });
        if (detailRef.current)
            detailRef.current.scrollTop = 0;
    }, [selected?.id, listRef]);
    const move = (delta) => {
        if (entries.length === 0)
            return;
        const index = selected ? entries.indexOf(selected) : -1;
        const next = delta === 'first'
            ? 0
            : delta === 'last'
                ? entries.length - 1
                : Math.min(entries.length - 1, Math.max(0, index + delta));
        setSelectedId(entries[next].id);
    };
    return (_jsxs("div", { className: "flex-1 min-h-0 flex flex-col", children: [_jsxs("div", { className: "flex-1 min-h-0 grid grid-cols-[minmax(14rem,20rem)_1fr]", children: [_jsxs("div", { className: "min-h-0 flex flex-col border-r border-gray-800", children: [_jsx(BtwRunning, { run: run }), _jsxs("div", { ref: listRef, role: "listbox", "aria-label": t.btwTab, tabIndex: 0, "aria-busy": btw.state === 'loading', "aria-activedescendant": selected ? `btw-${selected.id}` : undefined, onKeyDown: (e) => {
                                    const keys = {
                                        ArrowDown: 1,
                                        ArrowUp: -1,
                                        Home: 'first',
                                        End: 'last',
                                    };
                                    if (!(e.key in keys))
                                        return;
                                    e.preventDefault();
                                    move(keys[e.key]);
                                }, className: "flex-1 min-h-0 overflow-y-auto thin-scrollbar py-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400", children: [btw.state === 'loading' && (_jsxs("p", { className: "flex items-center gap-2 px-3 py-4 text-xs text-gray-400", children: [_jsx(Loader2, { size: 13, "aria-hidden": true, className: "animate-spin motion-reduce:animate-none" }), t.loading] })), btw.state === 'error' && (_jsx("p", { role: "alert", className: "px-3 py-4 text-xs text-red-300", children: t.btwLoadFailed })), btw.state === 'ready' && entries.length === 0 && (_jsx("p", { className: "px-3 py-4 text-xs text-gray-500", children: t.btwEmpty })), entries.map((e) => {
                                        const isSelected = e === selected;
                                        return (_jsxs("div", { id: `btw-${e.id}`, role: "option", "aria-selected": isSelected, "data-btw-entry": true, title: e.question, onMouseDown: (ev) => ev.preventDefault(), onClick: () => {
                                                setSelectedId(e.id);
                                                listRef.current?.focus({ preventScroll: true });
                                            }, className: `flex items-start gap-2 mx-1 px-2 py-1.5 rounded cursor-pointer ${isSelected ? 'bg-blue-500/15 text-gray-50' : 'text-gray-300 hover:bg-gray-800'}`, children: [_jsx(MessageCircleQuestion, { size: 13, "aria-hidden": true, className: `mt-0.5 shrink-0 ${isSelected ? 'text-blue-300' : 'text-gray-500'}` }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-xs", children: questionLine(e.question) }), _jsx("span", { className: "block truncate text-[11px] text-gray-500", children: e.missing ? t.btwMissing : e.more ? t.btwTruncated : ' ' })] }), _jsx("span", { className: "shrink-0 text-[11px] text-gray-500 tabular-nums", children: relativeTime(e.at, undefined, t.justNow) })] }, e.id));
                                    })] }), pane && _jsx(BtwLoad, { pane: pane })] }), _jsx("div", { className: "min-w-0 min-h-0 flex flex-col", children: selected ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center gap-2 min-h-10 px-3 py-1.5 border-b border-gray-800 shrink-0", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "text-sm text-gray-100 break-words", children: selected.question }), _jsxs("div", { className: "text-[11px] text-gray-500", children: ["/btw \u00B7 ", new Date(selected.at).toLocaleString()] })] }), !selected.missing && (_jsx(CopyButton, { text: selected.answer, className: "!text-xs !px-2 !py-1" }))] }), _jsx("div", { ref: detailRef, className: "flex-1 min-h-0 overflow-auto thin-scrollbar bg-gray-950", children: _jsxs("div", { className: "px-5 py-4 max-w-3xl", children: [selected.missing ? (_jsx("p", { className: "text-xs text-gray-400", children: t.btwMissingNote })) : (_jsx(_Fragment, { children: _jsx("pre", { "data-testid": "btw-answer", className: "whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-gray-200", children: selected.answer }) })), selected.more && (_jsx("p", { className: "mt-4 text-xs text-gray-500", children: t.btwTruncatedNote }))] }) })] })) : (_jsx("div", { className: "flex items-center justify-center h-full text-sm text-gray-500", children: t.nothingToPreview })) })] }), pane && _jsx(BtwAsk, { pane: pane, onAsked: () => setSelectedId(null) })] }));
};
