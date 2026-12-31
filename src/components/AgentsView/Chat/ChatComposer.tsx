import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isSubmitKey, type ChatCommand, type ChatSubmitKey } from '../../../utils/chatEvents';
import {
  browseHistory,
  chatSuggestions,
  continueList,
  endKey,
  historyStep,
  homeKey,
  indentList,
  suggestionQuery,
  takesPath,
  type ChatSuggestion,
  type Edit,
} from '../../../utils/chatComposer';
import { useTransport } from '../../../host';
import { useLabels } from '../../../labels';
import { keepCaretInView, useAutoGrowTextarea } from '../../../hooks/useAutoGrowTextarea';
import { ResizeGrip } from '../../ResizeGrip';
import { MarkdownMirror } from './MarkdownMirror';
import { usePromptRecovery } from '../../PromptRecovery';
import {
  rememberPrompt,
  trackPromptEdit,
  type PromptEdit,
  type PromptEditTracker,
} from '../../../utils/promptVersions';

const MAX_HEIGHT = 320;
// One full line: leading-6 + py-2 + border
const MIN_HEIGHT = 42;
export const CHAT_COMPOSER_HEIGHT_KEY = 'devOrbitChatComposerHeight';

interface ChatComposerProps {
  /** Transcript view id for `@` file completion; null until the view is open */
  chatId: string | null;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string, recalled: boolean) => void | Promise<boolean>;
  submitButton?: React.ReactNode;
  recoveryScope?: string;
  onStop: () => void;
  busy: boolean;
  disabled: boolean;
  submitKey: ChatSubmitKey;
  /** Sent user messages, oldest first (Arrow up walks them from the newest) */
  history: string[];
  commands: ChatCommand[];
  agents: { name: string; description: string }[];
  /** The agent's prompt suggestion: shown in the empty input, Tab or → takes it, typing drops it */
  suggestion?: string | null;
  /** The TUI cut the suggestion at the pane's width */
  suggestionCut?: boolean;
  /** Fetches a cut suggestion's full text once it is taken */
  takeSuggestion?: () => Promise<string | null>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Accessible name; default "Message" */
  label?: string;
  /** Placeholders per submit key; default the main input's */
  placeholders?: { enter: string; modEnter: string };
  /** Where the dragged height is remembered; default the main input's key */
  heightKey?: string;
  /** Tallest dragged height, read at use (keep the function stable); default 70 % of the window */
  pinMax?: (el: HTMLTextAreaElement) => number;
}

