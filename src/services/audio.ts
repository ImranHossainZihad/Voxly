const OUT = 16000;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export type Resampler = ((block: Float32Array) => Float32Array) & { flush: () => Float32Array };

/**
 * Streaming resampler to 16 kHz mono f32, the format speech models expect. Windowed-sinc (Blackman) low-pass
 * at 0.92 × the lower Nyquist, 24 zero crossings each side, one precomputed phase per output position mod L.
 * State is kept between blocks, so any block sizes give the same samples.
 */
export function resampler(rate: number): Resampler {
  if (rate === OUT) return Object.assign((b: Float32Array) => b, { flush: () => new Float32Array(0) });
  const g = gcd(OUT, rate), L = OUT / g, M = rate / g; // output n sits at input position n·M/L
  const fc = (0.92 * Math.min(rate, OUT)) / 2 / rate; // cycles per input sample
  const W = 24 / (2 * fc); // half-width in input samples
  const K = Math.ceil(W);
  const taps: Float64Array[] = [];
  for (let p = 0; p < L; p++) {
    const h = new Float64Array(2 * K);
    let sum = 0;
    for (let m = -K + 1; m <= K; m++) {
      const x = p / L - m; // distance from input sample i+m to the output position
      const w = Math.abs(x) >= W ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * x) / W) + 0.08 * Math.cos((2 * Math.PI * x) / W);
      const s = x === 0 ? 1 : Math.sin(2 * Math.PI * fc * x) / (2 * Math.PI * fc * x);
      sum += h[m + K - 1] = s * w;
    }
    for (let j = 0; j < h.length; j++) h[j] /= sum; // unity gain at DC
    taps.push(h);
  }
  let buf = new Float32Array(2 * K); // input history; buf[0] is input index `base`
  let len = K, base = -K; // K leading zeros
  let i = 0, ph = 0, total = 0, made = 0; // next output's input index and phase; input and output counts

  const run = (limit: number) => {
    const out: number[] = [];
    while (i + K < base + len && made < limit) {
      const h = taps[ph], o = i - K + 1 - base;
      let acc = 0;
      for (let j = 0; j < h.length; j++) acc += buf[o + j] * h[j];
      out.push(acc);
      made++;
      ph += M;
      i += Math.floor(ph / L);
      ph %= L;
    }
    const drop = Math.min(len, Math.max(0, i - K + 1 - base)); // samples no later output needs
    buf.copyWithin(0, drop, len);
    len -= drop;
    base += drop;
    return Float32Array.from(out);
  };
  const push = (b: Float32Array) => {
    if (len + b.length > buf.length) {
      const nb = new Float32Array(Math.max(2 * buf.length, len + b.length));
      nb.set(buf.subarray(0, len));
      buf = nb;
    }
    buf.set(b, len);
    len += b.length;
  };
  return Object.assign(
    (b: Float32Array) => {
      push(b);
      total += b.length;
      return run(Infinity);
    },
    {
      flush: () => {
        push(new Float32Array(K + 1)); // zeros after the end
        return run(Math.ceil((total * L) / M));
      },
    },
  );
}

export function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
