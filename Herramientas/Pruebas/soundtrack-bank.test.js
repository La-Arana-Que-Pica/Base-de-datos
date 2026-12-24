'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = file => import(pathToFileURL(path.join(__dirname, '../../js/soundtrack-maker', file)).href);
const ORIGINAL_ACB_SHA256 = 'bdeb14868e05ba0cc72017b9d4d1d1e4c0585312112a1583f602c226b7da1b29';

test('la plantilla reconstruye byte a byte el BGM_P2P.acb original de PES 2018', async () => {
  const { templateTable } = await load('bank.js');
  const { writeUtf } = await load('utf.js');
  const bytes = writeUtf(templateTable(), { root: true });
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), ORIGINAL_ACB_SHA256);
});

function fakeBank(bank, count) {
  const songs = Array.from({ length: count }, (_, i) => ({ title: `Tema ${i}`, artist: 'Artista', numSamples: 48000 * (100 + i) }));
  const sizes = songs.map((_, i) => 1000 + i * 37);
  const afs2 = bank.buildAfs2Header(sizes);
  const md5 = crypto.createHash('md5');
  for (const part of bank.awbParts(afs2, sizes.map(n => new Uint8Array(n)))) md5.update(part);
  const acb = bank.buildAcb({ songs, awbHeader: afs2.header, awbMd5: new Uint8Array(md5.digest()) });
  return { songs, afs2, acb };
}

test('banco de 12 y de 32 canciones: CueId ascendentes, nombres ordenados, MD5 y cabecera AFS2', async () => {
  const bank = await load('bank.js');
  for (const count of [12, 32]) {
    const { afs2, acb } = fakeBank(bank, count);
    const info = bank.inspectAcb(acb);
    assert.ok(info.cueIdsAscending, `CueId ascendentes con ${count}`);
    assert.equal(info.waveCount, count);
    assert.deepEqual(info.cueNames, [...info.cueNames].sort());
    assert.ok(info.cueNames.includes(bank.songCueName(count - 1)));
    assert.deepEqual(info.afs2Header.subarray(0, afs2.header.length), afs2.header);
    assert.equal(info.afs2Header.length, afs2.header.length + 2);
    assert.ok(afs2.starts.every(s => s % 32 === 0));
  }
  assert.throws(() => fakeBank(bank, 33), RangeError);
});

test('Playlist.xml: BOM, CRLF, textos escapados y recortados a 63 bytes', async () => {
  const bank = await load('bank.js');
  const songs = [
    { title: 'Runaway (U & I)', artist: 'Galantis <"x">', numSamples: 48000 * 200 },
    { title: 'á'.repeat(40), artist: 'B', numSamples: 48000 * 100 },
  ];
  const xml = bank.buildPlaylistXml(songs, { created: new Date(2026, 10, 2, 12, 0, 0) });
  assert.deepEqual([...xml.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = new TextDecoder().decode(xml.subarray(3));
  assert.ok(text.includes('\r\n') && !/[^\r]\n/.test(text));
  assert.ok(text.includes('Title="Runaway (U &amp; I)" Artist="Galantis &lt;&quot;x&quot;&gt;"'));
  assert.ok(text.includes(`Title="${'á'.repeat(31)}"`), 'recorta a 62 bytes sin partir la «á»');
  assert.ok(text.includes('<CueList Num="2">') && text.includes('NumContents="2"'));
  assert.ok(text.includes('<Label CueName="BGM0_LIC_MENU_01" Id="18000"'));
  assert.equal(bank.truncateUtf8('abc', 2), 'ab');
});
