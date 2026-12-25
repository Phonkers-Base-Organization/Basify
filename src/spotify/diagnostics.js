import { Emitter } from "../utils/emitter.js";
import { Log } from "../utils/log.js";

// Remembers which parts of Basify work right now. Each problem is logged once, not on every attempt.
export class Diagnostics {
  static parts = new Map();
  static changed = new Emitter();

  static ok(part) {
    if (Diagnostics.parts.get(part)?.ok) return;
    const wasBroken = Diagnostics.parts.has(part);
    Diagnostics.parts.set(part, { ok: true, detail: null });
    if (wasBroken) Log.info(`Working again: ${part}`);
    Diagnostics.changed.emit();
  }

  static fail(part, error) {
    const detail = error instanceof Error ? error.message : String(error ?? "Unknown problem");
    const known = Diagnostics.parts.get(part);
    if (known && !known.ok && known.detail === detail) return;
    Diagnostics.parts.set(part, { ok: false, detail });
    Log.warn(`Not working: ${part}. ${detail}`);
    Diagnostics.changed.emit();
  }

  static list() {
    return [...Diagnostics.parts].map(([part, state]) => ({ part, ...state }));
  }
}
