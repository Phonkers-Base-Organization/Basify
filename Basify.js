(function() {
	// src/models/Country.js
	var FLAG_HEIGHTS = [
		20,
		24,
		40,
		60,
		80,
		120,
		240
	];
	var Country = class Country {
		constructor(countryCode) {
			this.countryCode = String(countryCode).toLowerCase();
		}
		flagImg(useEmojiFlag = true, marginLeft = 0, height = 12, width = 16) {
			const img = document.createElement("img");
			img.src = useEmojiFlag ? `https://flagcdn.com/${width}x${height}/${this.countryCode}.png` : `https://flagcdn.com/h${Country.getClosestFlagHeight(height)}/${this.countryCode}.png`;
			img.alt = this.countryCode;
			img.style.marginLeft = `${marginLeft}px`;
			img.style.verticalAlign = "middle";
			img.style.width = `${width}px`;
			img.style.height = `${height}px`;
			return img;
		}
		static getClosestFlagHeight(height) {
			return FLAG_HEIGHTS.reduce((closest, current) => Math.abs(current - height) < Math.abs(closest - height) ? current : closest);
		}
	};
	// src/models/Artist.js
	var LABEL_PRIORITY = [
		"blocked",
		"warning",
		"unknown",
		"pride",
		"base",
		"approved",
		"noInfo"
	];
	var Artist = class {
		constructor(record) {
			this.id = record.id;
			this.name = record.name || null;
			this.description = record.description || null;
			this.descriptionEn = record.descriptionEn || null;
			this.countries = (record.countries || []).map((code) => new Country(code));
			this.labels = record.labels?.length ? record.labels : ["noInfo"];
			this.updatedAt = record.updatedAt;
		}
		getDominantLabel() {
			return LABEL_PRIORITY.find((label) => this.labels.includes(label)) || "noInfo";
		}
		getDescription(locale) {
			return locale === "uk" ? this.description : this.descriptionEn;
		}
		static recordFromApi(item, updatedAt) {
			return {
				id: item.spotifyId,
				name: item.name || null,
				description: item.description || null,
				descriptionEn: item.descriptionEn || null,
				countries: (item.countries || []).map((country) => country.code),
				labels: (item.listenLabels || []).map((label) => label.name),
				updatedAt
			};
		}
		static notFoundRecord(id, updatedAt) {
			return {
				id,
				countries: [],
				labels: [],
				updatedAt
			};
		}
	};
	// src/utils/emitter.js
	var Emitter = class {
		listeners = /* @__PURE__ */ new Set();
		on(listener) {
			this.listeners.add(listener);
			return () => this.listeners.delete(listener);
		}
		emit(...args) {
			for (const listener of [...this.listeners]) try {
				listener(...args);
			} catch (error) {
				console.error("[Basify] Listener failed:", error);
			}
		}
	};
	// src/spotify/diagnostics.js
	var Diagnostics = class Diagnostics {
		static parts = /* @__PURE__ */ new Map();
		static changed = new Emitter();
		static ok(part) {
			if (Diagnostics.parts.get(part)?.ok) return;
			const wasBroken = Diagnostics.parts.has(part);
			Diagnostics.parts.set(part, {
				ok: true,
				detail: null
			});
			if (wasBroken) console.info(`[Basify] Working again: ${part}`);
			Diagnostics.changed.emit();
		}
		static fail(part, error) {
			const detail = error instanceof Error ? error.message : String(error ?? "Unknown problem");
			const known = Diagnostics.parts.get(part);
			if (known && !known.ok && known.detail === detail) return;
			Diagnostics.parts.set(part, {
				ok: false,
				detail
			});
			console.warn(`[Basify] Not working: ${part}. ${detail}`);
			Diagnostics.changed.emit();
		}
		static list() {
			return [...Diagnostics.parts].map(([part, state]) => ({
				part,
				...state
			}));
		}
	};
	// src/utils/async.js
	var WORKER_CODE = "onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms);";
	var callbacks = /* @__PURE__ */ new Map();
	var worker = null;
	var nextId = 0;
	function getWorker() {
		if (worker) return worker;
		worker = new Worker(URL.createObjectURL(new Blob([WORKER_CODE], { type: "text/javascript" })));
		worker.onmessage = ({ data: id }) => runCallback(id);
		worker.onerror = () => {
			worker = { postMessage: ([id, ms]) => setTimeout(runCallback, ms, id) };
			for (const id of callbacks.keys()) runCallback(id);
		};
		return worker;
	}
	function runCallback(id) {
		const callback = callbacks.get(id);
		callbacks.delete(id);
		callback?.();
	}
	function runAfter(ms, callback) {
		const id = nextId += 1;
		callbacks.set(id, callback);
		try {
			getWorker().postMessage([id, ms]);
		} catch {
			setTimeout(runCallback, ms, id);
		}
		return () => callbacks.delete(id);
	}
	function sleep(ms) {
		return new Promise((resolve) => runAfter(ms, resolve));
	}
	function withTimeout(promise, timeoutMs, name = "Operation") {
		let timer;
		const timeout = new Promise((_, reject) => {
			timer = setTimeout(() => reject(/* @__PURE__ */ new Error(`${name} timed out after ${timeoutMs} ms`)), timeoutMs);
		});
		return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
	}
	function chunk(items, size) {
		const chunks = [];
		for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
		return chunks;
	}
	async function forEachLimit(items, limit, task) {
		const queue = [...items];
		const worker = async () => {
			while (queue.length) await task(queue.shift());
		};
		await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	}
	function normalizeLanguage(locale) {
		const languageCode = String(locale || "").split("-")[0].toLowerCase();
		return languageCode === "uk" || languageCode === "ru" ? "uk" : "en";
	}
	function getSpotifyLanguage() {
		try {
			return normalizeLanguage(Spicetify.Locale.getLocale());
		} catch {
			return "en";
		}
	}
	// src/services/settings.js
	var SETTINGS_KEY = "Basify:settings";
	var LEGACY_KEYS = ["Basify:data"];
	var SETTINGS_VERSION = 3;
	var STORAGE_LIMITS_MB = [
		25,
		50,
		100,
		250
	];
	var POPUP_MODES = [
		"optimised",
		"singular",
		"combined"
	];
	var OLD_POPUP_MODES = {
		grouped: "optimised",
		stack: "singular",
		summary: "combined"
	};
	function createDefaults() {
		return {
			enabled: true,
			locale: getSpotifyLanguage(),
			skipEnabled: true,
			skipBlockedArtists: true,
			skipWarningArtists: false,
			skipUnknownArtists: false,
			popupEnabled: true,
			popupMode: "optimised",
			popupDurationMs: 3500,
			visibleToastLimit: 10,
			emojiFlags: true,
			formatNowPlayingBar: true,
			formatNowPlayingArtistName: true,
			showNowPlayingArtistStatusShape: true,
			showNowPlayingArtistFlags: true,
			showSidebarGlow: true,
			showPlaylistRating: true,
			storageLimitMb: 50
		};
	}
	function clampInteger(value, min, max, fallback) {
		const number = Math.round(Number(value));
		return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
	}
	function sanitize(candidate) {
		const defaults = createDefaults();
		const settings = { ...defaults };
		for (const key of Object.keys(defaults)) if (typeof candidate?.[key] === typeof defaults[key]) settings[key] = candidate[key];
		if (!["en", "uk"].includes(settings.locale)) settings.locale = defaults.locale;
		settings.popupMode = OLD_POPUP_MODES[settings.popupMode] || settings.popupMode;
		if (!POPUP_MODES.includes(settings.popupMode)) settings.popupMode = defaults.popupMode;
		if (!STORAGE_LIMITS_MB.includes(settings.storageLimitMb)) settings.storageLimitMb = defaults.storageLimitMb;
		settings.popupDurationMs = clampInteger(settings.popupDurationMs, 1e3, 6e4, defaults.popupDurationMs);
		settings.visibleToastLimit = clampInteger(settings.visibleToastLimit, 1, 10, 10);
		return settings;
	}
	var Settings = class Settings {
		static changed = new Emitter();
		static current = null;
		static updateNotice = false;
		static get() {
			if (!Settings.current) Settings.load();
			return Settings.current;
		}
		static load() {
			const storage = Spicetify.LocalStorage;
			const saved = Settings.parse(storage.get(SETTINGS_KEY));
			const legacyKeys = LEGACY_KEYS.filter((key) => storage.get(key) != null);
			const outdated = storage.get(SETTINGS_KEY) != null && saved?.version !== SETTINGS_VERSION;
			let source = saved?.settings;
			if (!source && legacyKeys.length) source = Settings.parse(storage.get(legacyKeys[0]))?.settings;
			Settings.current = sanitize(source);
			Settings.updateNotice = Boolean(saved?.updateNotice || legacyKeys.length || outdated);
			if (!saved || legacyKeys.length || outdated) Settings.save();
			for (const key of legacyKeys) {
				storage.remove(key);
				if (storage.get(key) != null) console.warn(`[Basify] Could not delete old data "${key}", trying again next time.`);
			}
			if (legacyKeys.length) Settings.save();
		}
		static parse(rawValue) {
			if (!rawValue) return null;
			try {
				return JSON.parse(rawValue);
			} catch {
				console.warn("[Basify] Saved settings could not be read, using defaults.");
				return null;
			}
		}
		static save() {
			try {
				Spicetify.LocalStorage.set(SETTINGS_KEY, JSON.stringify({
					version: SETTINGS_VERSION,
					updateNotice: Settings.updateNotice,
					settings: Settings.current
				}));
			} catch (error) {
				console.error("[Basify] Settings could not be saved:", error);
			}
		}
		static update(changes) {
			const previous = Settings.get();
			Settings.current = sanitize({
				...previous,
				...changes
			});
			Settings.save();
			const changedKeys = new Set(Object.keys(Settings.current).filter((key) => previous[key] !== Settings.current[key]));
			if (changedKeys.size) Settings.changed.emit(Settings.current, changedKeys);
			return Settings.current;
		}
		static reset() {
			const { enabled, locale } = Settings.get();
			return Settings.update({
				...createDefaults(),
				enabled,
				locale
			});
		}
		static requestUpdateNotice() {
			Settings.get();
			Settings.updateNotice = true;
			Settings.save();
		}
		static dismissUpdateNotice() {
			Settings.updateNotice = false;
			Settings.save();
		}
	};
	// src/services/database.js
	var DATABASE_NAME = "Basify";
	var DATABASE_VERSION = 1;
	var CACHE_STORES = [
		"artists",
		"albums",
		"playlists"
	];
	var META_STORE = "meta";
	var USAGE_ID = "usage";
	var DAY_MS = 864e5;
	var PART$5 = "Saved data";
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
			transaction.onabort = () => reject(transaction.error || /* @__PURE__ */ new Error("Transaction was cancelled"));
		});
	}
	function measure(record) {
		const text = JSON.stringify(record);
		return (/[^\u0000-\u00ff]/.test(text) ? text.length * 2 : text.length) + 64;
	}
	var Database = class Database {
		static cleared = new Emitter();
		static evicted = new Emitter();
		static connection = null;
		static writes = Promise.resolve();
		static open() {
			Database.connection ??= Database.connect().catch((error) => {
				Diagnostics.fail(PART$5, error);
				return null;
			});
			return Database.connection;
		}
		static async connect() {
			const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
			request.onupgradeneeded = (event) => {
				const database = request.result;
				for (const name of [...database.objectStoreNames]) database.deleteObjectStore(name);
				for (const name of CACHE_STORES) database.createObjectStore(name, { keyPath: "id" }).createIndex("lastUse", ["usedAt", "size"]);
				database.createObjectStore(META_STORE, { keyPath: "id" });
				if (event.oldVersion > 0) Settings.requestUpdateNotice();
			};
			const database = await requestToPromise(request);
			database.onversionchange = () => database.close();
			Diagnostics.ok(PART$5);
			return database;
		}
		static async getMany(storeName, ids) {
			const found = /* @__PURE__ */ new Map();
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
				Diagnostics.fail(PART$5, error);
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
					store.put({
						...content,
						usedAt,
						size
					});
				}
				const bytes = ((await requestToPromise(meta.get(USAGE_ID)))?.bytes || 0) + usage;
				meta.put({
					id: USAGE_ID,
					bytes
				});
				await done;
				if (bytes > Database.limitBytes()) await Database.evict(database, bytes);
			});
		}
		static write(task) {
			Database.writes = Database.writes.then(async () => {
				const database = await Database.open();
				if (!database) return;
				try {
					await task(database);
					Diagnostics.ok(PART$5);
				} catch (error) {
					Diagnostics.fail(PART$5, error);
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
						entries.push({
							name,
							id: cursor.primaryKey,
							usedAt: cursor.key[0],
							size: cursor.key[1]
						});
						cursor.continue();
					};
				});
			}
			entries.sort((a, b) => a.usedAt - b.usedAt);
			const target = Database.limitBytes() * .9;
			let remaining = bytes;
			for (const entry of entries) {
				if (remaining <= target) break;
				transaction.objectStore(entry.name).delete(entry.id);
				remaining -= entry.size;
			}
			transaction.objectStore(META_STORE).put({
				id: USAGE_ID,
				bytes: Math.max(0, remaining)
			});
			await done;
			Database.evicted.emit();
		}
		static async readUsage(database) {
			return (await requestToPromise(database.transaction(META_STORE).objectStore(META_STORE).get(USAGE_ID)))?.bytes || 0;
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
				return await requestToPromise(database.transaction(META_STORE).objectStore(META_STORE).get(id)) || null;
			} catch (error) {
				Diagnostics.fail(PART$5, error);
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
	};
	// src/services/phonkersbase.js
	var API_URL = "https://api.phonkersbase.com/api/v1";
	var PART$4 = "PhonkersBase connection";
	var REQUESTS_PER_MINUTE = 50;
	var BUCKET_SIZE = 46;
	var MAX_PARALLEL = 4;
	var TIMEOUT_MS$4 = 15e3;
	var RETRY_DELAYS_MS = [1e3, 4e3];
	var RATE_LIMIT_PAUSE_MS = 1e4;
	var Priority = {
		playing: 0,
		visible: 1,
		playlist: 2,
		background: 3
	};
	var RESERVED_REQUESTS = [
		0,
		4,
		8,
		16
	];
	var PhonkersbaseApi = class PhonkersbaseApi {
		static jobs = [];
		static running = 0;
		static tokens = BUCKET_SIZE;
		static refilledAt = Date.now();
		static pausedUntil = 0;
		static timer = null;
		static fetchArtists(ids, priority) {
			return PhonkersbaseApi.enqueue(`/artist/all?limit=200&locale=${Settings.get().locale}&search=${ids.join(",")}`, priority);
		}
		static fetchArtistPage(offset, priority) {
			return PhonkersbaseApi.enqueue(`/artist/all?limit=200&offset=${offset}&locale=${Settings.get().locale}`, priority);
		}
		static fetchOrganisations(offset, priority) {
			return PhonkersbaseApi.enqueue(`/organisation/all?limit=500&offset=${offset}`, priority);
		}
		static enqueue(path, priority) {
			const job = {
				path,
				priority,
				attempts: 0,
				started: false
			};
			job.promise = new Promise((resolve, reject) => Object.assign(job, {
				resolve,
				reject
			}));
			PhonkersbaseApi.jobs.push(job);
			PhonkersbaseApi.run();
			return job;
		}
		static prioritize(job, priority) {
			if (job.started || priority >= job.priority) return;
			job.priority = priority;
			PhonkersbaseApi.run();
		}
		static refill() {
			const now = Date.now();
			const gained = (now - PhonkersbaseApi.refilledAt) / 6e4 * REQUESTS_PER_MINUTE;
			PhonkersbaseApi.tokens = Math.min(BUCKET_SIZE, PhonkersbaseApi.tokens + gained);
			PhonkersbaseApi.refilledAt = now;
		}
		static run() {
			clearTimeout(PhonkersbaseApi.timer);
			PhonkersbaseApi.refill();
			const pauseMs = PhonkersbaseApi.pausedUntil - Date.now();
			if (pauseMs > 0) {
				PhonkersbaseApi.timer = setTimeout(PhonkersbaseApi.run, pauseMs);
				return;
			}
			while (PhonkersbaseApi.jobs.length) {
				const job = PhonkersbaseApi.jobs.reduce((best, item) => item.priority < best.priority ? item : best);
				const parallelLimit = job.priority === Priority.playing ? 6 : MAX_PARALLEL;
				if (PhonkersbaseApi.running >= parallelLimit) return;
				const needed = 1 + RESERVED_REQUESTS[job.priority];
				if (PhonkersbaseApi.tokens < needed) {
					const waitMs = (needed - PhonkersbaseApi.tokens) / REQUESTS_PER_MINUTE * 6e4;
					PhonkersbaseApi.timer = setTimeout(PhonkersbaseApi.run, waitMs + 20);
					return;
				}
				PhonkersbaseApi.tokens -= 1;
				PhonkersbaseApi.jobs.splice(PhonkersbaseApi.jobs.indexOf(job), 1);
				PhonkersbaseApi.execute(job);
			}
		}
		static async execute(job) {
			job.started = true;
			PhonkersbaseApi.running += 1;
			try {
				job.resolve(await PhonkersbaseApi.send(job.path));
				Diagnostics.ok(PART$4);
			} catch (error) {
				if (error.rateLimited) {
					PhonkersbaseApi.pausedUntil = Date.now() + error.retryAfterMs;
					PhonkersbaseApi.tokens = 0;
				}
				if ((error.rateLimited || error.temporary) && job.attempts < RETRY_DELAYS_MS.length) {
					const delayMs = error.rateLimited ? 0 : RETRY_DELAYS_MS[job.attempts];
					job.attempts += 1;
					PhonkersbaseApi.requeue(job, delayMs);
				} else {
					Diagnostics.fail(PART$4, error);
					job.reject(error);
				}
			} finally {
				PhonkersbaseApi.running -= 1;
				PhonkersbaseApi.run();
			}
		}
		static async requeue(job, delayMs) {
			await sleep(delayMs);
			job.started = false;
			PhonkersbaseApi.jobs.push(job);
			PhonkersbaseApi.run();
		}
		static async send(path) {
			let response;
			try {
				response = await fetch(API_URL + path, {
					headers: { Accept: "application/json" },
					signal: AbortSignal.timeout(TIMEOUT_MS$4)
				});
			} catch (error) {
				throw Object.assign(/* @__PURE__ */ new Error(`No answer (${error.name})`), { temporary: true });
			}
			if (response.status === 429) {
				const seconds = Number(response.headers.get("Retry-After"));
				throw Object.assign(/* @__PURE__ */ new Error("Too many requests"), {
					rateLimited: true,
					retryAfterMs: seconds > 0 ? seconds * 1e3 : RATE_LIMIT_PAUSE_MS
				});
			}
			if (!response.ok) throw Object.assign(/* @__PURE__ */ new Error(`Error ${response.status}`), { temporary: response.status >= 500 });
			const body = await response.json().catch(() => null);
			if (!Array.isArray(body?.items)) throw Object.assign(/* @__PURE__ */ new Error("Unexpected answer"), { temporary: true });
			return body;
		}
	};
	// src/services/artists.js
	var STORE$2 = "artists";
	var FULL_LIST_ID = "fullArtistList";
	var HOUR_MS = 36e5;
	var VISIBLE_MAX_AGE_MS = 24 * HOUR_MS;
	var PLAYLIST_MAX_AGE_MS = 168 * HOUR_MS;
	var FULL_LIST_MAX_AGE_MS = 24 * HOUR_MS;
	var FULL_LIST_THRESHOLD = 2700;
	var ArtistStore = class ArtistStore {
		static changed = new Emitter();
		static artists = /* @__PURE__ */ new Map();
		static inFlight = /* @__PURE__ */ new Map();
		static fullListLoadedAt = null;
		static fullListDownload = null;
		static start() {
			Database.cleared.on(() => {
				ArtistStore.artists.clear();
				ArtistStore.fullListLoadedAt = 0;
			});
			Database.evicted.on(() => ArtistStore.setFullListDate(0));
		}
		static peek(id) {
			return ArtistStore.artists.get(id) || null;
		}
		static async load(ids, { priority = Priority.visible, maxAgeMs = VISIBLE_MAX_AGE_MS, onProgress } = {}) {
			const uniqueIds = [...new Set(ids)].filter(Boolean);
			const notInMemory = uniqueIds.filter((id) => !ArtistStore.artists.has(id));
			if (notInMemory.length) {
				const saved = await Database.getMany(STORE$2, notInMemory);
				for (const [id, record] of saved) if (!ArtistStore.artists.has(id)) ArtistStore.artists.set(id, new Artist(record));
				onProgress?.();
			}
			const missing = uniqueIds.filter((id) => !ArtistStore.artists.has(id));
			const outdated = uniqueIds.filter((id) => {
				const artist = ArtistStore.artists.get(id);
				return artist && Date.now() - artist.updatedAt > maxAgeMs;
			});
			if (missing.length) await ArtistStore.request(missing, priority, onProgress);
			if (outdated.length) ArtistStore.request(outdated, priority >= Priority.playlist ? Priority.background : priority);
			const result = /* @__PURE__ */ new Map();
			for (const id of uniqueIds) {
				const artist = ArtistStore.artists.get(id);
				if (artist) result.set(id, artist);
			}
			return result;
		}
		static async request(ids, priority, onProgress) {
			let remaining = ids;
			if (priority >= Priority.playlist) {
				if (remaining.length > FULL_LIST_THRESHOLD) await ArtistStore.downloadFullList(priority, onProgress);
				remaining = await ArtistStore.resolveFromFullList(remaining);
			}
			const waiting = /* @__PURE__ */ new Set();
			const fresh = [];
			for (const id of remaining) {
				const current = ArtistStore.inFlight.get(id);
				if (current) {
					PhonkersbaseApi.prioritize(current.job, priority);
					waiting.add(current.done);
				} else fresh.push(id);
			}
			for (const part of chunk(fresh, 50)) waiting.add(ArtistStore.requestBatch(part, priority));
			await Promise.all([...waiting].map((done) => done.then(() => onProgress?.())));
		}
		static requestBatch(ids, priority) {
			const job = PhonkersbaseApi.fetchArtists(ids, priority);
			const done = job.promise.then(({ items }) => {
				const updatedAt = Date.now();
				const records = new Map(ids.map((id) => [id, Artist.notFoundRecord(id, updatedAt)]));
				for (const item of items) if (records.has(item.spotifyId)) records.set(item.spotifyId, Artist.recordFromApi(item, updatedAt));
				ArtistStore.save([...records.values()]);
			}, () => {}).finally(() => ids.forEach((id) => ArtistStore.inFlight.delete(id)));
			ids.forEach((id) => ArtistStore.inFlight.set(id, {
				job,
				done
			}));
			return done;
		}
		static save(records) {
			for (const record of records) ArtistStore.artists.set(record.id, new Artist(record));
			Database.putMany(STORE$2, records);
			ArtistStore.changed.emit(new Set(records.map((record) => record.id)));
		}
		static async getFullListDate() {
			ArtistStore.fullListLoadedAt ??= (await Database.getMeta(FULL_LIST_ID))?.loadedAt || 0;
			return ArtistStore.fullListLoadedAt;
		}
		static setFullListDate(loadedAt) {
			ArtistStore.fullListLoadedAt = loadedAt;
			return Database.putMeta({
				id: FULL_LIST_ID,
				loadedAt
			});
		}
		static async resolveFromFullList(ids) {
			const loadedAt = await ArtistStore.getFullListDate();
			if (Date.now() - loadedAt > FULL_LIST_MAX_AGE_MS) return ids;
			const absent = [];
			const remaining = [];
			for (const id of ids) {
				const artist = ArtistStore.artists.get(id);
				if (!artist) absent.push(Artist.notFoundRecord(id, loadedAt));
				else if (artist.updatedAt < loadedAt) remaining.push(id);
			}
			if (absent.length) ArtistStore.save(absent);
			return remaining;
		}
		static downloadFullList(priority, onProgress) {
			ArtistStore.fullListDownload ??= ArtistStore.runFullListDownload(priority, onProgress).finally(() => {
				ArtistStore.fullListDownload = null;
			});
			return ArtistStore.fullListDownload;
		}
		static async runFullListDownload(priority, onProgress) {
			if (Date.now() - await ArtistStore.getFullListDate() < FULL_LIST_MAX_AGE_MS) return;
			const seen = /* @__PURE__ */ new Set();
			const savePage = ({ items }) => {
				const updatedAt = Date.now();
				items.forEach((item) => seen.add(item.id));
				ArtistStore.save(items.filter((item) => item.spotifyId).map((item) => Artist.recordFromApi(item, updatedAt)));
				onProgress?.();
			};
			try {
				const startedAt = Date.now();
				const firstPage = await PhonkersbaseApi.fetchArtistPage(0, priority).promise;
				savePage(firstPage);
				const total = firstPage.info?.total || 0;
				const pages = [];
				for (let offset = 200; offset < total; offset += 200) pages.push(PhonkersbaseApi.fetchArtistPage(offset, priority).promise.then(savePage));
				await Promise.all(pages);
				if (seen.size >= total) await ArtistStore.setFullListDate(startedAt);
			} catch (error) {
				Diagnostics.fail("Full artist list", error);
			}
		}
	};
	// src/spotify/dom.js
	var Selectors = {
		nowPlayingBar: ".Root__now-playing-bar",
		nowPlayingBarTrack: ".main-nowPlayingBar-left",
		rightSidebar: ".Root__right-sidebar",
		rightSidebarPanel: ".Root__right-sidebar aside",
		trackHeader: ".main-trackInfo-overlay",
		mainView: ".main-view-container",
		trackRow: "[role=\"row\"]",
		rowBadges: ".main-trackList-rowBadges",
		rowTitle: ".main-trackList-rowTitle",
		rowIndex: ".main-trackList-rowSectionIndex",
		pageHeader: ".main-entityHeader-container",
		pageHeaderText: ".main-entityHeader-headerText",
		pageHeaderTitle: ".main-entityHeader-title",
		pageHeaderImage: "[data-testid=\"background-image\"]",
		artistLink: "a[href^=\"/artist/\"]",
		albumLink: "a[href^=\"/album/\"]"
	};
	var MAX_FIBER_STEPS = 12;
	var TRACK_URI = /^spotify:(track|local|episode):/;
	function getLinkId(link) {
		return link.getAttribute("href").split("/")[2]?.split("?")[0] || null;
	}
	function getNowPlayingArtistLinks() {
		return [Selectors.nowPlayingBarTrack, `${Selectors.rightSidebar} ${Selectors.trackHeader}`].flatMap((area) => [...document.querySelectorAll(area)].flatMap((element) => [...element.querySelectorAll(Selectors.artistLink)]));
	}
	function getTrackRows() {
		return document.querySelectorAll(`${Selectors.mainView} ${Selectors.trackRow}`);
	}
	function getRowTrackUri(row) {
		const element = row.firstElementChild;
		if (!element) return null;
		const key = Object.keys(element).find((name) => name.startsWith("__reactFiber$"));
		let fiber = key && element[key];
		for (let step = 0; fiber && step < MAX_FIBER_STEPS; step++) {
			const uri = fiber.memoizedProps?.uri;
			if (typeof uri === "string" && TRACK_URI.test(uri)) return uri;
			fiber = fiber.return;
		}
		return null;
	}
	function getPageHeaderText() {
		const text = document.querySelector(`${Selectors.mainView} ${Selectors.pageHeader} ${Selectors.pageHeaderText}`);
		return text?.querySelector(Selectors.pageHeaderTitle) ? text : null;
	}
	function getGrowingHeaderCss(addedElementSelector) {
		const header = `${Selectors.pageHeader}:has(${addedElementSelector})`;
		const text = Selectors.pageHeaderText;
		return `
    ${header} { height: auto !important; min-height: 40vh !important; max-height: none !important; padding-top: 24px !important; }
    ${header}.main-entityHeader-containerNormal { min-height: max(min(30vh, var(--fluid-height, 0px)), var(--min-fluid-height, 186px)) !important; }
    ${header} :is(${text}, :has(> ${text}), :has(> * > ${text})) { height: auto !important; max-height: none !important; }
  `;
	}
	// src/spotify/domWatcher.js
	var DomWatcher = class DomWatcher {
		static handlers = /* @__PURE__ */ new Set();
		static scheduled = false;
		static start() {
			new MutationObserver(DomWatcher.schedule).observe(document.body, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ["href"]
			});
			DomWatcher.schedule();
		}
		static add(handler) {
			DomWatcher.handlers.add(handler);
			DomWatcher.schedule();
		}
		static schedule() {
			if (DomWatcher.scheduled) return;
			DomWatcher.scheduled = true;
			const run = () => {
				if (!DomWatcher.scheduled) return;
				DomWatcher.scheduled = false;
				for (const handler of DomWatcher.handlers) try {
					handler();
				} catch (error) {
					console.error("[Basify] Page update failed:", error);
				}
			};
			requestAnimationFrame(run);
			runAfter(250, run);
		}
	};
	// src/spotify/navigation.js
	function getCurrentPage() {
		const [, type, id, ...rest] = (Spicetify.Platform.History.location?.pathname || "").split("/");
		return {
			type: type || "home",
			id: id || null,
			isMainPage: rest.filter(Boolean).length === 0
		};
	}
	function onNavigate(listener) {
		Spicetify.Platform.History.listen(() => listener(getCurrentPage()));
	}
	function openPage(path) {
		Spicetify.Platform.History.push(path);
	}
	// src/locales/index.js
	var BasifyLocales = {
		en: {
			settingsTitle: "Basify Settings",
			language: "Language",
			locale: "Locale",
			localeDescription: "Choose the language used in Basify settings and popup messages.",
			skipping: "Skipping",
			skipTracks: "Skip tracks",
			skipTracksDescription: "Automatically skip tracks based on the selected filters below.",
			skipStatusFilter: "Skip filters",
			blocked: "Blocked",
			blockedDescription: "Skip blocked artists and tracks released by blocked distributors.",
			warning: "Warning",
			warningDescription: "Skip artists with a warning trust label.",
			unknown: "Unknown",
			unknownDescription: "Skip artists whose country of origin is not confirmed. This does not affect artists that are not in Phonkersbase.",
			popup: "Popup",
			showSkipPopup: "Show skip popup",
			showSkipPopupDescription: "Show a notification when Basify skips a track.",
			popupDuration: "Popup duration",
			popupDurationDescription: "How long each skip popup stays visible, in seconds.",
			visiblePopupLimit: "Visible popup limit",
			visiblePopupLimitDescription: "Maximum number of skip popups visible at once.",
			useEmojiFlags: "Use emoji flags",
			useEmojiFlagsDescription: "Display country flags as emojis instead of flat rectangular icons.",
			nowPlaying: "Playing track",
			highlightNowPlayingBar: "Highlight now playing bar",
			highlightNowPlayingBarDescription: "Change the now playing bar background based on the current track's trust level, using all artists and the distributor.",
			formatArtistNames: "Color artist names",
			formatArtistNamesDescription: "Color artist names by trust level in the playing bar, the right sidebar and track lists.",
			showStatusShapes: "Show status shapes",
			showStatusShapesDescription: "Show a small shape next to each artist: a square for blocked, a triangle for warnings, a circle for approved, and so on.",
			showArtistFlags: "Show artist flags",
			showArtistFlagsDescription: "Show country flags next to artist names in the playing bar and the right sidebar.",
			playlistRating: "Playlist Safety",
			showPlaylistRating: "Show playlist safety rating",
			showPlaylistRatingDescription: "Show how many tracks of a playlist are not blocked by your skip filters.",
			storage: "Storage",
			storageLimit: "Storage limit",
			storageLimitDescription: "How much disk space saved artists, labels and playlists may use. When it is full, the data you haven't used for the longest time is deleted first.",
			savedData: "Saved data",
			savedDataDescription: "{used} MB of {limit} MB used. Clearing it doesn't change your settings.",
			clearCache: "Clear cache",
			cacheCleared: "Basify cache cleared",
			resetButton: "Reset",
			artistNames: "Artist names",
			showSidebarGlow: "Right sidebar glow",
			showSidebarGlowDescription: "Show a thin glow in the track's trust color along the edges of the right sidebar.",
			megabytes: "{amount} MB",
			resetSettings: "Reset settings",
			resetSettingsDescription: "Return all settings except the language to their defaults. Saved data stays.",
			diagnostics: "Diagnostics",
			notWorking: "Not working",
			settingsResetNotification: "Basify settings have been reset",
			poweredBy: "Powered by",
			allInformationTakenFrom: "All information is taken from the database at:",
			createdBy: "Created by",
			trust: {
				pride: "Our pride",
				base: "Based",
				approved: "You can listen",
				warning: "Be careful",
				blocked: "Don't listen",
				unknown: "Origin not confirmed",
				noInfo: "No artist info",
				blockedDistributor: "Blocked distributor"
			},
			unknownOrigin: "Unknown origin",
			trackSkipped: "Track skipped",
			unknownTrack: "Unknown track",
			unknownArtist: "Unknown artist",
			trackBlocked: "Track blocked",
			tracksSkipped: "Tracks skipped: {count}",
			nothingToPlay: "Nothing to play",
			nothingToPlayDescription: "Every track here is blocked by your skip filters.",
			updated: "Basify was updated",
			updatedDescription: "Some of your settings may have been corrupted or reset, so please double-check them.",
			openSettings: "Open settings",
			close: "Close",
			popupMode: "Popup style",
			popupModeDescription: "Optimised merges skips in a row into one list when there are more than the visible popup limit. Singular shows a popup for every track. Combined always uses one list.",
			popupModes: {
				optimised: "Optimised",
				singular: "Singular",
				combined: "Combined"
			},
			rating: {
				good: "Good",
				mild: "Mild",
				bad: "Bad",
				noFilters: "No filters selected",
				noFiltersHint: "Turn on a skip filter in Basify settings.",
				checking: "Checking tracks…",
				unavailable: "Not available",
				progress: "Checked {checked} of {total} tracks",
				summary: "{blocked} of {total} tracks blocked",
				tracks: "Tracks",
				blockedArtists: "With blocked artists",
				blockedDistributors: "From blocked distributors",
				warning: "With a warning",
				unknown: "Origin not confirmed",
				noInfo: "Without information",
				notChecked: "Not checked"
			}
		},
		uk: {
			settingsTitle: "Налаштування Basify",
			language: "Мова",
			locale: "Мова інтерфейсу",
			localeDescription: "Оберіть мову для налаштувань Basify і сповіщень.",
			skipping: "Пропуск треків",
			skipTracks: "Пропускати треки",
			skipTracksDescription: "Автоматично пропускати треки за вибраними нижче фільтрами.",
			skipStatusFilter: "Фільтри пропуску",
			blocked: "Заблоковані",
			blockedDescription: "Пропускати заблокованих артистів і треки, випущені заблокованими дистрибʼюторами.",
			warning: "Попередження",
			warningDescription: "Пропускати артистів із міткою довіри «Будь обережний».",
			unknown: "Невідомі",
			unknownDescription: "Пропускати артистів, країна походження яких не підтверджена. Це не впливає на артистів, яких немає у Phonkersbase.",
			popup: "Сповіщення",
			showSkipPopup: "Показувати сповіщення про пропуск",
			showSkipPopupDescription: "Показувати сповіщення, коли Basify пропускає трек.",
			popupDuration: "Тривалість сповіщення",
			popupDurationDescription: "Скільки секунд кожне сповіщення про пропуск залишається видимим.",
			visiblePopupLimit: "Ліміт видимих сповіщень",
			visiblePopupLimitDescription: "Максимальна кількість сповіщень про пропуск, видимих одночасно.",
			useEmojiFlags: "Використовувати емодзі-прапори",
			useEmojiFlagsDescription: "Показувати прапори країн як емодзі замість пласких прямокутних іконок.",
			nowPlaying: "Поточний трек",
			highlightNowPlayingBar: "Підсвічувати панель поточного треку",
			highlightNowPlayingBarDescription: "Змінювати фон панелі поточного треку відповідно до рівня довіри треку, враховуючи всіх артистів і дистрибʼютора.",
			formatArtistNames: "Забарвлювати імена артистів",
			formatArtistNamesDescription: "Забарвлювати імена артистів за рівнем довіри на панелі відтворення, у правій бічній панелі та в списках треків.",
			showStatusShapes: "Показувати позначки статусу",
			showStatusShapesDescription: "Показувати маленьку позначку біля кожного артиста: квадрат для заблокованих, трикутник для попереджень, коло для схвалених тощо.",
			showArtistFlags: "Показувати прапори артистів",
			showArtistFlagsDescription: "Показувати прапори країн біля імен артистів на панелі відтворення та в правій бічній панелі.",
			playlistRating: "Безпека плейлиста",
			showPlaylistRating: "Показувати рейтинг безпеки плейлиста",
			showPlaylistRatingDescription: "Показувати, яка частка треків плейлиста не заблокована вашими фільтрами пропуску.",
			storage: "Сховище",
			storageLimit: "Ліміт сховища",
			storageLimitDescription: "Скільки місця на диску можуть займати збережені артисти, лейбли та плейлисти. Коли місце закінчується, першими видаляються дані, які найдовше не використовувалися.",
			savedData: "Збережені дані",
			savedDataDescription: "Використано {used} МБ із {limit} МБ. Очищення не змінює ваших налаштувань.",
			clearCache: "Очистити кеш",
			cacheCleared: "Кеш Basify очищено",
			resetButton: "Скинути",
			artistNames: "Імена артистів",
			showSidebarGlow: "Світіння правої бічної панелі",
			showSidebarGlowDescription: "Показувати тонке світіння кольору рівня довіри треку вздовж країв правої бічної панелі.",
			megabytes: "{amount} МБ",
			resetSettings: "Скинути налаштування",
			resetSettingsDescription: "Повернути всі налаштування, крім мови, до стандартних. Збережені дані залишаться.",
			diagnostics: "Діагностика",
			notWorking: "Не працює",
			parts: {
				"Saved data": "Збережені дані",
				"PhonkersBase connection": "Зʼєднання з PhonkersBase",
				"Distributor list": "Список дистрибʼюторів",
				"Full artist list": "Повний список артистів",
				"Album labels (bulk)": "Лейбли альбомів (групою)",
				"Album labels (one by one)": "Лейбли альбомів (по одному)",
				"Track details": "Дані про треки",
				"Track rows": "Рядки треків",
				"Artist page": "Сторінка артиста",
				"Playlist rating": "Рейтинг плейлиста",
				Popups: "Спливаючі сповіщення",
				"Playing track": "Поточний трек",
				Skipping: "Пропуск треків",
				"Play buttons": "Кнопки відтворення",
				"Settings button": "Кнопка налаштувань",
				"Page updates": "Оновлення сторінок",
				"Update notice": "Повідомлення про оновлення",
				"Removing tracks from the play queue": "Видалення треків із черги",
				"Checking play commands": "Перевірка команд відтворення"
			},
			settingsResetNotification: "Налаштування Basify скинуто",
			poweredBy: "За підтримки",
			allInformationTakenFrom: "Усю інформацію взято з бази даних:",
			createdBy: "Створив",
			trust: {
				pride: "Наша гордість",
				base: "Базований",
				approved: "Можеш слухати",
				warning: "Будь обережний",
				blocked: "Не слухай це",
				unknown: "Походження не підтверджено",
				noInfo: "Немає інформації про артиста",
				blockedDistributor: "Заблокований дистрибʼютор"
			},
			unknownOrigin: "Невідоме походження",
			trackSkipped: "Трек пропущено",
			unknownTrack: "Невідомий трек",
			unknownArtist: "Невідомий артист",
			trackBlocked: "Трек заблоковано",
			tracksSkipped: "Пропущено треків: {count}",
			nothingToPlay: "Немає що відтворити",
			nothingToPlayDescription: "Усі треки тут заблоковані вашими фільтрами пропуску.",
			updated: "Basify оновлено",
			updatedDescription: "Деякі ваші налаштування могли пошкодитися або скинутися, тому перевірте їх, будь ласка.",
			openSettings: "Відкрити налаштування",
			close: "Закрити",
			popupMode: "Стиль сповіщень",
			popupModeDescription: "«Оптимізовані» обʼєднують пропуски поспіль в один список, коли їх більше за ліміт видимих сповіщень. «Окремі» показують кожен трек у своєму сповіщенні. «Обʼєднані» завжди використовують один список.",
			popupModes: {
				optimised: "Оптимізовані",
				singular: "Окремі",
				combined: "Обʼєднані"
			},
			rating: {
				good: "Добре",
				mild: "Помірно",
				bad: "Погано",
				noFilters: "Фільтри не вибрано",
				noFiltersHint: "Увімкніть фільтр пропуску в налаштуваннях Basify.",
				checking: "Перевірка треків…",
				unavailable: "Недоступно",
				progress: "Перевірено треків: {checked} з {total}",
				summary: "Заблоковано треків: {blocked} з {total}",
				tracks: "Треки",
				blockedArtists: "Із заблокованими артистами",
				blockedDistributors: "Від заблокованих дистрибʼюторів",
				warning: "З попередженням",
				unknown: "Походження не підтверджено",
				noInfo: "Без інформації",
				notChecked: "Не перевірено"
			}
		}
	};
	var DEFAULT_LOCALE = "en";
	var COUNTRY_NAMES = {
		ru: {
			en: "russia",
			uk: "росія"
		},
		by: {
			en: "belarus",
			uk: "білорусь"
		},
		"gb-eng": {
			en: "England",
			uk: "Англія"
		},
		"gb-nir": {
			en: "Northern Ireland",
			uk: "Північна Ірландія"
		},
		"gb-sct": {
			en: "Scotland",
			uk: "Шотландія"
		},
		"gb-wls": {
			en: "Wales",
			uk: "Уельс"
		}
	};
	var regionNames = /* @__PURE__ */ new Map();
	function lookUp(dictionary, key) {
		return key.split(".").reduce((value, part) => value?.[part], dictionary);
	}
	var BasifyI18n = class BasifyI18n {
		static getLocale() {
			return Settings.get().locale;
		}
		static t(key, values = {}) {
			return (lookUp(BasifyLocales[BasifyI18n.getLocale()], key) ?? lookUp(BasifyLocales[DEFAULT_LOCALE], key) ?? key).replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
		}
		static partName(part) {
			return BasifyLocales[BasifyI18n.getLocale()].parts?.[part] ?? part;
		}
		static countryName(countryCode) {
			const locale = BasifyI18n.getLocale();
			const customName = COUNTRY_NAMES[countryCode.toLowerCase()]?.[locale];
			if (customName) return customName;
			try {
				if (!regionNames.has(locale)) regionNames.set(locale, new Intl.DisplayNames([locale], { type: "region" }));
				return regionNames.get(locale).of(countryCode.toUpperCase());
			} catch {
				return countryCode.toUpperCase();
			}
		}
	};
	// src/constants/icons.js
	var crownSvg = `<svg width="20" height="20" viewBox="0 0 16 17" style="margin-left:6px; box-sizing:content-box;" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M8 4.5L10.6667 8.5L14 5.83333L12.6667 12.5H3.33333L2 5.83333L5.33333 8.5L8 4.5Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
	var thumbsUpSvg = `<svg width="20" height="20" viewBox="0 0 16 17" style="margin-left:6px; box-sizing:content-box;" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M8.66671 2.5C9.17685 2.49997 9.66772 2.69488 10.0389 3.04486C10.41 3.39483 10.6334 3.8734 10.6634 4.38267L10.6667 4.5V7.16667H12C12.4901 7.16659 12.9632 7.34645 13.3294 7.67212C13.6956 7.99779 13.9295 8.4466 13.9867 8.93333L13.9967 9.04933L14 9.16667L13.9867 9.29733L13.316 12.652C13.062 13.736 12.3147 14.516 11.4427 14.5053L11.3334 14.5H6.00004C5.83675 14.5 5.67915 14.44 5.55713 14.3315C5.4351 14.223 5.35715 14.0735 5.33804 13.9113L5.33337 13.8333L5.33404 7.476C5.33416 7.35909 5.36502 7.24427 5.42353 7.14305C5.48203 7.04184 5.56613 6.95779 5.66737 6.89933C5.95166 6.73515 6.19112 6.50346 6.3646 6.22475C6.53808 5.94605 6.64024 5.6289 6.66204 5.30133L6.66671 5.16667V4.5C6.66671 3.96957 6.87742 3.46086 7.25249 3.08579C7.62757 2.71071 8.13627 2.5 8.66671 2.5Z"/><path d="M3.33337 7.16675C3.49666 7.16677 3.65426 7.22672 3.77629 7.33522C3.89831 7.44373 3.97627 7.59325 3.99537 7.75541L4.00004 7.83341V13.8334C4.00002 13.9967 3.94007 14.1543 3.83156 14.2763C3.72306 14.3984 3.57354 14.4763 3.41137 14.4954L3.33337 14.5001H2.66671C2.33032 14.5002 2.00633 14.3731 1.75968 14.1444C1.51302 13.9157 1.36194 13.6022 1.33671 13.2667L1.33337 13.1667V8.50008C1.33327 8.1637 1.46031 7.8397 1.68904 7.59305C1.91777 7.3464 2.23127 7.19531 2.56671 7.17008L2.66671 7.16675H3.33337Z"/></svg>`;
	var starSvg = `<svg width="20" height="20" viewBox="0 0 16 17" style="margin-left:6px; box-sizing:content-box;" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M5.4953 5.39328L1.24197 6.00995L1.16663 6.02528C1.05259 6.05556 0.948629 6.11555 0.865361 6.19915C0.782092 6.28274 0.722502 6.38694 0.692674 6.5011C0.662847 6.61526 0.663851 6.73529 0.695584 6.84893C0.727318 6.96257 0.788644 7.06576 0.873299 7.14795L3.95463 10.1473L3.22797 14.3839L3.2193 14.4573C3.21232 14.5752 3.23681 14.6929 3.29027 14.7983C3.34372 14.9037 3.42422 14.9929 3.52352 15.057C3.62282 15.121 3.73736 15.1575 3.8554 15.1627C3.97344 15.1679 4.09074 15.1416 4.1953 15.0866L7.9993 13.0866L11.7946 15.0866L11.8613 15.1173C11.9713 15.1606 12.0909 15.1739 12.2078 15.1558C12.3247 15.1377 12.4346 15.0888 12.5264 15.0141C12.6181 14.9395 12.6883 14.8418 12.7299 14.731C12.7714 14.6203 12.7827 14.5005 12.7626 14.3839L12.0353 10.1473L15.118 7.14728L15.17 7.09062C15.2442 6.99913 15.2929 6.88958 15.3111 6.77315C15.3293 6.65671 15.3162 6.53753 15.2734 6.42777C15.2305 6.318 15.1592 6.22157 15.067 6.14829C14.9747 6.07501 14.8646 6.02751 14.748 6.01062L10.4946 5.39328L8.5933 1.53995C8.53828 1.4283 8.45311 1.33429 8.34742 1.26855C8.24174 1.20281 8.11976 1.16797 7.9953 1.16797C7.87084 1.16797 7.74886 1.20281 7.64317 1.26855C7.53749 1.33429 7.45231 1.4283 7.3973 1.53995L5.4953 5.39328Z"/></svg>`;
	var warningSvg = `<svg width="20" height="20" viewBox="0 0 16 17" style="margin-left:6px; box-sizing:content-box;" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M11.3334 2.72676C12.3468 3.31188 13.1884 4.15348 13.7736 5.16695C14.3587 6.18042 14.6667 7.33005 14.6667 8.5003C14.6667 9.67055 14.3586 10.8202 13.7735 11.8336C13.1884 12.8471 12.3468 13.6887 11.3333 14.2738C10.3198 14.8589 9.17019 15.1669 7.99993 15.1669C6.82968 15.1669 5.68005 14.8588 4.6666 14.2737C3.65314 13.6886 2.81157 12.8469 2.22646 11.8335C1.64136 10.82 1.33334 9.67034 1.33337 8.50009L1.33671 8.28409C1.37404 7.13275 1.70907 6.01073 2.30913 5.02742C2.90919 4.04411 3.75381 3.23306 4.76064 2.67335C5.76746 2.11363 6.90214 1.82436 8.05404 1.83372C9.20595 1.84308 10.3358 2.15076 11.3334 2.72676ZM8.00004 10.5001C7.82323 10.5001 7.65366 10.5703 7.52864 10.6954C7.40361 10.8204 7.33337 10.9899 7.33337 11.1668V11.1734C7.33337 11.3502 7.40361 11.5198 7.52864 11.6448C7.65366 11.7699 7.82323 11.8401 8.00004 11.8401C8.17685 11.8401 8.34642 11.7699 8.47144 11.6448C8.59647 11.5198 8.66671 11.3502 8.66671 11.1734V11.1668C8.66671 10.9899 8.59647 10.8204 8.47144 10.6954C8.34642 10.5703 8.17685 10.5001 8.00004 10.5001ZM8.00004 5.83342C7.82323 5.83342 7.65366 5.90366 7.52864 6.02869C7.40361 6.15371 7.33337 6.32328 7.33337 6.50009V9.16676C7.33337 9.34357 7.40361 9.51314 7.52864 9.63816C7.65366 9.76319 7.82323 9.83342 8.00004 9.83342C8.17685 9.83342 8.34642 9.76319 8.47144 9.63816C8.59647 9.51314 8.66671 9.34357 8.66671 9.16676V6.50009C8.66671 6.32328 8.59647 6.15371 8.47144 6.02869C8.34642 5.90366 8.17685 5.83342 8.00004 5.83342Z"/></svg>`;
	var banSvg = `<svg width="20" height="20" viewBox="0 0 16 17" style="margin-left:6px; box-sizing:content-box;" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 8.5C2 9.28793 2.15519 10.0681 2.45672 10.7961C2.75825 11.5241 3.20021 12.1855 3.75736 12.7426C4.31451 13.2998 4.97595 13.7417 5.7039 14.0433C6.43185 14.3448 7.21207 14.5 8 14.5C8.78793 14.5 9.56815 14.3448 10.2961 14.0433C11.0241 13.7417 11.6855 13.2998 12.2426 12.7426C12.7998 12.1855 13.2417 11.5241 13.5433 10.7961C13.8448 10.0681 14 9.28793 14 8.5C14 7.71207 13.8448 6.93185 13.5433 6.2039C13.2417 5.47595 12.7998 4.81451 12.2426 4.25736C11.6855 3.70021 11.0241 3.25825 10.2961 2.95672C9.56815 2.65519 8.78793 2.5 8 2.5C7.21207 2.5 6.43185 2.65519 5.7039 2.95672C4.97595 3.25825 4.31451 3.70021 3.75736 4.25736C3.20021 4.81451 2.75825 5.47595 2.45672 6.2039C2.15519 6.93185 2 7.71207 2 8.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.2427 4.25732L3.75732 12.7427" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
	var unknownSvg = `<svg width="20" height="20" viewBox="0 0 16 17" style="margin-left:6px; box-sizing:content-box;" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M13.9833 8.05342C13.8892 6.79321 13.3995 5.5949 12.5842 4.62938C11.7688 3.66386 10.6695 2.98043 9.44281 2.67655C8.21617 2.37266 6.9249 2.46384 5.75313 2.93708C4.58136 3.41032 3.58893 4.24145 2.91736 5.31196C2.24579 6.38247 1.92937 7.6377 2.01323 8.89863C2.09709 10.1596 2.57694 11.3618 3.38435 12.334C4.19176 13.3061 5.28551 13.9985 6.50963 14.3124C7.73375 14.6263 9.02573 14.5457 10.2013 14.0821M2.40002 6.5H13.6M2.40002 10.5H9.00002M7.66665 2.5C6.54354 4.29974 5.94812 6.37858 5.94812 8.5C5.94812 10.6214 6.54354 12.7003 7.66665 14.5M8.33337 2.5C9.51917 4.39925 10.1154 6.60736 10.0467 8.84533M9.34271 12.4473C9.07635 13.1638 8.73818 13.8516 8.33337 14.5M12.6666 15.1667V15.1734M12.6666 13.1668C12.9655 13.1658 13.2554 13.0646 13.4899 12.8794C13.7245 12.6942 13.8901 12.4356 13.9603 12.1451C14.0305 11.8546 14.0013 11.5489 13.8772 11.2771C13.7531 11.0052 13.5414 10.7828 13.276 10.6454C13.0107 10.5096 12.7074 10.4674 12.4152 10.5259C12.123 10.5844 11.8592 10.74 11.6666 10.9674" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
	var settingsSvg = `<svg class="basify-topbar-settings-icon" role="img" width="48" height="48" viewBox="0 0 84 84" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="84" height="84" rx="42" fill="var(--basify-settings-button-bg, var(--background-elevated-base, #1f1f1f))"/><path fill-rule="evenodd" clip-rule="evenodd" d="M58.001 54.917C58.6911 54.9173 59.251 55.4768 59.251 56.167V57.5918C59.9754 57.7975 60.6435 58.1807 61.1924 58.7139L62.4307 58C63.0284 57.6551 63.7924 57.8605 64.1377 58.458C64.4829 59.0559 64.2785 59.8208 63.6807 60.166L62.4443 60.8789C62.5361 61.2424 62.584 61.6188 62.584 62C62.584 62.3806 62.5358 62.7562 62.4443 63.1191L63.6816 63.834C64.2796 64.179 64.4846 64.944 64.1396 65.542C63.7945 66.1395 63.0304 66.3448 62.4326 66L61.1934 65.2852C60.6435 65.819 59.9759 66.2023 59.251 66.4082V67.833C59.251 68.5232 58.6911 69.0827 58.001 69.083C57.3106 69.083 56.751 68.5234 56.751 67.833V66.4082C56.0258 66.2025 55.3571 65.82 54.8076 65.2861L53.5723 66C52.9744 66.3447 52.2092 66.1397 51.8643 65.542C51.5195 64.9442 51.7247 64.1791 52.3223 63.834L53.5557 63.1221C53.4638 62.7582 53.417 62.3815 53.417 62C53.417 61.6181 53.4636 61.241 53.5557 60.877L52.3223 60.166C51.7247 59.8209 51.5195 59.0558 51.8643 58.458C52.2092 57.8603 52.9744 57.6553 53.5723 58L54.8076 58.7129C55.357 58.1794 56.0261 57.7973 56.751 57.5918V56.167C56.751 55.4766 57.3106 54.917 58.001 54.917ZM58 59.917C57.4477 59.9171 56.9179 60.1369 56.5273 60.5273C56.1367 60.918 55.917 61.4476 55.917 62C55.917 62.5525 56.1366 63.0829 56.5273 63.4736C56.9157 63.8618 57.4414 64.0805 57.9902 64.083H58.0098C58.5586 64.0803 59.0854 63.8619 59.4736 63.4736C59.8642 63.083 60.084 62.5524 60.084 62C60.0839 61.4478 59.864 60.9179 59.4736 60.5273C59.083 60.1368 58.5524 59.9171 58 59.917Z" fill="var(--basify-settings-button-icon, var(--spice-subtext, #a5a5a5))"/><path fill-rule="evenodd" clip-rule="evenodd" d="M33.0996 38.7129C34.49 36.403 36.2207 34.6201 38.29 33.3633C40.3593 32.1065 42.6869 31.4776 45.2734 31.4775C47.9571 31.4775 50.334 32.1233 52.4033 33.4141C54.4727 34.671 56.0899 36.4547 57.2539 38.7646C58.4179 41.0406 59 43.7074 59 46.7646C59 48.6513 58.7727 50.3989 58.3193 52.0078C58.2133 52.0045 58.1069 52 58 52C52.5568 52 48.1315 56.349 48.0049 61.7617C47.1328 61.9188 46.2223 62 45.2734 62C42.6869 61.9999 40.3593 61.371 38.29 60.1143C36.35 58.9359 34.7075 57.3103 33.3643 55.2363L33.0996 54.8154V61.2354H25V22H33.0996V38.7129ZM43.043 38.1016C41.5234 38.1016 40.0845 38.4755 38.7266 39.2227C37.3685 39.936 36.1714 40.9554 35.1367 42.2803C34.1344 43.5711 33.3427 45.0662 32.7607 46.7646C33.3427 48.4628 34.1345 49.9574 35.1367 51.248C36.1714 52.5389 37.3685 53.5583 38.7266 54.3057C40.0845 55.0189 41.5234 55.376 43.043 55.376C44.5302 55.3759 45.8556 55.0189 47.0195 54.3057C48.1836 53.5583 49.0896 52.5389 49.7363 51.248C50.4152 49.9573 50.7548 48.4629 50.7549 46.7646C50.7549 45.0662 50.4153 43.5711 49.7363 42.2803C49.0896 40.9554 48.1836 39.936 47.0195 39.2227C45.8556 38.4755 44.5301 38.1016 43.043 38.1016Z" fill="var(--basify-settings-button-icon, var(--spice-subtext, #a5a5a5))""/></svg>`;
	var phonkersbaseLogoSvg = `<svg role="img" width="122" height="26" viewBox="0 0 122 26" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M7.52761 9.57622V21.4494L10.0957 21.3584V16.4454C11.5525 16.5364 14.4299 15.8995 14.2858 12.6241C14.1416 9.34877 11.8979 9.21229 10.6814 9.34877L7.52761 9.57622ZM10.0957 14.8987V10.8955C10.7265 10.668 11.988 10.7135 11.988 12.7151C11.988 14.7167 10.7265 15.0048 10.0957 14.8987Z" fill="white"/><path fill-rule="evenodd" clip-rule="evenodd" d="M15.2319 8.98484V21.04C18.1604 20.676 22.6659 21.5859 22.6659 17.2187C22.6959 16.2482 22.3685 14.2891 20.8187 14.2163C22.0441 13.9616 22.2304 12.2905 22.1703 11.4868C22.0802 9.57622 20.8187 8.166 15.2319 8.98484ZM17.8901 13.6249V10.2586C18.7011 10.2586 19.7374 9.80368 19.7374 11.8963C19.7374 13.7159 18.656 13.6249 17.8901 13.6249ZM17.8901 19.3568V15.2171C18.8813 14.9897 20.1879 14.8987 20.1879 17.3097C20.1879 19.5297 18.7462 19.3568 17.8901 19.3568Z" /><path fill-rule="evenodd" clip-rule="evenodd" d="M5.27497 25.9984L24.6934 24.8156C25.1289 24.6791 26 24.1969 26 23.3599V6.0278C25.97 5.70936 25.7387 5.0088 25.0539 4.75405C24.333 4.28094 20.6686 1.64549 18.9265 0.386907C18.8063 0.220106 18.2146 -0.0862003 16.8089 0.0229782C15.4032 0.132157 5.80061 0.796408 1.17502 1.11489C0.754513 1.20587 0.00360573 1.62439 0.00360573 2.5706V19.1748C-0.0114124 19.3265 0.0126166 19.6934 0.228878 19.9482C0.445139 20.2029 2.90205 23.633 4.10347 25.3161C4.26873 25.5573 4.73439 26.0313 5.27497 25.9984ZM16.8089 1.38783L2.48151 2.43413C2.12108 2.46045 2.21119 2.71804 2.30129 2.84355C2.87198 3.38944 4.08545 4.56311 4.3738 4.89064C4.66215 5.21818 5.63532 5.26974 6.08587 5.25457C11.0118 4.92097 20.9538 4.24467 21.3143 4.20828C21.6747 4.17189 21.5846 3.92017 21.4945 3.79886C20.5633 3.14682 18.584 1.77906 18.1154 1.52431C17.6468 1.26956 17.0492 1.32718 16.8089 1.38783ZM23.5219 6.16439L5.77048 7.34716C5.26587 7.38355 5.13972 7.78691 5.13972 7.98404V22.8141C5.13972 23.6875 5.86059 23.9666 6.22103 23.9969C11.5074 23.6481 22.2964 22.9415 23.1615 22.9051C24.0265 22.8687 24.3029 22.3137 24.3329 22.0408V6.93774C24.3329 6.39185 23.7922 6.19472 23.5219 6.16439Z" /><path d="M38 1H42.8727V12.6325L42.2016 14.0029V17.7789L42.8727 19.1797V24.4478H38V1ZM41.1512 15.7995C41.4624 13.9521 42.0363 12.3483 42.8727 10.9881C43.7091 9.60767 44.7498 8.54186 45.9947 7.79072C47.2396 7.03958 48.6401 6.66401 50.1963 6.66401C51.8108 6.66401 53.2405 7.04973 54.4854 7.82118C55.7303 8.57232 56.7029 9.63813 57.4032 11.0186C58.1035 12.3788 58.4536 13.9724 58.4536 15.7995C58.4536 17.6063 58.1035 19.2 57.4032 20.5804C56.7029 21.9406 55.7303 23.0064 54.4854 23.7779C53.2405 24.529 51.8108 24.9046 50.1963 24.9046C48.6401 24.9046 47.2396 24.529 45.9947 23.7779C44.7498 23.0267 43.7091 21.9711 42.8727 20.6109C42.0557 19.2304 41.4819 17.6266 41.1512 15.7995ZM53.4934 15.7995C53.4934 14.7845 53.2891 13.8912 52.8806 13.1198C52.4916 12.328 51.947 11.719 51.2467 11.2927C50.5464 10.846 49.7489 10.6227 48.8541 10.6227C47.9399 10.6227 47.0743 10.846 46.2573 11.2927C45.4403 11.719 44.7206 12.328 44.0981 13.1198C43.4951 13.8912 43.0186 14.7845 42.6684 15.7995C43.0186 16.8146 43.4951 17.7078 44.0981 18.4793C44.7206 19.2507 45.4403 19.8597 46.2573 20.3064C47.0743 20.7327 47.9399 20.9458 48.8541 20.9458C49.7489 20.9458 50.5464 20.7327 51.2467 20.3064C51.947 19.8597 52.4916 19.2507 52.8806 18.4793C53.2891 17.7078 53.4934 16.8146 53.4934 15.7995Z" /><path d="M100.999 18.9969C100.999 20.2353 100.649 21.3011 99.9489 22.1944C99.2681 23.0876 98.2469 23.7677 96.8853 24.2346C95.5236 24.6813 93.8605 24.9046 91.8959 24.9046C89.8729 24.9046 88.1125 24.6508 86.6147 24.1433C85.1169 23.6154 83.9498 22.8745 83.1134 21.9203C82.277 20.9661 81.8296 19.8597 81.7712 18.6011H86.7314C86.8481 19.1695 87.1399 19.6669 87.6068 20.0932C88.0736 20.4992 88.6766 20.8139 89.4158 21.0372C90.1744 21.2605 91.0497 21.3722 92.0418 21.3722C93.4228 21.3722 94.4635 21.2098 95.1638 20.8849C95.8835 20.5601 96.2434 20.0729 96.2434 19.4233C96.2434 18.9563 95.9905 18.6011 95.4847 18.3575C94.9984 18.1138 94.0939 17.9311 92.7712 17.8093L89.6784 17.5657C87.8304 17.4033 86.3618 17.0785 85.2725 16.5913C84.1832 16.104 83.4052 15.495 82.9383 14.7642C82.4909 14.013 82.2672 13.1908 82.2672 12.2976C82.2672 11.0592 82.6368 10.0238 83.376 9.1915C84.1152 8.35915 85.1461 7.72982 86.4688 7.3035C87.811 6.87717 89.3574 6.66401 91.1081 6.66401C92.8976 6.66401 94.4927 6.91778 95.8932 7.4253C97.2938 7.93283 98.4122 8.63322 99.2487 9.52647C100.105 10.4197 100.591 11.4551 100.708 12.6325H95.7473C95.6695 12.2062 95.4458 11.8103 95.0762 11.4449C94.7261 11.0592 94.2106 10.7445 93.5298 10.5009C92.849 10.2573 91.964 10.1355 90.8747 10.1355C89.6492 10.1355 88.7058 10.2878 88.0444 10.5923C87.3831 10.8765 87.0524 11.313 87.0524 11.9017C87.0524 12.3077 87.2566 12.6427 87.6651 12.9066C88.0736 13.1502 88.8322 13.3228 89.941 13.4243L93.9675 13.7593C95.7571 13.9217 97.1673 14.2363 98.1983 14.7033C99.2292 15.1499 99.9489 15.7386 100.357 16.4695C100.785 17.2003 100.999 18.0428 100.999 18.9969Z" /><path d="M113.159 24.9046C111.195 24.9046 109.434 24.529 107.878 23.7779C106.341 23.0064 105.126 21.9305 104.231 20.55C103.355 19.1695 102.918 17.5657 102.918 15.7386C102.918 13.9318 103.336 12.3483 104.172 10.9881C105.028 9.62797 106.195 8.57232 107.674 7.82118C109.152 7.04973 110.835 6.66401 112.721 6.66401C114.647 6.66401 116.301 7.11064 117.682 8.00389C119.063 8.87683 120.123 10.1152 120.862 11.719C121.621 13.3228 122 15.2108 122 17.383H106.828V14.0029H119.374L117.477 15.2209C117.4 14.2059 117.156 13.3431 116.748 12.6325C116.359 11.922 115.824 11.3739 115.143 10.9881C114.462 10.6024 113.665 10.4096 112.751 10.4096C111.759 10.4096 110.893 10.6227 110.154 11.0491C109.434 11.4551 108.87 12.0337 108.462 12.7848C108.072 13.5156 107.878 14.3784 107.878 15.3732C107.878 16.571 108.131 17.5962 108.637 18.4488C109.142 19.3015 109.882 19.9511 110.854 20.3977C111.827 20.8443 113.004 21.0677 114.385 21.0677C115.63 21.0677 116.884 20.8849 118.149 20.5195C119.413 20.1338 120.551 19.5958 121.562 18.9056V22.3162C120.473 23.1282 119.199 23.7677 117.74 24.2346C116.301 24.6813 114.774 24.9046 113.159 24.9046Z" /><path d="M79.1522 6.44105L75.4861 19.5566L75.1082 21.1541C75.0704 21.3513 75.0515 21.496 75.0515 21.588C75.0515 21.7458 75.1019 21.8838 75.2027 22.0022C75.3161 22.1205 75.4294 22.1797 75.5428 22.1797C75.8074 22.1797 76.1727 21.9693 76.6389 21.5485C76.8279 21.3776 77.2814 20.7728 77.9995 19.7341L78.6609 20.0891C77.7664 21.7984 76.809 23.0475 75.7885 23.8364C74.7806 24.6121 73.6909 25 72.5192 25C71.8011 25 71.2531 24.8093 70.8751 24.428C70.4972 24.0336 70.3082 23.5405 70.3082 22.9489C70.3082 22.4361 70.5098 21.4828 70.9129 20.0891L71.3665 18.4915C69.9051 21.1081 68.5004 22.962 67.1523 24.0533C66.3712 24.6844 65.5397 25 64.6579 25C63.4988 25 62.661 24.5069 62.1445 23.5208C61.628 22.5215 61.3697 21.3973 61.3697 20.1482C61.3697 18.2943 61.9114 16.1709 62.9949 13.7778C64.0783 11.3717 65.502 9.43888 67.2657 7.97941C68.7145 6.76976 70.0751 6.16493 71.3476 6.16493C72.0531 6.16493 72.62 6.38188 73.0484 6.81577C73.4767 7.23652 73.7917 8.01228 73.9932 9.14304L74.6735 6.71716L79.1522 6.44105ZM73.105 10.1883C73.105 9.12332 72.9476 8.35414 72.6326 7.88079C72.4058 7.55208 72.0972 7.38773 71.7066 7.38773C71.3161 7.38773 70.9129 7.58496 70.4972 7.97941C69.6531 8.79461 68.7397 10.4513 67.7571 12.9495C66.787 15.4345 66.3019 17.5843 66.3019 19.3988C66.3019 20.0956 66.409 20.6019 66.6232 20.9174C66.85 21.2198 67.0956 21.371 67.3602 21.371C67.9271 21.371 68.5004 21.0292 69.0799 20.3455C69.9114 19.3725 70.661 18.1826 71.3287 16.7757C72.5129 14.3038 73.105 12.108 73.105 10.1883Z" /></svg>`;
	// src/constants/statuses.js
	var Statuses = {
		pride: {
			textKey: "trust.pride",
			icon: crownSvg,
			badgeColor: "#264b61",
			nameColor: "#4aa3df",
			glowColor: "#4aa3df",
			shape: "crown"
		},
		base: {
			textKey: "trust.base",
			icon: starSvg,
			badgeColor: "#553995",
			nameColor: "#8f6cff",
			glowColor: "#8f6cff",
			sidebarNameColor: "#b7a0ff",
			shape: "star"
		},
		approved: {
			textKey: "trust.approved",
			icon: thumbsUpSvg,
			badgeColor: "#23593e",
			nameColor: "#1ed760",
			glowColor: "#1ed760",
			shape: "circle"
		},
		warning: {
			textKey: "trust.warning",
			icon: warningSvg,
			badgeColor: "#77471e",
			nameColor: "#f5c542",
			glowColor: "#f5c542",
			shape: "triangle"
		},
		blocked: {
			textKey: "trust.blocked",
			icon: banSvg,
			badgeColor: "#723433",
			nameColor: "#ff4d4d",
			glowColor: "#ff4d4d",
			shape: "square"
		},
		unknown: {
			textKey: "trust.unknown",
			icon: unknownSvg,
			badgeColor: "#2f2f2f",
			nameColor: "#b3b3b3",
			glowColor: "#b3b3b3",
			sidebarNameColor: "#c4c4c4",
			shape: "world"
		},
		noInfo: {
			textKey: "trust.noInfo",
			icon: unknownSvg,
			badgeColor: "#2f2f2f",
			nameColor: "#8a8a8a",
			glowColor: "#8a8a8a",
			sidebarNameColor: "#c4c4c4",
			shape: "world"
		},
		blockedDistributor: {
			textKey: "trust.blockedDistributor",
			icon: banSvg,
			badgeColor: "#723433",
			nameColor: "#ff4d4d",
			glowColor: "#ff4d4d",
			shape: "square"
		}
	};
	function getStatus(label) {
		return Statuses[label] || Statuses.noInfo;
	}
	// src/ui/corners.js
	function getInnerRadius(cardRadius, distance, ownRadius = cardRadius) {
		const half = cardRadius / 2;
		if (distance <= half) return cardRadius - distance;
		if (distance <= cardRadius * 1.25) return half;
		if (distance >= cardRadius * 2) return ownRadius;
		const progress = (distance - cardRadius * 1.25) / (cardRadius * .75);
		return half + (ownRadius - half) * progress;
	}
	// src/ui/styles.js
	function injectStyles(id, css) {
		if (document.getElementById(id)) return;
		const style = document.createElement("style");
		style.id = id;
		style.textContent = css;
		document.head.appendChild(style);
	}
	function createElement(tag, className, text) {
		const element = document.createElement(tag);
		if (className) element.className = className;
		if (text !== void 0) element.textContent = text;
		return element;
	}
	// src/ui/TrustBadge.js
	var CARD_RADIUS$2 = 12;
	var CARD_PADDING$1 = 24;
	function createIcon(svg) {
		const icon = createElement("span", "basify-badge-icon");
		icon.setAttribute("aria-hidden", "true");
		icon.innerHTML = svg;
		return icon;
	}
	function createTrustBadge(label, artist = null) {
		injectBadgeStyles();
		const status = getStatus(label);
		const description = label === "approved" ? null : artist?.getDescription(BasifyI18n.getLocale());
		const badge = createElement(description ? "button" : "span", "basify-badge");
		badge.style.setProperty("--basify-badge-color", status.badgeColor);
		badge.append(createElement("span", "", BasifyI18n.t(status.textKey)), createIcon(status.icon));
		if (description) {
			badge.type = "button";
			badge.classList.add("is-clickable");
			badge.addEventListener("click", (event) => {
				event.stopPropagation();
				openDescription(artist, label, description);
			});
		}
		return badge;
	}
	function createCountryBadge(country, useEmojiFlags) {
		injectBadgeStyles();
		const badge = createElement("span", "basify-badge basify-country");
		badge.append(country.flagImg(useEmojiFlags, 0, 18, 24), createElement("span", "", BasifyI18n.countryName(country.countryCode)));
		return badge;
	}
	function createPlainBadge(text) {
		injectBadgeStyles();
		return createElement("span", "basify-badge basify-country", text);
	}
	function openDescription(artist, label, description) {
		const card = createElement("div", "basify-description");
		card.style.setProperty("--basify-badge-color", getStatus(label).badgeColor);
		const text = createElement("p", "", description.charAt(0).toUpperCase() + description.slice(1));
		card.append(createTrustBadge(label), text);
		Spicetify.PopupModal.display({
			title: artist.name || BasifyI18n.t("unknownArtist"),
			content: card
		});
	}
	function injectBadgeStyles() {
		injectStyles("basify-badge-style", `
    .basify-badge { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; padding: 0.4em 0.65em; border: 0; border-radius: 8px; background: color-mix(in srgb, var(--basify-badge-color, #2f2f2f) 82%, transparent); color: #ffffff; font: inherit; font-size: var(--basify-badge-size, 14px); font-weight: 500; line-height: 1.2; white-space: nowrap; }
    .basify-badge.is-clickable { cursor: pointer; transition: filter 0.15s ease; }
    .basify-badge.is-clickable:hover { filter: brightness(1.25); }
    .basify-badge.is-clickable:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
    .basify-badge img { width: 1.5em !important; height: 1.125em !important; border-radius: 2px; }
    .basify-badge-icon { display: inline-flex; }
    .basify-badge-icon svg { width: 1.25em; height: 1.25em; margin: 0 !important; }
    .basify-description { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; padding: ${CARD_PADDING$1}px; border: 1px solid color-mix(in srgb, var(--basify-badge-color) 55%, transparent); border-radius: ${CARD_RADIUS$2}px; background: linear-gradient(180deg, color-mix(in srgb, var(--basify-badge-color) 28%, #101010) 0%, #101010 72%); --basify-badge-size: 16px; }
    .basify-description .basify-badge { border-radius: ${Math.min(8, getInnerRadius(CARD_RADIUS$2, CARD_PADDING$1))}px; }
    .basify-description p { margin: 0; color: #e3e8eb; font-size: 15px; font-weight: 500; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
  `);
	}
	// src/ui/ArtistHeader.js
	var SECTION_CLASS = "basify-artist-info";
	var TITLE_CLASS = "basify-artist-title";
	var HEADER_HEIGHT = "--basify-header-height";
	var TITLE_HEIGHT = "calc(clamp(128px, 128px + (var(--main-view-grid-width, 100cqw) - 600px) / 424 * 104, 232px) - 56px)";
	var ArtistHeaderRenderer = class ArtistHeaderRenderer {
		static resizeObserver = null;
		static render(headerText, artist, signature) {
			const current = headerText.querySelector(`:scope > .${SECTION_CLASS}`);
			if (current?.dataset.signature === signature) return;
			ArtistHeaderRenderer.injectStyles();
			const section = createElement("div", SECTION_CLASS);
			section.dataset.signature = signature;
			const countries = createElement("div", "basify-artist-countries");
			const { emojiFlags } = Settings.get();
			for (const country of artist.countries) countries.appendChild(createCountryBadge(country, emojiFlags));
			if (!artist.countries.length) countries.appendChild(createPlainBadge(BasifyI18n.t("unknownOrigin")));
			const badges = createElement("div", "basify-artist-badges");
			for (const label of artist.labels) badges.appendChild(createTrustBadge(label, artist));
			const row = createElement("div", "basify-artist-info-row");
			row.append(countries, createElement("div", "basify-artist-divider"), badges);
			section.appendChild(row);
			if (current) current.replaceWith(section);
			else headerText.appendChild(section);
			ArtistHeaderRenderer.watchSize(section, row, headerText.closest(Selectors.pageHeader));
			ArtistHeaderRenderer.linkTitle(headerText.querySelector(Selectors.pageHeaderTitle), artist);
		}
		static watchSize(section, row, header) {
			ArtistHeaderRenderer.resizeObserver?.disconnect();
			ArtistHeaderRenderer.resizeObserver = new ResizeObserver(() => {
				row.classList.remove("is-stacked");
				row.classList.toggle("is-stacked", row.scrollWidth > section.clientWidth);
				document.documentElement.style.setProperty(HEADER_HEIGHT, `${header.offsetHeight}px`);
			});
			ArtistHeaderRenderer.resizeObserver.observe(section);
			ArtistHeaderRenderer.resizeObserver.observe(header);
		}
		static remove() {
			ArtistHeaderRenderer.resizeObserver?.disconnect();
			document.documentElement.style.removeProperty(HEADER_HEIGHT);
			document.querySelectorAll(`.${SECTION_CLASS}`).forEach((element) => element.remove());
			for (const title of document.querySelectorAll(`.${TITLE_CLASS}`)) {
				title.classList.remove(TITLE_CLASS);
				title.removeAttribute("role");
				title.removeAttribute("tabindex");
				title.onclick = title.onkeydown = null;
			}
		}
		static linkTitle(title, artist) {
			if (!title) return;
			const open = () => {
				const search = new URLSearchParams({ search: artist.id });
				window.open(`https://www.phonkersbase.com/${BasifyI18n.getLocale()}?${search}`, "_blank", "noopener,noreferrer");
			};
			title.classList.add(TITLE_CLASS);
			title.setAttribute("role", "link");
			title.setAttribute("tabindex", "0");
			title.onclick = open;
			title.onkeydown = (event) => {
				if (event.key !== "Enter" && event.key !== " ") return;
				event.preventDefault();
				open();
			};
		}
		static injectStyles() {
			injectStyles("basify-artist-header-style", `
      ${getGrowingHeaderCss(`.${SECTION_CLASS}`)}
      .${SECTION_CLASS} { container: basify-artist / inline-size; width: 100%; margin: 6px 0; --basify-badge-size: 14px; }
      .basify-artist-info-row { --basify-badge-size: clamp(var(--encore-text-size-smaller, 14px), 2.4cqi, 16px); display: flex; align-items: stretch; gap: 12px; }
      ${Selectors.mainView}:has(.${SECTION_CLASS}) div:has(> ${Selectors.pageHeaderImage}) { height: var(${HEADER_HEIGHT}, 40vh) !important; }
      .${TITLE_CLASS}, .${TITLE_CLASS} > * { overflow-wrap: normal !important; word-break: normal !important; }
      .${TITLE_CLASS} > * { max-height: ${TITLE_HEIGHT} !important; }
      .basify-artist-countries, .basify-artist-badges { display: flex; align-items: center; gap: 6px 8px; }
      .basify-artist-divider { width: 1px; min-height: 24px; background: rgba(255, 255, 255, 0.35); }
      .basify-artist-info-row:not(.is-stacked) > * { flex: 0 0 auto; flex-wrap: nowrap; }
      .is-stacked > :is(.basify-artist-countries, .basify-artist-badges) { flex-direction: column; flex-wrap: nowrap; align-items: flex-start; justify-content: center; }
      .${TITLE_CLASS} { flex-shrink: 0 !important; width: fit-content; max-width: 100%; cursor: pointer; color: transparent !important; -webkit-text-fill-color: transparent; background-image: radial-gradient(ellipse at center, var(--spice-button, #1ed760) 0%, color-mix(in srgb, var(--spice-button, #1ed760) 95%, transparent) 30%, color-mix(in srgb, var(--spice-button, #1ed760) 70%, transparent) 52%, color-mix(in srgb, var(--spice-button, #1ed760) 35%, transparent) 72%, transparent 100%), linear-gradient(var(--spice-text, #ffffff), var(--spice-text, #ffffff)); background-repeat: no-repeat; background-position: center center; background-size: 0% 0%, 100% 100%; background-clip: text; -webkit-background-clip: text; transition: background-size 0.42s cubic-bezier(0.4, 0, 1, 1); }
      .${TITLE_CLASS} * { color: inherit !important; -webkit-text-fill-color: inherit !important; cursor: pointer; }
      .${TITLE_CLASS}:is(:hover, :focus-visible) { background-size: 220% 500%, 100% 100%; transition: background-size 0.75s cubic-bezier(0.16, 1, 0.3, 1); }
      @media (prefers-reduced-motion: reduce) { .${TITLE_CLASS} { transition: none !important; } }
    `);
		}
	};
	// src/controllers/artistPage.js
	var PART$3 = "Artist page";
	var HEADER_TIMEOUT_MS = 8e3;
	var ArtistPage = class ArtistPage {
		static artistId = null;
		static timer = null;
		static start() {
			onNavigate(ArtistPage.open);
			ArtistStore.changed.on(ArtistPage.render);
			Settings.changed.on(ArtistPage.render);
			DomWatcher.add(ArtistPage.render);
			ArtistPage.open(getCurrentPage());
		}
		static async open({ type, id, isMainPage }) {
			const artistId = type === "artist" && isMainPage ? id : null;
			if (artistId === ArtistPage.artistId) return;
			ArtistPage.artistId = artistId;
			clearTimeout(ArtistPage.timer);
			ArtistHeaderRenderer.remove();
			if (!artistId) return;
			ArtistPage.timer = setTimeout(ArtistPage.checkHeader, HEADER_TIMEOUT_MS);
			await ArtistStore.load([artistId], { priority: Priority.visible });
			ArtistPage.render();
		}
		static render() {
			const artist = ArtistPage.artistId && ArtistStore.peek(ArtistPage.artistId);
			const headerText = artist && getPageHeaderText();
			if (!headerText) return;
			const { locale, emojiFlags } = Settings.get();
			ArtistHeaderRenderer.render(headerText, artist, [
				artist.id,
				artist.updatedAt,
				locale,
				emojiFlags
			].join("|"));
			Diagnostics.ok(PART$3);
		}
		static checkHeader() {
			if (!getPageHeaderText()) Diagnostics.fail(PART$3, "The page header was not found");
		}
	};
	// src/spotify/protobuf.js
	var BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
	var textDecoder = new TextDecoder();
	function readFields(bytes) {
		const fields = [];
		let position = 0;
		const readVarint = () => {
			let value = 0;
			let factor = 1;
			let byte;
			do {
				if (position >= bytes.length) throw new Error("Unexpected end of data");
				byte = bytes[position++];
				value += (byte & 127) * factor;
				factor *= 128;
			} while (byte & 128);
			return value;
		};
		while (position < bytes.length) {
			const tag = readVarint();
			const field = Math.floor(tag / 8);
			const wireType = tag & 7;
			if (wireType === 0) fields.push([field, readVarint()]);
			else if (wireType === 2) {
				const length = readVarint();
				if (position + length > bytes.length) throw new Error("Unexpected end of data");
				fields.push([field, bytes.subarray(position, position + length)]);
				position += length;
			} else if (wireType === 1) position += 8;
			else if (wireType === 5) position += 4;
			else throw new Error(`Unknown field type ${wireType}`);
		}
		return fields;
	}
	function getField(fields, number) {
		return fields.find(([field]) => field === number)?.[1];
	}
	function getFields(fields, number) {
		return fields.filter(([field]) => field === number).map(([, value]) => value);
	}
	function toText(bytes) {
		return bytes ? textDecoder.decode(bytes) : "";
	}
	function toSpotifyId(bytes) {
		let number = 0n;
		for (const byte of bytes) number = number * 256n + BigInt(byte);
		let id = "";
		while (number > 0n) {
			id = BASE62[Number(number % 62n)] + id;
			number /= 62n;
		}
		return id.padStart(22, "0");
	}
	// src/spotify/metadata.js
	var ALBUM_INFO = 9;
	var TRACK_INFO = 10;
	var URIS_PER_REQUEST = 500;
	var TIMEOUT_MS$3 = 1e4;
	var ALBUM_PART = "Album labels (bulk)";
	var ALBUM_FALLBACK_PART = "Album labels (one by one)";
	var TRACK_PART = "Track details";
	async function fetchInfo(uris, kind) {
		const api = Spicetify.Platform.PlaylistAPI?._metadataExtensionsAPI;
		if (typeof api?.fetch !== "function") throw new Error("Spotify's bulk request is missing");
		const answer = /* @__PURE__ */ new Map();
		await forEachLimit(chunk(uris, URIS_PER_REQUEST), 3, async (part) => {
			const result = await withTimeout(api.fetch(...part.map((uri) => [uri, kind])), TIMEOUT_MS$3, "Bulk request");
			for (const uri of part) {
				const bytes = result?.[uri]?.[kind]?.value;
				if (bytes) answer.set(uri, bytes);
			}
		});
		return answer;
	}
	function decodeAlbum(bytes) {
		const fields = readFields(bytes);
		const label = toText(getField(fields, 5));
		const copyrights = getFields(fields, 13).map((copyright) => toText(getField(readFields(copyright), 2)));
		return [...new Set([label, ...copyrights].filter(Boolean))];
	}
	function decodeTrack(uri, bytes) {
		const fields = readFields(bytes);
		const album = getField(fields, 3);
		const albumId = album && getField(readFields(album), 1);
		return {
			uri,
			id: uri.split(":")[2],
			name: toText(getField(fields, 2)),
			albumUri: albumId ? `spotify:album:${toSpotifyId(albumId)}` : null,
			imageUrl: null,
			artists: getFields(fields, 4).map((bytesOfArtist) => {
				const artist = readFields(bytesOfArtist);
				return {
					id: toSpotifyId(getField(artist, 1)),
					name: toText(getField(artist, 2))
				};
			})
		};
	}
	async function fetchAlbumTextsOneByOne(uri) {
		const definition = Spicetify.GraphQL.Definitions.getAlbum;
		if (!definition) throw new Error("Spotify's album request is missing");
		const response = await withTimeout(Spicetify.GraphQL.Request(definition, {
			uri,
			locale: "",
			offset: 0,
			limit: 1
		}), TIMEOUT_MS$3, "Album request");
		const album = response?.data?.albumUnion;
		if (!album || response.errors?.length) throw new Error("Album request returned no album");
		const copyrights = (album.copyright?.items || []).map((item) => item?.text);
		return [...new Set([album.label, ...copyrights].filter(Boolean))];
	}
	async function fetchAlbumTexts(albumUris) {
		const textsByUri = /* @__PURE__ */ new Map();
		try {
			for (const [uri, bytes] of await fetchInfo(albumUris, ALBUM_INFO)) textsByUri.set(uri, decodeAlbum(bytes));
			if (albumUris.length && !textsByUri.size) throw new Error("Spotify returned no albums");
			Diagnostics.ok(ALBUM_PART);
		} catch (error) {
			Diagnostics.fail(ALBUM_PART, error);
		}
		await forEachLimit(albumUris.filter((uri) => !textsByUri.has(uri)), 5, async (uri) => {
			try {
				textsByUri.set(uri, await fetchAlbumTextsOneByOne(uri));
				Diagnostics.ok(ALBUM_FALLBACK_PART);
			} catch (error) {
				Diagnostics.fail(ALBUM_FALLBACK_PART, error);
			}
		});
		return textsByUri;
	}
	async function fetchTracks(trackUris) {
		const tracks = /* @__PURE__ */ new Map();
		try {
			for (const [uri, bytes] of await fetchInfo(trackUris, TRACK_INFO)) tracks.set(uri, decodeTrack(uri, bytes));
			if (trackUris.length && !tracks.size) throw new Error("Spotify returned no tracks");
			Diagnostics.ok(TRACK_PART);
		} catch (error) {
			Diagnostics.fail(TRACK_PART, error);
		}
		return tracks;
	}
	// src/services/albums.js
	var STORE$1 = "albums";
	var MAX_AGE_MS$1 = 2592e6;
	var AlbumStore = class AlbumStore {
		static albums = /* @__PURE__ */ new Map();
		static inFlight = /* @__PURE__ */ new Map();
		static start() {
			Database.cleared.on(() => AlbumStore.albums.clear());
		}
		static peek(uri) {
			return AlbumStore.albums.get(uri)?.texts || null;
		}
		static async load(uris) {
			const uniqueUris = [...new Set(uris)].filter((uri) => uri?.startsWith("spotify:album:"));
			const notInMemory = uniqueUris.filter((uri) => !AlbumStore.albums.has(uri));
			for (const [uri, record] of await Database.getMany(STORE$1, notInMemory)) AlbumStore.albums.set(uri, record);
			const missing = uniqueUris.filter((uri) => !AlbumStore.albums.has(uri));
			const outdated = uniqueUris.filter((uri) => Date.now() - AlbumStore.albums.get(uri)?.updatedAt > MAX_AGE_MS$1);
			if (missing.length) await AlbumStore.request(missing);
			if (outdated.length) AlbumStore.request(outdated);
		}
		static async request(uris) {
			const fresh = uris.filter((uri) => !AlbumStore.inFlight.has(uri));
			if (fresh.length) {
				const done = fetchAlbumTexts(fresh).then((textsByUri) => {
					const updatedAt = Date.now();
					const records = [...textsByUri].map(([id, texts]) => ({
						id,
						texts,
						updatedAt
					}));
					for (const record of records) AlbumStore.albums.set(record.id, record);
					Database.putMany(STORE$1, records);
				}).finally(() => fresh.forEach((uri) => AlbumStore.inFlight.delete(uri)));
				fresh.forEach((uri) => AlbumStore.inFlight.set(uri, done));
			}
			await Promise.all(new Set(uris.map((uri) => AlbumStore.inFlight.get(uri))));
		}
	};
	// src/services/distributors.js
	var META_ID = "distributors";
	var PART$2 = "Distributor list";
	var MAX_AGE_MS = 864e5;
	var RETRY_MS$1 = 6e4;
	var BLOCKED_COUNTRIES = ["RU", "BY"];
	var RECOMMENDATIONS = {
		"Не використовуй": "blocked",
		"Не слухай це": "blocked",
		"Будь обережний": "allowed",
		"Можеш використовувати": "allowed",
		"Можеш слухати": "allowed"
	};
	var LOOKALIKES = {
		а: "a",
		в: "b",
		е: "e",
		к: "k",
		м: "m",
		н: "h",
		о: "o",
		р: "p",
		с: "c",
		т: "t",
		у: "y",
		х: "x",
		і: "i"
	};
	var WORD_CHARACTER = /[\p{L}\p{N}]/u;
	var SHORT_NAME_LENGTH = 2;
	var SHORT_NAME_PREFIX = /^(?:(?:\([cp]\)|[©℗])?\s*(?:\d{4}\s+)?|.*[/|,;:•·()[\]–—-]\s*)$/u;
	function normalize(text) {
		return text.normalize("NFKC").toLowerCase().replace(/[авекмнорстухі]/g, (letter) => LOOKALIKES[letter]).replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
	}
	function splitNames(name) {
		return [...new Set(name.split(/\s\/\s|[()]/).map((part) => normalize(part)).filter(Boolean))];
	}
	function containsName(text, name) {
		let index = text.indexOf(name);
		while (index !== -1) {
			const before = text.slice(0, index);
			const after = text[index + name.length] || "";
			if (!WORD_CHARACTER.test(before.at(-1) || "") && !WORD_CHARACTER.test(after) && (name.length > SHORT_NAME_LENGTH || SHORT_NAME_PREFIX.test(before))) return true;
			index = text.indexOf(name, index + 1);
		}
		return false;
	}
	var DistributorList = class DistributorList {
		static changed = new Emitter();
		static blocked = null;
		static loadedAt = 0;
		static matches = /* @__PURE__ */ new Map();
		static timer = null;
		static async start() {
			Database.cleared.on(() => DistributorList.refresh());
			const saved = await Database.getMeta(META_ID);
			if (saved?.blocked) DistributorList.use(saved.blocked, saved.loadedAt);
			DistributorList.refreshWhenOld();
		}
		static refreshWhenOld() {
			clearTimeout(DistributorList.timer);
			const waitMs = DistributorList.loadedAt + MAX_AGE_MS - Date.now();
			if (waitMs > 0) DistributorList.timer = setTimeout(DistributorList.refreshWhenOld, waitMs);
			else DistributorList.refresh();
		}
		static async refresh() {
			clearTimeout(DistributorList.timer);
			try {
				const organisations = await DistributorList.download();
				const blocked = organisations.filter(DistributorList.isBlocked).map((organisation) => ({
					name: organisation.name,
					spellings: splitNames(organisation.name)
				}));
				if (!blocked.length) throw new Error("PhonkersBase returned no blocked distributors");
				const loadedAt = Date.now();
				DistributorList.use(blocked, loadedAt);
				Database.putMeta({
					id: META_ID,
					blocked,
					loadedAt
				});
				DistributorList.reportUnknownRecommendations(organisations);
				DistributorList.refreshWhenOld();
			} catch (error) {
				Diagnostics.fail(PART$2, error);
				DistributorList.timer = setTimeout(DistributorList.refresh, RETRY_MS$1);
			}
		}
		static async download() {
			const organisations = [];
			let total;
			do {
				const { items, info } = await PhonkersbaseApi.fetchOrganisations(organisations.length, Priority.playing).promise;
				organisations.push(...items);
				total = info?.total || 0;
				if (!items.length) break;
			} while (organisations.length < total);
			return organisations;
		}
		static isBlocked(organisation) {
			if ((organisation.countries || []).map((country) => country.code).some((code) => BLOCKED_COUNTRIES.includes(code))) return true;
			return RECOMMENDATIONS[organisation.recommendation] === "blocked";
		}
		static reportUnknownRecommendations(organisations) {
			const unknown = organisations.find(({ recommendation }) => !Object.hasOwn(RECOMMENDATIONS, recommendation));
			if (unknown) Diagnostics.fail(PART$2, `Unknown recommendation "${unknown.recommendation}", only countries are checked`);
			else Diagnostics.ok(PART$2);
		}
		static use(blocked, loadedAt) {
			DistributorList.blocked = blocked;
			DistributorList.loadedAt = loadedAt;
			DistributorList.matches.clear();
			DistributorList.changed.emit();
		}
		static match(texts) {
			if (!DistributorList.blocked) return null;
			const key = texts.join("\n");
			let names = DistributorList.matches.get(key);
			if (!names) {
				const normalizedTexts = texts.map(normalize);
				const found = DistributorList.blocked.filter(({ spellings }) => spellings.some((spelling) => normalizedTexts.some((text) => containsName(text, spelling))));
				names = [...new Map(found.map(({ name }) => [normalize(name), name])).values()];
				DistributorList.matches.set(key, names);
			}
			return names;
		}
	};
	// src/services/verdict.js
	var VerdictFlag = {
		blockedArtist: 1,
		blockedDistributor: 2,
		warning: 4,
		unknown: 8,
		noInfo: 16
	};
	function getFilterMask(settings = Settings.get()) {
		let mask = 0;
		if (settings.skipBlockedArtists) mask |= VerdictFlag.blockedArtist | VerdictFlag.blockedDistributor;
		if (settings.skipWarningArtists) mask |= VerdictFlag.warning;
		if (settings.skipUnknownArtists) mask |= VerdictFlag.unknown;
		return mask;
	}
	var Verdict = class {
		constructor(track, artists, distributors, complete) {
			this.track = track;
			this.artists = artists;
			this.distributors = distributors || [];
			this.complete = complete;
			this.flags = this.computeFlags();
		}
		computeFlags() {
			let flags = this.distributors.length ? VerdictFlag.blockedDistributor : 0;
			for (const { labels } of this.artists) {
				if (labels.includes("blocked")) flags |= VerdictFlag.blockedArtist;
				if (labels.includes("warning")) flags |= VerdictFlag.warning;
				if (labels.includes("unknown")) flags |= VerdictFlag.unknown;
				if (labels.includes("noInfo")) flags |= VerdictFlag.noInfo;
			}
			return flags;
		}
		isFiltered(settings = Settings.get()) {
			return (this.flags & getFilterMask(settings)) !== 0;
		}
		shouldSkip(settings = Settings.get()) {
			return settings.skipEnabled && this.isFiltered(settings);
		}
		getSkipReasons(settings = Settings.get()) {
			const reasons = [];
			if (settings.skipBlockedArtists) for (const name of this.distributors) reasons.push({
				type: "distributor",
				name,
				label: "blockedDistributor"
			});
			const filters = {
				blocked: settings.skipBlockedArtists,
				warning: settings.skipWarningArtists,
				unknown: settings.skipUnknownArtists
			};
			for (const artist of this.artists) for (const label of artist.labels) if (filters[label]) reasons.push({
				type: "artist",
				artist,
				label
			});
			return reasons;
		}
		getTheme() {
			if (this.flags & (VerdictFlag.blockedArtist | VerdictFlag.blockedDistributor)) return "blocked";
			const labels = new Set(this.artists.flatMap((artist) => artist.labels));
			for (const theme of ["pride", "base"]) if (labels.has(theme)) return theme;
			if (labels.has("approved") || labels.has("warning")) return "approved";
			return labels.has("unknown") ? "unknown" : labels.has("noInfo") ? "noInfo" : null;
		}
	};
	// src/services/analyzer.js
	var TrackAnalyzer = class {
		static peek(track) {
			const artists = [];
			let complete = true;
			for (const { id, name } of track.artists) {
				const artist = ArtistStore.peek(id);
				if (!artist) {
					complete = false;
					continue;
				}
				if (!artist.name) artist.name = name;
				artists.push(artist);
			}
			let distributors = null;
			if (track.albumUri) {
				const texts = AlbumStore.peek(track.albumUri);
				if (texts) distributors = DistributorList.match(texts);
				if (!distributors) complete = false;
			}
			return new Verdict(track, artists, distributors, complete);
		}
		static async load(tracks, { priority = Priority.visible, onProgress } = {}) {
			const artistIds = tracks.flatMap((track) => track.artists.map((artist) => artist.id));
			const albumUris = tracks.map((track) => track.albumUri);
			const maxAgeMs = priority >= Priority.playlist ? PLAYLIST_MAX_AGE_MS : void 0;
			await Promise.all([ArtistStore.load(artistIds, {
				priority,
				maxAgeMs,
				onProgress
			}), AlbumStore.load(albumUris).then(() => onProgress?.())]);
		}
	};
	// src/spotify/player.js
	var IMAGE_LABELS = [
		"large",
		"standard",
		"xlarge",
		"small"
	];
	function toImageUrl(item) {
		const images = item.images?.length ? item.images : item.album?.images || [];
		const uri = (IMAGE_LABELS.map((label) => images.find((entry) => entry.label === label)).find(Boolean) || images[0])?.url || item.metadata?.image_url;
		if (!uri) return null;
		return uri.startsWith("spotify:image:") ? `https://i.scdn.co/image/${uri.split(":")[2]}` : uri;
	}
	function toTrack(item) {
		if (!item?.uri) return null;
		const albumUri = item.album?.uri || item.metadata?.album_uri;
		return {
			uri: item.uri,
			uid: item.uid || null,
			id: item.uri.split(":")[2],
			name: item.name || item.metadata?.title || "",
			albumUri: albumUri?.startsWith("spotify:album:") ? albumUri : null,
			imageUrl: toImageUrl(item),
			isAutoplay: item.provider === "autoplay",
			artists: (item.artists || []).filter((artist) => artist.uri?.startsWith("spotify:artist:")).map((artist) => ({
				id: artist.uri.split(":")[2],
				name: artist.name || null
			}))
		};
	}
	var SpotifyPlayer = class SpotifyPlayer {
		static getCurrentTrack() {
			const item = Spicetify.Player.data?.item;
			if (!item?.uri?.startsWith("spotify:track:")) return null;
			return {
				...toTrack(item),
				playbackId: Spicetify.Player.data.playbackId
			};
		}
		static isCurrentTrack(uri) {
			return Spicetify.Player.data?.item?.uri === uri;
		}
		static isShuffled() {
			return Boolean(Spicetify.Player.data?.shuffle);
		}
		static getContextUri() {
			return Spicetify.Player.data?.context?.uri || null;
		}
		static isThisDevice() {
			const device = Spicetify.Platform.ConnectAPI?.state?.activeDevice;
			return !device || Boolean(device.isLocal);
		}
		static isPlayingHere() {
			return SpotifyPlayer.isThisDevice() && Spicetify.Player.isPlaying();
		}
		static pause() {
			Spicetify.Player.pause();
		}
		static resume() {
			if (!Spicetify.Player.isPlaying()) Spicetify.Player.play();
		}
	};
	// src/ui/Tooltip.js
	var SCREEN_MARGIN$2 = 8;
	var Tooltip = class Tooltip {
		static element = null;
		static target = null;
		static attach(target, getText) {
			target.addEventListener("mouseenter", () => Tooltip.show(target, getText()));
			target.addEventListener("mouseleave", () => Tooltip.hide(target));
		}
		static show(target, text) {
			if (!text) return;
			Tooltip.injectStyles();
			if (!Tooltip.element?.isConnected) {
				Tooltip.element = createElement("div", "basify-tooltip");
				Tooltip.element.setAttribute("role", "tooltip");
				document.body.appendChild(Tooltip.element);
			}
			Tooltip.target = target;
			Tooltip.element.textContent = text;
			const anchor = target.getBoundingClientRect();
			const size = Tooltip.element.getBoundingClientRect();
			const left = anchor.left + anchor.width / 2 - size.width / 2;
			const above = anchor.top - size.height - 6;
			Tooltip.element.style.left = `${Math.max(SCREEN_MARGIN$2, Math.min(left, innerWidth - size.width - SCREEN_MARGIN$2))}px`;
			Tooltip.element.style.top = `${above >= SCREEN_MARGIN$2 ? above : anchor.bottom + 6}px`;
			Tooltip.element.classList.add("is-visible");
		}
		static hide(target) {
			if (target && target !== Tooltip.target) return;
			Tooltip.target = null;
			Tooltip.element?.classList.remove("is-visible");
		}
		static hideWhenTargetIsGone() {
			if (Tooltip.target && !Tooltip.target.isConnected) Tooltip.hide();
		}
		static injectStyles() {
			injectStyles("basify-tooltip-style", `
      .basify-tooltip { position: fixed; left: 0; top: 0; z-index: 99999; max-width: 320px; padding: 8px 12px; border: 1px solid #424242; border-radius: 8px; background: #242424; color: #e3e8eb; font-size: 13px; font-weight: 500; line-height: 1.4; text-align: center; white-space: pre-line; overflow-wrap: anywhere; pointer-events: none; opacity: 0; transition: opacity 0.1s ease; }
      .basify-tooltip.is-visible { opacity: 1; }
    `);
		}
	};
	// src/ui/ArtistName.js
	var SHAPE_ICONS = {
		crown: crownSvg,
		star: starSvg,
		world: unknownSvg
	};
	function describeArtist(artist) {
		const locale = BasifyI18n.getLocale();
		const status = BasifyI18n.t(getStatus(artist.getDominantLabel()).textKey);
		const description = artist.getDescription(locale);
		return `${artist.name || BasifyI18n.t("unknownArtist")}: ${status}${description ? `\n${description}` : ""}`;
	}
	var ArtistNameRenderer = class ArtistNameRenderer {
		static decorate(link, artist, { withFlags = false } = {}) {
			ArtistNameRenderer.injectStyles();
			const settings = Settings.get();
			const label = artist.getDominantLabel();
			ArtistNameRenderer.reset(link);
			link.dataset.basifyArtist = artist.id;
			if (settings.formatNowPlayingArtistName) {
				link.classList.add("basify-artist-name");
				link.style.setProperty("--basify-status-color", getStatus(label).nameColor);
				link.dataset.basifyStatus = label;
			}
			const extras = createElement("span", "basify-artist-extras");
			if (settings.showNowPlayingArtistStatusShape) extras.appendChild(ArtistNameRenderer.createShape(label, () => describeArtist(artist)));
			if (withFlags && settings.showNowPlayingArtistFlags) for (const country of artist.countries) {
				const flag = country.flagImg(settings.emojiFlags, 0, 12, 16);
				Tooltip.attach(flag, () => BasifyI18n.countryName(country.countryCode));
				extras.appendChild(flag);
			}
			if (extras.childElementCount) link.after(extras);
		}
		static reset(link) {
			link.classList.remove("basify-artist-name");
			link.style.removeProperty("--basify-status-color");
			delete link.dataset.basifyStatus;
			delete link.dataset.basifyArtist;
			while (link.nextElementSibling?.classList.contains("basify-artist-extras")) link.nextElementSibling.remove();
		}
		static createShape(label, getTooltip) {
			ArtistNameRenderer.injectStyles();
			const { shape, nameColor } = getStatus(label);
			const element = createElement("span", "basify-status-shape");
			element.dataset.shape = shape;
			element.style.setProperty("--basify-status-color", nameColor);
			if (SHAPE_ICONS[shape]) element.innerHTML = SHAPE_ICONS[shape];
			element.setAttribute("role", "img");
			element.setAttribute("aria-label", BasifyI18n.t(getStatus(label).textKey));
			if (getTooltip) Tooltip.attach(element, getTooltip);
			return element;
		}
		static injectStyles() {
			injectStyles("basify-artist-name-style", `
      .basify-artist-name, .basify-artist-name * { color: var(--basify-status-color) !important; }
      .basify-artist-extras { display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; vertical-align: middle; }
      .basify-artist-extras img { flex: 0 0 auto; }
      .basify-status-shape { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 10px; height: 10px; color: var(--basify-status-color); vertical-align: middle; }
      .basify-status-shape[data-shape="square"] { border-radius: 2px; background: currentColor; }
      .basify-status-shape[data-shape="circle"] { border-radius: 50%; background: currentColor; }
      .basify-status-shape[data-shape="triangle"] { background: currentColor; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
      .basify-status-shape:is([data-shape="crown"], [data-shape="star"], [data-shape="world"]) { width: 14px; height: 14px; }
      .basify-status-shape svg { width: 14px; height: 14px; margin: 0 !important; }
    `);
		}
	};
	// src/ui/glow.js
	var createGlowColor = (percent) => `color-mix(in srgb, var(--basify-glow-color) ${percent}%, transparent)`;
	var EDGE_GLOW = `inset 0 0 24px ${createGlowColor(45)}`;
	// src/ui/NowPlayingBarTheme.js
	var OVERLAY_CLASS = "basify-bar-theme";
	var LENGTH = "180px";
	var createEndLight = (side) => `radial-gradient(110px 100% at ${side} center, ${createGlowColor(35)}, transparent)`;
	var MASK = `linear-gradient(90deg, #000000, transparent ${LENGTH}, transparent calc(100% - ${LENGTH}), #000000)`;
	var NowPlayingBarTheme = class NowPlayingBarTheme {
		static apply(theme) {
			const bar = document.querySelector(Selectors.nowPlayingBar);
			if (!bar) return;
			let overlay = bar.querySelector(`:scope > .${OVERLAY_CLASS}`);
			if (!theme) {
				overlay?.remove();
				return;
			}
			if (overlay?.dataset.status === theme) return;
			NowPlayingBarTheme.injectStyles();
			if (!overlay) {
				overlay = createElement("div", OVERLAY_CLASS);
				overlay.setAttribute("aria-hidden", "true");
				bar.prepend(overlay);
			}
			overlay.dataset.status = theme;
			overlay.style.setProperty("--basify-glow-color", getStatus(theme).glowColor);
		}
		static injectStyles() {
			injectStyles("basify-bar-theme-style", `
      ${Selectors.nowPlayingBar} { position: relative; isolation: isolate; overflow: hidden; }
      .${OVERLAY_CLASS} {
        position: absolute; inset: 0; z-index: 0; pointer-events: none; contain: strict; border-radius: 8px;
        background: ${createEndLight("left")}, ${createEndLight("right")};
        box-shadow: ${EDGE_GLOW};
        -webkit-mask-image: ${MASK}; mask-image: ${MASK};
      }
      ${Selectors.nowPlayingBar} > :not(.${OVERLAY_CLASS}) { position: relative; z-index: 1; }
    `);
		}
	};
	// src/ui/SidebarGlow.js
	var PANEL = `${Selectors.rightSidebarPanel} > div:first-child`;
	var VIDEO_LAYER = `${Selectors.rightSidebarPanel} div:has(> div > div > video)`;
	var HEADER = `${PANEL} > div:first-child:not(:only-child)`;
	var HEADER_FADE_PX = 60;
	var GLOW = `${EDGE_GLOW}, inset 0 0 90px 8px ${createGlowColor(30)}`;
	var HEADER_OVERLAP = "100px";
	var createNameRules = () => Object.entries(Statuses).filter(([, { sidebarNameColor }]) => sidebarNameColor).map(([label, { sidebarNameColor }]) => `${Selectors.rightSidebar} .basify-artist-name[data-basify-status="${label}"] { --basify-status-color: ${sidebarNameColor} !important; }`).join("\n");
	var SidebarGlow = class SidebarGlow {
		static isListening = false;
		static scroller = null;
		static apply(theme) {
			const root = document.documentElement;
			if (!theme) {
				delete root.dataset.basifyGlow;
				return;
			}
			SidebarGlow.injectStyles();
			SidebarGlow.followScrolling();
			SidebarGlow.updateScroll();
			if (root.dataset.basifyGlow === theme) return;
			root.dataset.basifyGlow = theme;
			root.style.setProperty("--basify-glow-color", getStatus(theme).glowColor);
		}
		static followScrolling() {
			if (SidebarGlow.isListening) return;
			SidebarGlow.isListening = true;
			const options = {
				capture: true,
				passive: true
			};
			document.addEventListener("scroll", ({ target }) => {
				const panel = target.closest?.(Selectors.rightSidebarPanel);
				if (!panel || target.offsetHeight < panel.offsetHeight) return;
				SidebarGlow.scroller = target;
				SidebarGlow.updateScroll();
			}, options);
			document.addEventListener("loadeddata", SidebarGlow.updateScroll, options);
		}
		static updateScroll() {
			const scrollTop = SidebarGlow.scroller?.isConnected ? SidebarGlow.scroller.scrollTop : 0;
			const { style } = document.documentElement;
			style.setProperty("--basify-sidebar-scroll", `${scrollTop}px`);
			style.setProperty("--basify-sidebar-header", String(Math.min(1, scrollTop / HEADER_FADE_PX)));
		}
		static injectStyles() {
			injectStyles("basify-sidebar-glow-style", `
      :root[data-basify-glow] ${PANEL}::before, :root[data-basify-glow] ${VIDEO_LAYER}::after {
        content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: 8px;
        box-shadow: ${GLOW};
        -webkit-mask-image: linear-gradient(#000000, transparent 80%); mask-image: linear-gradient(#000000, transparent 80%);
      }
      :root[data-basify-glow] ${HEADER}::before {
        content: ""; position: absolute; z-index: -1; inset: 0 0 -${HEADER_OVERLAP}; pointer-events: none; border-radius: 8px 8px 0 0; opacity: var(--basify-sidebar-header, 0);
        box-shadow: ${GLOW}; clip-path: inset(0 0 ${HEADER_OVERLAP});
      }
      :root[data-basify-glow] ${VIDEO_LAYER}::after { inset: var(--basify-sidebar-scroll, 0px) 0 auto; height: min(100%, 100vh - 150px); }
      ${createNameRules()}
    `);
		}
	};
	// src/controllers/nowPlaying.js
	var NowPlaying = class NowPlaying {
		static started = new Emitter();
		static judged = new Emitter();
		static track = null;
		static verdict = null;
		static renderVersion = 0;
		static start() {
			Spicetify.Player.addEventListener("songchange", NowPlaying.update);
			Spicetify.Player.addEventListener("onplaypause", NowPlaying.resume);
			ArtistStore.changed.on((ids) => {
				if (NowPlaying.track?.artists.some(({ id }) => ids.has(id))) NowPlaying.judge();
			});
			DistributorList.changed.on(NowPlaying.judge);
			Settings.changed.on(NowPlaying.judge);
			DomWatcher.add(NowPlaying.render);
			NowPlaying.update();
		}
		static async update() {
			const track = SpotifyPlayer.getCurrentTrack();
			if (track?.playbackId && NowPlaying.track?.playbackId === track.playbackId && NowPlaying.track.uri === track.uri) {
				NowPlaying.judge();
				return;
			}
			NowPlaying.track = track;
			if (track) NowPlaying.started.emit(track);
			NowPlaying.judge();
			if (!track) return;
			await TrackAnalyzer.load([track], {
				priority: Priority.playing,
				onProgress: () => {
					if (NowPlaying.track === track) NowPlaying.judge();
				}
			});
		}
		static resume() {
			if (NowPlaying.track && SpotifyPlayer.isCurrentTrack(NowPlaying.track.uri)) NowPlaying.judge();
			else NowPlaying.update();
		}
		static judge() {
			const { track } = NowPlaying;
			NowPlaying.verdict = track ? TrackAnalyzer.peek(track) : null;
			NowPlaying.renderVersion += 1;
			NowPlaying.render();
			if (NowPlaying.verdict && SpotifyPlayer.isCurrentTrack(track.uri)) NowPlaying.judged.emit(NowPlaying.verdict);
		}
		static render() {
			const { verdict } = NowPlaying;
			const settings = Settings.get();
			const theme = verdict?.getTheme();
			const isCertain = verdict?.complete || theme === "blocked";
			NowPlayingBarTheme.apply(settings.formatNowPlayingBar && isCertain ? theme : null);
			SidebarGlow.apply(settings.showSidebarGlow && isCertain ? theme : null);
			NowPlaying.renderNames();
		}
		static renderNames() {
			const version = String(NowPlaying.renderVersion);
			for (const link of getNowPlayingArtistLinks()) {
				const id = getLinkId(link);
				if (link.dataset.basifyArtist === id && link.dataset.basifyVersion === version) continue;
				const artist = NowPlaying.verdict?.artists.find((candidate) => candidate.id === id);
				if (artist) {
					ArtistNameRenderer.decorate(link, artist, { withFlags: true });
					link.dataset.basifyVersion = version;
				} else if (link.dataset.basifyArtist) ArtistNameRenderer.reset(link);
			}
		}
	};
	// src/spotify/queue.js
	var REMOVE_PART = "Removing tracks from the play queue";
	var PLAY_PART = "Checking play commands";
	var TIMEOUT_MS$2 = 5e3;
	var REPORT_TIMEOUT_MS = 1e3;
	var PREVIEW_SIZE = 3;
	var PREVIEW_TIMEOUT_MS = 3e3;
	var toReference = ({ uri, uid }) => ({
		uri,
		uid
	});
	var isSame = (track, other) => track.uri === other.uri && (track.uid || null) === (other.uid || null);
	var SpotifyQueue = class SpotifyQueue {
		static changed = new Emitter();
		static playStarted = new Emitter();
		static changedAt = 0;
		static start() {
			Spicetify.Platform.PlayerAPI.getEvents().addListener("queue_update", () => {
				SpotifyQueue.changedAt = Date.now();
				SpotifyQueue.changed.emit();
			});
		}
		static expectChange() {
			SpotifyQueue.changedAt = Date.now();
		}
		static getUpcoming(current) {
			const { current: first, queued = [], nextUp = [] } = Spicetify.Platform.PlayerAPI.getQueue() || {};
			if (first?.uri !== current.uri) return [];
			return [...queued, ...nextUp].filter((item) => item?.uri?.startsWith("spotify:track:")).map(toTrack);
		}
		static isComplete(upcoming) {
			return upcoming.length > PREVIEW_SIZE || Date.now() - SpotifyQueue.changedAt >= 3e3;
		}
		static async remove(tracks, current) {
			try {
				await withTimeout(SpotifyQueue.requestRemoval(tracks.map(toReference)), TIMEOUT_MS$2, "Removal");
				Diagnostics.ok(REMOVE_PART);
			} catch (error) {
				Diagnostics.fail(REMOVE_PART, error);
				return false;
			}
			const deadline = Date.now() + REPORT_TIMEOUT_MS;
			const isReported = () => !SpotifyQueue.getUpcoming(current).some((track) => tracks.some((removed) => isSame(track, removed)));
			while (!isReported() && Date.now() < deadline) await SpotifyQueue.waitForChange(deadline - Date.now());
			return true;
		}
		static requestRemoval(references) {
			const api = Spicetify.Platform.PlayerAPI;
			if (api._queue?.removeFromPlaybackQueue) return api._queue.removeFromPlaybackQueue(references);
			return api.removeFromPlayback(references.filter(({ uri }) => !SpotifyPlayer.isCurrentTrack(uri)));
		}
		static waitForChange(timeoutMs) {
			return new Promise((resolve) => {
				const finish = () => {
					cancelTimer();
					stopListening();
					resolve();
				};
				const cancelTimer = runAfter(timeoutMs, finish);
				const stopListening = SpotifyQueue.changed.on(finish);
			});
		}
		static jumpTo(track) {
			return Spicetify.Platform.PlayerAPI.skipToNext(toReference(track));
		}
		static onPlayCommand({ play, resume }) {
			try {
				Spicetify.Platform.PlayerAPI.getEvents().addListener("action", (event) => {
					const { action, context, options } = event.data || event;
					if (action === "resume" && resume()) event.preventDefault();
					if (action !== "play") return;
					const track = options?.skipTo?.uri || options?.skipTo?.uid ? options.skipTo : null;
					if (play({
						contextUri: context?.uri || "",
						track
					})) event.preventDefault();
					else SpotifyQueue.playStarted.emit();
				});
				Diagnostics.ok(PLAY_PART);
			} catch (error) {
				Diagnostics.fail(PLAY_PART, error);
			}
		}
	};
	// src/spotify/coverColor.js
	var SAMPLE_SIZE = 48;
	var COLOR_STEP = 24;
	var TIMEOUT_MS$1 = 4e3;
	var MAX_REMEMBERED = 500;
	var colors = /* @__PURE__ */ new Map();
	function loadImage(url) {
		return new Promise((resolve, reject) => {
			const image = new Image();
			const timer = setTimeout(() => reject(/* @__PURE__ */ new Error("Cover took too long to load")), TIMEOUT_MS$1);
			image.crossOrigin = "anonymous";
			image.onload = () => {
				clearTimeout(timer);
				resolve(image);
			};
			image.onerror = () => {
				clearTimeout(timer);
				reject(/* @__PURE__ */ new Error("Cover could not be loaded"));
			};
			image.src = url;
		});
	}
	function findDominantColor(image) {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = SAMPLE_SIZE;
		const context = canvas.getContext("2d", { willReadFrequently: true });
		context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
		const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
		const counts = /* @__PURE__ */ new Map();
		let average = 0;
		for (let i = 0; i < pixels.length; i += 4) {
			const rgb = [
				pixels[i],
				pixels[i + 1],
				pixels[i + 2]
			];
			const brightness = (rgb[0] + rgb[1] + rgb[2]) / 3;
			average += brightness;
			if (brightness < 25 || brightness > 235) continue;
			const color = rgb.map((value) => Math.min(255, Math.round(value / COLOR_STEP) * COLOR_STEP)).join(", ");
			counts.set(color, (counts.get(color) || 0) + 1);
		}
		if (counts.size) return `rgb(${[...counts].reduce((best, entry) => entry[1] > best[1] ? entry : best)[0]})`;
		return average / 2304 > 128 ? "rgb(168, 168, 168)" : "rgb(48, 48, 48)";
	}
	function getCoverColor(url) {
		if (!url) return Promise.resolve(null);
		if (!colors.has(url)) {
			if (colors.size >= MAX_REMEMBERED) colors.delete(colors.keys().next().value);
			const color = loadImage(url).then(findDominantColor).catch(() => {
				colors.delete(url);
				return null;
			});
			colors.set(url, color);
		}
		return colors.get(url);
	}
	// src/ui/Popups.js
	var CARD_RADIUS$1 = 12;
	var CARD_PADDING = 16;
	var LIST_PADDING = 12;
	var SCROLLBAR_WIDTH = 6;
	var LIST_CARD_RADIUS = getInnerRadius(CARD_RADIUS$1, LIST_PADDING);
	var LIST_CARD_PADDING = 10;
	var CONTAINER_BOTTOM = 112;
	var SCREEN_MARGIN$1 = 72;
	var AFTER_HOVER_MS = 1500;
	var AFTER_HOVER_STEP_MS = 250;
	var REMOVE_MS = 200;
	var FADED_SHARE = .35;
	var MAX_BRIGHTNESS = 105;
	var NEUTRAL_COLOR = "rgb(47, 47, 47)";
	function limitBrightness(color) {
		const channels = color.match(/\d+/g).map(Number);
		const brightness = (channels[0] * .299 + channels[1] * .587 + channels[2] * .114) / MAX_BRIGHTNESS;
		return brightness > 1 ? `rgb(${channels.map((value) => Math.round(value / brightness)).join(", ")})` : color;
	}
	function createReasonRow(reason) {
		const row = createElement("div", "basify-popup-reason");
		const { artist } = reason;
		const name = createElement(artist ? "button" : "div", "basify-popup-name", artist ? artist.name || BasifyI18n.t("unknownArtist") : reason.name);
		if (artist) {
			name.type = "button";
			name.addEventListener("click", () => openPage(`/artist/${artist.id}`));
		}
		row.append(name, createTrustBadge(reason.label, artist));
		return row;
	}
	function createTrackName(track) {
		const name = createElement("button", "basify-popup-track", track.name || BasifyI18n.t("unknownTrack"));
		name.type = "button";
		name.addEventListener("click", () => openPage(`/track/${track.id}`));
		return name;
	}
	var Popup = class {
		constructor({ color, draw, isPersistent = false, isList = false }) {
			this.element = createElement("div", `basify-popup${isList ? " is-list" : ""}`);
			this.element.setAttribute("role", "status");
			this.draw = draw;
			this.isPersistent = isPersistent;
			this.isClosed = false;
			this.timer = null;
			this.remainingMs = 0;
			this.startedAt = 0;
			this.setColor(color);
			this.redraw();
		}
		setColor(color) {
			this.element.style.setProperty("--basify-cover-color", color ? limitBrightness(color) : NEUTRAL_COLOR);
		}
		redraw() {
			const { title, content } = this.draw();
			const header = createElement("div", "basify-popup-header");
			const close = createElement("button", "basify-popup-close", "×");
			close.type = "button";
			close.setAttribute("aria-label", BasifyI18n.t("close"));
			close.addEventListener("click", () => Popups.remove(this));
			header.append(createElement("div", "basify-popup-title", title), close);
			this.element.replaceChildren(header, ...content);
		}
		setFaded(isFaded) {
			this.element.classList.toggle("is-faded", isFaded);
			this.element.inert = isFaded;
		}
		restartTimer(durationMs = Settings.get().popupDurationMs) {
			this.remainingMs = durationMs;
			this.resume();
		}
		resume() {
			clearTimeout(this.timer);
			if (this.isPersistent || Popups.isHovered) return;
			this.startedAt = Date.now();
			this.timer = setTimeout(() => Popups.remove(this), this.remainingMs);
		}
		pause() {
			clearTimeout(this.timer);
			this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
		}
	};
	var Popups = class Popups {
		static container = null;
		static popups = [];
		static isHovered = false;
		static run = {
			items: [],
			list: null
		};
		static queue = Promise.resolve();
		static start() {
			Settings.changed.on(Popups.applySettings);
		}
		static enqueue(imageUrl, show) {
			const color = getCoverColor(imageUrl);
			Popups.queue = Popups.queue.then(async () => show(await color)).catch(console.error);
		}
		static showSkip(verdict) {
			if (!Settings.get().popupEnabled) return;
			Popups.enqueue(verdict.track.imageUrl, (color) => Popups.addSkip({
				verdict,
				color
			}));
		}
		static endRun() {
			Popups.queue = Popups.queue.then(() => {
				Popups.run = {
					items: [],
					list: null
				};
			});
		}
		static showBlockedTrack(verdict) {
			if (!Settings.get().popupEnabled) return;
			Popups.enqueue(verdict.track.imageUrl, (color) => {
				Popups.popups.filter(({ kind }) => kind === "blockedTrack").forEach((popup) => Popups.remove(popup));
				Popups.add(Popups.createTrackPopup({
					verdict,
					color
				}, "trackBlocked")).kind = "blockedTrack";
			});
		}
		static showNothingToPlay(reasons = []) {
			if (!Settings.get().popupEnabled) return;
			Popups.queue = Popups.queue.then(() => {
				Popups.popups.filter(({ kind }) => kind === "nothingToPlay").forEach((popup) => Popups.remove(popup));
				const draw = () => ({
					title: BasifyI18n.t("nothingToPlay"),
					content: [createElement("div", "basify-popup-text", BasifyI18n.t("nothingToPlayDescription")), ...reasons.map(createReasonRow)]
				});
				Popups.add(new Popup({
					color: "rgb(114, 52, 51)",
					draw
				})).kind = "nothingToPlay";
			});
		}
		static showUpdateNotice(onOpenSettings) {
			const popup = new Popup({
				color: "rgb(38, 75, 97)",
				isPersistent: true,
				draw: () => {
					const button = createElement("button", "basify-popup-button", BasifyI18n.t("openSettings"));
					button.type = "button";
					button.addEventListener("click", () => {
						Popups.remove(popup);
						onOpenSettings();
					});
					return {
						title: BasifyI18n.t("updated"),
						content: [createElement("div", "basify-popup-text", BasifyI18n.t("updatedDescription")), button]
					};
				}
			});
			popup.onClose = () => Settings.dismissUpdateNotice();
			Popups.add(popup);
		}
		static addSkip(item) {
			const { popupMode, visibleToastLimit } = Settings.get();
			const { run } = Popups;
			if (run.list?.isClosed) Object.assign(run, {
				items: [],
				list: null
			});
			run.items = run.items.filter(({ popup }) => !popup?.isClosed);
			run.items.push(item);
			if (run.list) {
				Popups.updateList(run);
				return;
			}
			const isTooMany = popupMode === "optimised" && run.items.length > visibleToastLimit;
			if (popupMode === "combined" || isTooMany) {
				Popups.mergeRun();
				return;
			}
			item.popup = Popups.createTrackPopup(item, "trackSkipped");
			Popups.add(item.popup);
			const isIncomplete = run.items.some(({ popup }) => !Popups.popups.includes(popup));
			if (popupMode === "optimised" && isIncomplete) Popups.mergeRun();
		}
		static createTrackPopup({ verdict, color }, titleKey) {
			const reasons = verdict.getSkipReasons();
			const draw = () => ({
				title: BasifyI18n.t(titleKey),
				content: [createTrackName(verdict.track), ...reasons.map(createReasonRow)]
			});
			return new Popup({
				color,
				draw
			});
		}
		static mergeRun() {
			const { run } = Popups;
			for (const item of run.items) {
				if (item.popup) Popups.remove(item.popup, false);
				item.popup = null;
			}
			const list = createElement("div", "basify-popup-list");
			const draw = () => {
				list.replaceChildren(...run.items.map(Popups.createListItem));
				return {
					title: BasifyI18n.t("tracksSkipped", { count: run.items.length }),
					content: [list]
				};
			};
			run.list = new Popup({
				isList: true,
				draw
			});
			Popups.add(run.list);
			list.scrollTop = list.scrollHeight;
		}
		static updateList(run) {
			const popup = run.list;
			const list = popup.element.querySelector(".basify-popup-list");
			list.appendChild(Popups.createListItem(run.items.at(-1)));
			popup.element.querySelector(".basify-popup-title").textContent = BasifyI18n.t("tracksSkipped", { count: run.items.length });
			if (!Popups.isHovered) list.scrollTop = list.scrollHeight;
			popup.restartTimer();
		}
		static createListItem({ verdict, color }) {
			const item = createElement("div", "basify-popup-card");
			item.style.setProperty("--basify-cover-color", color ? limitBrightness(color) : NEUTRAL_COLOR);
			item.append(createTrackName(verdict.track), ...verdict.getSkipReasons().map(createReasonRow));
			return item;
		}
		static add(popup) {
			Popups.injectStyles();
			if (!Popups.container?.isConnected) Popups.createContainer();
			Popups.popups.push(popup);
			Popups.container.appendChild(popup.element);
			popup.restartTimer();
			Popups.applyLimit();
			popup.element.getBoundingClientRect();
			popup.element.classList.add("is-visible");
			return popup;
		}
		static createContainer() {
			const container = createElement("div", "basify-popups");
			container.addEventListener("pointerover", () => Popups.setHovered(true));
			container.addEventListener("pointerleave", () => Popups.setHovered(false));
			container.addEventListener("focusin", () => Popups.setHovered(true));
			container.addEventListener("focusout", () => Popups.setHovered(container.matches(":hover")));
			document.body.appendChild(container);
			Popups.container = container;
			Popups.isHovered = false;
		}
		static setHovered(isHovered) {
			if (Popups.isHovered === isHovered) return;
			Popups.isHovered = isHovered;
			Popups.popups.forEach((popup, index) => {
				if (isHovered) {
					popup.pause();
					return;
				}
				popup.remainingMs = Math.max(popup.remainingMs, AFTER_HOVER_MS + index * AFTER_HOVER_STEP_MS);
				popup.resume();
			});
		}
		static applyLimit() {
			const limit = Settings.get().visibleToastLimit;
			const space = innerHeight - CONTAINER_BOTTOM - SCREEN_MARGIN$1;
			const limited = Popups.popups.filter((popup) => !popup.isPersistent);
			while (limited.length > limit + 1) Popups.remove(limited.shift(), false);
			let isFaded = false;
			while (limited.length > 1) {
				const height = Popups.container.scrollHeight;
				isFaded = limited.length > limit || height > space;
				if (height - (isFaded ? limited[0].element.offsetHeight * .65 : 0) <= space) break;
				Popups.remove(limited.shift(), false);
				isFaded = false;
			}
			limited.forEach((popup, index) => popup.setFaded(isFaded && index === 0));
		}
		static remove(popup, isAnimated = true) {
			if (!Popups.popups.includes(popup)) return;
			clearTimeout(popup.timer);
			popup.isClosed = isAnimated;
			Popups.popups = Popups.popups.filter((other) => other !== popup);
			popup.onClose?.();
			const removeElement = () => {
				popup.element.remove();
				if (Popups.isHovered && !Popups.container.matches(":hover")) Popups.setHovered(false);
			};
			if (!isAnimated) {
				removeElement();
				return;
			}
			popup.element.classList.remove("is-visible");
			setTimeout(() => {
				removeElement();
				Popups.applyLimit();
			}, REMOVE_MS);
		}
		static applySettings(settings, changedKeys) {
			if (changedKeys.has("popupEnabled") && !settings.popupEnabled) Popups.popups.filter((popup) => !popup.isPersistent).forEach((popup) => Popups.remove(popup));
			if (changedKeys.has("locale")) Popups.popups.forEach((popup) => popup.redraw());
			if (changedKeys.has("popupDurationMs")) Popups.popups.forEach((popup) => popup.restartTimer());
			if (Popups.popups.length) Popups.applyLimit();
		}
		static injectStyles() {
			injectStyles("basify-popups-style", `
      .basify-popups { position: fixed; right: 24px; bottom: ${CONTAINER_BOTTOM}px; z-index: 99; display: flex; flex-direction: column; align-items: flex-end; gap: 12px; max-width: min(440px, calc(100vw - 48px)); pointer-events: none; }
      @property --basify-fade-solid { syntax: "<percentage>"; inherits: false; initial-value: 100%; }
      @property --basify-fade-end { syntax: "<percentage>"; inherits: false; initial-value: 100%; }
      .basify-popup, .basify-popup-card { display: flex; flex-direction: column; border: 1px solid rgba(255, 255, 255, 0.12); background: linear-gradient(180deg, color-mix(in srgb, var(--basify-cover-color) 80%, #101010) 0%, color-mix(in srgb, var(--basify-cover-color) 35%, #101010) 40%, #101010 100%) padding-box; color: #ffffff; }
      .basify-popup { gap: 10px; box-sizing: border-box; width: 360px; max-width: 100%; padding: ${CARD_PADDING}px; border-radius: ${CARD_RADIUS$1}px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45); opacity: 0; transform: translateY(12px) scale(0.98); transition: opacity 0.2s ease, transform 0.2s ease, --basify-fade-solid 0.2s ease, --basify-fade-end 0.2s ease; pointer-events: auto; }
      .basify-popup.is-visible { opacity: 1; transform: none; }
      .basify-popup.is-faded { --basify-fade-solid: 0%; --basify-fade-end: ${FADED_SHARE * 100}%; -webkit-mask-image: linear-gradient(to top, #000000 var(--basify-fade-solid), transparent var(--basify-fade-end)); mask-image: linear-gradient(to top, #000000 var(--basify-fade-solid), transparent var(--basify-fade-end)); pointer-events: none; }
      .basify-popup.is-list { padding: ${LIST_PADDING}px; background: linear-gradient(180deg, #2a2a2a, #121212) padding-box; }
      .basify-popup.is-list > .basify-popup-header { padding: 2px 4px 0; }
      .basify-popup-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .basify-popup-title { color: #e3e8eb; font-size: 14px; font-weight: 600; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45); }
      .basify-popup-close { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -4px; border: 0; border-radius: 8px; background: transparent; color: #e3e8eb; font-size: 20px; line-height: 1; cursor: pointer; }
      .basify-popup-close:hover { background: rgba(255, 255, 255, 0.14); }
      .basify-popup-track, .basify-popup-name { min-width: 0; padding: 0; border: 0; background: none; color: #ffffff; font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; }
      .basify-popup-track { font-size: 17px; font-weight: 700; line-height: 1.3; }
      .basify-popup-name { flex: 1; font-size: 14px; font-weight: 600; white-space: nowrap; }
      button:is(.basify-popup-track, .basify-popup-name) { cursor: pointer; }
      button:is(.basify-popup-track, .basify-popup-name):hover { text-decoration: underline; }
      .basify-popup-text { font-size: 14px; font-weight: 500; line-height: 1.45; }
      .basify-popup-reason { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 8px 8px 10px; border-radius: ${getInnerRadius(CARD_RADIUS$1, CARD_PADDING)}px; background: rgba(255, 255, 255, 0.07); }
      .basify-popup-button { padding: 10px 16px; border: 0; border-radius: ${getInnerRadius(CARD_RADIUS$1, CARD_PADDING)}px; background: #ffffff; color: #101010; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
      .basify-popup-button:hover { background: #e3e8eb; }
      .basify-popup :is(button):focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
      .basify-popup-list { display: flex; flex-direction: column; gap: 8px; max-height: min(320px, 40vh); margin-right: -10px; padding-right: 4px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; scrollbar-width: auto; scrollbar-color: auto; }
      .basify-popup-list::-webkit-scrollbar { width: ${SCROLLBAR_WIDTH}px; }
      .basify-popup-list::-webkit-scrollbar-thumb { border-radius: 3px; background: rgba(255, 255, 255, 0.25); }
      .basify-popup-card { flex: 0 0 auto; gap: 8px; padding: ${LIST_CARD_PADDING}px; border-radius: ${LIST_CARD_RADIUS}px; }
      .basify-popup-card .basify-popup-track { font-size: 15px; }
      .basify-popup-card .basify-popup-reason { padding: 5px 6px 5px 8px; border-radius: ${getInnerRadius(LIST_CARD_RADIUS, LIST_CARD_PADDING)}px; }
      .basify-popup .basify-badge { --basify-badge-size: 12px; }
      @media (prefers-reduced-motion: reduce) { .basify-popup { transition: none; transform: none; } }
    `);
		}
	};
	// src/services/playlists.js
	var STORE = "playlists";
	var PlaylistStore = class {
		static async load(id) {
			const record = (await Database.getMany(STORE, [id])).get(id);
			return new Map(record?.uids.map((uid, index) => [uid, record.flags[index]]) || []);
		}
		static save(id, flagsByUid) {
			return Database.putMany(STORE, [{
				id,
				uids: [...flagsByUid.keys()],
				flags: [...flagsByUid.values()]
			}]);
		}
	};
	// src/spotify/playlists.js
	var PAGE_SIZE = 2e3;
	var TIMEOUT_MS = 3e4;
	async function fetchPage(uri, offset) {
		const page = await withTimeout(Spicetify.Platform.PlaylistAPI.getContents(uri, {
			offset,
			limit: PAGE_SIZE
		}), TIMEOUT_MS, "Playlist request");
		if (!Array.isArray(page?.items)) throw new Error("Spotify returned no playlist content");
		return page;
	}
	async function fetchPlaylistTracks(playlistId) {
		const uri = `spotify:playlist:${playlistId}`;
		const first = await fetchPage(uri, 0);
		const total = first.totalLength ?? first.items.length;
		const pages = [first.items];
		const pageSize = first.items.length;
		if (pageSize && pageSize < total) {
			const offsets = [];
			for (let offset = pageSize; offset < total; offset += pageSize) offsets.push(offset);
			await forEachLimit(offsets, 3, async (offset) => {
				pages[offset / pageSize] = (await fetchPage(uri, offset)).items.slice(0, pageSize);
			});
		}
		return pages.flat().map((entry) => toTrack(entry.track || entry)).filter((track) => track && !track.uri.startsWith("spotify:episode:"));
	}
	// src/ui/PlaylistGauge.js
	var CARD_CLASS = "basify-gauge-card";
	var RED = [
		255,
		77,
		77
	];
	var YELLOW = [
		245,
		197,
		66
	];
	var GREEN = [
		30,
		215,
		96
	];
	var GREY = "#8a8a8a";
	var COLOR_POINTS = [
		[27, RED],
		[45, YELLOW],
		[70, YELLOW],
		[88, GREEN]
	];
	var GRADIENT_STEP = 2;
	var ZONES = [
		{
			from: 75,
			textKey: "rating.good"
		},
		{
			from: 40,
			textKey: "rating.mild"
		},
		{
			from: 0,
			textKey: "rating.bad"
		}
	];
	var RADIUS = 40;
	var STROKE = 10;
	var ROUND_END = STROKE / 2 / (Math.PI * RADIUS) * 100;
	var SCALE = 1 + 2 * ROUND_END / 100;
	var COUNT_DURATION_MS = 700;
	var toCss = (color) => `rgb(${color.map(Math.round).join(", ")})`;
	function getArcColor(percent) {
		if (percent <= COLOR_POINTS[0][0]) return COLOR_POINTS[0][1];
		for (let i = 1; i < COLOR_POINTS.length; i++) {
			const [start, from] = COLOR_POINTS[i - 1];
			const [end, to] = COLOR_POINTS[i];
			if (percent > end) continue;
			const progress = (percent - start) / (end - start);
			const share = progress * progress * (3 - 2 * progress);
			return from.map((value, c) => value + (to[c] - value) * share);
		}
		return COLOR_POINTS.at(-1)[1];
	}
	function createGradient() {
		const toDegrees = (percent) => (percent * SCALE * 1.8).toFixed(2);
		const stops = [];
		for (let percent = 0; percent <= 100; percent += GRADIENT_STEP) stops.push(`${toCss(getArcColor(percent))} ${toDegrees(percent)}deg`);
		return `conic-gradient(from ${(270 - ROUND_END * 1.8).toFixed(2)}deg at 50px 50px, ${stops.join(", ")})`;
	}
	var PlaylistGauge = class PlaylistGauge {
		static rating = null;
		static shownPercent = 0;
		static animation = null;
		static render(headerText, playlist, rating) {
			let card = headerText.querySelector(`:scope > .${CARD_CLASS}`);
			const signature = JSON.stringify([
				playlist.id,
				playlist.loading,
				rating,
				BasifyI18n.getLocale()
			]);
			if (card?.dataset.signature === signature) return;
			if (!card) {
				card = PlaylistGauge.createCard();
				headerText.appendChild(card);
			}
			card.dataset.signature = signature;
			PlaylistGauge.rating = rating;
			PlaylistGauge.update(card, playlist, rating);
		}
		static remove() {
			cancelAnimationFrame(PlaylistGauge.animation);
			PlaylistGauge.shownPercent = 0;
			document.querySelectorAll(`.${CARD_CLASS}`).forEach((card) => card.remove());
		}
		static createCard() {
			PlaylistGauge.injectStyles();
			const card = createElement("div", CARD_CLASS);
			const arc = `d="M 10 50 A ${RADIUS} ${RADIUS} 0 0 1 90 50" fill="none" stroke-width="${STROKE}" stroke-linecap="round" pathLength="100"`;
			const dial = createElement("div", "basify-gauge-dial");
			dial.innerHTML = `
      <svg viewBox="0 0 100 56" aria-hidden="true">
        <mask id="basify-gauge-mask"><path class="basify-gauge-fill" ${arc} stroke="#ffffff"/></mask>
        <path ${arc} stroke="#2f2f2f"/>
        <g mask="url(#basify-gauge-mask)"><foreignObject width="100" height="56"><div class="basify-gauge-colors"></div></foreignObject></g>
      </svg>`;
			dial.appendChild(createElement("div", "basify-gauge-percent"));
			const texts = createElement("div", "basify-gauge-texts");
			texts.append(createElement("div", "basify-gauge-verdict"), createElement("div", "basify-gauge-summary"));
			card.append(dial, texts);
			Tooltip.attach(card, () => PlaylistGauge.describe());
			return card;
		}
		static update(card, playlist, rating) {
			const { t } = BasifyI18n;
			const verdict = card.querySelector(".basify-gauge-verdict");
			const summary = card.querySelector(".basify-gauge-summary");
			const hasValue = Boolean(rating?.hasFilters && rating.percent !== null);
			card.classList.toggle("is-loading", playlist.loading && !hasValue);
			if (rating && !rating.hasFilters) {
				verdict.textContent = t("rating.noFilters");
				verdict.style.color = GREY;
				summary.textContent = t("rating.noFiltersHint");
			} else if (!hasValue) {
				verdict.textContent = t(playlist.loading ? "rating.checking" : "rating.unavailable");
				verdict.style.color = GREY;
				summary.textContent = "";
			} else {
				verdict.textContent = t(ZONES.find(({ from }) => rating.percent >= from).textKey);
				summary.textContent = playlist.loading && rating.checked < rating.total ? t("rating.progress", {
					checked: rating.checked,
					total: rating.total
				}) : t("rating.summary", {
					blocked: rating.blocked,
					total: rating.total
				});
			}
			PlaylistGauge.animate(card, hasValue ? rating.percent : null);
		}
		static animate(card, target) {
			cancelAnimationFrame(PlaylistGauge.animation);
			const fill = card.querySelector(".basify-gauge-fill");
			const text = card.querySelector(".basify-gauge-percent");
			const verdict = card.querySelector(".basify-gauge-verdict");
			const show = (value) => {
				PlaylistGauge.shownPercent = value;
				fill.style.strokeDasharray = `${Math.max(.01, value * SCALE - 2 * ROUND_END)} 200`;
				fill.style.visibility = value > 0 ? "visible" : "hidden";
				text.textContent = `${Math.floor(value)}%`;
				if (target !== null) verdict.style.color = toCss(getArcColor(value));
			};
			if (target === null) {
				show(0);
				text.textContent = "–";
				return;
			}
			const start = PlaylistGauge.shownPercent;
			const canAnimate = !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches;
			if (start === target || !canAnimate) {
				show(target);
				return;
			}
			const startedAt = performance.now();
			show(start);
			const step = (now) => {
				const progress = Math.min(1, Math.max(0, (now - startedAt) / COUNT_DURATION_MS));
				show(progress === 1 ? target : start + (target - start) * (1 - (1 - progress) ** 3));
				if (progress < 1) PlaylistGauge.animation = requestAnimationFrame(step);
			};
			PlaylistGauge.animation = requestAnimationFrame(step);
		}
		static describe() {
			const { rating } = PlaylistGauge;
			if (!rating) return "";
			const lines = [["rating.tracks", rating.total]];
			for (const key of [
				"blockedArtists",
				"blockedDistributors",
				"warning",
				"unknown",
				"noInfo"
			]) lines.push([`rating.${key}`, rating[key]]);
			if (rating.checked < rating.total) lines.push(["rating.notChecked", rating.total - rating.checked]);
			return lines.map(([key, amount]) => `${BasifyI18n.t(key)}: ${amount}`).join("\n");
		}
		static injectStyles() {
			injectStyles("basify-gauge-style", `
      ${getGrowingHeaderCss(`.${CARD_CLASS}`)}
      .${CARD_CLASS} { display: flex; align-items: center; gap: 16px; width: fit-content; max-width: 100%; margin-top: 12px; padding: 12px 16px; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; background: rgba(16, 16, 16, 0.55); box-sizing: border-box; }
      .basify-gauge-dial { position: relative; flex: 0 0 auto; width: 92px; }
      .basify-gauge-dial svg { display: block; width: 100%; }
      .basify-gauge-colors { width: 100px; height: 56px; background: ${createGradient()}; }
      .basify-gauge-percent { position: absolute; inset: auto 0 -2px; color: #ffffff; font-size: 16px; font-weight: 700; line-height: 1.2; text-align: center; font-variant-numeric: tabular-nums; }
      .basify-gauge-texts { min-width: 0; }
      .basify-gauge-verdict { font-size: 16px; font-weight: 700; line-height: 1.3; }
      .basify-gauge-summary { color: #b3b3b3; font-size: 13px; font-weight: 500; line-height: 1.4; }
      .basify-gauge-summary:empty { display: none; }
      .${CARD_CLASS}.is-loading { animation: basify-gauge-loading 1.2s ease-in-out infinite alternate; }
      @keyframes basify-gauge-loading { from { opacity: 0.55; } to { opacity: 1; } }
      @media (prefers-reduced-motion: reduce) { .${CARD_CLASS}.is-loading { animation: none; } }
    `);
		}
	};
	// src/controllers/playlistRating.js
	var PART$1 = "Playlist rating";
	var RECALCULATE_DELAY_MS = 250;
	var PlaylistRating = class PlaylistRating {
		static playlist = null;
		static rating = null;
		static timer = null;
		static start() {
			onNavigate(PlaylistRating.open);
			ArtistStore.changed.on(PlaylistRating.schedule);
			DistributorList.changed.on(PlaylistRating.schedule);
			Settings.changed.on(PlaylistRating.recalculate);
			DomWatcher.add(PlaylistRating.render);
			PlaylistRating.open(getCurrentPage());
		}
		static async open({ type, id }) {
			const playlistId = type === "playlist" ? id : null;
			if (playlistId === (PlaylistRating.playlist?.id || null)) return;
			clearTimeout(PlaylistRating.timer);
			PlaylistRating.timer = null;
			PlaylistRating.rating = null;
			PlaylistGauge.remove();
			const playlist = playlistId && {
				id: playlistId,
				entries: null,
				flags: /* @__PURE__ */ new Map(),
				loading: true
			};
			PlaylistRating.playlist = playlist;
			if (!playlist) return;
			PlaylistRating.render();
			try {
				const contents = fetchPlaylistTracks(playlistId);
				contents.catch(() => {});
				playlist.flags = await PlaylistStore.load(playlistId);
				if (PlaylistRating.playlist !== playlist) return;
				PlaylistRating.recalculate();
				const tracks = await contents;
				if (PlaylistRating.playlist !== playlist) return;
				playlist.entries = tracks.map((track, index) => ({
					key: track.uid || `${index}:${track.uri}`,
					track
				}));
				await PlaylistRating.analyze(playlist);
				Diagnostics.ok(PART$1);
			} catch (error) {
				Diagnostics.fail(PART$1, error);
			}
			if (PlaylistRating.playlist !== playlist) return;
			playlist.loading = false;
			PlaylistRating.recalculate();
			if (playlist.entries) PlaylistStore.save(playlistId, playlist.flags);
		}
		static async analyze(playlist) {
			const added = playlist.entries.filter(({ key }) => !playlist.flags.has(key)).map(({ track }) => track);
			const known = playlist.entries.filter(({ key }) => playlist.flags.has(key)).map(({ track }) => track);
			PlaylistRating.recalculate();
			const onProgress = PlaylistRating.schedule;
			if (added.length) await TrackAnalyzer.load(added, {
				priority: Priority.playlist,
				onProgress
			});
			if (known.length) await TrackAnalyzer.load(known, {
				priority: Priority.background,
				onProgress
			});
		}
		static schedule() {
			if (!PlaylistRating.playlist || PlaylistRating.timer) return;
			PlaylistRating.timer = setTimeout(PlaylistRating.recalculate, RECALCULATE_DELAY_MS);
		}
		static recalculate() {
			clearTimeout(PlaylistRating.timer);
			PlaylistRating.timer = null;
			const { playlist } = PlaylistRating;
			if (!playlist) return;
			if (playlist.entries) PlaylistRating.updateFlags(playlist);
			const total = playlist.entries?.length ?? playlist.flags.size;
			PlaylistRating.rating = PlaylistRating.rate(playlist.flags, total);
			PlaylistRating.render();
		}
		static updateFlags(playlist) {
			const flags = /* @__PURE__ */ new Map();
			for (const { key, track } of playlist.entries) {
				const verdict = TrackAnalyzer.peek(track);
				const previous = playlist.flags.get(key);
				if (verdict.complete) flags.set(key, verdict.flags);
				else if (previous !== void 0) flags.set(key, previous);
			}
			playlist.flags = flags;
		}
		static rate(flagsByUid, total) {
			const mask = getFilterMask();
			const count = (flag) => {
				let amount = 0;
				for (const flags of flagsByUid.values()) if (flags & flag) amount += 1;
				return amount;
			};
			const checked = flagsByUid.size;
			const blocked = count(mask);
			return {
				hasFilters: mask !== 0,
				total,
				checked,
				blocked,
				percent: checked ? Math.floor((checked - blocked) / checked * 100) : null,
				blockedArtists: count(VerdictFlag.blockedArtist),
				blockedDistributors: count(VerdictFlag.blockedDistributor),
				warning: count(VerdictFlag.warning),
				unknown: count(VerdictFlag.unknown),
				noInfo: count(VerdictFlag.noInfo)
			};
		}
		static render() {
			const { playlist, rating } = PlaylistRating;
			if (!playlist || !Settings.get().showPlaylistRating) {
				PlaylistGauge.remove();
				return;
			}
			const headerText = getPageHeaderText();
			if (headerText) PlaylistGauge.render(headerText, playlist, rating);
		}
	};
	// src/controllers/skipping.js
	var DEVICE_CHECK_MS = 2e3;
	var SEARCH_TIMEOUT_MS = 1e4;
	var QUEUE_CHECK_MS = 500;
	var URGENT_TRACKS = 5;
	var KEPT_TRACKS = 50;
	var CLEAN_DELAY_MS = 150;
	var SKIP_TIMEOUT_MS = 2500;
	var PAUSE_CHECK_MS = 300;
	var keyOf = (track) => track.uid || track.uri;
	function createSession(contextUri) {
		return {
			contextUri,
			requested: /* @__PURE__ */ new Set(),
			removed: /* @__PURE__ */ new Set(),
			passedAfter: /* @__PURE__ */ new Map(),
			nextAfter: /* @__PURE__ */ new Map(),
			isShuffled: SpotifyPlayer.isShuffled(),
			hasAllowed: false
		};
	}
	var Skipping = class Skipping {
		static session = createSession(null);
		static previousTrack = null;
		static handledTrack = null;
		static stoppedTrack = null;
		static isSkipping = false;
		static cancelClean = null;
		static cleaning = null;
		static start() {
			NowPlaying.judged.on(Skipping.check);
			NowPlaying.started.on(Skipping.trackStarted);
			SpotifyQueue.start();
			SpotifyQueue.changed.on(Skipping.clean);
			SpotifyQueue.playStarted.on(() => {
				Skipping.session = createSession(null);
			});
			ArtistStore.changed.on(Skipping.clean);
			DistributorList.changed.on(Skipping.reset);
			Settings.changed.on((_, changedKeys) => {
				if ([...changedKeys].some((key) => key.startsWith("skip"))) Skipping.reset();
			});
			setInterval(Skipping.checkAgain, DEVICE_CHECK_MS);
			if (NowPlaying.track) Skipping.trackStarted(NowPlaying.track);
			if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
		}
		static reset() {
			Skipping.session = createSession(SpotifyPlayer.getContextUri());
			Skipping.handledTrack = null;
			Skipping.stoppedTrack = null;
			Skipping.clean();
			if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
		}
		static checkAgain() {
			if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
		}
		static trackStarted(track) {
			SpotifyQueue.expectChange();
			const previous = Skipping.previousTrack;
			Skipping.previousTrack = track;
			if (!previous || Skipping.handledTrack !== previous) Popups.endRun();
			if (previous) Skipping.showPassed(previous, track);
			const contextUri = SpotifyPlayer.getContextUri();
			if (contextUri !== Skipping.session.contextUri) Skipping.session = createSession(contextUri);
			Skipping.clean();
		}
		static showPassed(previous, track) {
			const { passedAfter, nextAfter } = Skipping.session;
			const passed = passedAfter.get(keyOf(previous));
			if (!passed || nextAfter.get(keyOf(previous)) !== track.uri) return;
			passedAfter.delete(keyOf(previous));
			passed.filter((verdict) => verdict.shouldSkip()).forEach(Popups.showSkip);
		}
		static check(verdict) {
			const { track } = verdict;
			if (!verdict.shouldSkip()) {
				if (verdict.complete) Skipping.session.hasAllowed = true;
				return;
			}
			if (Skipping.isSkipping || !SpotifyPlayer.isCurrentTrack(track.uri) || !SpotifyPlayer.isPlayingHere()) return;
			if (Skipping.handledTrack !== track) {
				Skipping.handledTrack = track;
				Popups.showSkip(verdict);
			} else if (Skipping.stoppedTrack === track) {
				Skipping.stop(track);
				return;
			}
			Skipping.skip(track);
		}
		static async skip(track) {
			Skipping.isSkipping = true;
			try {
				let target = Skipping.findAllowed(track);
				const isSearching = !target;
				if (isSearching) {
					SpotifyPlayer.pause();
					target = await Skipping.search(track);
				}
				if (!Skipping.isStillPlaying(track)) return;
				if (!target) {
					Skipping.stop(track);
					return;
				}
				Skipping.rememberPassed(track, target);
				const left = Skipping.waitUntilLeft(track);
				await SpotifyQueue.jumpTo(target);
				await left;
				if (isSearching) SpotifyPlayer.resume();
			} catch (error) {
				console.error("[Basify] The track could not be skipped:", error);
			} finally {
				Skipping.isSkipping = false;
				Skipping.clean();
				if (Skipping.stoppedTrack !== track) Skipping.checkAgain();
			}
		}
		static canPlay(track) {
			if (track.isAutoplay && !Skipping.session.hasAllowed) return false;
			return !TrackAnalyzer.peek(track).shouldSkip();
		}
		static findAllowed(track) {
			return SpotifyQueue.getUpcoming(track).find(Skipping.canPlay) || null;
		}
		static async search(track) {
			const deadline = Date.now() + SEARCH_TIMEOUT_MS;
			while (Date.now() < deadline && Skipping.isStillPlaying(track)) {
				const target = Skipping.findAllowed(track);
				if (target) return target;
				const upcoming = SpotifyQueue.getUpcoming(track);
				if (!SpotifyQueue.isComplete(upcoming)) {
					await SpotifyQueue.waitForChange(QUEUE_CHECK_MS);
					continue;
				}
				if (!upcoming.length || upcoming[0].isAutoplay || Skipping.isRepeating(upcoming)) return null;
				if (!await Skipping.removeBlocked(track, upcoming)) return null;
			}
			return null;
		}
		static isRepeating(upcoming) {
			return upcoming.every((track) => Skipping.session.removed.has(keyOf(track)));
		}
		static isStillPlaying(track) {
			return NowPlaying.track === track;
		}
		static waitUntilLeft(track) {
			return new Promise((resolve) => {
				const finish = () => {
					cancelTimer();
					stopListening();
					resolve();
				};
				const cancelTimer = runAfter(SKIP_TIMEOUT_MS, finish);
				const stopListening = NowPlaying.started.on(() => {
					if (NowPlaying.track !== track) finish();
				});
			});
		}
		static stop(track) {
			Skipping.stoppedTrack = track;
			SpotifyPlayer.pause();
			Popups.showNothingToPlay();
			runAfter(PAUSE_CHECK_MS, () => {
				if (Skipping.stoppedTrack === track && Skipping.isStillPlaying(track) && SpotifyPlayer.isPlayingHere()) SpotifyPlayer.pause();
			});
		}
		static clean() {
			Skipping.cancelClean?.();
			Skipping.cancelClean = runAfter(CLEAN_DELAY_MS, () => {
				Skipping.cancelClean = null;
				if (Skipping.cleaning) {
					Skipping.cleaning.then(Skipping.clean);
					return;
				}
				Skipping.cleaning = Skipping.cleanOnce().catch((error) => console.error("[Basify] The play queue could not be checked:", error)).finally(() => {
					Skipping.cleaning = null;
				});
			});
		}
		static async cleanOnce() {
			if (Skipping.isSkipping || !Settings.get().skipEnabled || !SpotifyPlayer.isThisDevice()) return;
			const current = SpotifyPlayer.getCurrentTrack();
			const upcoming = current ? SpotifyQueue.getUpcoming(current) : [];
			if (!upcoming.length) return;
			const { session } = Skipping;
			if (session.isShuffled !== SpotifyPlayer.isShuffled()) {
				session.isShuffled = !session.isShuffled;
				session.passedAfter.clear();
			}
			session.nextAfter.set(keyOf(current), upcoming[0].uri);
			const verdicts = upcoming.map((track) => TrackAnalyzer.peek(track));
			Skipping.loadUnknown(session, verdicts);
			if (verdicts.some((verdict) => verdict.complete && !verdict.track.isAutoplay && !verdict.shouldSkip())) session.hasAllowed = true;
			if (!SpotifyQueue.isComplete(upcoming)) {
				runAfter(PREVIEW_TIMEOUT_MS, Skipping.clean);
				return;
			}
			let count = Skipping.countRemovable(verdicts);
			if (!count && !Skipping.isRepeating(upcoming)) count = upcoming.length;
			await Skipping.removeBlocked(current, upcoming.slice(0, count));
		}
		static countRemovable(verdicts) {
			let kept = 0;
			let count = 0;
			for (let i = 0; i < verdicts.length && kept < KEPT_TRACKS; i++) {
				if (verdicts[i].shouldSkip()) continue;
				kept += 1;
				count = i + 1;
			}
			return count;
		}
		static async removeBlocked(current, upcoming) {
			const { session } = Skipping;
			const blocked = upcoming.filter((track) => TrackAnalyzer.peek(track).shouldSkip());
			if (!blocked.length) return false;
			for (const { imageUrl } of blocked) getCoverColor(imageUrl);
			if (!await SpotifyQueue.remove(blocked, current)) return false;
			for (const track of blocked) session.removed.add(keyOf(track));
			Skipping.rememberRemoved(session, current, upcoming, new Set(blocked));
			return true;
		}
		static loadUnknown(session, verdicts) {
			const unknown = verdicts.filter(({ complete, track }) => !complete && !session.requested.has(track.uri)).map(({ track }) => track);
			if (!unknown.length) return;
			for (const { uri } of unknown) session.requested.add(uri);
			const onProgress = () => {
				if (NowPlaying.verdict && !NowPlaying.verdict.complete) NowPlaying.judge();
				Skipping.clean();
			};
			const load = (tracks, priority) => tracks.length && TrackAnalyzer.load(tracks, {
				priority,
				onProgress
			});
			load(unknown.slice(0, URGENT_TRACKS), Priority.playing);
			load(unknown.slice(URGENT_TRACKS), Priority.visible);
		}
		static rememberRemoved(session, current, upcoming, blocked) {
			let before = keyOf(current);
			for (const track of upcoming) {
				const key = keyOf(track);
				if (blocked.has(track)) {
					Skipping.addPassed(session, before, [TrackAnalyzer.peek(track), ...session.passedAfter.get(key) || []]);
					session.passedAfter.delete(key);
					continue;
				}
				session.nextAfter.set(before, track.uri);
				before = key;
			}
		}
		static rememberPassed(track, target) {
			const { session } = Skipping;
			const upcoming = SpotifyQueue.getUpcoming(track);
			const passed = upcoming.slice(0, upcoming.findIndex((candidate) => keyOf(candidate) === keyOf(target)));
			Skipping.addPassed(session, keyOf(track), passed.map((candidate) => TrackAnalyzer.peek(candidate)));
			session.nextAfter.set(keyOf(track), target.uri);
		}
		static addPassed(session, key, verdicts) {
			const passed = new Map((session.passedAfter.get(key) || []).map((verdict) => [keyOf(verdict.track), verdict]));
			for (const verdict of verdicts) passed.set(keyOf(verdict.track), verdict);
			if (passed.size) session.passedAfter.set(key, [...passed.values()]);
		}
	};
	// src/controllers/trackRows.js
	var PART = "Track rows";
	var RETRY_MS = 3e4;
	var MARKS_CLASS = "basify-row-marks";
	var BLOCKED_CLASS = "basify-blocked-row";
	var TrackRows = class TrackRows {
		static tracks = /* @__PURE__ */ new Map();
		static loading = /* @__PURE__ */ new Set();
		static failedAt = /* @__PURE__ */ new Map();
		static version = 0;
		static start() {
			const redraw = () => {
				TrackRows.version += 1;
				DomWatcher.schedule();
			};
			ArtistStore.changed.on(redraw);
			DistributorList.changed.on(redraw);
			Settings.changed.on(redraw);
			DomWatcher.add(TrackRows.scan);
		}
		static scan() {
			const missing = /* @__PURE__ */ new Set();
			let rowsWithTracks = 0;
			let trackLinks = 0;
			for (const row of getTrackRows()) {
				const uri = getRowTrackUri(row);
				if (row.querySelector(Selectors.rowTitle)) trackLinks += 1;
				if (!uri?.startsWith("spotify:track:")) {
					if (row.dataset.basifyRow) TrackRows.clean(row);
					continue;
				}
				rowsWithTracks += 1;
				const track = TrackRows.tracks.get(uri);
				const verdict = track && TrackAnalyzer.peek(track);
				if (!verdict?.complete && !TrackRows.loading.has(uri) && !TrackRows.hasFailedRecently(uri)) missing.add(uri);
				TrackRows.draw(row, uri, verdict);
			}
			if (rowsWithTracks) Diagnostics.ok(PART);
			else if (trackLinks) Diagnostics.fail(PART, "Spotify's row data has no track IDs");
			if (missing.size) TrackRows.load([...missing]);
		}
		static hasFailedRecently(uri) {
			return Date.now() - (TrackRows.failedAt.get(uri) || 0) < RETRY_MS;
		}
		static async load(uris) {
			uris.forEach((uri) => TrackRows.loading.add(uri));
			try {
				const unknown = uris.filter((uri) => !TrackRows.tracks.has(uri));
				if (unknown.length) for (const [uri, track] of await fetchTracks(unknown)) TrackRows.tracks.set(uri, track);
				const tracks = uris.map((uri) => TrackRows.tracks.get(uri)).filter(Boolean);
				await TrackAnalyzer.load(tracks, {
					priority: Priority.visible,
					onProgress: DomWatcher.schedule
				});
			} finally {
				for (const uri of uris) {
					TrackRows.loading.delete(uri);
					const track = TrackRows.tracks.get(uri);
					if (!track || !TrackAnalyzer.peek(track).complete) TrackRows.failedAt.set(uri, Date.now());
				}
				DomWatcher.schedule();
			}
		}
		static draw(row, uri, verdict) {
			const links = [...row.querySelectorAll(Selectors.artistLink)];
			const signature = [
				TrackRows.version,
				uri,
				verdict?.artists.length ?? "-",
				verdict?.distributors.length ?? "-",
				...links.map(getLinkId),
				Boolean(row.querySelector(Selectors.albumLink))
			].join("|");
			const marks = row.querySelectorAll(`.${MARKS_CLASS}, .basify-artist-extras`).length;
			if (row.dataset.basifyRow === signature && Number(row.dataset.basifyMarks) === marks) return;
			TrackRows.clean(row);
			TrackRows.injectStyles();
			if (verdict) {
				TrackRows.drawArtists(row, links, verdict);
				TrackRows.drawDistributor(row, verdict);
				row.classList.toggle(BLOCKED_CLASS, verdict.shouldSkip());
			}
			row.dataset.basifyRow = signature;
			row.dataset.basifyMarks = row.querySelectorAll(`.${MARKS_CLASS}, .basify-artist-extras`).length;
		}
		static drawArtists(row, links, verdict) {
			const shown = /* @__PURE__ */ new Set();
			for (const link of links) {
				const artist = verdict.artists.find(({ id }) => id === getLinkId(link));
				if (!artist) continue;
				ArtistNameRenderer.decorate(link, artist);
				shown.add(artist.id);
			}
			const hidden = verdict.artists.filter(({ id }) => !shown.has(id));
			if (!hidden.length || !Settings.get().showNowPlayingArtistStatusShape) return;
			const title = row.querySelector(Selectors.rowTitle);
			if (!title) return;
			const marks = createElement("span", MARKS_CLASS);
			for (const artist of hidden) marks.appendChild(ArtistNameRenderer.createShape(artist.getDominantLabel(), () => describeArtist(artist)));
			title.appendChild(marks);
		}
		static drawDistributor(row, verdict) {
			if (!verdict.distributors.length || !Settings.get().showNowPlayingArtistStatusShape) return;
			const target = row.querySelector(Selectors.albumLink);
			const visibleAlbum = target?.getClientRects().length ? target : row.querySelector(Selectors.rowTitle);
			if (!visibleAlbum) return;
			const marks = createElement("span", MARKS_CLASS);
			marks.appendChild(ArtistNameRenderer.createShape("blockedDistributor", () => `${BasifyI18n.t("trust.blockedDistributor")}: ${verdict.distributors.join(", ")}`));
			if (visibleAlbum === target) target.after(marks);
			else visibleAlbum.appendChild(marks);
		}
		static clean(row) {
			row.classList.remove(BLOCKED_CLASS);
			row.querySelectorAll(`.${MARKS_CLASS}`).forEach((element) => element.remove());
			row.querySelectorAll("[data-basify-artist]").forEach(ArtistNameRenderer.reset);
			row.querySelectorAll(".basify-artist-extras").forEach((element) => element.remove());
			delete row.dataset.basifyRow;
			delete row.dataset.basifyMarks;
		}
		static injectStyles() {
			injectStyles("basify-track-rows-style", `
      .${BLOCKED_CLASS} { opacity: 0.4; background: rgba(114, 52, 51, 0.12); transition: opacity 0.2s ease; }
      .${BLOCKED_CLASS}:hover { opacity: 0.8; }
      .${MARKS_CLASS} { display: inline-flex; align-items: center; gap: 4px; margin-left: 6px; vertical-align: middle; }
    `);
		}
	};
	// src/controllers/playGuard.js
	var ARTIST_CONTEXT = /artist[:_](\w{22})/;
	var PlayGuard = class PlayGuard {
		static start() {
			SpotifyQueue.onPlayCommand({
				play: PlayGuard.shouldCancel,
				resume: PlayGuard.shouldCancelResume
			});
		}
		static shouldCancelResume() {
			const { track, verdict } = NowPlaying;
			if (!(track && Skipping.stoppedTrack === track) || !verdict?.shouldSkip() || !SpotifyPlayer.isThisDevice()) return false;
			Popups.showNothingToPlay();
			return true;
		}
		static shouldCancel({ contextUri, track }) {
			if (!Settings.get().skipEnabled || !SpotifyPlayer.isThisDevice()) return false;
			try {
				return track ? PlayGuard.checkTrack(track) : PlayGuard.checkContext(contextUri);
			} catch (error) {
				console.error("[Basify] A play command could not be checked:", error);
				return false;
			}
		}
		static checkTrack({ uri, uid }) {
			const track = (PlaylistRating.playlist?.entries?.find(({ track }) => uid ? track.uid === uid : track.uri === uri))?.track || TrackRows.tracks.get(uri);
			const verdict = track && TrackAnalyzer.peek(track);
			if (!verdict?.shouldSkip()) return false;
			Popups.showBlockedTrack(verdict);
			return true;
		}
		static checkContext(contextUri) {
			if (contextUri.startsWith("spotify:track:")) return PlayGuard.checkTrack({ uri: contextUri });
			const reasons = PlayGuard.getBlockedReasons(contextUri);
			if (!reasons) return false;
			Popups.showNothingToPlay(reasons);
			return true;
		}
		static getBlockedReasons(contextUri) {
			const artist = ArtistStore.peek(contextUri.match(ARTIST_CONTEXT)?.[1]);
			if (artist) {
				const verdict = new Verdict(null, [artist], [], true);
				return verdict.shouldSkip() ? verdict.getSkipReasons() : null;
			}
			if (contextUri.startsWith("spotify:album:")) {
				const texts = AlbumStore.peek(contextUri);
				const verdict = new Verdict(null, [], texts && DistributorList.match(texts), true);
				return verdict.shouldSkip() ? verdict.getSkipReasons() : null;
			}
			const { playlist, rating } = PlaylistRating;
			if (playlist && contextUri === `spotify:playlist:${playlist.id}` && rating?.total && rating.blocked === rating.total) return [];
			return null;
		}
	};
	// src/ui/controls.js
	var CONTROL_RADIUS = getInnerRadius(12, 16);
	var SEGMENT_PADDING = 3;
	var SEGMENT_RADIUS = getInnerRadius(CONTROL_RADIUS, SEGMENT_PADDING);
	var FRONT_EDGE = "0.2s cubic-bezier(0.3, 0, 0.3, 1)";
	var BACK_EDGE = "0.2s cubic-bezier(0.3, 0, 0.3, 1) 0.055s";
	function Toggle({ label, value, disabled, onChange }) {
		injectControlStyles();
		return Spicetify.React.createElement("button", {
			type: "button",
			role: "switch",
			className: "basify-toggle",
			"aria-checked": value,
			"aria-label": label,
			disabled,
			onClick: () => onChange(!value)
		}, Spicetify.React.createElement("span", { className: "basify-toggle-thumb" }));
	}
	function SegmentedControl({ label, value, options, disabled, onChange }) {
		injectControlStyles();
		const { createElement: h, useRef } = Spicetify.React;
		const index = Math.max(0, options.findIndex((option) => option.value === value));
		const last = useRef({
			index,
			direction: "right"
		});
		if (last.current.index !== index) last.current = {
			index,
			direction: index > last.current.index ? "right" : "left"
		};
		const select = (nextIndex) => {
			if (!disabled && options[nextIndex]) onChange(options[nextIndex].value);
		};
		const step = 100 / options.length;
		return h("div", {
			role: "radiogroup",
			"aria-label": label,
			className: `basify-segments moves-${last.current.direction}`,
			style: {
				gridTemplateColumns: `repeat(${options.length}, 1fr)`,
				"--basify-left": `${index * step}%`,
				"--basify-right": `${(options.length - 1 - index) * step}%`
			},
			onKeyDown: (event) => {
				const move = {
					ArrowRight: 1,
					ArrowDown: 1,
					ArrowLeft: -1,
					ArrowUp: -1
				}[event.key];
				if (!move) return;
				event.preventDefault();
				const nextIndex = (index + move + options.length) % options.length;
				select(nextIndex);
				event.currentTarget.querySelectorAll("button")[nextIndex].focus();
			}
		}, h("span", { className: "basify-segments-thumb" }), options.map((option, optionIndex) => h("button", {
			key: option.value,
			type: "button",
			role: "radio",
			"aria-checked": optionIndex === index,
			tabIndex: optionIndex === index ? 0 : -1,
			disabled,
			onClick: () => select(optionIndex)
		}, option.label)), h("div", {
			className: "basify-segments-active",
			"aria-hidden": true,
			style: { gridTemplateColumns: `repeat(${options.length}, 1fr)` }
		}, options.map((option) => h("span", { key: option.value }, option.label))));
	}
	function NumberInput({ label, value, min, max, step = 1, disabled, onChange }) {
		injectControlStyles();
		const { createElement: h, useEffect, useState } = Spicetify.React;
		const [text, setText] = useState(String(value));
		useEffect(() => setText(String(value)), [value]);
		const save = () => {
			const number = Number(text);
			const nextValue = text.trim() !== "" && Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : value;
			setText(String(nextValue));
			if (nextValue !== value) onChange(nextValue);
		};
		return h("input", {
			className: "basify-number",
			type: "number",
			"aria-label": label,
			min,
			max,
			step,
			value: text,
			disabled,
			onChange: (event) => setText(event.target.value),
			onBlur: save,
			onKeyDown: (event) => {
				if (event.key === "Enter") event.currentTarget.blur();
			}
		});
	}
	function Button({ children, onClick }) {
		injectControlStyles();
		return Spicetify.React.createElement("button", {
			type: "button",
			className: "basify-button",
			onClick
		}, children);
	}
	function injectControlStyles() {
		injectStyles("basify-controls-style", `
    .basify-toggle { position: relative; flex: 0 0 auto; width: 44px; height: 24px; padding: 0; border: 0; border-radius: 12px; background: #4a4a4a; cursor: pointer; transition: background-color 0.255s ease; }
    .basify-toggle[aria-checked="true"] { background: #1ed760; }
    .basify-toggle-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; right: 23px; border-radius: 9px; background: #ffffff; transition: left ${FRONT_EDGE}, right ${BACK_EDGE}; }
    .basify-toggle[aria-checked="true"] .basify-toggle-thumb { left: 23px; right: 3px; transition: right ${FRONT_EDGE}, left ${BACK_EDGE}; }
    .basify-toggle:disabled { cursor: default; }

    @property --basify-left { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
    @property --basify-right { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
    .basify-segments { position: relative; display: grid; flex: 0 0 auto; padding: ${SEGMENT_PADDING}px; border-radius: ${CONTROL_RADIUS}px; background: #101010; font-size: 14px; font-weight: 500; line-height: 1.2; }
    .basify-segments.moves-right { transition: --basify-right ${FRONT_EDGE}, --basify-left ${BACK_EDGE}; }
    .basify-segments.moves-left { transition: --basify-left ${FRONT_EDGE}, --basify-right ${BACK_EDGE}; }
    .basify-segments button, .basify-segments-active span { padding: 7px 14px; border: 0; background: none; font: inherit; text-align: center; white-space: nowrap; }
    .basify-segments button { position: relative; border-radius: ${SEGMENT_RADIUS}px; color: #b3b3b3; cursor: pointer; }
    .basify-segments button:hover { color: #ffffff; }
    .basify-segments-thumb, .basify-segments-active { position: absolute; inset: ${SEGMENT_PADDING}px; pointer-events: none; }
    .basify-segments-thumb::before { content: ""; position: absolute; inset: 0 var(--basify-right) 0 var(--basify-left); border-radius: ${SEGMENT_RADIUS}px; background: #ffffff; }
    .basify-segments-active { display: grid; color: #101010; clip-path: inset(0 var(--basify-right) 0 var(--basify-left) round ${SEGMENT_RADIUS}px); }

    .basify-number { box-sizing: border-box; flex: 0 0 auto; width: 76px; padding: 8px 10px; border: 1px solid #424242; border-radius: ${CONTROL_RADIUS}px; background: #101010; color: #ffffff; font: inherit; font-size: 14px; font-weight: 500; }
    .basify-button { flex: 0 0 auto; padding: 9px 16px; border: 0; border-radius: ${CONTROL_RADIUS}px; background: #424242; color: #ffffff; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; transition: background-color 0.15s ease; }
    .basify-button:hover { background: #555555; }
    :is(.basify-toggle, .basify-segments button, .basify-number, .basify-button):focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { .basify-toggle, .basify-toggle-thumb, .basify-segments { transition: none !important; } }
  `);
	}
	// src/ui/PowerMenu.js
	var NAME = "Basify";
	var SCREEN_MARGIN = 8;
	var GAP = 8;
	var CARD_RADIUS = 22;
	var PowerMenu = class PowerMenu {
		static element = null;
		static closing = null;
		static attach(anchor) {
			anchor.addEventListener("contextmenu", (event) => {
				event.preventDefault();
				event.stopPropagation();
				if (PowerMenu.element) PowerMenu.close();
				else PowerMenu.open(anchor);
			});
		}
		static open(anchor) {
			PowerMenu.injectStyles();
			const element = createElement("div", "basify-power-menu");
			PowerMenu.element = element;
			document.body.appendChild(element);
			Spicetify.ReactDOM.render(Spicetify.React.createElement(PowerSwitch), element);
			PowerMenu.place(anchor);
			PowerMenu.closeWhenLeft(anchor);
		}
		static place(anchor) {
			const button = anchor.getBoundingClientRect();
			const { width } = PowerMenu.element.getBoundingClientRect();
			const left = button.left + button.width / 2 - width / 2;
			PowerMenu.element.style.left = `${Math.max(SCREEN_MARGIN, Math.min(left, innerWidth - width - SCREEN_MARGIN))}px`;
			PowerMenu.element.style.top = `${button.bottom + GAP}px`;
		}
		static closeWhenLeft(anchor) {
			PowerMenu.closing = new AbortController();
			const options = {
				capture: true,
				signal: PowerMenu.closing.signal
			};
			document.addEventListener("pointerdown", (event) => {
				const isRightClick = event.button === 2 || event.ctrlKey;
				if (PowerMenu.element.contains(event.target) || isRightClick && anchor.contains(event.target)) return;
				PowerMenu.close();
			}, options);
			document.addEventListener("keydown", (event) => {
				if (event.key !== "Escape") return;
				event.stopPropagation();
				PowerMenu.close();
				anchor.querySelector("button")?.focus();
			}, options);
			window.addEventListener("resize", PowerMenu.close, options);
		}
		static close() {
			PowerMenu.closing?.abort();
			PowerMenu.closing = null;
			if (!PowerMenu.element) return;
			Spicetify.ReactDOM.unmountComponentAtNode(PowerMenu.element);
			PowerMenu.element.remove();
			PowerMenu.element = null;
		}
		static injectStyles() {
			injectStyles("basify-power-menu-style", `
      .basify-power-menu { position: fixed; z-index: 9999; display: flex; align-items: center; gap: 14px; padding: 9px 9px 9px 16px; border: 1px solid #424242; border-radius: ${CARD_RADIUS}px; background: #242424; color: #ffffff; font-size: 14px; font-weight: 500; line-height: 24px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45); -webkit-app-region: no-drag; }
    `);
		}
	};
	function PowerSwitch() {
		const { createElement: h, Fragment, useEffect, useState } = Spicetify.React;
		const [enabled, setEnabled] = useState(() => Settings.get().enabled);
		useEffect(() => Settings.changed.on((settings) => setEnabled(settings.enabled)), []);
		return h(Fragment, null, h("span", null, NAME), h(Toggle, {
			label: NAME,
			value: enabled,
			onChange: (value) => Settings.update({ enabled: value })
		}));
	}
	// src/ui/SettingsMenu.js
	var USAGE_REFRESH_MS = 3e3;
	var { t } = BasifyI18n;
	var h = (...args) => Spicetify.React.createElement(...args);
	var SettingsMenu = class SettingsMenu {
		static button = null;
		static registerButton() {
			if (SettingsMenu.button) return;
			SettingsMenu.injectButtonStyles();
			SettingsMenu.button = new Spicetify.Topbar.Button(t("settingsTitle"), settingsSvg, SettingsMenu.open, false, true);
			SettingsMenu.button.element.classList.add("basify-topbar-button");
			PowerMenu.attach(SettingsMenu.button.element);
			SettingsMenu.updateDimming();
			Settings.changed.on((_, changedKeys) => {
				if (changedKeys.has("locale")) SettingsMenu.updateTitles();
				if (changedKeys.has("enabled")) SettingsMenu.updateDimming();
			});
		}
		static updateDimming() {
			SettingsMenu.button.element.classList.toggle("is-off", !Settings.get().enabled);
		}
		static updateTitles() {
			const title = t("settingsTitle");
			SettingsMenu.button.label = title;
			const heading = document.querySelector(".basify-settings")?.closest("[role=\"dialog\"], generic-modal")?.querySelector("h1");
			if (heading) heading.textContent = title;
		}
		static open() {
			SettingsMenu.injectStyles();
			const container = createElement("div", "basify-settings");
			Spicetify.PopupModal.display({
				title: t("settingsTitle"),
				content: container,
				isLarge: true
			});
			Spicetify.ReactDOM.render(h(SettingsPage), container);
		}
		static injectStyles() {
			injectStyles("basify-settings-style", `
      .basify-settings, .basify-settings-content { display: flex; flex-direction: column; gap: 20px; }
      .basify-settings { padding-bottom: 8px; color: #ffffff; font-size: 14px; }
      .basify-settings-content { min-width: 0; margin: 0; padding: 0; border: 0; }
      .basify-settings-content:disabled { opacity: 0.45; filter: grayscale(1); pointer-events: none; }
      .basify-settings-content:disabled .basify-settings-row { opacity: 1; }
      .basify-settings h2 { margin: 0 0 8px; color: #ffffff; font-size: 16px; font-weight: 600; }
      .basify-settings-card { overflow: hidden; border-radius: 12px; background: #242424; }
      .basify-settings-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 24px; padding: 14px 16px; }
      .basify-settings-row + .basify-settings-row { border-top: 1px solid #333333; }
      .basify-settings-row.is-disabled { opacity: 0.45; filter: grayscale(1); }
      .basify-settings-row.is-disabled > :not(.basify-settings-text) { pointer-events: none; }
      .basify-settings-text { flex: 1 1 220px; min-width: 0; }
      .basify-settings-label { font-weight: 500; line-height: 1.35; }
      .basify-settings-description { margin-top: 2px; color: #b3b3b3; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
      .basify-settings-part { display: flex; align-items: center; gap: 8px; }
      .basify-settings-part::before { content: ""; flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; background: #1ed760; }
      .basify-settings-part.is-broken::before { background: #ff4d4d; }
      .basify-diagnostics { interpolate-size: allow-keywords; }
      .basify-diagnostics summary { display: flex; align-items: center; gap: 8px; width: fit-content; border-radius: 4px; cursor: pointer; list-style: none; }
      .basify-diagnostics h2 { margin: 0; }
      .basify-diagnostics summary::after { content: ""; width: 6px; height: 6px; margin-top: -4px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform 0.2s ease, margin 0.2s ease; }
      .basify-diagnostics[open] summary::after { margin-top: 3px; transform: rotate(225deg); }
      .basify-diagnostics summary:focus-visible { outline: 2px solid #ffffff; outline-offset: 4px; }
      .basify-diagnostics::details-content { block-size: 0; overflow: clip; transition: block-size 0.2s ease, content-visibility 0.2s allow-discrete; }
      .basify-diagnostics[open]::details-content { block-size: auto; }
      .basify-diagnostics .basify-settings-card { margin-top: 8px; }
      @media (prefers-reduced-motion: reduce) { .basify-diagnostics summary::after, .basify-diagnostics::details-content { transition: none; } }
      .basify-settings-info { display: flex; flex-direction: column; gap: 4px; color: #b3b3b3; font-size: 13px; }
      .basify-settings-info > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .basify-settings-info svg { width: 100px; height: auto; }
      .basify-settings-info a { color: #ffffff; }
    `);
		}
		static injectButtonStyles() {
			injectStyles("basify-topbar-button-style", `
      .basify-topbar-button button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; cursor: pointer; }
      .basify-topbar-button svg { display: block; width: 32px !important; height: 32px !important; margin: 0 !important; --basify-settings-button-bg: transparent; --basify-settings-button-icon: var(--spice-subtext, #b3b3b3); }
      .basify-topbar-button.is-off svg { opacity: 0.4; }
      .basify-topbar-button button:hover svg { --basify-settings-button-icon: var(--spice-text, #ffffff); }
      .basify-topbar-button button:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
    `);
		}
	};
	function Row({ label, description, disabled, children }) {
		return h("div", { className: `basify-settings-row${disabled ? " is-disabled" : ""}` }, h("div", { className: "basify-settings-text" }, h("div", { className: "basify-settings-label" }, label), description && h("div", { className: "basify-settings-description" }, description)), children);
	}
	function Section({ title, children }) {
		return h("section", null, h("h2", null, title), h("div", { className: "basify-settings-card" }, children));
	}
	function CacheRow({ limitMb }) {
		const { useEffect, useState } = Spicetify.React;
		const [usedMb, setUsedMb] = useState("…");
		const refresh = async () => setUsedMb((await Database.getUsageBytes() / 1024 / 1024).toFixed(1));
		useEffect(() => {
			refresh();
			const timer = setInterval(refresh, USAGE_REFRESH_MS);
			return () => clearInterval(timer);
		}, []);
		const clear = async () => {
			await Database.clear();
			await refresh();
			Spicetify.showNotification(t("cacheCleared"));
		};
		return h(Row, {
			label: t("savedData"),
			description: t("savedDataDescription", {
				used: usedMb,
				limit: limitMb
			})
		}, h(Button, { onClick: clear }, t("clearCache")));
	}
	function DiagnosticsSection() {
		const { useEffect, useState } = Spicetify.React;
		const [parts, setParts] = useState(() => Diagnostics.list());
		useEffect(() => Diagnostics.changed.on(() => setParts(Diagnostics.list())), []);
		return h("details", { className: "basify-diagnostics" }, h("summary", null, h("h2", null, t("diagnostics"))), h("div", { className: "basify-settings-card" }, parts.map(({ part, ok, detail }) => h(Row, {
			key: part,
			label: h("div", { className: `basify-settings-part${ok ? "" : " is-broken"}` }, BasifyI18n.partName(part)),
			description: ok ? null : `${t("notWorking")}: ${detail}`
		}))));
	}
	function InfoSection() {
		const link = (href, text) => h("a", {
			href,
			target: "_blank",
			rel: "noopener noreferrer"
		}, text);
		return h("div", { className: "basify-settings-info" }, h("div", null, t("poweredBy"), h("span", { dangerouslySetInnerHTML: { __html: phonkersbaseLogoSvg } })), h("div", null, t("allInformationTakenFrom"), link(`https://www.phonkersbase.com/${BasifyI18n.getLocale()}`, "phonkersbase.com")), h("div", null, t("createdBy"), link("https://github.com/I2oman", "github.com/I2oman")));
	}
	function SettingsPage() {
		const { useEffect, useState } = Spicetify.React;
		const [settings, setSettings] = useState(() => Settings.get());
		useEffect(() => Settings.changed.on(setSettings), []);
		const toggle = (key, textKey, disabled = false) => h(Row, {
			key,
			label: t(textKey),
			description: t(`${textKey}Description`),
			disabled
		}, h(Toggle, {
			label: t(textKey),
			value: settings[key],
			disabled,
			onChange: (value) => Settings.update({ [key]: value })
		}));
		const number = (key, textKey, { factor = 1, disabled, ...limits }) => h(Row, {
			key,
			label: t(textKey),
			description: t(`${textKey}Description`),
			disabled
		}, h(NumberInput, {
			label: t(textKey),
			value: settings[key] / factor,
			disabled,
			...limits,
			onChange: (value) => Settings.update({ [key]: value * factor })
		}));
		const choice = (key, textKey, options, disabled = false) => h(Row, {
			key,
			label: t(textKey),
			description: t(`${textKey}Description`),
			disabled
		}, h(SegmentedControl, {
			label: t(textKey),
			value: settings[key],
			options,
			disabled,
			onChange: (value) => Settings.update({ [key]: value })
		}));
		const withoutSkipping = !settings.skipEnabled;
		const withoutPopups = withoutSkipping || !settings.popupEnabled;
		const content = h("fieldset", {
			className: "basify-settings-content",
			disabled: !settings.enabled
		}, h(Section, { title: t("language") }, choice("locale", "locale", [{
			value: "en",
			label: "English"
		}, {
			value: "uk",
			label: "Українська"
		}])), h(Section, { title: t("skipping") }, toggle("skipEnabled", "skipTracks")), h(Section, { title: t("skipStatusFilter") }, toggle("skipBlockedArtists", "blocked", withoutSkipping), toggle("skipWarningArtists", "warning", withoutSkipping), toggle("skipUnknownArtists", "unknown", withoutSkipping)), h(Section, { title: t("popup") }, toggle("popupEnabled", "showSkipPopup", withoutSkipping), choice("popupMode", "popupMode", POPUP_MODES.map((mode) => ({
			value: mode,
			label: t(`popupModes.${mode}`)
		})), withoutPopups), number("popupDurationMs", "popupDuration", {
			factor: 1e3,
			min: 1,
			max: 60,
			step: .5,
			disabled: withoutPopups
		}), number("visibleToastLimit", "visiblePopupLimit", {
			min: 1,
			max: 10,
			disabled: withoutPopups
		})), h(Section, { title: t("nowPlaying") }, toggle("formatNowPlayingBar", "highlightNowPlayingBar"), toggle("showSidebarGlow", "showSidebarGlow")), h(Section, { title: t("artistNames") }, toggle("formatNowPlayingArtistName", "formatArtistNames"), toggle("showNowPlayingArtistStatusShape", "showStatusShapes"), toggle("showNowPlayingArtistFlags", "showArtistFlags"), toggle("emojiFlags", "useEmojiFlags")), h(Section, { title: t("playlistRating") }, toggle("showPlaylistRating", "showPlaylistRating")), h(Section, { title: t("storage") }, choice("storageLimitMb", "storageLimit", STORAGE_LIMITS_MB.map((limit) => ({
			value: limit,
			label: t("megabytes", { amount: limit })
		}))), h(CacheRow, { limitMb: settings.storageLimitMb }), h(Row, {
			label: t("resetSettings"),
			description: t("resetSettingsDescription")
		}, h(Button, { onClick: () => {
			Settings.reset();
			Spicetify.showNotification(t("settingsResetNotification"));
		} }, t("resetButton")))), settings.enabled && h(DiagnosticsSection));
		return h(Spicetify.React.Fragment, null, content, h(InfoSection));
	}
	// src/index.js
	var READY_CHECK_MS = 100;
	var TURN_OFF_DELAY_MS = 300;
	var isRunning = false;
	function isSpotifyReady() {
		return Boolean(window.Spicetify?.Player?.data && Spicetify.Platform?.History && Spicetify.Platform.PlayerAPI && Spicetify.LocalStorage && Spicetify.React && Spicetify.ReactDOM && Spicetify.Topbar);
	}
	function start(name, task) {
		try {
			task();
		} catch (error) {
			Diagnostics.fail(name, error);
		}
	}
	function startFeatures() {
		isRunning = true;
		ArtistStore.start();
		AlbumStore.start();
		DistributorList.start();
		Settings.changed.on((_, changedKeys) => {
			if (changedKeys.has("storageLimitMb")) Database.enforceLimit();
		});
		start("Popups", Popups.start);
		start("Playing track", NowPlaying.start);
		start("Skipping", Skipping.start);
		start("Play buttons", PlayGuard.start);
		start("Track rows", TrackRows.start);
		start("Artist page", ArtistPage.start);
		start("Playlist rating", PlaylistRating.start);
		start("Page updates", DomWatcher.start);
		if (Settings.updateNotice) start("Update notice", () => Popups.showUpdateNotice(SettingsMenu.open));
	}
	function applyPower() {
		if (Settings.get().enabled) {
			if (!isRunning) startFeatures();
		} else if (isRunning) runAfter(TURN_OFF_DELAY_MS, () => {
			if (!Settings.get().enabled) location.reload();
		});
	}
	async function main() {
		while (!isSpotifyReady()) await sleep(READY_CHECK_MS);
		Settings.load();
		start("Settings button", SettingsMenu.registerButton);
		Settings.changed.on((_, changedKeys) => {
			if (changedKeys.has("enabled")) applyPower();
		});
		applyPower();
	}
	main();
})();
