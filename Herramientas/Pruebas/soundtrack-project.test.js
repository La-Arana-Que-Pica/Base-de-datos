'use strict';
// Proyecto .laqpst (guardar y seguir otro día) y orden alfabético.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../js/soundtrack-maker/project.js')).href);
const bytes = async blob => Buffer.from(await blob.arrayBuffer());

test('guardar y abrir un proyecto conserva audio, textos, orden y datos del CPK', async () => {
  const { saveProject, openProject } = await load();
  const mp3 = new File([crypto.randomBytes(5000)], 'Creep - Radiohead.mp3', { type: 'audio/mpeg' });
  const hca = new Blob([crypto.randomBytes(7000)]);
  const songs = [
    { file: mp3, hca: false, title: 'Creep', artist: 'Radiohead', name: mp3.name, hash: 'abc', duration: 238.6 },
    { file: hca, hca: true, title: 'Ciudad Mágica', artist: 'Tan Bionica', name: 'BGM0_LIC_MENU_06', origin: 'cpk', numSamples: 9240000, sampleRate: 44100, channels: 2, playlistId: 17005, offset: 6 },
  ];
  const blob = saveProject({ songs, cpkName: 'Mi_Soundtrack' });
  const project = await openProject(blob);
  assert.equal(project.cpkName, 'Mi_Soundtrack');
  assert.equal(project.songs.length, 2);
  const [a, b] = project.songs;
  assert.equal(a.title, 'Creep');
  assert.equal(a.hca, false);
  assert.equal(a.file.name, 'Creep - Radiohead.mp3');
  assert.equal(a.file.type, 'audio/mpeg');
  assert.equal(a.duration, 238.6);
  assert.deepEqual(await bytes(a.file), await bytes(mp3));
  assert.equal(b.hca, true);
  assert.equal(b.sampleRate, 44100);
  assert.equal(b.playlistId, 17005);
  assert.equal(b.offset, 6);
  assert.equal(b.origin, 'cpk');
  assert.deepEqual(await bytes(b.file), await bytes(hca));
});

test('rechaza archivos que no son proyectos o están incompletos', async () => {
  const { saveProject, openProject, ProjectError } = await load();
  await assert.rejects(openProject(new Blob(['hola'])), ProjectError);
  const ok = saveProject({ songs: [{ file: new File([new Uint8Array(3000)], 'a.mp3'), hca: false, title: 'A', artist: '' }] });
  await assert.rejects(openProject(ok.slice(0, ok.size - 100)), /incompleto/);
});

test('orden alfabético en español, por título o por artista', async () => {
  const { sortSongs } = await load();
  const songs = [
    { title: 'Ya no sos igual', artist: '2 Minutos' },
    { title: 'Ángel', artist: 'Babasónicos' },
    { title: 'bestia pop', artist: 'Patricio Rey' },
    { title: 'Persiana americana', artist: 'Soda Stereo' },
    { title: 'De música ligera', artist: 'Soda Stereo' },
    { title: '10 años', artist: 'Árbol' },
    { title: '2 de abril', artist: 'Árbol' },
  ];
  assert.deepEqual(sortSongs(songs, 'title').map(s => s.title),
    ['2 de abril', '10 años', 'Ángel', 'bestia pop', 'De música ligera', 'Persiana americana', 'Ya no sos igual']);
  assert.deepEqual(sortSongs(songs, 'artist').map(s => `${s.artist}/${s.title}`),
    ['2 Minutos/Ya no sos igual', 'Árbol/2 de abril', 'Árbol/10 años', 'Babasónicos/Ángel', 'Patricio Rey/bestia pop', 'Soda Stereo/De música ligera', 'Soda Stereo/Persiana americana']);
  assert.equal(songs[0].title, 'Ya no sos igual', 'no modifica la lista original');
});
