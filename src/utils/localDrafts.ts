import { rememberPrompt } from './promptVersions';

let database: Promise<IDBDatabase> | undefined;
let factory: IDBFactory | undefined;
const TIMEOUT = 1200;
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MEDIA = 'agents-ui:draft-media:';

export function canStoreDraftFiles(files: readonly File[]): boolean {
  return files.reduce((bytes, file) => bytes + file.size, 0) <= MAX_FILE_BYTES;
}

function bounded<T>(operation: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local draft storage timed out')), TIMEOUT);
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function openDrafts(): Promise<IDBDatabase> {
  if (factory !== indexedDB) {
    factory = indexedDB;
    database = undefined;
  }
  if (!database) {
    let abandoned = false;
    const opening = bounded(
      new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('agents-ui-drafts', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('drafts');
        request.onsuccess = () => {
          const db = request.result;
          if (abandoned) {
            db.close();
            return;
          }
          db.onversionchange = () => {
            db.close();
            if (database === opening) database = undefined;
          };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
      })
    );
    database = opening;
    void opening.catch(() => {
      abandoned = true;
      if (database === opening) database = undefined;
    });
  }
  return database;
}

export async function readLocalDraft<T>(key: string): Promise<T | undefined> {
  const db = await openDrafts();
  return bounded(
    new Promise((resolve, reject) => {
      const request = db.transaction('drafts').objectStore('drafts').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    })
  );
}

export async function writeLocalDraft<T>(key: string, value: T | null): Promise<void> {
  const db = await openDrafts();
  return bounded(
    new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite');
      const store = tx.objectStore('drafts');
      if (value === null) store.delete(key);
      else store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    })
  );
}

export async function readDraftMedia<T>(scope: string): Promise<T | undefined> {
  const record = await readLocalDraft<{ at: number; value: T }>(MEDIA + scope);
  return record?.value;
}

export function writeDraftMedia<T>(scope: string, value: T): Promise<void> {
  return writeLocalDraft(MEDIA + scope, { at: Date.now(), value });
}

const PREFIX = 'agents-ui:draft-text:';
interface TextRecord {
  text: string;
  revision: number;
}
const pending = new Map<string, TextRecord>();

function localText(scope: string): TextRecord | undefined {
  try {
    const value: TextRecord | null = JSON.parse(localStorage.getItem(PREFIX + scope) ?? 'null');
    if (value && typeof value.text === 'string') return value;
  } catch {
    // IndexedDB is the other durable copy.
  }
}

function latest(...records: (TextRecord | undefined)[]): TextRecord | undefined {
  return records.reduce<TextRecord | undefined>(
    (a, b) => (b && (!a || b.revision > a.revision) ? b : a),
    undefined
  );
}

export async function readDraftText(scope: string): Promise<string | undefined> {
  const disk =
    typeof indexedDB === 'undefined'
      ? undefined
      : await readLocalDraft<TextRecord>(PREFIX + scope).catch(() => undefined);
  return latest(pending.get(scope), localText(scope), disk)?.text;
}

export function peekDraftText(scope: string): string | undefined {
  return latest(pending.get(scope), localText(scope))?.text;
}

/** A draft kept under an earlier scope moves to the one used now, unless that has its own */
export function adoptDraftText(from: string, to: string): void {
  if (latest(pending.get(to), localText(to))) return;
  const old = latest(pending.get(from), localText(from));
  if (!old) return;
  try {
    localStorage.setItem(PREFIX + to, JSON.stringify(old));
    localStorage.removeItem(PREFIX + from);
    pending.delete(from);
  } catch {
    // Stays where it is: nothing is lost, it is read again next time.
  }
}

export async function saveDraftText(
  scope: string,
  text: string,
  previous: string,
  archive: (text: string) => boolean = (displaced) => rememberPrompt(scope, displaced)
): Promise<boolean> {
  const old = latest(localText(scope), pending.get(scope));
  const record = { text, revision: Math.max(Date.now() * 1000, (old?.revision ?? 0) + 1) };
  pending.set(scope, record);
  let archived = true;
  if (old && old.text !== previous && old.text !== text) archived = archive(old.text);
  let saved = false;
  try {
    localStorage.setItem(PREFIX + scope, JSON.stringify(record));
    saved = true;
  } catch {
    // Leave the most recent text in memory and try IndexedDB.
  }
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDrafts();
      await bounded(
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction('drafts', 'readwrite');
          const store = tx.objectStore('drafts');
          const key = PREFIX + scope;
          const get = store.get(key);
          get.onsuccess = () => {
            const disk: TextRecord | undefined = get.result;
            if (disk && disk.revision > record.revision) {
              if (disk.text !== text) archived = archive(text) && archived;
              return;
            }
            if (
              disk &&
              (!old || disk.revision > old.revision) &&
              disk.text !== previous &&
              disk.text !== text
            ) {
              archived = archive(disk.text) && archived;
            }
            store.put(record, key);
          };
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        })
      );
      saved = true;
    } catch {
      // The localStorage copy remains usable if IndexedDB fails.
    }
  }
  if (saved && pending.get(scope) === record) pending.delete(scope);
  return saved && archived;
}
type SendMarker = { fingerprint: string; startedAt?: number; previous?: string };
const sendingMarker = 'agents-ui:pending-send:';

async function draftFingerprint(text: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  // HTTP previews may lack SubtleCrypto. This is a duplicate warning, not an authentication check.
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}:${hash >>> 0}`;
}

/** IndexedDB serializes the check and claim across windows, including while files upload. */
export async function claimDraftSend(
  scope: string,
  text: string,
  confirmed = false
): Promise<((sent: boolean) => Promise<void>) | null> {
  if (typeof indexedDB === 'undefined' || !text.trim()) return async () => {};
  const fingerprint = await draftFingerprint(text);
  const marker = `${sendingMarker}${JSON.stringify([scope, fingerprint])}`;
  const db = await openDrafts();
  const startedAt = Date.now();
  let previous: string | undefined;
  const claimed = await bounded(
    new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite');
      const store = tx.objectStore('drafts');
      const read = store.get(marker);
      let allowed = false;
      read.onsuccess = () => {
        const current: SendMarker | undefined = read.result;
        if (
          current?.startedAt !== undefined &&
          (!confirmed || startedAt - current.startedAt < 5 * 60000)
        )
          return;
        if (!confirmed && current?.fingerprint === fingerprint) return;
        allowed = true;
        previous = current?.startedAt === undefined ? current?.fingerprint : current.previous;
        store.put({ fingerprint, startedAt, previous }, marker);
      };
      tx.oncomplete = () => resolve(allowed);
      tx.onabort = () => reject(tx.error);
    })
  );
  return claimed
    ? (sent) =>
        bounded(
          new Promise<void>((resolve, reject) => {
            const tx = db.transaction('drafts', 'readwrite');
            const store = tx.objectStore('drafts');
            const read = store.get(marker);
            read.onsuccess = () => {
              const current: SendMarker | undefined = read.result;
              if (current?.startedAt !== startedAt || current.fingerprint !== fingerprint) return;
              const completed = sent ? fingerprint : previous;
              if (completed) store.put({ fingerprint: completed }, marker);
              else store.delete(marker);
            };
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
          })
        )
    : null;
}
