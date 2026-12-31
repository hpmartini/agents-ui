import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { History } from 'lucide-react';
import { useLabels } from '../labels';
import { backupBeforeRestore, forgetPrompt, readPrompts } from '../utils/promptVersions';
export { DISPATCH_DRAFT_SCOPE, rememberPrompt, removesPromptText } from '../utils/promptVersions';
export function usePromptRecovery(scope, inputRef, restore, disabled, currentDrafts = () => []) {
    const t = useLabels().terminal;
    const [openScope, setOpenScope] = useState(null);
    const open = openScope === scope;
    const setOpen = (next) => setOpenScope(next ? scope : null);
    const panel = useRef(null);
    const id = useId();
    const fullSelection = useRef(false);
    useEffect(() => {
        const input = inputRef.current;
        const beforeInput = () => {
            fullSelection.current =
                !!input?.value && input.selectionStart === 0 && input.selectionEnd === input.value.length;
        };
        input?.addEventListener('beforeinput', beforeInput);
        return () => input?.removeEventListener('beforeinput', beforeInput);
    }, [inputRef]);
    const replacedSelection = () => {
        const selected = fullSelection.current;
        fullSelection.current = false;
        return selected;
    };
    useEffect(() => {
        readPrompts(scope);
    }, [scope]);
    const [revision, refresh] = useState(0);
    const [unavailable, setUnavailable] = useState(false);
    const [notice, setNotice] = useState('');
    const markEvicted = () => setNotice(t.promptHistoryEvicted);
    const entries = open ? readPrompts(scope) : [];
    const remove = (text) => {
        setUnavailable(!forgetPrompt(scope, text));
        refresh((value) => value + 1);
    };
    useLayoutEffect(() => {
        if (open)
            (panel.current?.querySelector('button') ?? panel.current)?.focus();
    }, [open, revision]);
    const handleKeyDown = (event) => {
        if (!event.nativeEvent.isComposing &&
            !event.altKey &&
            !event.shiftKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            event.key === 'F8') {
            event.preventDefault();
            if (!event.repeat)
                setOpen(true);
            return true;
        }
        return false;
    };
    const control = (_jsxs("div", { className: "relative", onBlur: (event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
                setOpen(false);
        }, onKeyDown: (event) => {
            if (event.key !== 'Escape' || !open)
                return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            inputRef.current?.focus();
        }, children: [_jsxs("button", { type: "button", disabled: disabled, "aria-expanded": open, "aria-controls": open ? id : undefined, "aria-keyshortcuts": "F8", onClick: () => setOpen(!open), className: "flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-300 hover:bg-gray-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50", title: `${t.restorePrompt} (F8)`, children: [_jsx(History, { size: 14, "aria-hidden": true }), t.restorePrompt] }), unavailable && (_jsx("p", { role: "status", className: "text-xs text-amber-300", children: t.draftStorageFailed })), notice && (_jsx("p", { role: "status", className: "text-xs text-amber-300", children: notice })), open && !disabled && (_jsx("div", { id: id, ref: panel, tabIndex: -1, role: "group", "aria-label": t.restorePrompt, className: "absolute bottom-full left-0 z-30 mb-1 max-h-60 w-72 max-w-[75vw] overflow-auto rounded-md border border-gray-600 bg-gray-900 p-1 text-sm text-gray-100 shadow-xl", children: entries.length ? (_jsxs(_Fragment, { children: [entries.map((text) => (_jsxs("div", { className: "flex items-center", children: [_jsx("button", { type: "button", onClick: () => {
                                        const saved = backupBeforeRestore(scope, currentDrafts().filter((draft) => draft !== text));
                                        if (saved === 'failed' || saved === 'contains-key') {
                                            setNotice(saved === 'failed' ? t.restoreBackupFailed : t.restoreContainsKey);
                                            return;
                                        }
                                        setNotice(saved === 'evicted' ? t.promptHistoryEvicted : '');
                                        restore(text);
                                        setOpen(false);
                                        inputRef.current?.focus();
                                    }, className: "block w-full truncate rounded px-2 py-1.5 text-left hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-blue-400", title: text, children: text }), _jsx("button", { type: "button", className: "shrink-0 rounded px-2 py-1 hover:bg-gray-700", "aria-label": t.deletePromptVersion, title: t.deletePromptVersion, onClick: () => remove(text), children: "\u00D7" })] }, text))), _jsx("button", { type: "button", className: "sticky bottom-0 w-full rounded border-t border-gray-600 bg-gray-900 px-2 py-1 text-left text-xs hover:bg-gray-700", onClick: () => remove(), children: t.clearPromptHistory })] })) : (_jsx("p", { className: "px-2 py-1.5", children: t.noPromptVersions })) }))] }));
    return { handleKeyDown, control, setUnavailable, replacedSelection, markEvicted };
}
