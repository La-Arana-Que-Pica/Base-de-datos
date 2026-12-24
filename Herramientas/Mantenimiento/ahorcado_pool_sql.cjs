'use strict';
/**
 * Ahorcado Futbolero — SQL de carga del plantel competitivo para el servidor.
 *
 * Sólo genera un archivo: NO se conecta a ninguna base. Ejecutar el resultado en
 * Supabase es una escritura de producción y requiere autorización expresa.
 *
 * Uso: node Herramientas/Mantenimiento/ahorcado_pool_sql.cjs SALIDA.sql [--root DIR]
 * Inserta la versión activa del manifest en laqp_hangman_private.pool (sin borrar
 * versiones anteriores, que siguen sirviendo a partidas abiertas) y la activa.
 */
const fs = require('node:fs');
const path = require('node:path');

function poolSql(root) {
  const R = require(path.join(root, 'js/hangman/ahorcado-rules.js'));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'database/ahorcado/manifest.json'), 'utf8'));
  const plantel = JSON.parse(fs.readFileSync(path.join(root, manifest.file.replace(/^\//, '')), 'utf8'));
  if (plantel.databaseVersion !== manifest.databaseVersion) throw new Error('Manifest y plantel no coinciden.');
  const q = value => (value === null || value === undefined || value === '' ? 'null' : `'${String(value).replace(/'/g, "''")}'`);
  const lines = ['begin;'];
  const values = [];
  for (const row of plantel.rows) {
    const answer = row[R.ROW.answer].normalize('NFC');
    const letters = Array.from(answer).map(char => R.letterOf(char) || '_').join('');
    const key = R.answerKey(answer);
    if (!/^[A-Z_]+$/.test(letters) || key.length < 3) throw new Error(`Respuesta inválida en ${row[0]}`);
    values.push(`(${q(plantel.databaseVersion)},${q(row[R.ROW.id])},${q(row[R.ROW.name])},${q(answer)},${q(letters)},${q(key)},${row[R.ROW.overall]},${q(row[R.ROW.position])},${q(row[R.ROW.club])},${q(row[R.ROW.country])},${Number(row[R.ROW.age]) || 'null'})`);
  }
  for (let i = 0; i < values.length; i += 500) {
    lines.push('insert into laqp_hangman_private.pool (version, player_id, name, answer, letters, answer_key, overall, position, club_id, country_id, age) values\n'
      + values.slice(i, i + 500).join(',\n') + '\non conflict (version, player_id) do nothing;');
  }
  lines.push(`insert into laqp_hangman_private.config (id, active_version, rules_version) values (true, ${q(plantel.databaseVersion)}, ${Number(plantel.rulesVersion)})
on conflict (id) do update set active_version = excluded.active_version, rules_version = excluded.rules_version;`);
  lines.push('commit;');
  return lines.join('\n') + '\n';
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const out = args[0];
  if (!out) { console.error('Indicá el archivo de salida .sql'); process.exit(1); }
  const rootIndex = args.indexOf('--root');
  const root = rootIndex >= 0 ? path.resolve(args[rootIndex + 1]) : path.resolve(__dirname, '..', '..');
  fs.writeFileSync(out, poolSql(root));
  console.log('SQL generado (no ejecutado):', out);
}

module.exports = { poolSql };
