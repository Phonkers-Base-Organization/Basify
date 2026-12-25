import { DAY_MS } from "../constants/time.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { Emitter } from "../utils/emitter.js";
import { Settings } from "./settings.js";

const DATABASE_NAME = "Basify";
// Raise this when the format of saved data changes. Older data is then deleted and rebuilt.
const DATABASE_VERSION = 1;
const CACHE_STORES = ["artists", "albums", "playlists"];
const META_STORE = "meta";
const ALL_STORES = [...CACHE_STORES, META_STORE];
const USAGE_ID = "usage";
const USAGE_INDEX = "lastUse";
// What the database needs for a record besides its content.
const RECORD_OVERHEAD_BYTES = 64;
// How much of the storage limit is still in use after old entries were deleted.
const USAGE_AFTER_EVICTION = 0.9;
const PART = "Saved data";

function toPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Runs `task` with the given stores and waits until all its changes are saved.
async function change(database, storeNames, task) {
  const transaction = database.transaction(storeNames, "readwrite");
  const saved = new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("Transaction was cancelled"));
  });
  const stores = storeNames.map((name) => transaction.objectStore(name));
  const [result] = await Promise.all([task(...stores), saved]);
  return result;
}

function readMeta(database, id) {
  return toPromise(database.transaction(META_STORE).objectStore(META_STORE).get(id));
}

// Approximate size on disk: text outside Latin-1 takes two bytes per character.
function measure(record) {
  const text = JSON.stringify(record);
  // eslint-disable-next-line no-control-regex
  const bytesPerCharacter = /[^\u0000-\u00ff]/.test(text) ? 2 : 1;
  return text.length * bytesPerCharacter + RECORD_OVERHEAD_BYTES;
}

// When each entry of a store was last used and how big it is, without reading its content.
function listEntries(store) {
  return new Promise((resolve, reject) => {
    const entries = [];
    const request = store.index(USAGE_INDEX).openKeyCursor();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(entries);
        return;
      }
      const [usedAt, size] = cursor.key;
      entries.push({ store, id: cursor.primaryKey, usedAt, size });
      cursor.continue();
    };
  });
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
        database.createObjectStore(name, { keyPath: "id" }).createIndex(USAGE_INDEX, ["usedAt", "size"]);
      }
      database.createObjectStore(META_STORE, { keyPath: "id" });
      if (event.oldVersion > 0) Settings.requestUpdateNotice();
    };
    const database = await toPromise(request);
    database.onversionchange = () => database.close();
    Diagnostics.ok(PART);
    return database;
  }

  // Runs a task that reads from the database. Returns `fallback` when that isn't possible.
  static async read(fallback, task) {
    const database = await Database.open();
    if (!database) return fallback;
    try {
      return await task(database);
    } catch (error) {
      Diagnostics.fail(PART, error);
      return fallback;
    }
  }

  // Runs writes one after another, so the usage counter stays correct.
  static write(task) {
    Database.writes = Database.writes.then(() =>
      Database.read(null, async (database) => {
        await task(database);
        Diagnostics.ok(PART);
      }),
    );
    return Database.writes;
  }

  // The saved records by ID. Reading an entry keeps it from being deleted as unused.
  static async getMany(storeName, ids) {
    if (!ids.length) return new Map();
    return Database.read(new Map(), async (database) => {
      const store = database.transaction(storeName).objectStore(storeName);
      const records = (await Promise.all(ids.map((id) => toPromise(store.get(id))))).filter(Boolean);
      Database.putMany(
        storeName,
        records.filter(({ usedAt }) => Date.now() - usedAt > DAY_MS),
      );
      return new Map(records.map((record) => [record.id, record]));
    });
  }

  static putMany(storeName, records) {
    if (!records.length) return Database.writes;
    return Database.write(async (database) => {
      const usage = await change(database, [storeName, META_STORE], async (store, meta) => {
        const usedAt = Date.now();
        let bytes = (await toPromise(meta.get(USAGE_ID)))?.bytes || 0;
        for (const { size: _size, ...content } of records) {
          const size = measure(content);
          const previous = await toPromise(store.get(content.id));
          bytes += size - (previous?.size || 0);
          store.put({ ...content, usedAt, size });
        }
        meta.put({ id: USAGE_ID, bytes });
        return bytes;
      });
      await Database.evictAbove(database, usage);
    });
  }

  static enforceLimit() {
    return Database.write(async (database) => {
      await Database.evictAbove(database, (await readMeta(database, USAGE_ID))?.bytes || 0);
    });
  }

  // Deletes the least recently used entries when the saved data is larger than the storage limit.
  static async evictAbove(database, usage) {
    const limit = Settings.get().storageLimitMb * 1024 * 1024;
    if (usage <= limit) return;
    await change(database, ALL_STORES, async (...stores) => {
      const meta = stores.pop();
      const entries = (await Promise.all(stores.map(listEntries))).flat();
      entries.sort((a, b) => a.usedAt - b.usedAt);
      let bytes = usage;
      for (const { store, id, size } of entries) {
        if (bytes <= limit * USAGE_AFTER_EVICTION) break;
        store.delete(id);
        bytes -= size;
      }
      meta.put({ id: USAGE_ID, bytes: Math.max(0, bytes) });
    });
    Database.evicted.emit();
  }

  static async getUsageBytes() {
    await Database.writes;
    return (await Database.getMeta(USAGE_ID))?.bytes || 0;
  }

  static getMeta(id) {
    return Database.read(null, async (database) => (await readMeta(database, id)) || null);
  }

  static putMeta(record) {
    return Database.write((database) => change(database, [META_STORE], (meta) => meta.put(record)));
  }

  static async clear() {
    await Database.write((database) =>
      change(database, ALL_STORES, (...stores) => stores.forEach((store) => store.clear())),
    );
    Database.cleared.emit();
  }
}
