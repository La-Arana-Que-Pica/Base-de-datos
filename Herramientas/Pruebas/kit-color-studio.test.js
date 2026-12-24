'use strict';
// Kit Color Studio: pruebas de los módulos puros (sin navegador). Los colores esperados de los fixtures los calculó
// el conversor Python original (Conversor_Kits/herramientas/conversor_kits/colores_menu.colores_kit).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..', '..');
const FIX = path.join(__dirname, 'fixtures', 'kit-color-studio');
const mod = name => import(pathToFileURL(path.join(ROOT, 'js', 'kit-color-studio', name)).href);
const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'esperado.json'), 'utf8'));

async function masks() {
  const { decodePng } = await mod('png.js');
  const { PIECES } = await mod('colors.js');
  const out = {};
  for (const p of PIECES) {
    const m = await decodePng(fs.readFileSync(path.join(ROOT, 'img', 'kit-color-studio', `mascara_${p}.png`)));
    out[p] = Uint8Array.from({ length: m.width * m.height }, (_, i) => (m.data[i * 4] > 0 ? 1 : 0));
  }
  return out;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type), data])) >>> 0);
  return Buffer.concat([len, Buffer.from(type), data, crc]);
}
function makePng(w, h, depth, colorType, rows, extra = []) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = colorType;
  const raw = Buffer.concat(rows.map(r => Buffer.concat([Buffer.from([0]), Buffer.from(r)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), ...extra, pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

test('valores del editor de PES 2018: 0–63, el más cercano (el juego multiplica por 4)', async () => {
  const { to63, editorValues, gameHex } = await mod('colors.js');
  assert.deepEqual([0, 1, 3, 4, 6, 128, 250, 252, 254, 255].map(to63), [0, 0, 1, 1, 2, 32, 63, 63, 63, 63]);
  assert.deepEqual(editorValues('C8102E'), [50, 4, 12]);
  assert.equal(gameHex('C8102E'), 'C81030');
  assert.equal(editorValues('nada'), null);
});

test('detección de los 4 colores = resultado del conversor Python en los fixtures', async () => {
  const { decodePng } = await mod('png.js');
  const { detectAtlas, resizeMask, dominantOpaque, PIECES } = await mod('colors.js');
  const m = await masks();
  const dir = path.join(FIX, 'kitpack');
  const zip = (await mod('zip.js'));
  const entries = await zip.openZip(new Blob([fs.readFileSync(path.join(FIX, 'kitpack.zip'))]));
  let checked = 0;
  for (const e of entries) {
    const rel = e.name.replace(/^Kitpack 2026\//, '');
    if (!(rel in expected)) continue;
    const img = await decodePng(await e.read());
    if (typeof expected[rel] === 'string') { assert.equal('dorsal:' + dominantOpaque(img.data), expected[rel], rel); checked++; continue; }
    const mm = Object.fromEntries(PIECES.map(p => [p, resizeMask(m[p], 2048, 2048, img.width, img.height)]));
    const c = detectAtlas(img.data, mm).colors;
    assert.deepEqual([c.principal, c.secundario, c.pantalon, c.medias], expected[rel], rel);
    checked++;
  }
  assert.equal(checked, 7, dir);
});

test('el alfa 0 de los kits no borra el RGB (decodificador PNG exacto)', async () => {
  const { decodePng } = await mod('png.js');
  const img = await decodePng(fs.readFileSync(path.join(FIX, 'kit-suelto.png')));
  let alpha0 = 0, colored = 0;
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] === 0) { alpha0++; if (img.data[i] + img.data[i + 1] + img.data[i + 2] > 60) colored++; }
  assert.equal(alpha0, img.width * img.height);
  assert.ok(colored > 10000);
});

test('PNG: paleta con tRNS, gris de 2 bits y RGB de 16 bits (byte alto)', async () => {
  const { decodePng } = await mod('png.js');
  const pal = makePng(2, 1, 8, 3, [[0, 1]], [pngChunk('PLTE', Buffer.from([255, 0, 0, 0, 0, 255])), pngChunk('tRNS', Buffer.from([128]))]);
  assert.deepEqual([...(await decodePng(pal)).data], [255, 0, 0, 128, 0, 0, 255, 255]);
  const gray = makePng(4, 1, 2, 0, [[0b00011011]]);
  assert.deepEqual([...(await decodePng(gray)).data].filter((_, i) => i % 4 === 0), [0, 85, 170, 255]);
  const rgb16 = makePng(1, 1, 16, 2, [[0x12, 0xff, 0x34, 0x01, 0x56, 0x80]]);
  assert.deepEqual([...(await decodePng(rgb16)).data], [0x12, 0x34, 0x56, 255]);
  await assert.rejects(decodePng(makePng(5000, 5000, 8, 2, [[1, 2, 3]]), { maxPixels: 4096 * 4096 }), RangeError);
});

test('DDS BC1/BC3 y FTEX con chunks zlib', async () => {
  const { decodeDds, decodeFtex } = await mod('textures.js');
  const dds = (fourcc, block) => {
    const h = Buffer.alloc(128); h.write('DDS ', 0); h.writeUInt32LE(124, 4); h.writeUInt32LE(4, 12); h.writeUInt32LE(4, 16);
    h.writeUInt32LE(4, 80); h.write(fourcc, 84); return new Uint8Array(Buffer.concat([h, Buffer.from(block)]));
  };
  // BC1 rojo puro (565 0xF800) en los 16 píxeles
  const bc1 = [0x00, 0xf8, 0x00, 0x00, 0, 0, 0, 0];
  const a = decodeDds(dds('DXT1', bc1));
  assert.deepEqual([...a.data.slice(0, 4)], [255, 0, 0, 255]);
  const b = decodeDds(dds('DXT5', [200, 100, 0, 0, 0, 0, 0, 0, 0x1f, 0x00, 0x00, 0x00, 0, 0, 0, 0]));
  assert.deepEqual([...b.data.slice(0, 4)], [0, 0, 255, 200]);
  // FTEX 2.03 de 4×4, formato 2 (BC1), un mip con un chunk zlib
  const comp = zlib.deflateSync(Buffer.from(bc1));
  const f = Buffer.alloc(0x50 + 8 + comp.length);
  f.write('FTEX', 0); f.writeFloatLE(2.03, 4); f.writeUInt16LE(2, 8); f.writeUInt16LE(4, 10); f.writeUInt16LE(4, 12); f[16] = 1;
  f.writeUInt32LE(0x50, 0x40); f.writeUInt32LE(8, 0x44); f.writeUInt32LE(8 + comp.length, 0x48); f.writeUInt16LE(1, 0x4e);
  f.writeUInt16LE(comp.length, 0x50); f.writeUInt16LE(8, 0x52); f.writeUInt32LE(8, 0x54); comp.copy(f, 0x58);
  const t = await decodeFtex(new Uint8Array(f));
  assert.equal(t.formatName, 'BC1 (DXT1)');
  assert.deepEqual([...t.data.slice(60, 64)], [255, 0, 0, 255]);
  const bc6 = Buffer.from(f); bc6.writeUInt16LE(10, 8);
  await assert.rejects(decodeFtex(new Uint8Array(bc6)), /BC6H/);
});

test('tablas BC7: cada ancla pertenece a su subconjunto', async () => {
  const { BC7_TABLES: t } = await mod('bcn.js');
  for (let p = 0; p < 64; p++) {
    assert.equal(t.P2[p][0], 0); assert.equal(t.P2[p][t.ANCHOR2[p]], 1, `P2 ${p}`);
    assert.equal(t.P3[p][0], 0); assert.equal(t.P3[p][t.ANCHOR3A[p]], 1, `P3a ${p}`); assert.equal(t.P3[p][t.ANCHOR3B[p]], 2, `P3b ${p}`);
  }
});

test('ZIP: deflate con subcarpetas, CRC, nombres UTF-8 y protección contra tamaños falsos', async () => {
  const { openZip, createZipBlob } = await mod('zip.js');
  const entries = await openZip(new Blob([fs.readFileSync(path.join(FIX, 'kitpack.zip'))]));
  const names = entries.filter(e => !e.directory).map(e => e.name).sort();
  assert.ok(names.includes('Kitpack 2026/River Plate/arquero.png'));
  assert.ok(names.includes('../../fuera.png'));
  const blob = await createZipBlob([{ name: 'Liga/Atlético Tucumán/ñandú.png', data: new Uint8Array([1, 2, 3]) }, { name: 'b.txt', data: new Blob(['hola']) }]);
  const back = await openZip(blob);
  assert.deepEqual(back.map(e => e.name), ['Liga/Atlético Tucumán/ñandú.png', 'b.txt']);
  assert.deepEqual([...(await back[0].read())], [1, 2, 3]);
  // Entrada que declara 10 bytes pero se descomprime en más: se rechaza
  const raw = zlib.deflateRawSync(Buffer.alloc(5000, 7));
  const name = Buffer.from('bomba.png');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(zlib.crc32(Buffer.alloc(5000, 7)) >>> 0, 14);
  local.writeUInt32LE(raw.length, 18); local.writeUInt32LE(10, 22); local.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(zlib.crc32(Buffer.alloc(5000, 7)) >>> 0, 16);
  cd.writeUInt32LE(raw.length, 20); cd.writeUInt32LE(10, 24); cd.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + raw.length, 16);
  const bomb = await openZip(new Blob([local, name, raw, cd, name, end]));
  await assert.rejects(bomb[0].read(), /dañado/);
});

test('rutas seguras, tipos y etiquetas informativas sin renombrar', async () => {
  const lib = await mod('library.js');
  assert.deepEqual(lib.safeSegments('../../a\\b/./c.png'), ['a', 'b', 'c.png']);
  assert.deepEqual(lib.safeSegments('C:/Kits/River Plate/local.png'), ['Kits', 'River Plate', 'local.png']);
  assert.deepEqual(lib.classify('u0217p1_back.ftex'), { role: 'aux', aux: 'back', base: 'u0217p1' });
  assert.deepEqual(lib.classify('u0139p2_leg.ftex.dds'), { role: 'aux', aux: 'leg', base: 'u0139p2' });
  assert.equal(lib.classify('u0217p1.ftex').role, 'kit');
  assert.equal(lib.kitTag('u0217p1.ftex'), 'Local');
  assert.equal(lib.kitTag('u0217g1.ftex'), 'Arquero');
  assert.equal(lib.kitTag('Escocia_Kit 1.png'), '');
  assert.equal(lib.kitTag('temp1.png'), '');
  assert.equal(lib.kitTag('visitante.png'), 'Visitante');
  assert.equal(lib.kitTag('kit.png', 'p3'), 'Alternativo');
  assert.equal(lib.sniff(new Uint8Array([0x46, 0x54, 0x45, 0x58]), 'x.png'), 'ftex');
});

test('árbol del proyecto: mover, impedir ciclos y eliminar con descendientes', async () => {
  const lib = await mod('library.js');
  const p = { nodes: {} };
  const a = lib.ensureFolder(p, null, 'A'), b = lib.ensureFolder(p, a, 'B');
  assert.equal(lib.ensureFolder(p, null, 'A'), a);
  p.nodes.f = { id: 'f', type: 'file', name: 'k.png', parentId: b, blob: 'bk', role: 'kit' };
  assert.equal(lib.moveNode(p, a, b), false);
  assert.equal(lib.moveNode(p, 'f', a), true);
  assert.deepEqual(lib.pathOf(p, 'f'), ['A', 'k.png']);
  assert.deepEqual(lib.removeNode(p, a), ['bk']);
  assert.deepEqual(p.nodes, {});
});

test('archivo de proyecto .laqpkits: ida y vuelta y validación', async () => {
  const { exportProject, readProjectFile, validateProject } = await mod('project-file.js');
  const project = { id: 'p1', name: 'Kits', nodes: {
    d1: { id: 'd1', type: 'folder', name: 'River', parentId: null },
    f1: { id: 'f1', type: 'file', name: 'local.png', parentId: 'd1', blob: 'b1', colors: { principal: 'EBEBEB' }, custom: [{ id: 'c', name: 'Dorsales', hex: 'F8D014' }] },
  } };
  const blob = await exportProject(project, { getBlob: async () => new Blob([new Uint8Array([9, 8, 7])]), getThumb: async () => null });
  const r = await readProjectFile(blob);
  assert.deepEqual(r.project, project);
  assert.deepEqual([...(await r.files.get('b1').read())], [9, 8, 7]);
  assert.throws(() => validateProject({ ...project, nodes: { ...project.nodes, d1: { ...project.nodes.d1, parentId: 'd1' } } }), /dañada/);
  assert.throws(() => validateProject({ ...project, nodes: { f1: { ...project.nodes.f1, parentId: null, colors: { principal: 'zz' } } } }), /colores/);
  await assert.rejects(readProjectFile(new Blob(['no es un zip'])), /laqpkits/);
});

test('PDF: índice, una ficha por kit, valores 0–63 y textos con acentos', async () => {
  const { buildSheet } = await mod('sheet.js');
  const project = { id: 'p', name: 'Liga Argentina', nodes: {
    d: { id: 'd', type: 'folder', name: 'Atlético Tucumán', parentId: null },
    a: { id: 'a', type: 'file', role: 'kit', name: 'local.png', parentId: 'd', colors: { principal: 'C8102E', secundario: 'FFFFFF', pantalon: '141414', medias: null }, custom: [{ id: 'c', name: 'Dorsales', hex: 'F8D014' }] },
    b: { id: 'b', type: 'file', role: 'kit', name: 'visitante.png', parentId: 'd', colors: {}, custom: [] },
  } };
  const buf = Buffer.from(await buildSheet(project, [project.nodes.a, project.nodes.b]).arrayBuffer());
  const s = buf.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.match(s, /\/Count 3/);
  assert.match(s, /\(R 50  G  4  B 12\)/);
  assert.match(s, /Atl\\351tico Tucum\\341n/);
  assert.match(s, /Sin definir/);
  assert.match(s, /\/Subtype \/Link/);
  const xref = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.equal(s.slice(xref, xref + 4), 'xref');
  const single = Buffer.from(await buildSheet(project, [project.nodes.a]).arrayBuffer()).toString('latin1');
  assert.match(single, /\/Count 1/);
});
