import { PHONKERSBASE_API_URL } from "../constants/links.js";
import { MINUTE_MS, SECOND_MS } from "../constants/time.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { sleep } from "../utils/async.js";
import { Settings } from "./settings.js";

const PART = "PhonkersBase connection";
// The API allows 50 requests per minute for one IP address. A few are left unused as a safety margin.
const REQUESTS_PER_MINUTE = 50;
const BUCKET_SIZE = 46;
const MAX_PARALLEL = 4;
// The playing track may use more connections, so it never waits for a playlist.
const MAX_PARALLEL_PLAYING = 6;
const TIMEOUT_MS = 15000;
const RETRY_DELAYS_MS = [1000, 4000];
const RATE_LIMIT_PAUSE_MS = 10000;

export const ARTISTS_PER_REQUEST = 50;
export const ARTISTS_PER_PAGE = 200;
const ORGANISATIONS_PER_PAGE = 500;

export const Priority = { playing: 0, visible: 1, playlist: 2, background: 3 };

// Requests that must stay available for more urgent work before a job of this priority may start.
const RESERVED_REQUESTS = [0, 4, 8, 16];

class ApiError extends Error {
  // `retryAfterMs` is only set when PhonkersBase asks for a pause.
  constructor(message, { isTemporary = true, retryAfterMs = null } = {}) {
    super(message);
    this.isTemporary = isTemporary;
    this.retryAfterMs = retryAfterMs;
  }
}

export class PhonkersbaseApi {
  static jobs = [];
  static running = 0;
  static tokens = BUCKET_SIZE;
  static refilledAt = Date.now();
  static pausedUntil = 0;
  static timer = null;

  static fetchArtists(ids, priority) {
    return PhonkersbaseApi.enqueue(
      `/artist/all?limit=${ARTISTS_PER_PAGE}&locale=${Settings.get().locale}&search=${ids.join(",")}`,
      priority,
    );
  }

  static fetchArtistPage(offset, priority) {
    return PhonkersbaseApi.enqueue(
      `/artist/all?limit=${ARTISTS_PER_PAGE}&offset=${offset}&locale=${Settings.get().locale}`,
      priority,
    );
  }

  static fetchOrganisations(offset, priority) {
    return PhonkersbaseApi.enqueue(`/organisation/all?limit=${ORGANISATIONS_PER_PAGE}&offset=${offset}`, priority);
  }

  // The returned job has a `promise`. Lowering its `priority` number moves it forward while it waits.
  static enqueue(path, priority) {
    const job = { path, priority, attempts: 0, started: false };
    job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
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
    const gained = ((now - PhonkersbaseApi.refilledAt) / MINUTE_MS) * REQUESTS_PER_MINUTE;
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
      const job = PhonkersbaseApi.jobs.reduce((best, item) => (item.priority < best.priority ? item : best));
      const parallelLimit = job.priority === Priority.playing ? MAX_PARALLEL_PLAYING : MAX_PARALLEL;
      if (PhonkersbaseApi.running >= parallelLimit) return;
      const needed = 1 + RESERVED_REQUESTS[job.priority];
      if (PhonkersbaseApi.tokens < needed) {
        const waitMs = ((needed - PhonkersbaseApi.tokens) / REQUESTS_PER_MINUTE) * MINUTE_MS;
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
      Diagnostics.ok(PART);
    } catch (error) {
      if (error.retryAfterMs) {
        PhonkersbaseApi.pausedUntil = Date.now() + error.retryAfterMs;
        PhonkersbaseApi.tokens = 0;
      }
      if (error.isTemporary && job.attempts < RETRY_DELAYS_MS.length) {
        // A pause already delays every request.
        const delayMs = error.retryAfterMs ? 0 : RETRY_DELAYS_MS[job.attempts];
        job.attempts += 1;
        PhonkersbaseApi.requeue(job, delayMs);
      } else {
        Diagnostics.fail(PART, error);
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

  // An error reply is never mistaken for "not found": only a valid list of items counts as an answer.
  static async send(path) {
    const response = await fetch(PHONKERSBASE_API_URL + path, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error) => {
      throw new ApiError(`No answer (${error.name})`);
    });
    if (response.status === 429) {
      const seconds = Number(response.headers.get("Retry-After"));
      const retryAfterMs = seconds > 0 ? seconds * SECOND_MS : RATE_LIMIT_PAUSE_MS;
      throw new ApiError("Too many requests", { retryAfterMs });
    }
    if (!response.ok) throw new ApiError(`Error ${response.status}`, { isTemporary: response.status >= 500 });
    const body = await response.json().catch(() => null);
    if (!Array.isArray(body?.items)) throw new ApiError("Unexpected answer");
    return body;
  }
}
