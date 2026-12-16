import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTransport } from '../../host';
import { useLabels } from '../../labels';
import { useDialogA11y } from '../CommandPalette/useDialogA11y';
import { PeekPanel } from './PeekPanel';
export const GENERAL_DIRECTOR_EVENT = 'orkumo:general-director';
function findDirector(sessions, target) {
    const exact = sessions.find((row) => row.id === target || row.sessionId === target || row.paneId === target);
    if (exact)
        return exact;
    if (/^[\da-f]{8,}$/i.test(target)) {
        const matching = sessions.filter((row) => row.sessionId?.startsWith(target) || row.id.startsWith(target));
        if (matching.length)
            return matching.length === 1 ? matching[0] : undefined;
    }
    // By name: a running session first (it can take a reply at once), else the newest one
    let best;
    for (const row of sessions) {
        if (row.name !== target)
            continue;
        const runs = row.pid != null;
        const bestRuns = best?.pid != null;
        if (!best || (runs && !bestRuns) || (runs === bestRuns && row.startedAt > best.startedAt)) {
            best = row;
        }
    }
    return best;
}
export function GeneralDirectorDialog({ sessions, target, onClose, onReply, }) {
    const t = useLabels().shell;
    const messaging = useTransport().messaging;
    const session = findDirector(sessions, target);
    const ref = useRef(null);
    const trapTab = useDialogA11y(true, ref, () => ref.current?.querySelector('input:not(:disabled),button'));
    return createPortal(_jsx("div", { className: "agents-ui fixed inset-0 z-[80] flex items-start justify-end p-2 pt-12", onMouseDown: onClose, children: _jsxs("section", { ref: ref, role: "dialog", "aria-modal": "true", "aria-label": t.generalDirector, tabIndex: -1, onMouseDown: (event) => event.stopPropagation(), onKeyDown: (event) => {
                if (event.key === 'Escape' && !event.defaultPrevented) {
                    event.stopPropagation();
                    onClose();
                }
                else
                    trapTab(event);
            }, className: "flex h-[min(70vh,680px)] w-full max-w-[650px] flex-col overflow-hidden rounded-lg border border-gray-600 bg-gray-900 shadow-2xl", children: [_jsxs("h2", { className: "shrink-0 border-b border-gray-700 px-3 py-2 text-sm font-semibold text-gray-100", children: [t.generalDirector, session && (_jsx("span", { className: "ml-2 font-mono text-xs font-normal text-gray-400", children: session.id.slice(0, 12) }))] }), _jsx("div", { className: "flex-1 min-h-0", children: session ? (_jsx(PeekPanel, { session: session, onClose: onClose, paneReply: !!session.paneId && !!messaging, onReply: async (text) => {
                            if (session.paneId && messaging)
                                await messaging.sendToPane(session.paneId, text);
                            else
                                await onReply(session, text);
                        } }, session.id)) : (_jsxs("div", { className: "flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-gray-300", children: [_jsx("p", { children: t.noGeneralDirector(target) }), _jsx("button", { type: "button", className: "rounded bg-gray-700 px-3 py-1.5 hover:bg-gray-600", onClick: onClose, children: t.close })] })) })] }) }), document.body);
}
