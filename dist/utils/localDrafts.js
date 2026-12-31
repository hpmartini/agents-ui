import { rememberPrompt } from './promptVersions';
let database;
const TIMEOUT = 1200;
const RETENTION_MS = 30 * 86400000;
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MEDIA = 'agents-ui:draft-media:';
export function canStoreDraftFiles(files) {
    return files.reduce((bytes, file) => bytes + file.size, 0) <= MAX_FILE_BYTES;
}
function pruneDrafts(db) {
    const request = db.transaction('drafts', 'readwrite').objectStore('drafts').openCursor();
    const cutoff = Date.now() - RETENTION_MS;
    request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor)
            return;
        const key = String(cursor.key);
        if ((key.startsWith(MEDIA) && cursor.value.at < cutoff) ||
            (key.startsWith(PREFIX) && cursor.value.revision < cutoff * 1000))
            cursor.delete();
        cursor.continue();
    };
}
function bounded(operation) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Local draft storage timed out')), TIMEOUT);
        operation.then((value) => {
            clearTimeout(timer);
            resolve(value);
        }, (error) => {
            clearTimeout(timer);
            reject(error);
        });
    });
}
function openDrafts() {
    if (!database) {
        let abandoned = false;
        database = bounded(new Promise((resolve, reject) => {
            const request = indexedDB.open('agents-ui-drafts', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('drafts');
            request.onsuccess = () => {
                const db = request.result;
                if (abandoned) {
                    db.close();
                    return;
                }
                pruneDrafts(db);
                db.onversionchange = () => {
                    db.close();
                    database = undefined;
                };
                resolve(db);
            };
            request.onerror = () => reject(request.error);
        }));
        void database.catch(() => {
            abandoned = true;
            database = undefined;
        });
    }
    return database;
}
export async function readLocalDraft(key) {
    const db = await openDrafts();
    return bounded(new Promise((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    }));
}
export async function writeLocalDraft(key, value) {
    const db = await openDrafts();
    return bounded(new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', 'readwrite');
        const store = tx.objectStore('drafts');
        if (value === null)
            store.delete(key);
        else
            store.put(value, key);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
    }));
}
export async function readDraftMedia(scope) {
    const record = await readLocalDraft(MEDIA + scope);
    return record && record.at > Date.now() - RETENTION_MS ? record.value : undefined;
}
export function writeDraftMedia(scope, value) {
    return writeLocalDraft(MEDIA + scope, { at: Date.now(), value });
}
const PREFIX = 'agents-ui:draft-text:';
const RETENTION = RETENTION_MS * 1000;
const MAX_TEXT_SIZE = 200000;
const MAX_SCOPES = 100;
const pending = new Map();
function localText(scope) {
    try {
        const value = JSON.parse(localStorage.getItem(PREFIX + scope) ?? 'null');
        if (value && typeof value.text === 'string' && value.revision >= Date.now() * 1000 - RETENTION)
            return value;
    }
    catch {
        // IndexedDB is the other durable copy.
    }
}
function latest(...records) {
    return records.reduce((a, b) => (b && (!a || b.revision > a.revision) ? b : a), undefined);
}
export async function readDraftText(scope) {
    const disk = typeof indexedDB === 'undefined'
        ? undefined
        : await readLocalDraft(PREFIX + scope).catch(() => undefined);
    return latest(pending.get(scope), localText(scope), disk && disk.revision >= Date.now() * 1000 - RETENTION ? disk : undefined)?.text;
}
export function peekDraftText(scope) {
    return latest(pending.get(scope), localText(scope))?.text;
}
export async function saveDraftText(scope, text, previous, archive = (displaced) => rememberPrompt(scope, displaced)) {
    const old = latest(localText(scope), pending.get(scope));
    const record = { text, revision: Math.max(Date.now() * 1000, (old?.revision ?? 0) + 1) };
    pending.set(scope, record);
    if (pending.size > MAX_SCOPES)
        pending.delete(pending.keys().next().value);
    let archived = true;
    if (old && old.text !== previous && old.text !== text)
        archived = archive(old.text);
    if (text.length > MAX_TEXT_SIZE)
        return false;
    let saved = false;
    try {
        const scopes = [];
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (!key?.startsWith(PREFIX))
                continue;
            const other = key.slice(PREFIX.length);
            if (other === scope)
                continue;
            const entry = localText(other);
            if (entry)
                scopes.push({ scope: other, revision: entry.revision });
            else
                localStorage.removeItem(key);
        }
        scopes.sort((a, b) => b.revision - a.revision);
        for (const other of scopes.slice(MAX_SCOPES - 1))
            localStorage.removeItem(PREFIX + other.scope);
        localStorage.setItem(PREFIX + scope, JSON.stringify(record));
        saved = true;
    }
    catch {
        // Leave the most recent text in memory and try IndexedDB.
    }
    if (typeof indexedDB !== 'undefined') {
        try {
            const db = await openDrafts();
            await bounded(new Promise((resolve, reject) => {
                const tx = db.transaction('drafts', 'readwrite');
                const store = tx.objectStore('drafts');
                const key = PREFIX + scope;
                const get = store.get(key);
                get.onsuccess = () => {
                    const disk = get.result;
                    if (disk && disk.revision > record.revision) {
                        if (disk.text !== text)
                            archived = archive(text) && archived;
                        return;
                    }
                    if (disk &&
                        (!old || disk.revision > old.revision) &&
                        disk.text !== previous &&
                        disk.text !== text) {
                        archived = archive(disk.text) && archived;
                    }
                    store.put(record, key);
                };
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error);
            }));
            saved = true;
        }
        catch {
            // The localStorage copy remains usable if IndexedDB fails.
        }
    }
    if (saved && pending.get(scope) === record)
        pending.delete(scope);
    return saved && archived;
}
