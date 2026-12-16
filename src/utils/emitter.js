export class Emitter {
  listeners = new Set();

  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(...args) {
    for (const listener of [...this.listeners]) {
      try {
        listener(...args);
      } catch (error) {
        console.error("[Basify] Listener failed:", error);
      }
    }
  }
}
