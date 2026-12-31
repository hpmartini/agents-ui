let database: Promise<IDBDatabase> | undefined;

function openDrafts(): Promise<IDBDatabase> {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('agents-ui-drafts', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          database = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    });
    void database.catch(() => {
      database = undefined;
    });
  }
  return database;
}

export async function readLocalDraft<T>(key: string): Promise<T | undefined> {
  const db = await openDrafts();
  return new Promise((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function writeLocalDraft<T>(key: string, value: T | null): Promise<void> {
  const db = await openDrafts();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    if (value === null) store.delete(key);
    else store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
