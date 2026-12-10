import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Globe, LayoutPanelLeft, Search, SquarePlus, X } from 'lucide-react';
import type { AgentSession } from '../../types';
import { stateGlyph } from '../../utils/agentSessions';
import { useLabels } from '../../labels';
import type { HostView } from '../../host';

/** What the empty split turns into */
export type SplitChoice =
  | { kind: 'agent'; cwd: string | null }
  | { kind: 'session'; id: string }
  | { kind: 'view'; key: string }
  | { kind: 'browser' };

interface Option {
  id: string;
  group: 'agent' | 'sessions' | 'views';
  label: string;
  detail?: string;
  /** Extra words the filter matches (keywords, project) */
  words?: string;
  icon: React.ReactNode;
  choice: SplitChoice;
}

/**
 * Fuzzy match: every query character in order (case-insensitive). Score favours matches at word
 * starts and runs of adjacent characters; null when `text` does not contain the query.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = text.toLowerCase();
  let score = 0;
  let at = -1;
  for (const ch of q) {
    if (ch === ' ') continue;
    const next = t.indexOf(ch, at + 1);
    if (next < 0) return null;
    const wordStart = next === 0 || /[\s/·._-]/.test(t[next - 1]);
    score += (next === at + 1 ? 3 : 0) + (wordStart ? 2 : 0) + 1;
    at = next;
  }
  return score - t.length * 0.01;
}

const folder = (cwd: string) => cwd.split('/').filter(Boolean).pop() ?? cwd;

/**
 * Body of an empty split: one search field over a listbox (WAI-ARIA combobox pattern: focus stays
 * in the field, ↑/↓ move the active option, Enter picks, Esc closes the split). Groups: a new agent
 * in the tab's project, the running sessions, every view of the host and the browser.
 */
