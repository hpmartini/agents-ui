import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { History } from 'lucide-react';
import { useLabels } from '../labels';

const LIMIT = 20;
const fallback = new Map<string, string[]>();
export const DISPATCH_DRAFT_SCOPE = 'dispatch';

function readVersions(scope: string): string[] {
  if (fallback.has(scope)) return fallback.get(scope)!;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(versionKey(scope)) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter((item) => typeof item === 'string').slice(0, LIMIT)
      : [];
  } catch {
    return [];
  }
}

const versionKey = (scope: string) => `agents-ui:prompt-versions:${scope}`;

export function rememberPrompt(scope: string, text: string, replaceLatest?: string) {
  if (!text) return;
  const current = readVersions(scope);
  const previous = current[0] === replaceLatest ? current.slice(1) : current;
  const next = [text, ...previous.filter((item) => item !== text)].slice(0, LIMIT);
  try {
    localStorage.setItem(versionKey(scope), JSON.stringify(next));
    fallback.delete(scope);
  } catch {
    fallback.set(scope, next);
  }
}

/** Whether a single edit removes any of the old text, including a selection replaced by a paste. */
export function removesPromptText(before: string, after: string): boolean {
  let head = 0;
  while (head < before.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    head + tail < Math.min(before.length, after.length) &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  return head + tail < before.length;
}

export function usePromptRecovery(
  scope: string,
  inputRef: React.RefObject<HTMLTextAreaElement | null>,
  restore: (text: string) => void,
  disabled?: boolean
) {
  const t = useLabels().terminal;
  const [openScope, setOpenScope] = useState<string | null>(null);
  const open = openScope === scope;
  const setOpen = (next: boolean) => setOpenScope(next ? scope : null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  const entries = open ? readVersions(scope) : [];
  useLayoutEffect(() => {
    if (open) (panel.current?.querySelector('button') ?? panel.current)?.focus();
  }, [open]);
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (
      !event.nativeEvent.isComposing &&
      event.altKey &&
      event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.code === 'KeyR'
    ) {
      event.preventDefault();
      if (!event.repeat) setOpen(true);
      return true;
    }
    return false;
  };
  const control = (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-keyshortcuts="Alt+Shift+R"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-300 hover:bg-gray-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50"
        title={`${t.restorePrompt} (Alt+Shift+R)`}
      >
        <History size={14} aria-hidden />
        {t.restorePrompt}
      </button>
      {open && !disabled && (
        <div
          id={id}
          ref={panel}
          tabIndex={-1}
          role="group"
          aria-label={t.restorePrompt}
          className="absolute bottom-full left-0 z-30 mb-1 max-h-60 w-72 max-w-[75vw] overflow-auto rounded-md border border-gray-600 bg-gray-900 p-1 text-sm text-gray-100 shadow-xl"
        >
          {entries.length ? (
            entries.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => {
                  restore(text);
                  setOpen(false);
                  inputRef.current?.focus();
                }}
                className="block w-full truncate rounded px-2 py-1.5 text-left hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-blue-400"
                title={text}
              >
                {text}
              </button>
            ))
          ) : (
            <p className="px-2 py-1.5">{t.noPromptVersions}</p>
          )}
        </div>
      )}
    </div>
  );
  return { handleKeyDown, control };
}
