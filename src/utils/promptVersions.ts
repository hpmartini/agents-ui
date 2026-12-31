const KEY = 'agents-ui:prompt-recovery:v2';
const LEGACY = 'agents-ui:prompt-versions:';
const WEEK = 7 * 86400000;
type Version = { scope: string; text: string; at: number };
let volatile: Version[] | undefined;
export const DISPATCH_DRAFT_SCOPE = 'dispatch';

function credential(text: string): boolean {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk[-_][\w-]{8,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]{12,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{10,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b|\b(?:api[_ -]?key|token|password|secret|authorization)["']?\s*[:=]\s*["']?\S{8,}|\bBearer\s+[\w.-]{8,}/i.test(
    text
  );
}

function read(): Version[] {
  try {
    // The undated legacy format may contain credentials.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(LEGACY)) localStorage.removeItem(key);
    }
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    const stored = volatile ?? (Array.isArray(value) ? value : []);
    const entries = stored.filter(
      (entry) =>
        entry &&
        typeof entry.scope === 'string' &&
        typeof entry.text === 'string' &&
        entry.at > Date.now() - WEEK &&
        !credential(entry.text)
    );
    if (entries.length !== stored.length) persist(entries);
    return entries;
  } catch {
    return (volatile ?? []).filter((entry) => entry.at > Date.now() - WEEK);
  }
}

function persist(entries: Version[]): boolean {
  let size = 2;
  entries = entries.filter((entry) => (size += JSON.stringify(entry).length + 1) <= 640000);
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
  return read()
    .filter((entry) => entry.scope === scope)
    .map((entry) => entry.text);
}

export function forgetPrompt(scope: string, text?: string): boolean {
  return persist(
    read().filter((entry) => entry.scope !== scope || (text !== undefined && entry.text !== text))
  );
}

export function rememberPrompt(scope: string, text: string, replaceLatest?: string): boolean {
  if (!text || credential(text)) return true;
  if (text.length > 32000) return false;
  const current = read();
  const latest = current.find((entry) => entry.scope === scope);
  let count = 1;
  return persist([
    { scope, text, at: Date.now() },
    ...current.filter((entry) => {
      if (entry.scope !== scope) return true;
      if (entry.text === text || (entry === latest && entry.text === replaceLatest)) return false;
      return ++count <= 20;
    }),
  ]);
}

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

export type PromptEdit = { inputType?: string; composing?: boolean };
export interface PromptEditTracker {
  compositionStart?: string;
  lastDelete?: { scope: string; after: string; type: string; at: number };
}

/** A continuous deletion checkpoints its starting text once. */
export function trackPromptEdit(
  tracker: PromptEditTracker,
  scope: string,
  before: string,
  after: string,
  edit: PromptEdit = {}
): boolean {
  if (edit.composing) {
    tracker.compositionStart ??= before;
    tracker.lastDelete = undefined;
    return true;
  }
  before = tracker.compositionStart ?? before;
  tracker.compositionStart = undefined;
  if (before === after) return true;
  const type = edit.inputType;
  const now = Date.now();
  const last = tracker.lastDelete;
  const deleting = type?.startsWith('delete') && after.length < before.length;
  tracker.lastDelete = deleting ? { scope, after, type: type!, at: now } : undefined;
  if (
    deleting &&
    last?.scope === scope &&
    last.after === before &&
    last.type === type &&
    now - last.at < 1500
  )
    return true;
  return !removesPromptText(before, after) || rememberPrompt(scope, before);
}
