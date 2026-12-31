const KEY = 'agents-ui:prompt-recovery:v2';
const WEEK = 7 * 86400000;
const LIMIT = 20;
const PER_PROMPT = 3; // one prompt never fills the list, however often parts of it are deleted
export const REDACTED_KEY = '[Schlüssel entfernt]';
type Version = { scope: string; text: string; at: number };
let volatile: Version[] | undefined;
export const DISPATCH_DRAFT_SCOPE = 'dispatch';

export function redactPromptKeys(text: string): string {
  return text.replace(
    /(?<=-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----\r?\n)[\s\S]*?(?=\r?\n-----END (?:[A-Z]+ )*PRIVATE KEY-----)|\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{32,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,}|AKIA[A-Z0-9]{16}|xox[baprs]-(?:[A-Za-z0-9]+-)*[A-Za-z0-9]{16,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{20,})(?![\w-])/g,
    REDACTED_KEY
  );
}

function read(): Version[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    const stored = volatile ?? (Array.isArray(value) ? value : []);
    const entries = stored
      .filter(
        (entry) =>
          entry &&
          typeof entry.scope === 'string' &&
          typeof entry.text === 'string' &&
          entry.at > Date.now() - WEEK
      )
      .map((entry) => ({ ...entry, text: redactPromptKeys(entry.text) }));
    if (
      entries.length !== stored.length ||
      entries.some((entry, i) => entry.text !== stored[i].text)
    ) {
      persist(entries);
    }
    return entries;
  } catch {
    return (volatile ?? []).filter((entry) => entry.at > Date.now() - WEEK);
  }
}

function persist(entries: Version[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
    volatile = undefined;
    return true;
  } catch {
    volatile = entries;
    return false;
  }
}

export function readPrompts(scope: string): string[] {
  return [
    ...new Set(
      read()
        .filter((entry) => entry.scope === scope)
        .map((entry) => entry.text)
    ),
  ];
}

export function forgetPrompt(scope: string, text?: string): boolean {
  return persist(
    read().filter((entry) => entry.scope !== scope || (text !== undefined && entry.text !== text))
  );
}

type BackupResult = 'saved' | 'evicted' | 'failed' | 'contains-key';

function save(scope: string, prompts: string[], replace?: string, strict = false): BackupResult {
  const values = [...new Set(prompts.filter((text) => text.trim()).map(redactPromptKeys))];
  if (!values.length) return 'saved';
  const at = Date.now();
  let count = values.length;
  const entries = [
    ...values.map((text) => ({ scope, text, at })),
    ...read().filter((entry) => {
      if (entry.scope !== scope) return true;
      if (entry.text === replace || values.includes(entry.text)) return false;
      return ++count <= LIMIT;
    }),
  ];
  let evicted = false;
  // A quota failure may free space only from this scope, never from another session.
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(entries));
      volatile = undefined;
      return evicted ? 'evicted' : 'saved';
    } catch (error) {
      let oldest = entries.length - 1;
      while (oldest >= values.length && entries[oldest].scope !== scope) oldest--;
      if (
        !(error instanceof DOMException) ||
        error.name !== 'QuotaExceededError' ||
        oldest < values.length
      )
        break;
      entries.splice(oldest, 1);
      evicted = true;
    }
  }
  if (!strict) {
    // Keep the new checkpoint in memory. An uncommitted eviction must not erase the old versions.
    volatile = [
      ...entries.slice(0, values.length),
      ...read().filter((entry) => entry.scope !== scope || !values.includes(entry.text)),
    ];
  }
  return 'failed';
}

export function rememberPrompt(
  scope: string,
  text: string,
  replace?: string,
  onEvicted?: () => void
): boolean {
  const result = save(scope, [text], replace === undefined ? undefined : redactPromptKeys(replace));
  if (result === 'evicted') onEvicted?.();
  return result !== 'failed';
}

export function backupBeforeRestore(scope: string, drafts: string[]): BackupResult {
  // A redacted history entry cannot reconstruct the live draft byte for byte.
  if (drafts.some((text) => redactPromptKeys(text) !== text)) return 'contains-key';
  return save(scope, drafts, undefined, true);
}

function removedCharacters(before: string, after: string): number {
  let head = 0;
  while (head < before.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    head + tail < Math.min(before.length, after.length) &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  return before.length - head - tail;
}

export function removesPromptText(before: string, after: string): boolean {
  return removedCharacters(before, after) > 0;
}

export type PromptEdit = {
  inputType?: string;
  composing?: boolean;
  replacesPrompt?: boolean;
  restored?: boolean;
};
export interface PromptEditTracker {
  compositionStart?: string;
  compositionReplaced?: boolean;
  scope?: string;
  current?: string;
  longest?: string;
  checkpoints?: string[];
}

/** Record a prompt at its boundary or at a bulk deletion, irrespective of typing speed. */
export function trackPromptEdit(
  tracker: PromptEditTracker,
  scope: string,
  before: string,
  after: string,
  edit: PromptEdit = {},
  onEvicted?: () => void
): boolean {
  if (edit.composing) {
    tracker.compositionStart ??= before;
    tracker.compositionReplaced ||= edit.replacesPrompt;
    return true;
  }
  before = tracker.compositionStart ?? before;
  const replacesPrompt = tracker.compositionReplaced || edit.replacesPrompt;
  tracker.compositionStart = undefined;
  tracker.compositionReplaced = undefined;
  if (before === after) return true;
  if (tracker.scope !== scope || tracker.current !== before) {
    tracker.scope = scope;
    tracker.longest = before;
    tracker.checkpoints = undefined;
  }
  tracker.current = after;
  const longest = (tracker.longest?.length ?? 0) > before.length ? tracker.longest! : before;
  const removed = removedCharacters(before, after);
  const boundary =
    !after.trim() ||
    !!replacesPrompt ||
    (before.length > 0 && removed === before.length && !edit.inputType?.startsWith('delete'));
  // A whole paragraph counts even in a long prompt, where it is far less than half of the text
  const paragraph = !boundary && removed >= 60 && after.length < before.length;
  const bulkDelete =
    paragraph || (removed >= 16 && removed * 2 >= before.length && after.length < before.length);
  const version = paragraph ? before : longest;
  const kept = tracker.checkpoints ?? [];
  const saved =
    !(boundary || bulkDelete) ||
    kept.includes(version) ||
    rememberPrompt(scope, version, kept.length < PER_PROMPT ? undefined : kept[0], onEvicted);
  if (boundary) {
    tracker.longest = after;
    tracker.checkpoints = undefined;
  } else {
    tracker.longest = after.length >= longest.length ? after : longest;
    if (bulkDelete && !kept.includes(version))
      tracker.checkpoints = [...kept, version].slice(-PER_PROMPT);
  }
  return saved;
}
