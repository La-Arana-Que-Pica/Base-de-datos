'use strict';
// Base real cargada como en la web y una partida de Liga Master sintética, con el mismo formato que las verdaderas.
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const ROOT = path.resolve(__dirname, '../../..'), at = file => path.join(ROOT, file);
globalThis.PES2018Overall = require(at('js/pes2018-overall.js'));
const T = require(at('js/scouting/tactica.js')), D = require(at('js/scouting/datos.js')), M = require(at('js/scouting/motor.js')), P = require(at('js/scouting/partida.js'));
const csv = name => D.parseCSV(fs.readFileSync(at(`database/All ${name} exported.csv`), 'utf8')), json = name => JSON.parse(fs.readFileSync(at(`database/scouting/${name}.json`), 'utf8'));

const leagues = D.buildClubs(csv('teams'), csv('leagues')), rows = csv('players');
const base = D.buildBase(rows, csv('squads'), csv('formations'), leagues);
const extra = { mercado: json('mercado'), vinculos: json('vinculos'), identidad: json('identidad') };
const clubs = [...base.clubs.values()];

function putBits(bytes, start, size, value) { for (let i = 0; i < size; i++) if (value >> i & 1) bytes[(start + i) >> 3] |= 1 << ((start + i) & 7); }
const STAT_BITS = { 'Attacking Prowess': 16, 'Ball Control': 46, Dribbling: 39, 'Low Pass': 64, 'Lofted Pass': 71, Finishing: 53, 'Place Kicking': 96, 'Controlled Spin': 103, Header: 78, 'Defensive Prowess': 23, 'Ball Winning': 85, 'Kicking Power': 167, Speed: 142, 'Explosive Power': 174, 'Body Control': 160, 'Physical Contact': 149, Jump: 181, Goalkeeping: 32, Catching: 110, Clearing: 117, Reflexes: 128, Coverage: 135, Stamina: 192 };
const APT_BITS = { GK: 252, CB: 246, LB: 248, RB: 250, DMF: 238, CMF: 240, LMF: 242, RMF: 244, AMF: 236, LWF: 232, RWF: 234, SS: 230, CF: 30 };

function fakeSave({ kind = 'ML', game = 'PES 2018', change = player => player } = {}) {
  const master = Buffer.from('47518338839e853afa3908dc86af0cb5c40ee4e415e3cb641b8af1e52cbd4d1ba4d6a1972c4bd1dafacd7eb48a18c9e8c53e1a8b194501f88b85978b787b3c2e', 'hex');
  const teams = clubs, players = base.players.map(change), table = Buffer.alloc(players.length * 224);
  players.forEach((player, index) => {
    const slot = table.subarray(index * 224, index * 224 + 224), put = (from, size, value) => putBits(slot, from, size, value);
    slot.writeUInt32LE(+player.id, 44);
    slot.write(player.name, 52, 45);
    put(0, 8, D.stat(player.row, 'Height')); put(8, 7, D.stat(player.row, 'Weight')); put(213, 6, player.age); put(60, 4, D.stat(player.row, 'POS')); put(219, 5, D.stat(player.row, 'PlayingStyle'));
    put(1326, 18, +player.club.id); put(1710, 18, 0x3ffff); put(1472, 9, +player.country);
    for (const key in STAT_BITS) put(STAT_BITS[key], 7, D.stat(player.row, key));
    for (const key in APT_BITS) put(APT_BITS[key], 2, D.stat(player.row, key));
    slot.writeUInt16LE(2027, 172);
  });
  const chunks = [];
  for (let from = 0; from < table.length; from += 200000) { const raw = table.subarray(from, from + 200000), body = zlib.deflateSync(raw, { level: 1 }), entry = Buffer.alloc(12); chunks.push([raw.length, body, entry]); }
  const list = Buffer.alloc(0x30 + teams.length * 1312);
  teams.forEach((club, index) => { const from = 0x30 + index * 1312; list.writeUInt32LE(+club.id * 0x4000 + index, from + 32); list.write(club.name, from + 36, 69); });
  let cursor = 16; const packed = [Buffer.concat([Buffer.from([0x20, 0x11, 0x09, 0x12, 0, 0, 0, 0]), Buffer.alloc(8)])];
  packed[0].writeUInt32BE(table.length, 8);
  for (const [raw, body, entry] of chunks) { cursor += 12 + body.length; entry.writeUInt32BE(raw, 0); entry.writeUInt32BE(body.length, 4); entry.writeUInt32BE(cursor, 8); packed.push(entry, body); }
  const store = Buffer.concat(packed), data = Buffer.concat([list, Buffer.alloc(Math.max(1 << 20, store.length - list.length)), store]);
  const club = base.clubs.get('138'), description = Buffer.concat([Buffer.alloc(128), Buffer.from(`${club.name} / Liga\n1/2/2027\n\0`)]);
  const raw = Buffer.alloc(64, 7), key = Uint8Array.from(raw); for (let i = 0; i < 64; i++) key[i] ^= master[(i & 56) + 7 - (i & 7)];
  const plain = Buffer.alloc(320, 3); raw.copy(plain, 256);
  const header = Buffer.from(P.crypt(new Uint8Array(plain), key)); raw.copy(header, 256);
  const rolling = Uint8Array.from(plain.subarray(0, 64)); for (let i = 64; i < 320; i++) rolling[i & 63] ^= plain[i];
  const keyFor = param => { const k = rolling.slice(); for (let i = 0; i < 64; i += 8) k[i] ^= param; return k; }, lock = (bytes, param) => Buffer.from(P.crypt(new Uint8Array(bytes), keyFor(param)));
  const info = Buffer.alloc(208); info.writeUInt32LE(data.length, 64); info.writeUInt32LE(description.length, 72); info.write(kind, 144); info.write(game, 176);
  const file = Buffer.concat([header, lock(info, 208), lock(description, 0), lock(data, 2)]);
  return new Uint8Array(file).buffer;
}

module.exports = { D, M, P, T, ROOT, base, leagues, extra, csv, fakeSave };
