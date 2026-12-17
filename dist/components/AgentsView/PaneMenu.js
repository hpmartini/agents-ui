import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { Check, MoreHorizontal } from 'lucide-react';
import { useLabels } from '../../labels';
const ENTRIES = '[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)';
const itemFocus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400';
/**
 * The ⋯ menu of an agent pane header: actions that are rarely needed, or that a narrow pane has
 * no room for as buttons. Closes on Escape, on a click elsewhere and when focus leaves it.
 * Arrow keys move between the entries.
 */
export const PaneMenu = ({ items, buttonClassName, onButtonMouseDown, iconSize = 14, label, align = 'right' }) => {
    const t = useLabels().terminal;
    const name = label ?? t.paneActions;
    const [open, setOpen] = useState(false);
    const rootRef = useRef(null);
    const buttonRef = useRef(null);
    // keyboard and pointer open alike: the first entry takes focus, so Arrow and Escape work at once
    useEffect(() => {
        if (!open)
            return;
        const root = rootRef.current;
        // every entry disabled: the menu itself takes focus, so Escape still reaches it
        (root?.querySelector(ENTRIES) ?? root?.querySelector('[role="menu"]'))?.focus();
    }, [open]);
    useEffect(() => {
        if (!open)
            return;
        const away = (e) => {
            if (!rootRef.current?.contains(e.target))
                setOpen(false);
        };
        document.addEventListener('mousedown', away, true);
        return () => document.removeEventListener('mousedown', away, true);
    }, [open]);
    const close = (refocus) => {
        setOpen(false);
        if (refocus)
            buttonRef.current?.focus();
    };
    const move = (e, step) => {
        const entries = [...(rootRef.current?.querySelectorAll(ENTRIES) ?? [])];
        if (entries.length === 0)
            return;
        e.preventDefault();
        const at = entries.indexOf(document.activeElement);
        entries[(at + step + entries.length) % entries.length].focus();
    };
    return (_jsxs("div", { ref: rootRef, className: "relative shrink-0", children: [_jsx("button", { ref: buttonRef, type: "button", onClick: () => setOpen((o) => !o), onMouseDown: onButtonMouseDown, onBlur: (e) => {
                    if (!rootRef.current?.contains(e.relatedTarget))
                        setOpen(false);
                }, onKeyDown: (e) => {
                    if (e.key === 'Escape' && open) {
                        e.stopPropagation();
                        setOpen(false);
                    }
                }, "aria-haspopup": "menu", "aria-expanded": open, className: buttonClassName, title: name, "aria-label": name, children: _jsx(MoreHorizontal, { size: iconSize }) }), open && (_jsx("div", { role: "menu", "aria-label": name, tabIndex: -1, 
                // above the threads drawer (z-30) and a host view (z-40) of the UI view
                className: `absolute ${align === 'left' ? 'left-0 w-max' : 'right-0'} top-full mt-1 z-50 min-w-40 outline-none py-1 rounded-md border border-gray-700 bg-gray-900 shadow-lg`, onKeyDown: (e) => {
                    if (e.key === 'Escape') {
                        e.stopPropagation();
                        close(true);
                    }
                    else if (e.key === 'ArrowDown')
                        move(e, 1);
                    else if (e.key === 'ArrowUp')
                        move(e, -1);
                }, onBlur: (e) => {
                    if (!rootRef.current?.contains(e.relatedTarget))
                        setOpen(false);
                }, children: items.map((item, index) => (_jsxs("button", { type: "button", role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox', "aria-checked": item.checked, disabled: item.disabled, title: item.title, onClick: () => {
                        // focus goes back to ⋯ first: a dialog that item opens returns it there on close
                        close(true);
                        item.run();
                    }, className: `w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-gray-200 tabular-nums hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent ${itemFocus}`, children: [item.icon, " ", item.label, item.checked && _jsx(Check, { size: 12, className: "ml-auto text-blue-300", "aria-hidden": true })] }, index))) }))] }));
};
