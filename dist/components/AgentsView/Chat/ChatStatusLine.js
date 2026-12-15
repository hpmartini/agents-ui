import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { cacheCountdown, formatTokens } from '../../../utils/agentCache';
import { CacheBadge } from '../CacheBadge';
import { LimitBar } from '../../UsageView/LimitBar';
import { WEEK_TICKS, weekPace } from '../../../utils/usage';
import { useThrottled } from '../../../hooks/useThrottled';
import { pollWhileVisible } from '../../../utils/visiblePoll';
const POLL_MS = 15_000;
/**
 * Columns of the status line by its width (0: not measured yet). Below 640 px the empty cells
 * that align the wide grid go: branch/model and the usage then share one row, so the footer
 * (pane-wide, under the threads panel too) leaves a short split pane room for the composers
 */
export function statusLayout(width) {
    if (width && width < 340)
        return { cols: 'grid-cols-1', placeholders: false };
    if (width && width < 640)
        return { cols: 'grid-cols-[auto_minmax(0,1fr)]', placeholders: false };
    return {
        cols: 'grid-cols-2 sm:grid-cols-[auto_minmax(9rem,1fr)_minmax(6rem,0.6fr)_minmax(9rem,1fr)]',
        placeholders: true,
    };
}
/**
 * TUI-like status line: branch with untracked (?) / changed (±) counts, prompt cache and
 * context, 5h / 7d plan limits. Refreshes while visible and after each finished turn.
 */
export const ChatStatusLine = ({ chatId, turns, visible, paused = false, picker }) => {
    const [status, setStatus] = useState(null);
    // the pane, not the viewport, decides the columns: a narrow split pane stacks them
    const [width, setWidth] = useState(0);
    const observer = useRef(null);
    const boxRef = useCallback((el) => {
        observer.current?.disconnect();
        observer.current = null;
        if (!el || typeof ResizeObserver === 'undefined')
            return;
        observer.current = new ResizeObserver(() => setWidth(el.clientWidth));
        observer.current.observe(el);
    }, []);
    const chat = useTransport().chat;
    const t = useLabels().terminal;
    // short turns in many panes must not spend the server's request budget
    const turn = useThrottled(turns, POLL_MS);
    useEffect(() => {
        const fetchStatus = chat?.fetchChatStatus;
        if (!fetchStatus || paused)
            return;
        let cancelled = false;
        const load = () => fetchStatus(chatId)
            .then((s) => !cancelled && setStatus(s))
            .catch(() => {
            // keep the last status; the chat itself reports a gone session
        });
        // an inactive pane loads once (its chip and usage show), only the active one polls
        if (!visible) {
            load();
            return () => {
                cancelled = true;
            };
        }
        const stop = pollWhileVisible(load, POLL_MS);
        return () => {
            cancelled = true;
            stop();
        };
    }, [chat, chatId, turn, visible, paused]);
    if (!status)
        return null;
    const { git, cache, context, limits } = status;
    const cold = cache && cacheCountdown(cache, Date.now()).expired;
    const fill = context ? Math.min(100, (context.tokens / context.window) * 100) : 0;
    const layout = statusLayout(width);
    const empty = layout.placeholders ? _jsx("span", {}) : null;
    return (_jsxs("div", { ref: boxRef, "data-chat-status": true, className: `mt-2 grid ${layout.cols} items-end gap-x-4 gap-y-2 text-xs text-gray-300`, children: [_jsxs("div", { className: "flex flex-col items-start gap-1.5 self-center min-w-0", children: [git?.branch && (_jsxs("span", { className: "flex items-center gap-1.5 font-mono", title: t.gitTitle(git.untracked, git.changed, git.ahead, git.behind), children: [_jsx(GitBranch, { size: 13, "aria-hidden": true, className: "text-gray-400" }), _jsx("span", { className: "text-gray-100 font-medium", children: git.branch }), git.untracked > 0 && _jsxs("span", { className: "text-amber-300", children: ["?", git.untracked] }), git.changed > 0 && _jsxs("span", { className: "text-sky-300", children: ["\u00B1", git.changed] }), git.ahead > 0 && _jsxs("span", { className: "text-emerald-300", children: ["\u2191", git.ahead] }), git.behind > 0 && _jsxs("span", { className: "text-red-300", children: ["\u2193", git.behind] }), !git.untracked && !git.changed && _jsx("span", { className: "text-emerald-400", children: "\u2713" })] })), picker] }), context ? (_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex items-baseline justify-between gap-2", children: [_jsx("span", { className: "text-gray-400", children: t.context }), _jsxs("span", { className: "tabular-nums text-gray-100", children: [formatTokens(context.tokens), " / ", formatTokens(context.window), " \u00B7 ", Math.round(fill), " %"] })] }), _jsx("div", { role: "meter", "aria-label": t.contextFill, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(fill), className: "mt-1 h-2 rounded-full bg-gray-800 overflow-hidden", children: _jsx("div", { className: `h-full rounded-full ${fill > 80 ? 'bg-red-500' : fill > 60 ? 'bg-yellow-500' : 'bg-sky-500'} transition-[width] duration-300 motion-reduce:transition-none`, style: { width: `${fill}%` } }) }), cache && (_jsx("div", { className: "mt-1 text-[11px] text-gray-500", children: cold ? (_jsx("span", { title: t.cacheColdTitle, children: t.cacheCold })) : (_jsx(CacheBadge, { cache: cache, context: false })) }))] })) : (empty), limits ? (_jsxs(_Fragment, { children: [limits.fiveHour ? (_jsx(LimitBar, { label: t.limitFiveHours, window: limits.fiveHour, unknownText: "\u2013" })) : (empty), _jsx(LimitBar, { label: t.limitWeek, window: limits.weekly, unknownText: "\u2013", ticks: WEEK_TICKS, marker: weekPace(), markerLabel: t.today })] })) : null] }));
};
