// Every sound is synthesised, so there is nothing to license or download.
// Each function takes the context, so the same code plays live and renders to a file.
const noiseCache = new WeakMap();
function noiseBuffer(c) {
  if (!noiseCache.has(c)) {
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(c, b);
  }
  return noiseCache.get(c);
}
// hold keeps the note at full level until just before it ends, like a horn; otherwise it fades like a pluck
function env(c, out, t, g, dur, a, hold) {
  const n = c.createGain();
  n.gain.setValueAtTime(0.0001, t);
  n.gain.linearRampToValueAtTime(g, t + a);
  if (hold) n.gain.setValueAtTime(g, t + dur - 0.05);
  n.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(out);
  return n;
}
function filt(c, out, type, f, q) {
  const n = c.createBiquadFilter();
  n.type = type; n.frequency.value = f; n.Q.value = q || 0.7;
  n.connect(out);
  return n;
}
function tone(c, out, t, f, dur, g, o = {}) {
  let dest = env(c, out, t, g, dur, o.a || 0.004, o.hold);
  if (o.lp) dest = filt(c, dest, "lowpass", o.lp, o.q);
  const n = c.createOscillator();
  n.type = o.type || "sine";
  n.frequency.setValueAtTime(f, t);
  if (o.to) n.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
  n.connect(dest); n.start(t); n.stop(t + dur + 0.02);
}
function hiss(c, out, t, type, f, dur, g, o = {}) {
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c); n.loop = true;
  n.connect(filt(c, env(c, out, t, g, dur, o.a || 0.002), type, f, o.q));
  n.start(t, Math.random()); n.stop(t + dur + 0.02);
}
const boom = (c, o, t, g = 0.9) => { tone(c, o, t, 130, 0.38, g, { to: 48, glide: 0.12 }); hiss(c, o, t, "lowpass", 900, 0.04, g * 0.4); };
const slap = (c, o, t, g = 0.4) => { tone(c, o, t, 420, 0.09, g * 0.6, { to: 300 }); hiss(c, o, t, "bandpass", 2600, 0.08, g, { q: 0.9 }); };
const reed = (c, o, t, f, dur, g) => { [1, 1.004, 2].forEach((m, i) => tone(c, o, t, f * m, dur, i === 2 ? g * 0.35 : g, { type: "sawtooth", lp: 1700, a: 0.03 })); };

function master(c) {
  const comp = c.createDynamicsCompressor(), g = c.createGain(), post = c.createGain();
  g.gain.value = 0.75; post.gain.value = 0.8; // after the compressor, which adds make-up gain of its own
  g.connect(comp); comp.connect(post); post.connect(c.destination);
  return g;
}

// Look-ahead step clock: play(time, step) is called just before each step is due
function clock(c, stepLen, play) {
  let step = 0, next = c.currentTime + 0.06;
  const id = setInterval(() => {
    while (next < c.currentTime + 0.14) { play(next, step++); next += stepLen(); }
  }, 25);
  return () => clearInterval(id);
}

const phoneShare = (file) => matchMedia("(pointer: coarse)").matches && !!navigator.canShare && navigator.canShare({ files: [file] });
async function shareFile(blob, name, text) {
  const file = new File([blob], name, { type: blob.type });
  if (phoneShare(file)) {
    try { await navigator.share({ files: [file], text }); return "Shared!"; }
    catch (e) { if (e.name === "AbortError") return ""; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return "Saved to your downloads.";
}
