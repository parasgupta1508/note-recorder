// 16-bit mono WAV file from the recorder's own chunks of Int16 samples. Pure logic (no DOM): Node tests load this same file.
// chunks: array of Int16Array, n: total samples, rate: samples a second  ->  Uint8Array holding the .wav file
function writeWav16(chunks, n, rate) {
  const bytes = n * 2, out = new Uint8Array(44 + bytes), dv = new DataView(out.buffer), tag = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); dv.setUint32(4, 36 + bytes, true); tag(8, 'WAVE'); tag(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); tag(36, 'data'); dv.setUint32(40, bytes, true);
  let o = 44; for (const c of chunks) for (let i = 0; i < c.length && o < out.length; i++, o += 2) dv.setInt16(o, c[i], true);
  return out;
}