/** Chat input: grows with its content, TUI-like keys, `/` and `@` picker with details */
export const ChatComposer: React.FC<ChatComposerProps> = ({
  chatId,
  value: draft,
  onChange,
  onSubmit,
  submitButton,
  recoveryScope,
  onStop,
  busy,
  disabled,
  submitKey,
  history,
  commands,
  agents,
  suggestion,
  suggestionCut,
  takeSuggestion,
  inputRef,
  label,
  placeholders,
  heightKey = CHAT_COMPOSER_HEIGHT_KEY,
  pinMax,
}) => {
  const t = useLabels().terminal;
  const [recall, setRecall] = useState<{ index: number; text: string } | null>(null);
  const [recallScope, setRecallScope] = useState(recoveryScope);
  if (recallScope !== recoveryScope) {
    setRecallScope(recoveryScope);
    setRecall(null);
  }
  const browsing = useRef({
    scope: recoveryScope,
    history,
    edits: new Map<number, string>(),
    savedEdits: new Map<number, string>(),
  });
  const scopeRef = useRef(recoveryScope);
  scopeRef.current = recoveryScope;
  const value = recall?.text ?? draft;
  // The suggestion the user typed over or took; a new one shows again
  const [dropped, setDropped] = useState<string | null>(null);
  const ghost =
    !disabled && !recall && !value && suggestion && suggestion !== dropped ? suggestion : null;
  const placeholder = ghost
    ? `${ghost}${suggestionCut ? '…' : ''}  ⇥ Tab`
    : disabled
      ? t.composerDisconnected
      : submitKey === 'enter'
        ? (placeholders?.enter ?? t.composerPlaceholderEnter)
        : (placeholders?.modEnter ?? t.composerPlaceholderModEnter);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [caret, setCaret] = useState(0);
  const pendingCaret = useRef<number | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [dirs, setDirs] = useState<string[]>([]);
  const [highlighted, setHighlighted] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const listRef = useRef<React.ElementRef<'ul'>>(null);

  // before the field refits: the new value put the caret at the end, the refit scrolls to the caret
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      setCaret(pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [value, recall, inputRef]);

  // an empty field fits its placeholder: a long suggestion wraps over several rows
  const { handleProps } = useAutoGrowTextarea(inputRef, value || placeholder, {
    min: MIN_HEIGHT,
    max: MAX_HEIGHT,
    storageKey: heightKey,
    pinMax,
  });

  const query = suggestionQuery(value, caret);
  const queryKey = query ? `${query.trigger}${query.start}:${query.query}` : null;
  const fileQuery = query?.trigger === '@' ? query.query : null;
  const dirQuery =
    query?.trigger === 'arg' && takesPath(commands.find((c) => c.name === query.command))
      ? query.query
      : null;
  const chat = useTransport().chat;

  useEffect(() => {
    if (dirQuery === null || !chatId || !chat?.fetchChatDirs) return;
    const fetchDirs = chat.fetchChatDirs;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchDirs(chatId, dirQuery)
        .then((list) => !cancelled && setDirs(list))
        .catch(() => !cancelled && setDirs([]));
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [chat, chatId, dirQuery]);

  useEffect(() => {
    if (fileQuery === null || !chatId || !chat?.fetchChatFiles) return;
    const fetchFiles = chat.fetchChatFiles;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchFiles(chatId, fileQuery)
        .then((list) => !cancelled && setFiles(list))
        .catch(() => !cancelled && setFiles([]));
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [chat, chatId, fileQuery]);

  const suggestions = useMemo(
    () =>
      query && (query.trigger !== 'arg' || dirQuery !== null)
        ? chatSuggestions(query.trigger, query.query, { commands, agents, files, dirs })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- queryKey covers query
    [queryKey, commands, agents, files, dirs, dirQuery]
  );
  const open = suggestions.length > 0 && dismissed !== queryKey;
  const current = open ? suggestions[Math.min(highlighted, suggestions.length - 1)] : null;

  useEffect(() => setHighlighted(0), [queryKey]);
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${highlighted}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  const recovery = usePromptRecovery(
    recoveryScope ?? '',
    inputRef,
    (text) => {
      editTracker.current = {};
      setRecall(null);
      pendingCaret.current = text.length;
      onChange(text);
    },
    disabled,
    () => (recall && browsing.current.edits.has(recall.index) ? [draft, value] : [draft])
  );

  const editTracker = useRef<PromptEditTracker>({});
  const change = (text: string, edit: PromptEdit = {}) => {
    if (
      !recall &&
      recoveryScope &&
      !trackPromptEdit(editTracker.current, recoveryScope, value, text, edit, recovery.markEvicted)
    ) {
      recovery.setUnavailable(true);
    }
    if (text === value && !recall) return;
    if (recall) {
      const edits = browsing.current.edits;
      edits.set(recall.index, text);
      setRecall({ index: recall.index, text });
    } else {
      onChange(text);
    }
  };
  const checkpointRecalled = () => {
    if (!recall || !recoveryScope || editTracker.current.compositionStart !== undefined) return;
    const { edits, savedEdits } = browsing.current;
    const edited = edits.get(recall.index);
    const previous = savedEdits.get(recall.index);
    if (!edited || edited === previous) return;
    if (rememberPrompt(recoveryScope, edited, previous, recovery.markEvicted))
      savedEdits.set(recall.index, edited);
    else recovery.setUnavailable(true);
  };
  const apply = (edit: Edit) => {
    pendingCaret.current = edit.caret;
    change(edit.value);
  };
  const submit = async () => {
    if (await onSubmit(value, recall !== null)) {
      setRecall((current) => (current === recall ? null : current));
    }
  };

  const pick = (s: ChatSuggestion) => {
    if (!query) return;
    const before = value.slice(0, query.start);
    const after = value.slice(caret).replace(/^\S*/, '');
    apply({
      value: before + s.insert + after.replace(/^ /, ''),
      caret: before.length + s.insert.length,
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const pos = el.selectionStart;
    const collapsed = pos === el.selectionEnd;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (recoveryScope && recovery.handleKeyDown(e)) return;

    if (open && current) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setHighlighted((h) => (h + step + suggestions.length) % suggestions.length);
        return;
      }
      // On a finished path (`~/Music/`) Enter sends; Tab still walks into the subdirectories
      const pathDone = current.kind === 'dir' && query?.query.endsWith('/');
      const enterPicks = e.key === 'Enter' && !e.shiftKey && plain && !pathDone;
      if (enterPicks || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault();
        pick(current);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissed(queryKey);
        return;
      }
    }
    if (ghost && plain && !e.shiftKey && (e.key === 'Tab' || e.key === 'ArrowRight')) {
      e.preventDefault();
      pendingCaret.current = ghost.length;
      // used up: the TUI still shows it until the sent prompt reaches it
      setDropped(ghost);
      onChange(ghost);
      if (suggestionCut && takeSuggestion) {
        const cut = ghost;
        void takeSuggestion().then((full) => {
          // only while the field still holds the cut text untouched
          if (
            !full ||
            valueRef.current !== cut ||
            inputRef.current !== el ||
            scopeRef.current !== recoveryScope
          )
            return;
          pendingCaret.current = full.length;
          onChange(full);
        });
      }
      return;
    }
    if (e.key === 'Escape' && busy) {
      e.preventDefault();
      onStop();
      return;
    }
    if (isSubmitKey(e.nativeEvent, submitKey)) {
      e.preventDefault();
      void submit();
      return;
    }
    // Any Enter that did not send inserts a newline (Shift+Enter in both submit modes)
    const newline = e.key === 'Enter' && !e.nativeEvent.isComposing && plain;
    // A click on an open agent's card hands focus here; the Enter meant for the card must not
    // start the prompt with a blank line (and hide the suggestion)
    if (newline && !value) {
      e.preventDefault();
      return;
    }
    if (newline && collapsed) {
      const edit = continueList(value, pos);
      if (edit) {
        e.preventDefault();
        apply(edit);
      }
      return;
    }
    if (e.key === 'Tab' && plain && collapsed) {
      const edit = indentList(value, pos, e.shiftKey);
      if (edit) {
        e.preventDefault();
        apply(edit);
      }
      return;
    }
    if ((e.key === 'Home' || e.key === 'End') && plain && !e.shiftKey && collapsed) {
      const target = e.key === 'Home' ? homeKey(value, pos) : endKey(value, pos);
      e.preventDefault();
      if (target !== null) {
        el.setSelectionRange(target, target);
        keepCaretInView(el); // a caret set in code: the browser does not scroll to it
        setCaret(target);
      }
      return;
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && plain && !e.shiftKey && collapsed) {
      const direction = e.key === 'ArrowUp' ? 'up' : 'down';
      if (!historyStep(value, pos, direction)) return;
      if (
        !recall &&
        direction === 'up' &&
        (browsing.current.scope !== recoveryScope ||
          browsing.current.history.length !== history.length ||
          browsing.current.history.some((entry, i) => entry !== history[i]))
      ) {
        browsing.current = {
          scope: recoveryScope,
          history,
          edits: new Map(),
          savedEdits: new Map(),
        };
      }
      const step = browseHistory(browsing.current.history, recall?.index ?? -1, draft, direction);
      if (!step) return;
      checkpointRecalled();
      e.preventDefault();
      const text = browsing.current.edits.get(step.index) ?? step.text;
      pendingCaret.current = direction === 'up' ? 0 : text.length;
      setRecall(step.index === -1 ? null : { index: step.index, text });
    }
  };

  const domId = useId();
  const listId = `chat-suggestions-${domId}`;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {recoveryScope && recovery.control}
      <div className="flex items-end gap-2">
        <div className="relative flex-1 min-w-0">
          {open && current && (
            <div className="absolute bottom-full left-0 right-0 mb-1 flex max-h-72 overflow-hidden rounded-lg border border-gray-700 bg-gray-900 shadow-xl z-30">
              <ul
                ref={listRef}
                id={listId}
                role="listbox"
                aria-label={query?.trigger === '/' ? t.commands : t.filesAndAgents}
                className="w-1/2 min-w-0 overflow-y-auto py-1"
              >
                {suggestions.map((s, i) => (
                  <li
                    key={`${s.kind}:${s.label}`}
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={s === current}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(s);
                    }}
                    onMouseEnter={() => setHighlighted(i)}
                    className={`flex items-center gap-2 px-2.5 py-1 text-sm cursor-pointer ${
                      s === current ? 'bg-blue-500/25 text-white' : 'text-gray-200'
                    }`}
                  >
                    <span className="font-mono text-blue-300 truncate min-w-0">{s.label}</span>
                    <span className="ml-auto shrink-0 text-[10px] text-gray-500">
                      {t.suggestionKind(s.kind)}
                    </span>
                  </li>
                ))}
              </ul>
              <div
                className="w-1/2 min-w-0 overflow-y-auto border-l border-gray-800 p-3 text-xs"
                aria-live="polite"
              >
                <div className="font-mono text-sm text-blue-200 break-all">{current.label}</div>
                {current.hint && (
                  <div className="mt-1.5 text-gray-400">
                    <span className="text-gray-500">{t.arguments}</span>
                    <span className="font-mono text-gray-200 [overflow-wrap:anywhere]">
                      {current.hint}
                    </span>
                  </div>
                )}
                {current.kind !== 'file' && (
                  <p className="mt-2 text-gray-300 whitespace-pre-wrap leading-relaxed">
                    {current.description || t.noDescription}
                  </p>
                )}
                <p className="mt-3 text-[11px] text-gray-500">
                  {current.kind === 'dir' ? t.pickerHintDir : t.pickerHint}
                </p>
              </div>
            </div>
          )}
          <div className={`relative rounded-md ${disabled ? 'bg-gray-900/50' : 'bg-gray-900'}`}>
            <ResizeGrip {...handleProps} />
            <MarkdownMirror value={value} inputRef={inputRef} disabled={disabled} />
            <textarea
              id={`chat-input-${domId}`}
              ref={inputRef}
              value={value}
              disabled={disabled}
              rows={1}
              onChange={(e) => {
                // emptied again: the agent's suggestion shows once more, as in Claude Code
                setDropped(e.target.value ? (ghost ?? dropped) : null);
                setDismissed(null);
                const native = e.nativeEvent as InputEvent;
                change(e.target.value, {
                  inputType: native.inputType,
                  replacesPrompt: recovery.replacedSelection(),
                  composing:
                    native.isComposing || editTracker.current.compositionStart !== undefined,
                });
                setCaret(e.target.selectionStart);
              }}
              onCompositionStart={() => {
                editTracker.current.compositionStart = value;
              }}
              onCompositionEnd={(e) => {
                if (recall) editTracker.current.compositionStart = undefined;
                change(e.currentTarget.value);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
              onBlur={() => {
                checkpointRecalled();
                setDismissed(queryKey);
              }}
              placeholder={placeholder}
              aria-label={label ?? t.message}
              aria-autocomplete="list"
              aria-controls={open ? listId : undefined}
              aria-activedescendant={open ? `${listId}-${highlighted}` : undefined}
              style={{ minHeight: MIN_HEIGHT }}
              className="relative block w-full resize-none rounded-md bg-transparent border border-gray-700 px-2.5 py-2 text-sm leading-6 text-transparent caret-gray-100 [font-kerning:none] [font-variant-ligatures:none] placeholder:text-gray-500 selection:bg-blue-500/35 focus:outline-none focus:border-blue-400 disabled:opacity-50"
            />
          </div>
        </div>
        {submitButton}
      </div>
    </form>
  );
};
