import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tabSessionLabel } from '../../utils/sessionCopies';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { prunePaneMemory } from './Chat/paneMemory';
import { readSplitSizes, writeSplitSizes } from '../../utils/splitSizes';
import { X, Columns2, Rows2, LayoutGrid, Bot, Maximize2, SquareTerminal, ChevronDown, Eye, EyeOff, Globe, LayoutPanelLeft, Plus, SquareDashed, } from 'lucide-react';
import { SplitPicker } from './SplitPicker';
import { usePopover } from './PullRequestsPanel';
import { registerPaneBrowser } from '../../utils/links';
import { stateGlyph, transcriptId, sessionHarness, UI_VIEW_HARNESSES, } from '../../utils/agentSessions';
import { useHost, useTransport } from '../../host';
import { useLabels } from '../../labels';
import { AGENT_TAB_MIME, browserUrl, dropZone, prunedRoot, shellCwd, insertPosition, stepIndices, hiddenTabIds, isEmptyPane, isLocalPane, paneViewKey, stripScroll, tabTitle, } from '../../utils/agentWorkspace';
import { BtwCapture } from './BtwCapture';
import { PartBoundary } from './PartBoundary';
import { AgentTerminal } from './AgentTerminal';
import { ChatPane } from './Chat/ChatPane';
import { inModalDialog } from '../../utils/modalDialog';
const LAYOUTS = [
    { id: 'columns', icon: _jsx(Columns2, { size: 14 }) },
    { id: 'rows', icon: _jsx(Rows2, { size: 14 }) },
    { id: 'grid', icon: _jsx(LayoutGrid, { size: 14 }) },
];
const ZONE_HIGHLIGHT = {
    left: 'inset-y-0 left-0 w-1/2',
    right: 'inset-y-0 right-0 w-1/2',
    top: 'inset-x-0 top-0 h-1/2',
    bottom: 'inset-x-0 bottom-0 h-1/2',
};
/**
 * A split of panes whose sizes outlive remounts and reloads (utils/splitSizes). Only a laid-out
 * group saves: a hidden one (another route) would report the sizes of a zero-width box.
 */
