'use strict';
// Caracteres que hacen que PES 2018 no arranque (SND-08: con «Á» en Playlist.xml el juego no entra; con «ú» sí).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../js/soundtrack-maker/bank.js')).href);

test('detecta mayúsculas con tilde y símbolos de riesgo; deja pasar las minúsculas con tilde', async () => {
  const { riskyGameChars } = await load();
  assert.deepEqual(riskyGameChars('Trenes, camiones y tractores — Árbol').filter(c => c !== '—'), ['Á']);
  assert.deepEqual(riskyGameChars('ÉÍÓÚÑÜ'), ['É', 'Í', 'Ó', 'Ú', 'Ñ', 'Ü']);
  assert.deepEqual(riskyGameChars('Pappo’s “Blues”…'), ['’', '“', '”', '…']);
  assert.deepEqual(riskyGameChars('De música ligera · Ciudad Mágica · Fito Páez · Niño · Qué ves · Andrés'), []);
  assert.deepEqual(riskyGameChars("Pappo's Blues (feat. X), Y lo que quiero... & 2 Minutos"), []);
  assert.deepEqual(riskyGameChars('a\u0007b'), ['\u0007']);
});

test('safeGameText corrige sin perder lo que el juego admite', async () => {
  const { safeGameText, riskyGameChars } = await load();
  assert.equal(safeGameText('Árbol'), 'Arbol');
  assert.equal(safeGameText('ÑANDÚ'), 'NANDU');
  assert.equal(safeGameText('Pappo’s Blues'), "Pappo's Blues");
  assert.equal(safeGameText('Y lo que quiero…'), 'Y lo que quiero...');
  assert.equal(safeGameText('De música ligera'), 'De música ligera');
  for (const s of ['Ü ß Ø € 😀', 'Niño – “ok”', 'ÁÉÍÓÚ']) assert.deepEqual(riskyGameChars(safeGameText(s)), [], s);
});

test('Playlist.xml no se genera con caracteres de riesgo', async () => {
  const { buildPlaylistXml } = await load();
  const song = { title: 'Trenes, camiones y tractores', artist: 'Árbol', numSamples: 48000 * 100 };
  assert.throws(() => buildPlaylistXml([song]), /no admite/);
  assert.doesNotThrow(() => buildPlaylistXml([{ ...song, artist: 'Arbol' }]));
});
