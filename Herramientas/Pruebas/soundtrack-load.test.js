'use strict';
// Cargar un CPK de soundtrack: lectura, archivos faltantes, copia sin recodificar y decodificador HCA.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = file => import(pathToFileURL(path.join(__dirname, '../../js/soundtrack-maker', file)).href);
const date = new Date(2026, 10, 4, 12, 0, 0);
const sha = async blob => crypto.createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');

function tone(frequency, seconds, sampleRate = 48000) {
  const n = Math.round(sampleRate * seconds), left = new Int16Array(n), right = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    left[i] = Math.round(9000 * Math.sin(2 * Math.PI * frequency * i / sampleRate));
    right[i] = Math.round(6000 * Math.sin(2 * Math.PI * (frequency * 1.5) * i / sampleRate));
  }
  return [left, right];
}

async function makeBundle(count = 12, sampleRateOf = () => 48000) {
  const { encodeHca } = await load('hca-encoder.js');
  const { buildAfs2Header, awbParts, buildAcb, buildPlaylistXml } = await load('bank.js');
  const songs = Array.from({ length: count }, (_, i) => {
    const sampleRate = sampleRateOf(i);
    const channels = tone(180 + i * 45, 2, sampleRate);
    return {
      title: `Tema & ${i + 1}`, artist: `Artista ${i + 1}`, numSamples: channels[0].length, sampleRate, channels: 2,
      playlistId: 17000 + i, offset: i + 1, hcaBytes: encodeHca(channels, sampleRate),
    };
  });
  const hcas = songs.map(s => s.hcaBytes);
  const afs2 = buildAfs2Header(hcas.map(h => h.length));
  const parts = awbParts(afs2, hcas);
  const md5 = crypto.createHash('md5');
  for (const part of parts) md5.update(part);
  return {
    songs,
    acb: buildAcb({ songs, awbHeader: afs2.header, awbMd5: new Uint8Array(md5.digest()) }),
    awb: new Uint8Array(await new Blob(parts).arrayBuffer()),
    xml: buildPlaylistXml(songs, { created: date }),
  };
}

async function makeCpk(files) {
  const { createCpkParts } = await load('cpk-parts.js');
  return new Blob(createCpkParts(files.map(([p, data]) => ({ path: p, parts: [data] })), { date }));
}
const ACB = 'common/sound/menu/acb/BGM_P2P.acb';
const AWB = 'common/sound/menu/awb/BGM_P2P.awb';
const XML = 'common/sound/menu/playlist/Playlist.xml';

test('Playlist.xml: comillas simples o dobles, entidades y entradas de PS3', async () => {
  const { parsePlaylistXml } = await load('soundtrack-reader.js');
  const xml = `<?xml version='1.0' encoding='utf-8'?>
<Playlist wepes="17"><CueList Num="3">
  <Label CueName="A" Id="17000" Title="Runaway (U &amp; I)" Artist="Galantis" Offset="1" FadeoutTime="500" />
  <Label CueName='B' Id='17001' Title='Ciudad Mágica' Artist='Tan Bionica'/>
  <Label CueName="C" Target="PS3" Title="No"/>
</CueList><DefaultPlayList Num="1"><List ListName="Menu" NumContents="1"><Label Id="17000"/></List></DefaultPlayList></Playlist>`;
  const labels = parsePlaylistXml(new TextEncoder().encode(xml));
  assert.deepEqual(labels.map(l => l.cueName), ['A', 'B']);
  assert.equal(labels[0].title, 'Runaway (U & I)');
  assert.equal(labels[0].fadeoutTime, 500);
  assert.equal(labels[1].title, 'Ciudad Mágica');
  assert.equal(labels[1].playlistId, 17001);
  assert.equal(parsePlaylistXml(new TextEncoder().encode('esto no es un xml')), null);
});

test('CPK completo: canciones en orden; al regenerar sin cambios, ACB, XML y audio son idénticos', async () => {
  const { loadSoundtrack } = await load('soundtrack-reader.js');
  const { buildSoundtrack } = await load('build.js');
  const bundle = await makeBundle();
  const cpk = await makeCpk([[ACB, bundle.acb], [AWB, bundle.awb], [XML, bundle.xml], ['common/etc/otro.bin', new Uint8Array(600)]]);
  const loaded = await loadSoundtrack(cpk);
  assert.equal(loaded.xml, 'ok');
  assert.equal(loaded.otherFiles, 1);
  assert.deepEqual(loaded.songs.map(s => s.title), bundle.songs.map(s => s.title));
  assert.equal(loaded.songs[3].playlistId, 17003);
  assert.equal(loaded.songs[3].offset, 4);
  const songs = loaded.songs.map(({ error, duration, cueName, ...s }) => s);
  const rebuilt = await buildSoundtrack(songs, { decode: null, encode: null, date });
  assert.equal(Buffer.compare(Buffer.from(rebuilt.acb), Buffer.from(bundle.acb)), 0);
  assert.equal(Buffer.compare(Buffer.from(rebuilt.xml), Buffer.from(bundle.xml)), 0);
  const blob = new Blob(rebuilt.parts);
  const again = await loadSoundtrack(blob);
  for (let i = 0; i < 12; i++) assert.equal(await sha(again.songs[i].hca), await sha(new Blob([bundle.songs[i].hcaBytes])));
});