const SplitGroup = ({ id, panelIds, stacked, style, children }) => {
    const ref = useRef(null);
    const panels = panelIds.join('|');
    // stored per group and panel set: a third pane split in and closed again leaves the sizes of
    // the two-pane split as they were. Read once per key: a stored layout only seeds the mount
    const key = `${id}:${panels}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for id and panelIds
    const defaultLayout = useMemo(() => readSplitSizes(key, panelIds), [key]);
    const save = useCallback((layout) => {
        const el = ref.current;
        if (el && el.offsetWidth > 0 && el.offsetHeight > 0)
            writeSplitSizes(key, layout);
    }, [key]);
    return (_jsx(Group, { id: id, elementRef: ref, orientation: stacked ? 'vertical' : 'horizontal', className: "h-full w-full", style: style, defaultLayout: defaultLayout, 
        // onLayoutChange, not onLayoutChanged: hosts resolve the peer from ^4.3.3, which lacks it
        onLayoutChange: save, children: children }));
};
/** Panes narrower than this are unreadable terminals: stack them instead */
/** Narrowest pane that shows its header, chat and composer uncut: panes side by side stack below it, the split divider stops at it */
const MIN_PANE_PX = 420;
/** Stacked: header, a few log lines, composer, model chip and usage */
const MIN_PANE_HEIGHT_PX = 360;
/** Stand-in session for a browser pane, so tab strip, titles and drag treat it like any pane */
function browserSession(id) {
    const url = browserUrl(id);
    if (url === null)
        return null;
    let host = url;
    try {
        host = new URL(url).host;
    }
    catch {
        // keep the raw url as the name (an empty browser tab gets its title from the workspace)
    }
    return {
        id,
        sessionId: null,
        kind: 'background',
        cwd: url,
        startedAt: 0,
        name: host,
        state: null,
        pinned: false,
        order: null,
        links: [],
        displayState: 'idle',
    };
}
/** Stand-in session for an empty split or a view pane, named like the strip shows it */
function localSession(id, name, cwd = '') {
    return {
        id,
        sessionId: null,
        kind: 'background',
        cwd,
        startedAt: 0,
        name,
        state: null,
        pinned: false,
        order: null,
        links: [],
        displayState: 'idle',
    };
}
/** Stand-in session for a shell pane (#207): a plain shell in `cwd`, named after the folder */
function shellSession(id) {
    const cwd = shellCwd(id);
    if (cwd === null)
        return null;
    return {
        id,
        sessionId: null,
        kind: 'interactive',
        cwd,
        startedAt: 0,
        name: cwd.split('/').filter(Boolean).pop() ?? cwd,
        state: null,
        pinned: false,
        order: null,
        links: [],
        displayState: 'idle',
    };
}
/** Built-in browser next to the agent terminals: the host's (`renderBrowser`; Orkumo: the Coding view's preview) */
export const BrowserPane = ({ url, paneId, autoFocusAddress, onUrlChange, active, onFocus, onClose, onMaximize, headerProps, }) => {
    const { renderBrowser } = useHost();
    const t = useLabels().terminal;
    if (!renderBrowser)
        return null;
    return (_jsx("div", { className: `h-full flex flex-col min-h-0 rounded border ${active ? 'border-blue-500/60' : 'border-gray-800'} bg-gray-900`, onMouseDownCapture: onFocus, children: _jsx("div", { className: "flex-1 min-h-0", children: renderBrowser({
                url,
                paneId,
                onUrlChange,
                autoFocusAddress,
                onActivate: onFocus,
                onClose,
                closeLabel: t.closeBrowser,
                dragHandleProps: headerProps,
                actions: onMaximize && (_jsx("button", { onClick: onMaximize, className: "p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 shrink-0", title: t.ownTab, "aria-label": t.moveBrowserToOwnTab, children: _jsx(Maximize2, { size: 14 }) })),
            }) }) }));
};
/** A host view (board, issues, code, a module mode …) as a pane: a header like its siblings, the view below */
const ViewPane = ({ name, icon, active, onFocus, onClose, onMaximize, headerProps, children }) => {
    const t = useLabels().terminal;
    const button = 'p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';
    return (_jsxs("div", { "data-view-pane": true, className: `h-full flex flex-col min-h-0 rounded border ${active ? 'border-blue-500/60' : 'border-gray-800'} bg-gray-900`, onMouseDownCapture: onFocus, children: [_jsxs("div", { ...headerProps, className: `flex items-center gap-2 h-9 pl-2.5 pr-1 bg-gray-850 border-b border-gray-700 shrink-0 text-xs ${headerProps?.className ?? ''}`, title: headerProps ? t.dragPaneTitle : undefined, children: [_jsx("span", { className: "shrink-0 text-gray-400", "aria-hidden": true, children: icon ?? _jsx(LayoutPanelLeft, { size: 13 }) }), _jsx("span", { className: "min-w-0 flex-1 truncate font-medium text-gray-200", children: name }), onMaximize && (_jsx("button", { type: "button", onClick: onMaximize, className: button, title: t.ownTab, "aria-label": t.moveViewToOwnTab, children: _jsx(Maximize2, { size: 14 }) })), _jsx("button", { type: "button", onClick: onClose, className: button, title: t.close, "aria-label": t.closeView(name), children: _jsx(X, { size: 14 }) })] }), _jsx("div", { className: "relative flex-1 min-h-0 overflow-hidden flex flex-col", children: children })] }));
};
const isAgentDrag = (e) => e.dataTransfer.types.includes(AGENT_TAB_MIME);
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-inset';
/** Covers a pane while something is dragged; the pointer's nearest edge picks the split side */
const SplitOverlay = ({ onDropZone }) => {
    const [zone, setZone] = useState(null);
    const zoneAt = (e) => dropZone(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY);
    return (_jsx("div", { className: "absolute inset-0 z-20", onDragOver: (e) => {
            if (!isAgentDrag(e))
                return;
            e.preventDefault();
            setZone(zoneAt(e));
        }, onDragLeave: () => setZone(null), onDrop: (e) => {
            if (!isAgentDrag(e))
                return;
            e.preventDefault();
            setZone(null);
            onDropZone(zoneAt(e));
        }, children: zone && (_jsx("div", { className: `absolute ${ZONE_HIGHLIGHT[zone]} bg-blue-500/25 border border-blue-400/60 pointer-events-none` })) }));
};
/**
 * Attached agent sessions. Tabs and panes are decoupled: a tab holds one or more
 * panes (a split), and splitting moves a session into another tab instead of
 * creating a tab. Drag a tab or pane header onto a pane edge to split; drag a pane
 * header onto the empty tab strip to give it its own tab again.
 */
export const AgentWorkspace = ({ sessions, workspace, onActivateTab, onFocusPane, onClosePane, onCloseTab, onMoveTab, onSplit, onDetach, onSetLayout, onPeek, onOpenLink: onOpenLinkProp, focusZone, renderPaneMeta, renderPaneActions, renderPaneView, closePaneView, reveal, contexts, handoffResetTokens, chatSubmitKey = 'mod+enter', chatShowSteps = false, threadTabs = false, planInChat = false, backgroundInChat = false, onToggleChatSteps, views = {}, onSetView, renderCustomPane, emptyState, stripOutlet, paneNoun, rowActions, onPickSplit, pickerSessions = [], canSpawn = false, onNewBrowserTab, locations = {}, onBrowserLocation, }) => {
    const [drag, setDrag] = useState(null);
    const [dropTarget, setDropTarget] = useState(null);
    const [endHot, setEndHot] = useState(false);
    const [announcement, setAnnouncement] = useState('');
    const stripRef = useRef(null);
    const refocusId = useRef(null);
    const bodyRef = useRef(null);
    const [bodyWidth, setBodyWidth] = useState(Infinity);
    const transport = useTransport();
    // Without a built-in browser there are no browser panes: links go to the system browser
    const { renderBrowser, views: hostViews = [], renderView } = useHost();
    const labels = useLabels();
    const t = labels.terminal;
    const onOpenLink = renderBrowser ? onOpenLinkProp : undefined;
    // Tabs whose sessions have not loaded yet stay in the stored workspace but are not shown
    const byId = new Map(sessions.map((s) => [s.id, s]));
    // (a browser pane alone is a tab of its own, #212; next to an agent it waits for the agent)
    const tabs = workspace.tabs
        .map((tab) => {
        const resolved = tab.panes
            .map((id) => {
            const own = byId.get(id);
            if (own)
                return own;
            if (isEmptyPane(id))
                return localSession(id, t.emptySplit);
            const viewKey = paneViewKey(id);
            if (viewKey !== null) {
                const view = hostViews.find((v) => v.key === viewKey);
                return renderView && view ? localSession(id, view.label) : null;
            }
            const browser = renderBrowser ? browserSession(id) : null;
            if (browser) {
                const at = locations[id] ?? browserUrl(id) ?? '';
                let name = t.newBrowserTabTitle;
                try {
                    if (at)
                        name = new URL(at).host || at;
                }
                catch {
                    name = at;
                }
                return { ...browser, name, cwd: at };
            }
            return shellSession(id);
        })
            .filter((s) => !!s);
        const shown = resolved.length === tab.panes.length || resolved.some((s) => browserUrl(s.id) === null);
        const root = shown ? prunedRoot(tab.root, (id) => resolved.some((s) => s.id === id)) : null;
        return root && { tab, sessions: resolved, root };
    })
        .filter((t) => !!t);
    const order = tabs.map((t) => t.tab.id);
    const activeTabId = order.includes(workspace.activeTabId ?? '')
        ? workspace.activeTabId
        : (order[0] ?? null);
    // Cmd+1 … Cmd+9: agent tab n in title bar order; capture phase so a focused terminal doesn't eat it
    useEffect(() => {
        const onKey = (e) => {
            if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)
                return;
            if (inModalDialog(e.target))
                return;
            const n = /^Digit([1-9])$/.exec(e.code)?.[1];
            const id = n && order[Number(n) - 1];
            if (!id)
                return;
            e.preventDefault();
            e.stopPropagation();
            onActivateTab(id);
        };
        window.addEventListener('keydown', onKey, { capture: true });
        return () => window.removeEventListener('keydown', onKey, { capture: true });
    });
    const noTabs = tabs.length === 0;
    useEffect(() => {
        const el = bodyRef.current;
        if (!el)
            return;
        // A hidden workspace (another route, `display: none`) measures 0: it keeps its last width,
        // else every split would stack and its panes remount with their drafts, scroll and sizes
        const observer = new ResizeObserver(() => el.clientWidth > 0 && setBodyWidth(el.clientWidth));
        observer.observe(el);
        return () => observer.disconnect();
    }, [noTabs]);
    const findTab = (id) => stripRef.current?.querySelector(`[data-tab-id="${window.CSS.escape(id)}"]`);
    // Links in a UI view (plain anchors) open a split next to their pane, like terminal links
    const paneIds = useRef([]);
    paneIds.current = workspace.tabs.flatMap((t) => t.panes);
    // panes whose UI view was shown (it stays mounted under the terminal view); a closed pane's goes
    const chatShown = useRef(new Set());
    for (const id of chatShown.current)
        if (!paneIds.current.includes(id))
            chatShown.current.delete(id);
    const openPanes = paneIds.current.join('|');
    useEffect(() => prunePaneMemory(openPanes.split('|')), [openPanes]);
    useEffect(() => {
        if (!onOpenLink)
            return;
        return registerPaneBrowser((paneId, url) => {
            if (!paneIds.current.includes(paneId))
                return false;
            onOpenLink(paneId, url);
            return true;
        });
    }, [onOpenLink]);
    // Overflowing strip (Priority+): tabs that don't fit whole are hidden and listed on the right;
    // leading tabs give way only so far that the active tab is whole
    const [hiddenTabs, setHiddenTabs] = useState([]);
    const [tabListOpen, setTabListOpen] = useState(false);
    const measureStrip = useRef(() => { });
    measureStrip.current = () => {
        const strip = stripRef.current;
        if (!strip)
            return;
        const tabEls = [...strip.querySelectorAll('[data-tab-id]')].flatMap((el) => el.parentElement ? [{ id: el.dataset.tabId ?? '', box: el.parentElement }] : []);
        for (const { box } of tabEls)
            box.style.display = box.style.visibility = '';
        const boxes = tabEls.map(({ id, box }) => ({
            left: box.offsetLeft,
            right: box.offsetLeft + box.offsetWidth,
            active: id === activeTabId,
        }));
        // tabs before the start leave the layout; scrolling instead stops short at the strip's end
        const start = stripScroll(boxes, strip.clientWidth);
        tabEls.forEach(({ box }, i) => {
            if (start > 0 && boxes[i].right <= start + 0.5)
                box.style.display = 'none';
        });
        const next = hiddenTabIds(strip.getBoundingClientRect(), tabEls.map(({ id, box }) => {
            const r = box.getBoundingClientRect();
            return { id, left: r.left, right: r.right };
        }));
        // set here, not in render: a tab must be visible again before it takes focus
        for (const { id, box } of tabEls)
            box.style.visibility = next.includes(id) ? 'hidden' : '';
        setHiddenTabs((prev) => (prev.join('|') === next.join('|') ? prev : next));
    };
    useEffect(() => {
        const strip = stripRef.current;
        if (!strip)
            return;
        const observer = new ResizeObserver(() => measureStrip.current());
        observer.observe(strip);
        return () => observer.disconnect();
    }, [noTabs, stripOutlet]);
    // a keyboard move re-parents the tab's DOM node, which drops focus
    useLayoutEffect(() => {
        measureStrip.current();
        if (refocusId.current)
            findTab(refocusId.current)?.focus();
        refocusId.current = null;
    }, [activeTabId, order.join('|'), noTabs, stripOutlet]);
    const finishDrag = () => {
        setDrag(null);
        setDropTarget(null);
        setEndHot(false);
    };
    // dragend never fires when the dragged node unmounts mid-drag (session pruned); a stuck
    // drag leaves the full-size SplitOverlay over every pane.
    useEffect(() => {
        if (!drag)
            return;
        const stop = () => finishDrag();
        const onKey = (e) => e.key === 'Escape' && stop();
        window.addEventListener('dragend', stop);
        window.addEventListener('drop', stop);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('dragend', stop);
            window.removeEventListener('drop', stop);
            window.removeEventListener('keydown', onKey);
        };
    }, [drag]);
    useEffect(() => {
        if (drag && !byId.has(drag.sessionId) && !isLocalPane(drag.sessionId))
            finishDrag();
    }, [drag, sessions]);
    const dragProps = (state) => ({
        draggable: true,
        onDragStart: (e) => {
            e.dataTransfer.setData(AGENT_TAB_MIME, state.id);
            e.dataTransfer.effectAllowed = 'move';
            setDrag(state);
        },
        onDragEnd: finishDrag,
    });
    /** Button variant: merge a single-pane tab into its neighbour tab as a split */
    const splitOut = (tabId, zone) => {
        const index = order.indexOf(tabId);
        const source = tabs[index];
        const anchor = tabs[index + 1] ?? tabs[index - 1];
        if (source && anchor)
            onSplit(source.tab.activeSessionId, anchor.tab.activeSessionId, zone);
    };
    // "+" after the tabs: a new, empty browser tab (also the configurable shortcut of the host)
    const newBrowserTab = onNewBrowserTab && renderBrowser && (_jsx("button", { type: "button", onClick: onNewBrowserTab, "data-new-browser-tab": true, className: `flex items-center justify-center h-full px-2 shrink-0 text-gray-400 hover:text-white hover:bg-gray-800 ${focusRing}`, title: t.newBrowserTab, "aria-label": t.newBrowserTab, children: _jsx(Plus, { size: 14, "aria-hidden": true }) }));
    if (tabs.length === 0) {
        const strip = newBrowserTab && stripOutlet
            ? createPortal(_jsx("div", { "data-agent-tab-strip": true, className: "flex items-center min-w-0 h-full", children: newBrowserTab }), stripOutlet)
            : null;
        if (emptyState)
            return (_jsxs(_Fragment, { children: [strip, emptyState] }));
        return (_jsxs("div", { className: "h-full flex flex-col items-center justify-center text-gray-500 gap-3 p-8 text-center", children: [strip, _jsx(Bot, { size: 40, className: "text-gray-700" }), _jsx("div", { className: "text-sm", children: t.noAgentAttached(_jsx("kbd", { className: "kbd", children: "Enter" }), _jsx("kbd", { className: "kbd", children: "\u2192" })) }), _jsx("div", { className: "text-xs text-gray-500", children: t.dragTabsHint })] }));
    }
    const renderPane = ({ tab, sessions: panes }, session, visible) => {
        const multi = panes.length > 1;
        const url = browserUrl(session.id);
        // A harness pane started here (#195): the server row that claimed it knows its state and session
        const row = sessions.find((s) => s.paneId === session.id);
        const contextTokens = contexts?.[(row ?? session).id]?.contextTokens;
        // #220: the transcript lives on the pane's instance; the transport routes the view there by
        // pane id, so a picker on another instance changes nothing here
        const viewSessionId = transcriptId(session) ?? (row ? transcriptId(row) : null);
        const viewable = !!transport.chat &&
            url === null &&
            shellCwd(session.id) === null &&
            UI_VIEW_HARNESSES[sessionHarness(session)] &&
            !session.ptyArgs?.includes('--cloud');
        const chatView = viewable && views[session.id] === 'chat';
        // once shown, the UI view stays mounted under the terminal view (hidden): its draft, open
        // thread and scroll position are there again when the pane switches back
        if (chatView)
            chatShown.current.add(session.id);
        const chatMounted = viewable && chatShown.current.has(session.id);
        const active = session.id === tab.activeSessionId;
        const focused = visible && focusZone === 'terminal' && active;
        const dragHeader = multi
            ? {
                ...dragProps({ kind: 'pane', id: session.id, sessionId: session.id }),
                className: drag?.id === session.id ? 'opacity-50' : '',
            }
            : undefined;
        const hostActions = url === null && renderPaneActions
            ? (compact) => renderPaneActions(session, compact)
            : undefined;
        const paneView = url === null ? (renderPaneView?.(session) ?? null) : null;
        const viewKey = paneViewKey(session.id);
        // The tab's project: its first agent pane, else its first shell
        const projectCwd = panes.find((p) => !isLocalPane(p.id) && p.cwd)?.cwd ??
            panes.map((p) => shellCwd(p.id)).find((c) => c !== null) ??
            null;
        const builtin = isEmptyPane(session.id) ? (_jsx(SplitPicker, { projectCwd: projectCwd, sessions: pickerSessions, views: renderView ? hostViews : [], canSpawn: canSpawn, canBrowse: !!renderBrowser, focused: visible && active, onPick: (choice) => onPickSplit?.(session.id, choice), onClose: () => onClosePane(session.id), onFocus: () => onFocusPane(session.id) })) : viewKey !== null && renderView ? (_jsx(ViewPane, { name: session.name, icon: hostViews.find((v) => v.key === viewKey)?.icon, active: active, onFocus: () => onFocusPane(session.id), onClose: () => onClosePane(session.id), onMaximize: multi ? () => onDetach(session.id) : undefined, headerProps: dragHeader, children: renderView({ view: viewKey, paneId: session.id, visible }) })) : null;
        const custom = builtin ??
            renderCustomPane?.(session, {
                active,
                visible,
                onFocus: () => onFocusPane(session.id),
                onClose: () => onClosePane(session.id),
                onMaximize: multi ? () => onDetach(session.id) : undefined,
                headerProps: dragHeader,
            });
        return (_jsxs("div", { className: "relative h-full min-h-0", "data-pane-id": session.id, children: [!custom && url === null && viewSessionId && sessionHarness(session) === 'claude' && (_jsx(BtwCapture, { paneId: session.id, sessionId: viewSessionId })), custom ? (custom) : url !== null ? (_jsx(BrowserPane, { url: locations[session.id] ?? url, paneId: session.id, autoFocusAddress: !url && !locations[session.id] && visible && active, onUrlChange: onBrowserLocation && ((next) => onBrowserLocation(session.id, next)), active: active, onFocus: () => onFocusPane(session.id), onClose: () => onClosePane(session.id), onMaximize: multi ? () => onDetach(session.id) : undefined, headerProps: dragHeader })) : (
                // The terminal stays mounted under the UI view: its PTY is the agent
                _jsx("div", { className: `h-full ${chatView ? 'invisible' : ''}`, "aria-hidden": chatView, children: _jsx(PartBoundary, { name: labels.shell.partTerminal(session.name), children: _jsx(AgentTerminal, { session: session, visible: visible && !chatView, active: active && !chatView, focused: focused && !chatView, onFocus: () => onFocusPane(session.id), onClose: () => onClosePane(session.id), onPeek: onPeek && (() => onPeek(session.id)), onMaximize: multi ? () => onDetach(session.id) : undefined, solo: !multi, meta: renderPaneMeta?.(session), hostActions: hostActions, contextTokens: contextTokens, handoffResetTokens: handoffResetTokens, paneView: chatView ? null : paneView, onOpenLink: onOpenLink && ((link) => onOpenLink(session.id, link)), onShowChat: viewable && onSetView ? () => onSetView(session.id, 'chat') : undefined, headerProps: dragHeader && {
                                ...dragHeader,
                                title: t.dragPaneTitle,
                            } }) }) })), chatMounted && !custom && (_jsx("div", { className: `absolute inset-0 ${chatView ? '' : 'hidden'}`, "aria-hidden": !chatView, children: _jsx(PartBoundary, { name: labels.shell.partUiView(session.name), action: onSetView && {
                            label: labels.terminal.terminalView,
                            onClick: () => onSetView(session.id, 'terminal'),
                        }, children: _jsx(ChatPane, { pane: session, agent: row ?? session, sessionId: viewSessionId, active: active && chatView, visible: visible && chatView, focused: focused && chatView, submitKey: chatSubmitKey, showSteps: chatShowSteps, threadTabs: threadTabs, planInChat: planInChat, backgroundInChat: backgroundInChat, onToggleSteps: () => onToggleChatSteps?.(), onFocus: () => onFocusPane(session.id), onClose: () => onClosePane(session.id), onMaximize: multi ? () => onDetach(session.id) : undefined, contextTokens: contextTokens, handoffResetTokens: handoffResetTokens, onShowTerminal: () => onSetView?.(session.id, 'terminal'), hostActions: hostActions, paneView: paneView, onClosePaneView: closePaneView && (() => closePaneView(session)), rowActions: rowActions?.(row ?? session), revealSeq: reveal?.paneId === session.id ? reveal.seq : 0, renderStatus: renderPaneView &&
                                ((statusTask, onClose) => renderPaneView(session, { statusTask, onClose })), headerProps: dragHeader }) }) })), drag && drag.sessionId !== session.id && visible && (_jsx(SplitOverlay, { onDropZone: (zone) => (onSplit(drag.sessionId, session.id, zone), finishDrag()) }))] }));
    };
    /** One level of the split tree; `width` is the share of the body this node gets (estimate) */
    const renderNode = (resolved, node, visible, width) => {
        if ('pane' in node) {
            const session = resolved.sessions.find((s) => s.id === node.pane);
            return session ? renderPane(resolved, session, visible) : null;
        }
        // The stored tree stays; only the rendering stacks panes that would be too narrow
        const stacked = node.dir === 'column' || width / node.children.length < MIN_PANE_PX;
        const panelId = (child) => `agent-pane-${resolved.tab.id}-${child.id}`;
        // One element type whether stacked or not: a different wrapper would remount every pane
        return (_jsx("div", { className: `h-full w-full ${stacked ? 'overflow-y-auto' : ''}`, children: _jsx(SplitGroup, { id: `agent-split-${resolved.tab.id}-${node.id}-${stacked ? 'v' : 'h'}`, panelIds: node.children.map(panelId), stacked: stacked, 
                // stacked panes keep their minimum height; a window too short for all scrolls
                style: stacked ? { minHeight: node.children.length * (MIN_PANE_HEIGHT_PX + 4) } : undefined, children: node.children.map((child, index) => (_jsxs(React.Fragment, { children: [index > 0 && (_jsx(Separator, { className: `${stacked ? 'h-1 cursor-row-resize' : 'w-1 cursor-col-resize'} bg-gray-800 hover:bg-blue-500/50 transition-colors` })), _jsx(Panel, { id: panelId(child), minSize: stacked ? MIN_PANE_HEIGHT_PX : MIN_PANE_PX, className: "min-h-0 min-w-0", children: renderNode(resolved, child, visible, stacked ? width : width / node.children.length) })] }, child.id))) }) }));
    };
    const renderPanes = (resolved, visible) => 'pane' in resolved.root ? (renderNode(resolved, resolved.root, visible, bodyWidth)) : (_jsx("div", { className: "h-full p-1", children: renderNode(resolved, resolved.root, visible, bodyWidth) }));
    const dropOnTab = (targetId, position) => {
        if (drag?.kind === 'tab')
            onMoveTab(drag.id, targetId, position);
        finishDrag();
    };
    // In the host's title bar the strip is as wide as its tabs, so the bar keeps room to drag the window
    const strip = (_jsxs("div", { "data-agent-tab-strip": true, className: `flex items-center min-w-0 ${stripOutlet ? 'h-full' : 'bg-gray-900 border-b border-gray-800 shrink-0 h-9'}`, children: [_jsxs("div", { ref: stripRef, role: "tablist", "aria-label": t.attachedAgents, className: `${stripOutlet ? 'min-w-0' : 'flex-1'} relative flex items-center overflow-hidden h-full`, children: [tabs.map(({ tab, sessions: panes }) => {
                        const isActive = tab.id === activeTabId;
                        const lead = panes.find((s) => s.id === tab.activeSessionId) ?? panes[0];
                        const needsInput = panes.some((s) => s.displayState === 'needs-input');
                        const glyph = stateGlyph(needsInput ? 'needs-input' : lead.displayState, labels.shell.displayStates);
                        const title = tabTitle(panes.map((s) => s.name), paneNoun);
                        const indicator = dropTarget?.id === tab.id ? dropTarget.position : null;
                        return (_jsxs("div", { ...dragProps({ kind: 'tab', id: tab.id, sessionId: tab.activeSessionId }), onDragOver: (e) => {
                                if (!isAgentDrag(e) || drag?.kind !== 'tab')
                                    return;
                                e.preventDefault();
                                setDropTarget({
                                    id: tab.id,
                                    position: insertPosition(e.currentTarget.getBoundingClientRect(), e.clientX),
                                });
                            }, onDragLeave: () => setDropTarget((t) => (t?.id === tab.id ? null : t)), onDrop: (e) => {
                                if (drag?.kind !== 'tab')
                                    return;
                                e.preventDefault();
                                dropOnTab(tab.id, indicator ?? 'before');
                            }, onMouseDown: (e) => {
                                if (e.button === 1) {
                                    e.preventDefault();
                                    onCloseTab(tab.id);
                                }
                            }, className: `group relative flex items-center pl-2.5 pr-1 h-full min-w-[120px] max-w-[220px] border-r border-gray-800 shrink-0 text-xs transition-colors ${isActive
                                ? 'bg-gray-800 text-white'
                                : 'text-gray-400 hover:bg-gray-850 hover:text-gray-200'} ${drag?.kind === 'tab' && drag.id === tab.id ? 'opacity-40' : ''}`, title: panes.map((s) => t.tabPaneTitle(s.name, s.cwd, s.sessionId)).join('\n'), children: [isActive && _jsx("div", { className: "absolute top-0 left-0 right-0 h-0.5 bg-blue-500" }), indicator && (_jsx("div", { className: `absolute inset-y-1 w-0.5 rounded bg-blue-400 pointer-events-none ${indicator === 'before' ? 'left-0' : 'right-0'}` })), _jsxs("button", { type: "button", role: "tab", id: `agent-tab-${tab.id}`, "data-tab-id": tab.id, "aria-selected": isActive, "aria-controls": `agent-tabpanel-${tab.id}`, "aria-keyshortcuts": "Alt+Shift+ArrowLeft Alt+Shift+ArrowRight", "aria-label": t.tabAria(title, glyph.label, panes.length, needsInput), tabIndex: isActive ? 0 : -1, onClick: () => onActivateTab(tab.id), onKeyDown: (e) => {
                                        if (e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                                            e.preventDefault();
                                            const delta = e.key === 'ArrowLeft' ? -1 : 1;
                                            const step = stepIndices(order, tab.id, delta);
                                            if (step) {
                                                refocusId.current = tab.id;
                                                onMoveTab(tab.id, order[step.to], delta < 0 ? 'before' : 'after');
                                                setAnnouncement(t.tabMoved(title, step.to + 1, order.length));
                                            }
                                            return;
                                        }
                                        const at = order.indexOf(tab.id);
                                        const next = e.key === 'ArrowLeft'
                                            ? at - 1
                                            : e.key === 'ArrowRight'
                                                ? at + 1
                                                : e.key === 'Home'
                                                    ? 0
                                                    : e.key === 'End'
                                                        ? order.length - 1
                                                        : -1;
                                        if (next >= 0 && next < order.length && !e.altKey) {
                                            e.preventDefault();
                                            refocusId.current = order[next];
                                            onActivateTab(order[next]);
                                        }
                                    }, className: `flex items-center gap-1.5 flex-1 min-w-0 h-full text-left ${focusRing}`, children: [shellCwd(lead.id) !== null ? (_jsx(SquareTerminal, { size: 12, className: "text-gray-400 shrink-0", "aria-hidden": "true" })) : browserUrl(lead.id) !== null ? (_jsx(Globe, { size: 12, className: "text-gray-400 shrink-0", "aria-hidden": "true" })) : isEmptyPane(lead.id) ? (_jsx(SquareDashed, { size: 12, className: "text-gray-400 shrink-0", "aria-hidden": "true" })) : paneViewKey(lead.id) !== null ? (_jsx(LayoutPanelLeft, { size: 12, className: "text-gray-400 shrink-0", "aria-hidden": "true" })) : (_jsx("span", { className: `${glyph.className} ${glyph.animate ? 'animate-spin motion-reduce:animate-none' : ''}`, "aria-hidden": "true", children: _jsx(glyph.Icon, { size: 11, "aria-hidden": "true" }) })), _jsx("span", { className: "min-w-0 flex-[1_1_auto] truncate", children: title }), !isLocalPane(lead.id) && tabSessionLabel(lead) && (_jsx("span", { className: "min-w-0 shrink-[4] truncate font-mono text-[10px] text-gray-500", "data-testid": "tab-session-id", children: tabSessionLabel(lead) })), panes.length > 1 && (_jsx("span", { className: "px-1 rounded bg-gray-700 text-[10px] leading-4 text-gray-300 shrink-0", "aria-hidden": "true", children: panes.length })), needsInput && (_jsx("span", { className: "w-2 h-2 rounded-full bg-yellow-400 shrink-0", "aria-hidden": "true" }))] }), _jsxs("span", { className: `flex items-center shrink-0 ${isActive ? '' : 'opacity-0'} group-hover:opacity-100 group-focus-within:opacity-100`, children: [isActive && panes.length === 1 && tabs.length > 1 && (_jsxs("span", { className: "hidden group-hover:flex group-focus-within:flex items-center", children: [_jsx("button", { onClick: (e) => {
                                                        e.stopPropagation();
                                                        splitOut(tab.id, 'right');
                                                    }, className: `p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 ${focusRing}`, title: t.splitRightTitle, "aria-label": t.splitRight(title), children: _jsx(Columns2, { size: 12 }) }), _jsx("button", { onClick: (e) => {
                                                        e.stopPropagation();
                                                        splitOut(tab.id, 'bottom');
                                                    }, className: `p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 ${focusRing}`, title: t.splitDownTitle, "aria-label": t.splitDown(title), children: _jsx(Rows2, { size: 12 }) })] })), _jsx("button", { onClick: (e) => {
                                                e.stopPropagation();
                                                onCloseTab(tab.id);
                                            }, className: `p-1.5 rounded hover:bg-gray-700 text-gray-400 hover:text-white ${focusRing}`, "aria-label": t.closeNamed(title), title: t.close, children: _jsx(X, { size: 12 }) })] })] }, tab.id));
                    }), _jsx("div", { className: `flex-1 min-w-8 h-full ${endHot ? 'bg-blue-500/20' : ''}`, onDragOver: (e) => {
                            if (!isAgentDrag(e) || !drag)
                                return;
                            e.preventDefault();
                            if (drag.kind === 'tab')
                                setDropTarget({ id: order[order.length - 1], position: 'after' });
                            else
                                setEndHot(true);
                        }, onDragLeave: () => {
                            setDropTarget(null);
                            setEndHot(false);
                        }, onDrop: (e) => {
                            if (!drag)
                                return;
                            e.preventDefault();
                            if (drag.kind === 'pane')
                                onDetach(drag.sessionId);
                            dropOnTab(order[order.length - 1], 'after');
                        } })] }), newBrowserTab, hiddenTabs.length > 0 && (_jsxs("div", { className: "relative shrink-0 h-full border-l border-gray-800", children: [_jsxs("button", { type: "button", "data-popover-trigger": true, "aria-expanded": tabListOpen, "aria-haspopup": "menu", onClick: () => setTabListOpen((o) => !o), className: `flex items-center gap-1 h-full px-2 text-xs text-gray-300 hover:bg-gray-800 hover:text-white ${focusRing}`, title: t.allTabs, "aria-label": t.allTabsHidden(hiddenTabs.length), children: [_jsxs("span", { className: "tabular-nums text-[11px] text-gray-400", children: ["+", hiddenTabs.length] }), _jsx(ChevronDown, { size: 13, "aria-hidden": true })] }), tabListOpen && (_jsx(TabList, { items: tabs.map(({ tab, sessions: panes }) => ({
                            id: tab.id,
                            title: tabTitle(panes.map((s) => s.name), paneNoun),
                            active: tab.id === activeTabId,
                            hidden: hiddenTabs.includes(tab.id),
                        })), onPick: (id) => {
                            setTabListOpen(false);
                            onActivateTab(id);
                        }, onClose: () => setTabListOpen(false) }))] })), (() => {
                const activeTab = tabs.find((t) => t.tab.id === activeTabId);
                if (!activeTab || activeTab.sessions.length < 2)
                    return null;
                return (_jsx("div", { className: "flex items-center gap-0.5 px-1 shrink-0", role: "group", "aria-label": t.paneLayout, children: LAYOUTS.map((item) => (_jsx("button", { onClick: () => onSetLayout(activeTab.tab.id, item.id), className: `p-1.5 rounded transition-colors ${focusRing} ${activeTab.tab.layout === item.id
                            ? 'bg-gray-700 text-white'
                            : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'}`, title: t.layout(item.id), "aria-label": t.layout(item.id), "aria-pressed": activeTab.tab.layout === item.id, children: item.icon }, item.id))) }));
            })(), _jsx("div", { className: "sr-only", "aria-live": "polite", children: announcement })] }));
    return (_jsxs("div", { className: "h-full flex flex-col min-h-0", children: [stripOutlet ? createPortal(strip, stripOutlet) : strip, _jsx("div", { ref: bodyRef, className: "relative flex-1 min-h-0", children: tabs.map((resolved) => {
                    const { tab } = resolved;
                    const visible = tab.id === activeTabId;
                    return (_jsx("div", { role: "tabpanel", id: `agent-tabpanel-${tab.id}`, "aria-labelledby": `agent-tab-${tab.id}`, className: `absolute inset-0 flex-col min-h-0 ${visible ? 'flex' : 'hidden'}`, children: _jsx("div", { className: "flex-1 min-h-0", children: renderPanes(resolved, visible) }) }, tab.id));
                }) })] }));
};
/** Every tab of the strip, marked visible or hidden (scrolled out); a pick activates it */
const TabList = ({ items, onPick, onClose }) => {
    const ref = usePopover(onClose, true);
    const t = useLabels().terminal;
    return (_jsx("div", { ref: ref, tabIndex: -1, role: "menu", "aria-label": t.allTabs, className: "absolute right-0 top-full z-50 mt-1 w-72 max-h-[60vh] overflow-y-auto rounded-lg border border-gray-600 bg-gray-900 py-1 shadow-2xl outline-none", children: items.map((item) => (_jsxs("button", { type: "button", role: "menuitem", onClick: () => onPick(item.id), className: `flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-gray-800 focus-visible:bg-gray-800 focus-visible:outline-none ${item.active ? 'text-white' : item.hidden ? 'text-gray-400' : 'text-gray-200'}`, children: [item.hidden ? (_jsx(EyeOff, { size: 12, "aria-hidden": true, className: "shrink-0 text-gray-500" })) : (_jsx(Eye, { size: 12, "aria-hidden": true, className: "shrink-0 text-emerald-400" })), _jsx("span", { className: "min-w-0 flex-1 truncate", title: item.title, children: item.title }), _jsx("span", { className: "shrink-0 text-[10px] text-gray-500", children: item.active ? t.tabActive : item.hidden ? t.tabHidden : t.tabVisible })] }, item.id))) }));
};
