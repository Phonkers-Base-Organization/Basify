import { Settings } from "./settings.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { sleep } from "../utils/async.js";

const API_URL = "https://api.phonkersbase.com/api/v1";
const PART = "PhonkersBase connection";
// The API allows 50 requests per minute for one IP address. A few are left unused as a safety margin.
const REQUESTS_PER_MINUTE = 50;
const BUCKET_SIZE = 46;
const MAX_PARALLEL = 4;
const TIMEOUT_MS = 15000;
const RETRY_DELAYS_MS = [1000, 4000];
const RATE_LIMIT_PAUSE_MS = 10000;

export const ARTISTS_PER_REQUEST = 50;
export const ARTISTS_PER_PAGE = 200;

export const Priority = { playing: 0, visible: 1, playlist: 2, background: 3 };

// Requests that must stay available for more urgent work before a job of this priority may start.
const RESERVED_REQUESTS = [0, 4, 8, 16];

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
    return PhonkersbaseApi.enqueue(`/organisation/all?limit=500&offset=${offset}`, priority);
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
    const gained = ((now - PhonkersbaseApi.refilledAt) / 60000) * REQUESTS_PER_MINUTE;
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
      // The playing track may use one extra connection, so it never waits for a playlist.
      const parallelLimit = job.priority === Priority.playing ? MAX_PARALLEL + 2 : MAX_PARALLEL;
      if (PhonkersbaseApi.running >= parallelLimit) return;
      const needed = 1 + RESERVED_REQUESTS[job.priority];
      if (PhonkersbaseApi.tokens < needed) {
        const waitMs = ((needed - PhonkersbaseApi.tokens) / REQUESTS_PER_MINUTE) * 60000;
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
      if (error.rateLimited) {
        PhonkersbaseApi.pausedUntil = Date.now() + error.retryAfterMs;
        PhonkersbaseApi.tokens = 0;
      }
      const canRetry = error.rateLimited || error.temporary;
      if (canRetry && job.attempts < RETRY_DELAYS_MS.length) {
        const delayMs = error.rateLimited ? 0 : RETRY_DELAYS_MS[job.attempts];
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
    let response;
    try {
      response = await fetch(API_URL + path, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw Object.assign(new Error(`No answer (${error.name})`), { temporary: true });
    }
    if (response.status === 429) {
      const seconds = Number(response.headers.get("Retry-After"));
      throw Object.assign(new Error("Too many requests"), {
        rateLimited: true,
        retryAfterMs: seconds > 0 ? seconds * 1000 : RATE_LIMIT_PAUSE_MS,
      });
    }
    if (!response.ok) {
      throw Object.assign(new Error(`Error ${response.status}`), { temporary: response.status >= 500 });
    }
    const body = await response.json().catch(() => null);
    if (!Array.isArray(body?.items)) throw Object.assign(new Error("Unexpected answer"), { temporary: true });
    return body;
  }
}
