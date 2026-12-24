'use strict';
/* Lector de partidas de Liga Master de PES 2018 (PC). Corre en un worker, en el navegador de cada persona:
   el archivo no se sube a ningún lado y nunca se escribe.

   Cifrado: portado de pesXdecrypter (dominio público, the4chancup). El generador MT19937 es de
   Makoto Matsumoto y Takuji Nishimura (C) 1997-2002, licencia BSD de tres cláusulas:
   https://github.com/the4chancup/pesXdecrypter/blob/master/LICENSE.txt
   Formato de los datos: investigación de LAqP sobre partidas reales; ver .claude/skills/laqp-website/scouting.md */
(root => {
  const MASTER_KEY = '47518338839e853afa3908dc86af0cb5c40ee4e415e3cb641b8af1e52cbd4d1ba4d6a1972c4bd1dafacd7eb48a18c9e8c53e1a8b194501f88b85978b787b3c2e';
  const HEADER = 320, FILE_HEADER = 208, RECORD = 224, TEAM_RECORD = 1312, TEAMS_AT = 0x30, NO_CLUB = 0x3ffff;
  const POSITIONS = 'GK CB LB RB DMF CMF LMF RMF AMF LWF RWF SS CF'.split(' ');

  // Posición en bits de cada dato dentro del registro del jugador.
  const STATS = {
    'Attacking Prowess': 16, 'Ball Control': 46, Dribbling: 39, 'Low Pass': 64, 'Lofted Pass': 71, Finishing: 53,
    'Place Kicking': 96, 'Controlled Spin': 103, Header: 78, 'Defensive Prowess': 23, 'Ball Winning': 85,
    'Kicking Power': 167, Speed: 142, 'Explosive Power': 174, 'Body Control': 160, 'Physical Contact': 149, Jump: 181,
    Goalkeeping: 32, Catching: 110, Clearing: 117, Reflexes: 128, Coverage: 135, Stamina: 192,
  };
  const APTITUDES = { GK: 252, CB: 246, LB: 248, RB: 250, DMF: 238, CMF: 240, LMF: 242, RMF: 244, AMF: 236, LWF: 232, RWF: 234, SS: 230, CF: 30 };

  class PartidaError extends Error { constructor(code) { super(code); this.code = code; } }

  /** Flujo de cifrado: es simétrico, así que descifrar es volver a aplicarlo. */
  function crypt(bytes, key) {
    const mt = new Uint32Array(624);
    mt[0] = 19650218;
    for (let i = 1; i < 624; i++) mt[i] = Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i;
    const init = new Uint32Array(key.buffer, key.byteOffset, 16);
    let i = 1, j = 0;
    for (let k = 624; k; k--) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + init[j] + j;
      if (++i >= 624) { mt[0] = mt[623]; i = 1; }
      if (++j >= 16) j = 0;
    }
    for (let k = 623; k; k--) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i;
      if (++i >= 624) { mt[0] = mt[623]; i = 1; }
    }
    mt[0] = 0x80000000;
    let at = 624;
    const next = () => {
      if (at === 624) {
        for (let k = 0; k < 624; k++) {
          const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
          mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
        }
        at = 0;
      }
      let y = mt[at++];
      y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000;
      return y ^ (y >>> 18);
    };
    const whole = bytes.length >> 2, out = new Uint8Array(bytes);
    const words = new Uint32Array(out.buffer, 0, whole);
    let c0 = next(), c1 = next(), c2 = next(), c3 = next();
    for (let n = 0; n < whole; n++) {
      const c4 = next();
      words[n] ^= c4 ^ c3 ^ c2 ^ c1 ^ c0;
      c0 = (c1 >>> 15) | (c1 << 17); c1 = (c2 << 11) | (c2 >>> 21); c2 = (c3 << 7) | (c3 >>> 25); c3 = (c4 >>> 13) | (c4 << 19);
    }
    if (bytes.length & 3) {
      const rest = next() ^ c3 ^ c2 ^ c1 ^ c0;
      for (let n = whole * 4; n < bytes.length; n++) out[n] ^= rest >>> (8 * (n & 3));
    }
    return out;
  }

  const text = (bytes, from, size) => {
    const part = bytes.subarray(from, from + size), end = part.indexOf(0);
    return new TextDecoder().decode(end < 0 ? part : part.subarray(0, end));
  };

  /** Abre el contenedor y devuelve sólo lo que hace falta: la descripción y los datos. */
  function open(file) {
    if (file.length < 1 << 20) throw new PartidaError('no-es-partida');
    const master = Uint8Array.from(MASTER_KEY.match(/../g), pair => parseInt(pair, 16));
    const key = file.slice(256, 320);
    for (let i = 0; i < 64; i++) key[i] ^= master[(i & 56) + 7 - (i & 7)];
    const header = crypt(file.subarray(0, HEADER), key);
    header.set(file.subarray(256, 320), 256);
    const rolling = header.slice(0, 64);
    for (let i = 64; i < HEADER; i++) rolling[i & 63] ^= header[i];
    const keyFor = param => { const k = rolling.slice(); for (let i = 0; i < 64; i += 8) k[i] ^= param; return k; };

    const info = crypt(file.subarray(HEADER, HEADER + FILE_HEADER), keyFor(FILE_HEADER));
    const view = new DataView(info.buffer), dataSize = view.getUint32(64, true), logo = view.getUint32(68, true), desc = view.getUint32(72, true), serial = view.getUint32(76, true);
    const kind = text(info, 144, 32), game = text(info, 176, 32);
    if (HEADER + FILE_HEADER + desc + logo + dataSize + serial * 2 !== file.length) throw new PartidaError('no-es-partida');
    if (kind !== 'ML') throw new PartidaError('no-es-ml');
    if (!game.includes('2018')) throw new PartidaError('otra-version');
    const from = HEADER + FILE_HEADER;
    return {
      description: crypt(file.subarray(from, from + desc), keyFor(0)),
      data: crypt(file.subarray(from + desc + logo, from + desc + logo + dataSize), keyFor(2)),
    };
  }

  async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** La base de jugadores de la partida va comprimida en bloques, detrás de los datos de la liga. */
  async function playerTable(data) {
    const magic = [0x20, 0x11, 0x09, 0x12, 0, 0, 0, 0];
    let at = -1;
    for (let i = data.indexOf(0x20, data.length >> 1); i >= 0; i = data.indexOf(0x20, i + 1)) if (magic.every((value, n) => data[i + n] === value)) { at = i; break; }
    if (at < 0) throw new PartidaError('formato');
    const view = new DataView(data.buffer, data.byteOffset), total = view.getUint32(at + 8);
    if (total % RECORD || total > 64 << 20) throw new PartidaError('formato');
    const parts = [];
    for (let entry = at + 16, done = 0; done < total;) {
      const raw = view.getUint32(entry), size = view.getUint32(entry + 4), next = view.getUint32(entry + 8);
      if (!raw || !size || entry + 12 + size > data.length) throw new PartidaError('formato');
      parts.push(inflate(data.subarray(entry + 12, entry + 12 + size)));
      done += raw; entry = at + next;
    }
    const chunks = await Promise.all(parts), table = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { if (offset + chunk.length > total) throw new PartidaError('formato'); table.set(chunk, offset); offset += chunk.length; }
    if (offset !== total) throw new PartidaError('formato');
    return table;
  }

  function readTeams(data) {
    const view = new DataView(data.buffer, data.byteOffset), teams = [];
    for (let at = TEAMS_AT; at + TEAM_RECORD <= data.length; at += TEAM_RECORD) {
      const head = view.getUint32(at + 32, true);
      if ((head & 0x3fff) !== teams.length) break;
      teams.push({ id: String(head >>> 14), name: text(data, at + 36, 70) });
    }
    return teams;
  }

  function readPlayers(table) {
    const view = new DataView(table.buffer), players = [];
    for (let at = 0; at < table.length; at += RECORD) {
      const id = view.getUint32(at + 44, true);
      if (!id) continue;
      const bits = (from, size) => {
        const byte = at + (from >> 3), shift = from & 7;
        return ((table[byte] | table[byte + 1] << 8 | table[byte + 2] << 16 | table[byte + 3] << 24) >>> shift) & ((1 << size) - 1);
      };
      const club = bits(1326, 18), from = bits(1710, 18), row = {
        Id: String(id), Name: text(table, at + 52, 46), Country: String(bits(1472, 9)), Height: bits(0, 8), Weight: bits(8, 7),
        Age: bits(213, 6), Foot: bits(127, 1) ? 'True' : 'False', PlayingStyle: String(bits(219, 5)), POS: String(bits(60, 4)),
        clubId: club === NO_CLUB ? '' : String(club), fromId: from === NO_CLUB ? '' : String(from),
      };
      for (const key in STATS) row[key] = bits(STATS[key], 7);
      for (const key in APTITUDES) row[key] = bits(APTITUDES[key], 2);
      for (let n = 1; n <= 28; n++) row[`S${String(n).padStart(2, '0')}`] = bits(275 + n, 1) ? 'True' : 'False';
      row.P01 = bits(191, 1) ? 'True' : 'False';
      for (let n = 2; n <= 7; n++) row[`P0${n}`] = bits(268 + n, 1) ? 'True' : 'False';
      const end = view.getUint32(at + 172, true);
      row.contract = (end & 0xffff) > 2000 && (end & 0xffff) < 2100 ? end & 0xffff : 0;
      players.push(row);
    }
    return players;
  }

  /** Si el formato no es el esperado, los valores salen de rango: mejor rechazar que mostrar datos falsos. */
  function check(players, teams) {
    if (teams.length < 100 || players.length < 2000) throw new PartidaError('formato');
    const known = new Set(teams.map(team => team.id)), sample = players.filter((_, index) => index % 7 === 0);
    const good = sample.filter(p => p.Name && POSITIONS[p.POS] && p.Height >= 140 && p.Height <= 220 && p.Age >= 15 && p.Age <= 55 && p.Speed >= 30 && p.Speed <= 99 && (!p.clubId || known.has(p.clubId)));
    if (good.length < sample.length * .95) throw new PartidaError('formato');
  }

  async function read(buffer) {
    const { description, data } = open(new Uint8Array(buffer));
    const lines = Array.from({ length: 6 }, () => '');
    text(description, 128, description.length).split('\n').forEach((line, index) => { lines[index] = line.trim(); });
    const teams = readTeams(data), players = readPlayers(await playerTable(data));
    check(players, teams);
    const [clubName, ...leagueName] = lines[0].split(' / '), date = lines[1].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const own = teams.filter(team => team.name && team.name === clubName);
    return { clubName, clubId: own.length === 1 ? own[0].id : '', leagueName: leagueName.join(' / '), date: date ? { day: +date[1], month: +date[2], year: +date[3] } : null, teams, players };
  }

  root.ScoutingPartida = { read, crypt };
  if (typeof module === 'object' && module.exports) module.exports = root.ScoutingPartida;
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = async event => {
      try { root.postMessage({ ok: true, partida: await read(event.data) }); } catch (error) { root.postMessage({ ok: false, code: error.code || 'formato' }); }
    };
  }
})(globalThis);
