// The speaker: chime, voice, loudness, and a level meter for the grille.
let ctx, bus, analyser, chain = Promise.resolve();

export async function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 8;
    analyser = ctx.createAnalyser(); analyser.fftSize = 512;
    bus = ctx.createGain();
    bus.connect(comp).connect(analyser).connect(ctx.destination);
  }
  await ctx.resume();
}

const CHIMES = { out: [784, 523], in: [523, 784], kept: [523, 659, 784], ask: [659, 659] };

function chime(kind, gain) {
  const notes = CHIMES[kind];
  if (!notes) return 0;
  notes.forEach((f, i) => {
    const t = ctx.currentTime + i * 0.17;
    for (const [mult, amp] of [[1, 0.3], [2, 0.09], [3, 0.04]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * Math.min(gain, 1), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + 0.55);
    }
  });
  return notes.length * 170 + 230;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Announcements queue up; two payments never talk over each other. */
export function announce({ audio, direction, gain = 1, text = '', rang = false, ding = false }, { onStart, onLevel, onEnd }) {
  chain = chain.then(async () => {
    onStart();
    if (ding) { if (ctx) await wait(chime(direction, 0.8)); return onEnd(); }
    if (!ctx) { await wait(3500); return onEnd(); }
    if (!rang) await wait(chime(direction, gain));
    if (!audio) { await wait(1500 + text.length * 45); return onEnd(); }
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
    const src = ctx.createBufferSource();
    src.buffer = await ctx.decodeAudioData(bytes.buffer);
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(g).connect(bus);
    const data = new Uint8Array(analyser.fftSize);
    let live = true;
    (function tick() {
      if (!live) return;
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      onLevel(peak);
      requestAnimationFrame(tick);
    })();
    await new Promise((r) => { src.onended = r; src.start(); });
    live = false; onLevel(0);
    await wait(500);
    onEnd();
  }).catch((e) => { console.error(e); onLevel(0); onEnd(); });
  return chain;
}

/** Microphone -> 16 kHz mono WAV, the format Saaras and voice cloning both like. */
export async function record(maxMs) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const rec = new MediaRecorder(stream);
  const parts = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((r) => { rec.onstop = r; });
  rec.start();
  const timer = setTimeout(() => rec.state === 'recording' && rec.stop(), maxMs);
  return {
    stop: () => rec.state === 'recording' && rec.stop(),
    result: stopped.then(async () => {
      clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
      const raw = await new Blob(parts).arrayBuffer();
      const decoded = await ctx.decodeAudioData(raw);
      const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
      const s = off.createBufferSource(); s.buffer = decoded; s.connect(off.destination); s.start();
      const pcm = (await off.startRendering()).getChannelData(0);
      return { seconds: decoded.duration, file: new File([wav(pcm, 16000)], 'speech.wav', { type: 'audio/wav' }) };
    }),
  };
}

function wav(pcm, rate) {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return v.buffer;
}