test('canciones de distinta frecuencia: se conservan y el banco declara cada una', async () => {
  const { loadSoundtrack, cueWaves } = await load('soundtrack-reader.js');
  const { readUtf } = await load('utf.js');
  const { rowsOf } = await load('cpk-reader.js');
  const bundle = await makeBundle(12, i => (i === 5 ? 44100 : 48000));
  const loaded = await loadSoundtrack(await makeCpk([[ACB, bundle.acb], [AWB, bundle.awb], [XML, bundle.xml]]));
  assert.equal(loaded.songs[5].sampleRate, 44100);
  assert.equal(loaded.songs[4].sampleRate, 48000);
  const waves = rowsOf(rowsOf(readUtf(bundle.acb))[0].WaveformTable.table);
  assert.equal(waves[5].SamplingRate, 44100);
  assert.equal(waves[4].SamplingRate, 48000);
  assert.equal(cueWaves(bundle.acb).length, 14);
  const cues = rowsOf(rowsOf(readUtf(bundle.acb))[0].CueTable.table);
  const song5 = cues.find(c => c.CueId === 107 + 5);
  assert.equal(song5.Length, Math.floor(bundle.songs[5].numSamples * 1000 / 44100));
});

test('sin Playlist.xml, con uno ilegible, sin ACB y sin AWB', async () => {
  const { loadSoundtrack, SoundtrackLoadError } = await load('soundtrack-reader.js');
  const bundle = await makeBundle();
  const missing = await loadSoundtrack(await makeCpk([[ACB, bundle.acb], [AWB, bundle.awb]]));
  assert.equal(missing.xml, 'missing');
  assert.equal(missing.songs.length, 12);
  assert.equal(missing.songs[0].title, 'Pista 01');
  assert.equal(missing.songs[0].artist, '');

  const broken = await loadSoundtrack(await makeCpk([[ACB, bundle.acb], [AWB, bundle.awb], [XML, new TextEncoder().encode('<roto>')]]));
  assert.equal(broken.xml, 'invalid');
  assert.equal(broken.songs[11].title, 'Pista 12');

  const noAcb = await loadSoundtrack(await makeCpk([[AWB, bundle.awb], [XML, bundle.xml]]));
  assert.equal(noAcb.acb, false);
  assert.equal(noAcb.xml, 'unused');
  assert.equal(noAcb.songs.length, 12);
  assert.equal(await sha(noAcb.songs[2].hca), await sha(new Blob([bundle.songs[2].hcaBytes])));

  await assert.rejects(loadSoundtrack(await makeCpk([[ACB, bundle.acb], [XML, bundle.xml]])), SoundtrackLoadError);
  await assert.rejects(loadSoundtrack(new Blob([new Uint8Array(4096)])), /no es un CPK/);
});

test('avisa de canciones que faltan en la lista o en el banco', async () => {
  const { loadSoundtrack } = await load('soundtrack-reader.js');
  const bundle = await makeBundle();
  const text = new TextDecoder().decode(bundle.xml)
    .replace(/\s*<Label CueName="BGM0_LIC_MENU_12"[^>]*>/, '')
    .replace('BGM0_LIC_MENU_11', 'BGM0_LIC_MENU_99');
  const loaded = await loadSoundtrack(await makeCpk([[ACB, bundle.acb], [AWB, bundle.awb], [XML, new TextEncoder().encode(text)]]));
  assert.ok(loaded.warnings.some(w => w.includes('su audio no está en el banco')));
  assert.ok(loaded.warnings.some(w => w.includes('no figuraban en Playlist.xml')));
  assert.equal(loaded.songs.length, 12);
});

test('decodificador: lo que codificamos vuelve con alta fidelidad y la duración exacta', async () => {
  const { encodeHca } = await load('hca-encoder.js');
  const { decodeHca, hcaToWav, readHcaInfo } = await load('hca-decoder.js');
  const channels = tone(440, 3);
  for (const options of [{}, { quality: 16 }]) { // 384 kbps y 96 kbps (estéreo de intensidad y agudos reconstruidos)
    const hca = encodeHca(channels, 48000, options);
    const info = readHcaInfo(hca.subarray(0, 96));
    assert.equal(info.sampleCount, channels[0].length);
    const out = decodeHca(hca);
    assert.equal(out.sampleCount, channels[0].length);
    let signal = 0, error = 0;
    for (let i = 4800; i < channels[0].length - 4800; i++) {
      signal += channels[0][i] ** 2;
      error += (channels[0][i] - out.channels[0][i]) ** 2;
    }
    assert.ok(10 * Math.log10(signal / error) > (options.quality ? 5 : 40), `SNR ${10 * Math.log10(signal / error)} con ${JSON.stringify(options)}`);
  }
  const wav = hcaToWav(encodeHca(channels, 48000));
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + channels[0].length * 4);
});

test('CRILAYLA: datos comprimidos a mano se recuperan', async () => {
  const { decompressCrilayla } = await load('cpk-reader.js');
  // Sin coincidencias: bit 0 + byte literal, escritos de atrás hacia adelante.
  const plain = Uint8Array.from({ length: 40 }, (_, i) => (i * 7 + 3) & 0xff);
  const prefix = new Uint8Array(0x100).fill(0x5a);
  const bits = [];
  for (let i = plain.length - 1; i >= 0; i--) {
    bits.push(0);
    for (let b = 7; b >= 0; b--) bits.push((plain[i] >> b) & 1);
  }
  while (bits.length % 8) bits.push(0);
  const stream = new Uint8Array(bits.length / 8);
  for (let i = 0; i < stream.length; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    stream[stream.length - 1 - i] = v;
  }
  const packed = new Uint8Array(16 + stream.length + 0x100);
  packed.set(new TextEncoder().encode('CRILAYLA'), 0);
  const view = new DataView(packed.buffer);
  view.setUint32(8, plain.length, true);
  view.setUint32(12, stream.length, true);
  packed.set(stream, 16);
  packed.set(prefix, 16 + stream.length);
  const out = decompressCrilayla(packed);
  assert.deepEqual([...out.subarray(0, 0x100)], [...prefix]);
  assert.deepEqual([...out.subarray(0x100)], [...plain]);
});
