import { Emitter } from "../utils/emitter.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { Settings } from "./settings.js";

const DATABASE_NAME = "Basify";
// Raise this when the format of saved data changes. Older data is then deleted and rebuilt.
const DATABASE_VERSION = 1;
const CACHE_STORES = ["artists", "albums", "playlists"];
const META_STORE = "meta";
const USAGE_ID = "usage";
const DAY_MS = 24 * 60 * 60 * 1000;
const PART = "Saved data";

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionToPromise(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Transaction was cancelled"));
  });
}

// Approximate size on disk: text outside Latin-1 takes two bytes per character.
function measure(record) {
  const text = JSON.stringify(record);
  // eslint-disable-next-line no-control-regex
  return (/[^\u0000-\u00ff]/.test(text) ? text.length * 2 : text.length) + 64;
}

// Cache on disk. Every method keeps working without it: reads return nothing and writes are skipped.
export class Database {
  static cleared = new Emitter();
  static evicted = new Emitter();
  static connection = null;
  static writes = Promise.resolve();

  static open() {
    Database.connection ??= Database.connect().catch((error) => {
      Diagnostics.fail(PART, error);
      return null;
    });
    return Database.connection;
  }

  static async connect() {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const database = request.result;
      for (const name of [...database.objectStoreNames]) database.deleteObjectStore(name);
      for (const name of CACHE_STORES) {
        database.createObjectStore(name, { keyPath: "id" }).createIndex("lastUse", ["usedAt", "size"]);
      }
      database.createObjectStore(META_STORE, { keyPath: "id" });
      if (event.oldVersion > 0) Settings.requestUpdateNotice();
    };
    const database = await requestToPromise(request);
    database.onversionchange = () => database.close();
    Diagnostics.ok(PART);
    return database;
  }

  static async getMany(storeName, ids) {
    const found = new Map();
    const database = ids.length ? await Database.open() : null;
    if (!database) return found;
    try {
      const store = database.transaction(storeName).objectStore(storeName);
      const records = await Promise.all(ids.map((id) => requestToPromise(store.get(id))));
      const now = Date.now();
      const stale = [];
      for (const record of records) {
        if (!record) continue;
        found.set(record.id, record);
        if (now - record.usedAt > DAY_MS) stale.push(record);
      }
      if (stale.length) Database.putMany(storeName, stale);
    } catch (error) {
      Diagnostics.fail(PART, error);
    }
    return found;
  }

  static putMany(storeName, records) {
    if (!records.length) return Database.writes;
    return Database.write(async (database) => {
      const transaction = database.transaction([storeName, META_STORE], "readwrite");
      const done = transactionToPromise(transaction);
      const store = transaction.objectStore(storeName);
      const meta = transaction.objectStore(META_STORE);
      const usedAt = Date.now();
      let usage = 0;
      for (const record of records) {
        const { size: _size, ...content } = record;
        const size = measure(content);
        const previous = await requestToPromise(store.get(record.id));
        usage += size - (previous?.size || 0);
        store.put({ ...content, usedAt, size });
      }
      const bytes = ((await requestToPromise(meta.get(USAGE_ID)))?.bytes || 0) + usage;
      meta.put({ id: USAGE_ID, bytes });
      await done;
      if (bytes > Database.limitBytes()) await Database.evict(database, bytes);
    });
  }

  // Runs writes one after another, so the usage counter stays correct.
  static write(task) {
    Database.writes = Database.writes.then(async () => {
      const database = await Database.open();
      if (!database) return;
      try {
        await task(database);
        Diagnostics.ok(PART);
      } catch (error) {
        Diagnostics.fail(PART, error);
      }
    });
    return Database.writes;
  }

  static limitBytes() {
    return Settings.get().storageLimitMb * 1024 * 1024;
  }

  static enforceLimit() {
    return Database.write(async (database) => {
      const bytes = await Database.readUsage(database);
      if (bytes > Database.limitBytes()) await Database.evict(database, bytes);
    });
  }

  // Deletes the least recently used entries until 10% of the limit is free again.
  static async evict(database, bytes) {
    const transaction = database.transaction([...CACHE_STORES, META_STORE], "readwrite");
    const done = transactionToPromise(transaction);
    const entries = [];
    for (const name of CACHE_STORES) {
      const index = transaction.objectStore(name).index("lastUse");
      await new Promise((resolve, reject) => {
        const request = index.openKeyCursor();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return resolve();
          entries.push({ name, id: cursor.primaryKey, usedAt: cursor.key[0], size: cursor.key[1] });
          cursor.continue();
        };
      });
    }
    entries.sort((a, b) => a.usedAt - b.usedAt);
    const target = Database.limitBytes() * 0.9;
    let remaining = bytes;
    for (const entry of entries) {
      if (remaining <= target) break;
      transaction.objectStore(entry.name).delete(entry.id);
      remaining -= entry.size;
    }
    transaction.objectStore(META_STORE).put({ id: USAGE_ID, bytes: Math.max(0, remaining) });
    await done;
    Database.evicted.emit();
  }

  static async readUsage(database) {
    const record = await requestToPromise(database.transaction(META_STORE).objectStore(META_STORE).get(USAGE_ID));
    return record?.bytes || 0;
  }

  static async getUsageBytes() {
    const database = await Database.open();
    if (!database) return 0;
    await Database.writes;
    return Database.readUsage(database).catch(() => 0);
  }

  static async getMeta(id) {
    const database = await Database.open();
    if (!database) return null;
    try {
      return (await requestToPromise(database.transaction(META_STORE).objectStore(META_STORE).get(id))) || null;
    } catch (error) {
      Diagnostics.fail(PART, error);
      return null;
    }
  }

  static putMeta(record) {
    return Database.write(async (database) => {
      const transaction = database.transaction(META_STORE, "readwrite");
      const done = transactionToPromise(transaction);
      transaction.objectStore(META_STORE).put(record);
      await done;
    });
  }

  static async clear() {
    await Database.write(async (database) => {
      const names = [...CACHE_STORES, META_STORE];
      const transaction = database.transaction(names, "readwrite");
      const done = transactionToPromise(transaction);
      for (const name of names) transaction.objectStore(name).clear();
      await done;
    });
    Database.cleared.emit();
  }
}
