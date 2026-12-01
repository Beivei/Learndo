// Original procedural sound effects created for LearnDO. No recordings/samples are used.
// Run with Node from any directory to reproduce these six deterministic mono PCM WAVs.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const rate = 44100;
const tau = Math.PI * 2;
function voice(t, start, length, hz, gain, flavor = 'bell') {
  const x = t - start;
  if (x < 0 || x >= length) return 0;
  const attack = Math.min(1, x / 0.008);
  const release = Math.min(1, (length - x) / 0.035);
  const envelope = attack * release * Math.exp(-x * (flavor === 'pixel' ? 2 : 4) / length);
  let phase = tau * hz * x;
  if (flavor === 'pop') phase = tau * (hz * x - hz * 0.7 * x * x / (2 * length));
  if (flavor === 'space') phase += 1.2 * Math.sin(tau * 2.3 * x);
  const wave = flavor === 'pixel' ? Math.sin(phase) + 0.2 * Math.sin(3 * phase)
    : flavor === 'bell' ? Math.sin(phase) + 0.18 * Math.sin(2.73 * phase) : Math.sin(phase);
  return gain * envelope * wave;
}
const specs = [
  ['sound_classic_ding', 0.85, [[0, 0.8, 880, 0.48]]],
  ['sound_bubble_pop', 0.38, [[0, 0.35, 690, 0.55, 'pop']]],
  ['sound_gentle_chimes', 1.45, [[0, 1.1, 784, 0.26], [0.18, 1.1, 988, 0.24], [0.36, 1.0, 1175, 0.22]]],
  ['sound_pixel_level_up', 0.95, [[0, 0.18, 523.25, 0.36, 'pixel'], [0.17, 0.18, 659.25, 0.36, 'pixel'], [0.34, 0.18, 783.99, 0.36, 'pixel'], [0.51, 0.4, 1046.5, 0.32, 'pixel']]],
  ['sound_victory_fanfare', 1.55, [[0, 0.3, 523.25, 0.28], [0.23, 0.3, 659.25, 0.28], [0.46, 0.3, 783.99, 0.28], [0.7, 0.8, 1046.5, 0.32], [0.7, 0.8, 523.25, 0.15]]],
  ['sound_cosmic_echo', 1.85, [[0, 1.3, 392, 0.28, 'space'], [0.16, 1.3, 587.33, 0.22, 'space'], [0.32, 1.3, 783.99, 0.18, 'space'], [0.58, 1.2, 392, 0.1, 'space']]],
];
const entries = [];
for (const [code, duration, voices] of specs) {
  const frames = Math.round(duration * rate);
  const buffer = Buffer.alloc(44 + frames * 2);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(frames * 2, 40);
  let peak = 0;
  for (let i = 0; i < frames; i++) {
    const sample = voices.reduce((sum, args) => sum + voice(i / rate, ...args), 0);
    if (Math.abs(sample) >= 1) throw Error('Clipping in ' + code);
    peak = Math.max(peak, Math.abs(sample));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  const filename = code + '.wav';
  fs.writeFileSync(path.join(__dirname, filename), buffer);
  entries.push({ code, file: filename, seconds: duration, sampleRate: rate, channels: 1, bitsPerSample: 16, peak, SHA256: crypto.createHash('sha256').update(buffer).digest('hex') });
}
fs.writeFileSync(path.join(__dirname, 'manifest.json'), JSON.stringify({ origin: 'Original procedural LearnDO sound effects; user approved October 28, 2026. No third-party samples, recordings or commercial music.', license: 'CC0-1.0', entries }, null, 2));
console.log('Generated six original PCM WAV assets without clipping.');
