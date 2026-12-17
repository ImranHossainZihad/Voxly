/** RMS of each 100 ms frame (fr samples). */
function loudness(samples: Float32Array, fr: number): Float64Array {
  return Float64Array.from({ length: Math.floor(samples.length / fr) }, (_, f) => {
    let e = 0;
    for (let i = f * fr; i < (f + 1) * fr; i++) e += samples[i] * samples[i];
    return Math.sqrt(e / fr);
  });
}

/** The frame in [lo, hi) in the middle of the quietest 300 ms. */
function quietest(r: Float64Array, lo: number, hi: number): number {
  let c = lo, best = Infinity;
  for (let i = lo; i < hi; i++) {
    const e = r[i - 1] ** 2 + r[i] ** 2 + (r[i + 1] ?? 0) ** 2;
    if (e < best) [best, c] = [e, i];
  }
  return c;
}

/**
 * Where to cut 28 s of 16 kHz audio that goes on: in the quietest 300 ms from 14 to 24 s. Shorter pieces cost
 * accuracy (14 s against 20 s: 2 more wrong words in 100), and 4 s stay behind so that the last piece is not a scrap.
 */
export const pausePoint = (samples: Float32Array): number => quietest(loudness(samples, 1600), 140, 240) * 1600;

/**
 * Splits audio into even pieces of at most maxSec, cut at the quietest 300 ms near each target, and drops
 * pieces that hold no speech. Even pieces avoid tiny silent tails, on which Whisper invents repeated words.
 * Returns views into the same buffer (no copies).
 */
export function splitAudio(samples: Float32Array, rate: number, maxSec: number): Float32Array[] {
  const fr = Math.floor(rate / 10), r = loudness(samples, fr), n = r.length;
  if (n < 3) return [samples];
  const M = Math.round(maxSec * 10), cuts: [number, number][] = [];
  let s = 0;
  while (samples.length - s * fr > M * fr) {
    const k = Math.ceil((n - s) / (0.85 * M)), t = (n - s) / k;
    const lo = Math.max(s + 1, s + Math.floor(t * 0.6));
    const c = quietest(r, lo, Math.max(lo + 1, Math.min(s + M, s + Math.floor(t * 1.4), n - 10)));
    cuts.push([s, c]);
    s = c;
  }
  cuts.push([s, n]);
  // Silent: the 3rd-loudest frame is near the floor. Room noise stays below 1.24 × floor, speech above.
  const floor = percentile(r, 10), lim = (cuts.length > 1 ? 1.5 : 1.25) * floor;
  return cuts
    .filter(([a, b]) => [...r.subarray(a, b)].sort((x, y) => y - x)[2] > lim)
    .map(([a, b]) => samples.subarray(a * fr, b < n ? b * fr : samples.length));
}

/** Linear-interpolated percentile, as numpy computes it. */
function percentile(x: Float64Array, p: number): number {
  const s = Float64Array.from(x).sort(), i = ((s.length - 1) * p) / 100, j = Math.floor(i);
  return s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j);
}

/** Splits text into pieces of at most max characters, preferring line and sentence ends, then spaces. */
export function splitText(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const at = (re: RegExp) => Math.max(...[...head.matchAll(re)].map((m) => m.index! + m[0].length), -1);
    let cut = at(/\n+/g);
    if (cut < max / 2) cut = Math.max(cut, at(/[।?!.]\s+/g));
    if (cut < max / 2) cut = Math.max(cut, at(/\s+/g));
    if (cut <= 0) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** 16-bit mono WAV, the smallest lossless format every speech API accepts. */
export function pcmToWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}
