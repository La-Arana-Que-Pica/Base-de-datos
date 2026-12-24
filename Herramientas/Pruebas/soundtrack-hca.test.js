'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const modulePath = pathToFileURL(path.join(__dirname, '../../js/soundtrack-maker/hca-encoder.js')).href;

function tone(seconds, sampleRate = 48000) {
  const n = Math.round(seconds * sampleRate);
  const left = new Int16Array(n), right = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    left[i] = Math.round(12000 * Math.sin(2 * Math.PI * 440 * i / sampleRate));
    right[i] = Math.round(9000 * Math.sin(2 * Math.PI * 660 * i / sampleRate));
  }
  return [left, right];
}

test('HCA estéreo 48 kHz con la cabecera de los HCA del soundtrack V4', async () => {
  const { encodeHca, crc16 } = await import(modulePath);
  const channels = tone(1.5);
  const hca = encodeHca(channels, 48000);
  const view = new DataView(hca.buffer, hca.byteOffset);
  const text = (p, n) => String.fromCharCode(...hca.subarray(p, p + n));
  assert.equal(text(0, 4), 'HCA\0');
  assert.equal(view.getUint16(4), 0x0200);
  assert.equal(view.getUint16(6), 96);
  assert.equal(text(8, 4), 'fmt\0');
  assert.equal(hca[12], 2);
  const frames = view.getUint32(16), inserted = view.getUint16(20), appended = view.getUint16(22);
  assert.equal(frames * 1024 - inserted - appended, channels[0].length);
  assert.equal(inserted, 128);
  // Mismos parámetros de compresión que BGM_P2P.awb del V4 (bloques de 0x400, 128 bandas, sin estéreo de intensidad).
  assert.equal(Buffer.from(hca.subarray(28, 38)).toString('hex'), '0400010f010080800000');
  assert.equal(text(40, 4), 'ciph');
  assert.equal(view.getUint16(44), 0);
  assert.equal(hca.length, 96 + frames * 1024);
  assert.equal(crc16(hca, 96), 0);
  for (let i = 0; i < frames; i++) {
    const frame = hca.subarray(96 + i * 1024, 96 + (i + 1) * 1024);
    assert.equal(frame[0] << 8 | frame[1], 0xffff, `sincronismo del cuadro ${i}`);
    assert.equal(crc16(frame), 0, `CRC del cuadro ${i}`);
  }
});

test('la codificación es determinista y el silencio produce cuadros válidos', async () => {
  const { encodeHca, crc16 } = await import(modulePath);
  const channels = tone(0.5);
  assert.deepEqual(encodeHca(channels, 48000), encodeHca(channels, 48000));
  const silence = encodeHca([new Int16Array(5000), new Int16Array(5000)], 48000);
  for (let p = 96; p < silence.length; p += 1024) assert.equal(crc16(silence.subarray(p, p + 1024)), 0);
});
