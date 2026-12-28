/** A small fixed-window counter: at most `max` hits per key in each window. */
export function limiter({ max, windowMs }) {
  const hits = new Map();
  const current = (key) => {
    let entry = hits.get(key);
    if (!entry || Date.now() - entry.start >= windowMs) {
      entry = { start: Date.now(), count: 0 };
      hits.set(key, entry);
    }
    return entry;
  };
  return {
    blocked: (key) => current(key).count >= max,
    take(key) {
      const entry = current(key);
      entry.count += 1;
      return entry.count <= max;
    },
    prune() {
      for (const [key, e] of hits) if (Date.now() - e.start >= windowMs) hits.delete(key);
    },
  };
}
