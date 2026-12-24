'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = file => import(pathToFileURL(path.join(__dirname, '../../js', file)).href);
const date = new Date(2026, 10, 2, 12, 0, 0);

test('MD5 incremental igual al de Node, en cualquier partición', async () => {
  const { Md5 } = await load('soundtrack-maker/md5.js');
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000, 100003]) {
    const data = new Uint8Array(crypto.randomBytes(n));
    const md5 = new Md5().update(data.subarray(0, n >> 1)).update(data.subarray(n >> 1));
    assert.equal(Buffer.from(md5.digest()).toString('hex'), crypto.createHash('md5').update(data).digest('hex'), `largo ${n}`);
  }
});

test('el CPK por partes es idéntico byte a byte al createCpk de Miniface Studio (confirmado en PES 2018)', async () => {
  const { createCpkParts } = await load('soundtrack-maker/cpk-parts.js');
  const { createCpk } = await load('miniface-studio/cpk.js');
  const files = [['common/sound/menu/awb/BGM_P2P.awb', 70001], ['common/sound/menu/acb/BGM_P2P.acb', 8800], ['common/sound/menu/playlist/Playlist.xml', 3108]]
    .map(([p, n]) => ({ path: p, data: new Uint8Array(crypto.randomBytes(n)) }));
  const reference = createCpk(files, { date, toolVersion: 'X' });
  const parts = createCpkParts(files.map(f => ({ path: f.path, parts: [f.data.subarray(0, 77), new Blob([f.data.subarray(77)])] })), { date, toolVersion: 'X' });
  const mine = new Uint8Array(await new Blob(parts).arrayBuffer());
  assert.equal(Buffer.compare(Buffer.from(reference), Buffer.from(mine)), 0);
});

test('metadatos: ID3v2.3 UTF-16, ID3v2.4 UTF-8, ID3v1 y nombre de archivo', async () => {
  const { readId3v2, readId3v1, metaFromFileName } = await load('soundtrack-maker/id3.js');
  const frame = (id, payload, v4) => {
    const head = Buffer.alloc(10);
    head.write(id, 0, 'latin1');
    if (v4) head.writeUInt32BE(((payload.length & 0xfe00000) << 3) | ((payload.length & 0x1fc000) << 2) | ((payload.length & 0x3f80) << 1) | (payload.length & 0x7f), 4);
    else head.writeUInt32BE(payload.length, 4);
    return Buffer.concat([head, payload]);
  };
  const tag = (version, frames) => {
    const body = Buffer.concat(frames);
    const head = Buffer.from([0x49, 0x44, 0x33, version, 0, 0, 0, 0, 0, 0]);
    head[6] = (body.length >> 21) & 0x7f; head[7] = (body.length >> 14) & 0x7f; head[8] = (body.length >> 7) & 0x7f; head[9] = body.length & 0x7f;
    return new Uint8Array(Buffer.concat([head, body]));
  };
  const utf16 = s => Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(s + '\0', 'utf16le')]);
  assert.deepEqual(readId3v2(tag(3, [frame('TIT2', utf16('Ciudad Mágica')), frame('TPE1', utf16('Tan Bionica'))])), { title: 'Ciudad Mágica', artist: 'Tan Bionica' });
  assert.deepEqual(readId3v2(tag(4, [frame('TPE1', Buffer.concat([Buffer.from([3]), Buffer.from('Galantis')]), true), frame('TIT2', Buffer.concat([Buffer.from([3]), Buffer.from('Runaway (U & I)')]), true)])),
    { artist: 'Galantis', title: 'Runaway (U & I)' });
  const v1 = Buffer.alloc(128); v1.write('TAG'); v1.write('Creep', 3, 'latin1'); v1.write('Radiohead', 33, 'latin1');
  assert.deepEqual(readId3v1(new Uint8Array(v1)), { title: 'Creep', artist: 'Radiohead' });
  assert.deepEqual(metaFromFileName('Radiohead - Creep.mp3'), { artist: 'Radiohead', title: 'Creep' });
  assert.deepEqual(metaFromFileName('Creep - 1792079237.mp3'), { title: 'Creep', artist: '' });
});

test('generación completa: 12 canciones → CPK con ACB, AWB y Playlist.xml coherentes; límites 12 y 32', async () => {
  const { buildSoundtrack, sanitizeCpkName } = await load('soundtrack-maker/build.js');
  const { encodeHca } = await load('soundtrack-maker/hca-encoder.js');
  const { inspectAcb, MAX_SONGS } = await load('soundtrack-maker/bank.js');
  const tone = (f, seconds) => {
    const n = 48000 * seconds, l = new Int16Array(n);
    for (let i = 0; i < n; i++) l[i] = Math.round(8000 * Math.sin(2 * Math.PI * f * i / 48000));
    return [l, l.slice()];
  };
  const songs = Array.from({ length: 12 }, (_, i) => ({ file: { f: 200 + 30 * i }, title: `Tono ${i + 1}`, artist: 'Prueba' }));
  const io = { decode: async f => ({ channels: tone(f.f, 2), sampleRate: 48000 }), encode: async pcm => encodeHca(pcm.channels, 48000), keepHcaAs: h => new Blob([h]), date };
  const stages = [];
  const result = await buildSoundtrack(songs, { ...io, onProgress: p => stages.push(p.stage) });
  const cpk = Buffer.from(await new Blob(result.parts).arrayBuffer());
  assert.equal(cpk.length, result.cpkSize);
  assert.equal(cpk.subarray(0, 4).toString(), 'CPK ');
  const info = inspectAcb(result.acb);
  assert.ok(info.cueIdsAscending);
  assert.equal(info.waveCount, 12);
  // El MD5 guardado en el ACB es el del AWB que va dentro del CPK.
  // La cabecera AFS2 aparece dos veces: copiada dentro del ACB (que va primero) y al comienzo del AWB.
  const afs2 = Buffer.from(info.afs2Header.subarray(0, 32));
  const awbStart = cpk.indexOf(afs2, cpk.indexOf(afs2) + 1);
  const awb = cpk.subarray(awbStart, awbStart + result.awbSize);
  assert.equal(crypto.createHash('md5').update(awb).digest('hex'), Buffer.from(info.md5).toString('hex'));
  assert.ok(new TextDecoder().decode(result.xml).includes('Title="Tono 12"'));
  assert.ok(stages.includes('decode') && stages.includes('encode') && stages.at(-1) === 'package');
  await assert.rejects(buildSoundtrack(songs.slice(0, 11), io), RangeError);
  await assert.rejects(buildSoundtrack(Array.from({ length: MAX_SONGS + 1 }, () => songs[0]), io), RangeError);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(buildSoundtrack(songs, { ...io, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(sanitizeCpkName('Mi Soundtrack ñandú!'), 'Mi_Soundtrack_nandu.cpk');
  assert.equal(sanitizeCpkName(''), 'LAqP_Soundtrack.cpk');
  // DpFileList guarda 36 bytes por nombre: con 41 caracteres el juego no arrancó (SND-08). Máximo 35 contando «.cpk».
  const long = sanitizeCpkName('Rock_Nacional_Spider_Patch_Soundtrack');
  assert.ok(long.length <= 35, long);
  assert.equal(long, 'Rock_Nacional_Spider_Patch_Soun.cpk');
  assert.ok(sanitizeCpkName('LAqP_2026_V4_editado_editado_editado').length <= 35);
});
