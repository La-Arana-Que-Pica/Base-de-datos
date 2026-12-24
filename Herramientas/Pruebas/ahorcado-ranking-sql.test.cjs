'use strict';
// Ranking del Ahorcado en PostgreSQL aislado (PGlite fijado en .tmp). Nunca se conecta a Supabase.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const { PGlite } = require(path.join(require('./externo.cjs').DEPENDENCIAS, 'avatar-tools/node_modules/@electric-sql/pglite'));
const R = require(path.join(ROOT, 'js/hangman/ahorcado-rules.js'));
const { poolSql } = require(path.join(ROOT, 'Herramientas/Mantenimiento/ahorcado_pool_sql.cjs'));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
let db;

async function as(user, sql, params = []) {
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : "set role anon; select set_config('request.jwt.claim.sub', '', false);");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role;'); }
}
const rpc = async (user, name, args = '', params = []) => (await as(user, `select public.${name}(${args}) as r`, params))[0].r;
const errorOf = async promise => { try { await promise; return null; } catch (error) { return error.code || error.message; } };
async function answerOf(state) {
  const rows = (await db.query('select p.letters, p.answer, p.overall from laqp_hangman_private.matches m join laqp_hangman_private.pool p on p.version = m.version and p.player_id = m.picks[m.round] where m.match_id = $1', [state.match])).rows;
  return rows[0];
}

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth to anon, authenticated;
    create schema extensions;
    create table public.profiles(id uuid primary key references auth.users(id) on delete cascade, username text not null unique, display_name text, avatar_url text);
  `);
  await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/ahorcado-ranking.sql'), 'utf8'));
  await db.exec(poolSql(ROOT));
  await db.exec(`insert into auth.users values ('${A}'), ('${B}');
    insert into public.profiles values ('${A}', 'tano_10', 'Tano', '/assets/avatars/avatar-2.svg'), ('${B}', 'luna_9', null, null);`);
});
after(async () => { if (db) await db.close(); });

test('el plantel completo se carga y los puntos coinciden con la regla del navegador', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/ahorcado/manifest.json'), 'utf8'));
  const count = (await db.query('select count(*)::int as n from laqp_hangman_private.pool')).rows[0].n;
  assert.equal(count, manifest.players);
  for (let level = 0; level < 4; level += 1) for (let errors = 0; errors <= 7; errors += 1) for (const hard of [false, true]) for (const won of [true, false]) {
    const sql = (await db.query('select laqp_hangman_private.round_points($1::smallint, $2::smallint, $3, $4) as p', [level, errors, hard, won])).rows[0].p;
    assert.equal(sql, R.individualPoints(level, errors, hard, won), `${level}/${errors}/${hard}/${won}`);
  }
});

test('sin cuenta no se juega; los clientes no leen ni escriben tablas privadas', async () => {
  assert.equal(await errorOf(rpc(null, 'laqp_hangman_start', '0::smallint, false')), '42501');
  assert.ok(await errorOf(as(A, 'select * from laqp_hangman_private.totals')));
  assert.ok(await errorOf(as(A, `insert into laqp_hangman_private.totals(game_id, user_id, points) values ('ahorcado-futbolero', '${A}', 999999)`)));
  assert.ok(await errorOf(as(A, 'select laqp_hangman_private.settle(gen_random_uuid())')));
  assert.equal(await errorOf(rpc(A, 'laqp_hangman_start', '9::smallint, false')), '22023');
});

test('Individual completo: máscara, pistas, repeticiones, reintentos, privacidad y liquidación única', async () => {
  let s = await rpc(A, 'laqp_hangman_start', '0::smallint, false');
  assert.equal(s.round, 1);
  assert.ok(s.mask.every(cell => cell === null || !/[A-Za-z]/.test(cell)), 'nada revelado al empezar');
  const again = await rpc(A, 'laqp_hangman_start', '3::smallint, true');
  assert.equal(again.match, s.match, 'una partida abierta se reanuda, no se vuelve a sortear');
  const picks = (await db.query('select picks from laqp_hangman_private.matches where match_id = $1', [s.match])).rows[0].picks;
  const keys = (await db.query('select answer_key, overall from laqp_hangman_private.pool where player_id = any($1)', [picks])).rows;
  assert.equal(new Set(keys.map(k => k.answer_key)).size, 10);
  assert.ok(keys.every(k => k.overall >= 82));
  assert.equal(await errorOf(rpc(B, 'laqp_hangman_guess', '$1::uuid, 0, \'A\'', [s.match])), 'P0001', 'otra cuenta no ve la partida');
  assert.equal(await errorOf(rpc(A, 'laqp_hangman_guess', '$1::uuid, $2, \'a\'', [s.match, s.revision])), '22023');

  let expected = 0;
  for (let round = 1; round <= 10; round += 1) {
    const { letters } = await answerOf(s);
    const wrong = R.ALPHABET.split('').filter(l => !letters.includes(l));
    const misses = round % 8; // 1..7 errores; la ronda 7 se pierde
    for (let i = 0; i < misses; i += 1) {
      s = await rpc(A, 'laqp_hangman_guess', '$1::uuid, $2, $3', [s.match, s.revision, wrong[i]]);
      if (i === 4) { assert.equal(s.hint.level, 1); assert.ok(s.hint.position); assert.equal(s.hint.age, undefined); }
      if (i === 5) { assert.equal(s.hint.level, 2); assert.ok(s.hint.age); }
    }
    if (misses < 7) {
      const retry = await rpc(A, 'laqp_hangman_guess', '$1::uuid, $2, $3', [s.match, s.revision - 1, 'Z']);
      assert.equal(retry.revision, s.revision, 'reintento con revisión vieja: mismo estado');
      if (misses) {
        const repeat = await rpc(A, 'laqp_hangman_guess', '$1::uuid, $2, $3', [s.match, s.revision, wrong[0]]);
        assert.equal(repeat.errors, misses, 'repetir no penaliza');
      }
      for (const letter of new Set(letters.replace(/_/g, ''))) {
        if (s.status !== 'playing') break;
        s = await rpc(A, 'laqp_hangman_guess', '$1::uuid, $2, $3', [s.match, s.revision, letter]);
      }
    }
    const won = misses < 7;
    expected += R.individualPoints(0, misses, false, won);
    assert.equal(s.last.won, won);
    assert.equal(s.score, expected);
    assert.ok(s.last.answer, 'la solución sólo llega al cerrar la ronda');
    if (round < 10) {
      assert.equal(s.status, 'round_over');
      s = await rpc(A, 'laqp_hangman_next', '$1::uuid, $2', [s.match, s.revision]);
      const dup = await rpc(A, 'laqp_hangman_next', '$1::uuid, $2', [s.match, s.revision - 1]);
      assert.equal(dup.round, round + 1, 'avanzar dos veces no salta rondas');
    }
  }
  assert.equal(s.status, 'closed');
  assert.equal(s.log.length, 10);
  await rpc(A, 'laqp_hangman_abandon', '$1::uuid', [s.match]);
  const totals = (await db.query(`select points::int, best, matches, rounds, solved from laqp_hangman_private.totals where user_id = '${A}'`)).rows[0];
  assert.deepEqual(totals, { points: expected, best: expected, matches: 1, rounds: 10, solved: 9 });
  const monthly = (await db.query(`select points::int, matches from laqp_hangman_private.monthly where user_id = '${A}'`)).rows;
  assert.deepEqual(monthly, [{ points: expected, matches: 1 }]);
  assert.equal(await rpc(A, 'laqp_hangman_active'), null);
});

test('Hardcore oculta pistas; abandonar y caducar cuentan como partida jugada', async () => {
  let s = await rpc(B, 'laqp_hangman_start', '1::smallint, true');
  const { letters } = await answerOf(s);
  const wrong = R.ALPHABET.split('').filter(l => !letters.includes(l));
  for (let i = 0; i < 6; i += 1) s = await rpc(B, 'laqp_hangman_guess', '$1::uuid, $2, $3', [s.match, s.revision, wrong[i]]);
  assert.equal(s.hint.level, 0);
  s = await rpc(B, 'laqp_hangman_abandon', '$1::uuid', [s.match]);
  assert.equal(s.status, 'closed');
  const before = (await db.query(`select matches from laqp_hangman_private.totals where user_id = '${B}'`)).rows[0].matches;
  assert.equal(before, 1);
  s = await rpc(B, 'laqp_hangman_start', '2::smallint, false');
  await db.query("update laqp_hangman_private.matches set expires_at = now() - interval '1 minute' where match_id = $1", [s.match]);
  assert.equal(await rpc(B, 'laqp_hangman_active'), null, 'caducada no se reanuda');
  const closed = await rpc(B, 'laqp_hangman_guess', '$1::uuid, $2, \'A\'', [s.match, s.revision]);
  assert.equal(closed.status, 'closed', 'una partida caducada no puede seguir jugándose');
  assert.equal((await db.query(`select matches from laqp_hangman_private.totals where user_id = '${B}'`)).rows[0].matches, 2);
  await db.query("update laqp_hangman_private.config set starts_per_hour = 3");
  const s2 = await rpc(B, 'laqp_hangman_start', '0::smallint, false');
  await rpc(B, 'laqp_hangman_abandon', '$1::uuid', [s2.match]);
  assert.equal(await errorOf(rpc(B, 'laqp_hangman_start', '0::smallint, false')), 'P0001', 'límite de inicios por hora');
  await db.query("update laqp_hangman_private.config set starts_per_hour = 20");
});

test('ranking público paginado con perfil vigente, empates y carrera de seis meses', async () => {
  const ids = [];
  for (let i = 0; i < 30; i += 1) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    ids.push(id);
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query('insert into public.profiles values ($1, $2, null, null)', [id, `ficticio_${i}`]);
    await db.query("insert into laqp_hangman_private.totals(game_id, user_id, points, best, matches, rounds, solved) values ('ahorcado-futbolero', $1, $2, $3, 1, 10, 5)", [id, 1000 - (i >> 1) * 10, 500]);
  }
  const first = await rpc(null, 'laqp_hangman_leaderboard');
  assert.equal(first.rows.length, 25);
  assert.equal(first.rows[0].position, first.rows[1].position, 'mismo acumulado y récord: misma posición');
  assert.ok(first.next);
  const second = await rpc(null, 'laqp_hangman_leaderboard', '$1::bigint, $2::integer, $3::uuid', [first.next.points, first.next.best, first.next.user_id]);
  const all = first.rows.concat(second.rows).map(row => row.user_id);
  assert.equal(new Set(all).size, all.length, 'sin filas repetidas entre páginas');
  assert.equal(all.length, 32);
  const me = await rpc(A, 'laqp_hangman_me');
  assert.equal(me.months.length, 6);
  assert.equal(me.display_name, 'Tano');
  await db.query('update public.profiles set display_name = $1 where id = $2', ['Tano Nuevo', A]);
  assert.equal((await rpc(A, 'laqp_hangman_me')).display_name, 'Tano Nuevo', 'el perfil se lee vigente, no se copia');
  await db.query('delete from auth.users where id = $1', [ids[0]]);
  const after = await rpc(null, 'laqp_hangman_leaderboard');
  assert.ok(!after.rows.some(row => row.user_id === ids[0]), 'una baja desaparece del ranking');
});

test('mantenimiento liquida caducadas y borra estado efímero vencido', async () => {
  await db.query("update laqp_hangman_private.matches set updated_at = now() - interval '8 days' where status = 'closed'");
  const removed = (await db.query('select laqp_hangman_private.purge() as n')).rows[0].n;
  assert.ok(removed >= 3);
  assert.equal((await db.query("select count(*)::int as n from laqp_hangman_private.matches where status = 'closed'")).rows[0].n, 0);
  assert.ok((await db.query('select count(*)::int as n from laqp_hangman_private.totals')).rows[0].n >= 2, 'los totales se conservan');
});