export const SplitPicker: React.FC<{
  /** Folder of the tab's project (its agent or shell pane), null without one */
  projectCwd: string | null;
  sessions: AgentSession[];
  views: HostView[];
  canSpawn: boolean;
  canBrowse: boolean;
  /** Whether this pane has the focus (keyboard goes to the search field) */
  focused: boolean;
  onPick: (choice: SplitChoice) => void;
  onClose: () => void;
  onFocus: () => void;
}> = ({ projectCwd, sessions, views, canSpawn, canBrowse, focused, onPick, onClose, onFocus }) => {
  const labels = useLabels();
  const t = labels.terminal;
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const baseId = useId();

  const options = useMemo<Option[]>(() => {
    const list: Option[] = [];
    if (canSpawn)
      list.push({
        id: 'agent',
        group: 'agent',
        label: projectCwd ? t.newAgentIn(folder(projectCwd)) : t.newAgentAnywhere,
        detail: projectCwd ?? undefined,
        words: 'new agent start claude',
        icon: <SquarePlus size={14} aria-hidden />,
        choice: { kind: 'agent', cwd: projectCwd },
      });
    for (const s of sessions)
      list.push({
        id: `s:${s.id}`,
        group: 'sessions',
        label: s.name || s.id,
        detail: s.cwd ? folder(s.cwd) : undefined,
        words: s.cwd,
        icon: (() => {
          const g = stateGlyph(s.displayState, labels.shell.displayStates);
          return <g.Icon size={13} aria-label={g.label} className={g.className} />;
        })(),
        choice: { kind: 'session', id: s.id },
      });
    for (const v of views)
      list.push({
        id: `v:${v.key}`,
        group: 'views',
        label: v.label,
        words: v.keywords,
        icon: v.icon ?? <LayoutPanelLeft size={14} aria-hidden />,
        choice: { kind: 'view', key: v.key },
      });
    if (canBrowse)
      list.push({
        id: 'browser',
        group: 'views',
        label: t.browserView,
        words: 'web url internet page',
        icon: <Globe size={14} aria-hidden />,
        choice: { kind: 'browser' },
      });
    return list;
  }, [canSpawn, canBrowse, projectCwd, sessions, views, t, labels.shell.displayStates]);

  const shown = useMemo(() => {
    if (!query.trim()) return options;
    return options
      .map((o) => ({
        o,
        s: Math.max(
          fuzzyScore(query, o.label) ?? -Infinity,
          (fuzzyScore(query, `${o.label} ${o.detail ?? ''} ${o.words ?? ''}`) ?? -Infinity) - 1
        ),
      }))
      .filter((x) => x.s > -Infinity)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.o);
  }, [options, query]);

  useEffect(() => setActiveIndex(0), [query]);
  const index = Math.min(activeIndex, Math.max(0, shown.length - 1));
  const active = shown[index];

  // Focus follows the new split (Cmd+D): the search field takes the keyboard. A split made from
  // another route mounts hidden; the field takes the focus once the agents view shows it.
  useEffect(() => {
    const field = inputRef.current;
    if (!focused || !field) return;
    const focus = () => field.focus({ preventScroll: true });
    focus();
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) focus();
    });
    seen.observe(field);
    return () => seen.disconnect();
  }, [focused]);

  useEffect(() => {
    if (!active) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-option-id="${window.CSS.escape(active.id)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = shown.length - 1;
    if (e.key === 'ArrowDown') setActiveIndex(index >= last ? 0 : index + 1);
    else if (e.key === 'ArrowUp') setActiveIndex(index <= 0 ? last : index - 1);
    else if (e.key === 'Home' && !query) setActiveIndex(0);
    else if (e.key === 'End' && !query) setActiveIndex(last);
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      if (active) onPick(active.choice);
    } else if (e.key === 'Escape') {
      if (query) setQuery('');
      else onClose();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const groupTitle = {
    agent: t.splitPickerAgent,
    sessions: t.splitPickerSessions,
    views: t.splitPickerViews,
  };
  const listId = `${baseId}-list`;
  const optionId = (o: Option) => `${baseId}-${o.id}`;

  return (
    <div
      data-split-picker
      className="h-full flex flex-col min-h-0 rounded border border-dashed border-gray-700 bg-gray-900"
      onMouseDownCapture={onFocus}
    >
      <div className="flex items-center gap-1 h-9 px-1.5 bg-gray-850 border-b border-gray-700 shrink-0">
        <label className="flex flex-1 min-w-0 items-center gap-2 h-7 px-2 rounded bg-gray-900 border border-gray-700 focus-within:border-blue-500/70">
          <Search size={13} aria-hidden className="shrink-0 text-gray-500" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={active ? optionId(active) : undefined}
            aria-autocomplete="list"
            aria-label={t.splitPickerSearch}
            placeholder={t.splitPickerSearch}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            className="flex-1 min-w-0 bg-transparent text-xs text-gray-100 placeholder:text-gray-500 outline-none"
          />
        </label>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          title={t.closeEmptySplit}
          aria-label={t.closeEmptySplit}
        >
          <X size={14} />
        </button>
      </div>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={t.splitPickerLabel}
        className="flex-1 min-h-0 overflow-y-auto py-1"
      >
        {shown.length === 0 && (
          <div className="px-3 py-6 text-center text-xs text-gray-500">{t.splitPickerNone}</div>
        )}
        {(['agent', 'sessions', 'views'] as const).map((group) => {
          const items = shown.filter((o) => o.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} role="group" aria-labelledby={`${baseId}-g-${group}`}>
              <div
                id={`${baseId}-g-${group}`}
                className="px-3 pt-2 pb-1 text-[11px] font-medium text-gray-500"
              >
                {groupTitle[group]}
              </div>
              {items.map((o) => {
                const selected = o === active;
                return (
                  <div
                    key={o.id}
                    id={optionId(o)}
                    data-option-id={o.id}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => setActiveIndex(shown.indexOf(o))}
                    // mousedown keeps the focus in the field; click picks
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onPick(o.choice)}
                    className={`mx-1 flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer ${
                      selected ? 'bg-blue-500/20 text-white' : 'text-gray-300'
                    }`}
                  >
                    <span className={`shrink-0 ${selected ? 'text-blue-300' : 'text-gray-500'}`}>
                      {o.icon}
                    </span>
                    <span className="min-w-0 flex-1 truncate" title={o.label}>
                      {o.label}
                    </span>
                    {o.detail && (
                      <span
                        className="min-w-0 max-w-[45%] truncate text-[11px] text-gray-500"
                        title={o.detail}
                      >
                        {o.detail}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};
