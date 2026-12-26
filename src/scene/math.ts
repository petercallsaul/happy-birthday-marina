export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function easeInCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u;
}

export function easeOutExpo(t: number): number {
  const u = clamp(t, 0, 1);
  return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
}

export function easeOutBack(t: number): number {
  const u = clamp(t, 0, 1);
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

/** Deterministic PRNG for repeatable strand/particle seeds. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Monotone cubic interpolation (Fritsch-Carlson) with flat endpoint tangents.
 * Guarantees zero overshoot and silky smooth reversible scroll choreography.
 */
export function createMonotoneTrack(keys: ReadonlyArray<readonly [number, number]>): (t: number) => number {
  const n = keys.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => keys[0][1];

  const xs = keys.map((k) => k[0]);
  const ys = keys.map((k) => k[1]);
  const ds: number[] = [];
  const ms = new Array<number>(n).fill(0);

  for (let i = 0; i < n - 1; i++) {
    ds.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
  }

  for (let i = 1; i < n - 1; i++) {
    if (ds[i - 1] * ds[i] > 0) {
      ms[i] = (ds[i - 1] + ds[i]) * 0.5;
    }
  }

  // Flat tangents at both ends (ms[0] = 0, ms[n - 1] = 0).
  for (let i = 0; i < n - 1; i++) {
    const d = ds[i];
    if (Math.abs(d) < 1e-6) {
      ms[i] = 0;
      ms[i + 1] = 0;
    } else {
      const a = ms[i] / d;
      const b = ms[i + 1] / d;
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        ms[i] = tau * a * d;
        ms[i + 1] = tau * b * d;
      }
    }
  }

  return (t: number): number => {
    if (t <= xs[0]) return ys[0];
    if (t >= xs[n - 1]) return ys[n - 1];

    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= t) lo = mid;
      else hi = mid;
    }

    const h = xs[hi] - xs[lo];
    const u = (t - xs[lo]) / h;
    const u2 = u * u;
    const u3 = u2 * u;

    return (
      (2 * u3 - 3 * u2 + 1) * ys[lo] +
      (u3 - 2 * u2 + u) * h * ms[lo] +
      (-2 * u3 + 3 * u2) * ys[hi] +
      (u3 - u2) * h * ms[hi]
    );
  };
}
