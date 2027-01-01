import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef, useState } from 'react';
import { useLabels } from '../../labels';
import { useDialogA11y } from '../CommandPalette/useDialogA11y';
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400';
/** New name of a session (no window.prompt: Electron does not have it, so nothing happened there) */
export const RenameDialog = ({ name, onRename, onCancel }) => {
    const t = useLabels().shell;
    const [text, setText] = useState(name);
    const dialogRef = useRef(null);
    const inputRef = useRef(null);
    const trapTab = useDialogA11y(true, dialogRef, () => inputRef.current);
    const next = text.trim();
    return (_jsx("div", { className: "fixed inset-0 z-[90] bg-gray-950/70 flex items-start justify-center px-4 pt-[15vh]", onMouseDown: onCancel, children: _jsxs("form", { ref: dialogRef, role: "dialog", "aria-modal": "true", "aria-labelledby": "agents-rename-title", onSubmit: (e) => {
                e.preventDefault();
                if (!next)
                    return;
                if (next === name)
                    onCancel();
                else
                    onRename(next);
            }, onKeyDown: (e) => {
                trapTab(e);
                // the view's own keys (Escape leaves it, letters act on the selected row) stay out
                e.stopPropagation();
                if (e.key === 'Escape') {
                    e.preventDefault();
                    onCancel();
                }
            }, onMouseDown: (e) => e.stopPropagation(), className: "w-full max-w-sm bg-gray-800 border border-gray-600 rounded-xl shadow-2xl p-4 text-sm", children: [_jsx("label", { id: "agents-rename-title", htmlFor: "agents-rename", className: "block font-semibold text-gray-50 mb-2", children: t.renamePrompt }), _jsx("input", { id: "agents-rename", ref: inputRef, value: text, onChange: (e) => setText(e.target.value), onFocus: (e) => e.currentTarget.select(), className: `w-full bg-gray-900 border border-gray-600 rounded px-2 py-1.5 text-gray-100 ${FOCUS}` }), _jsxs("div", { className: "flex justify-end gap-2 mt-4 text-xs", children: [_jsx("button", { type: "button", onClick: onCancel, className: `px-3 py-1.5 rounded-md text-gray-200 hover:bg-gray-700 ${FOCUS}`, children: t.cancel }), _jsx("button", { type: "submit", disabled: !next, className: `px-3 py-1.5 rounded-md font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 ${FOCUS}`, children: t.rename })] })] }) }));
};
