/* Run existing suites independently so Python failures don't skip Node checks. */
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const tools = path.resolve(__dirname, '..');
const output = path.join(require('./externo.cjs').SALIDAS, 'guias-fase1');
const temp = path.join(output, 'tmp');
fs.mkdirSync(temp, { recursive: true });
const nodeTests = fs.readdirSync(__dirname).filter(p => p.endsWith('.test.js')).map(p => path.join('Pruebas', p));
for (const [name, command, args] of [
  ['python', process.env.PYTHON || 'python', ['-m', 'unittest', 'discover', '-s', 'Pruebas', '-v']],
  ['node', process.execPath, ['--test', ...nodeTests]],
]) {
  const result = cp.spawnSync(command, args, { cwd: tools, encoding: 'utf8', env: { ...process.env, TEMP: temp, TMP: temp }, maxBuffer: 16 * 1024 * 1024 });
  const text = (result.stdout || '') + (result.stderr || '');
  fs.writeFileSync(path.join(output, `${name}-regressions.log`), text);
  console.log(`${name}: exit ${result.status}`);
  console.log(text.split('\n').filter(line => /^(Ran |FAILED |OK\s*$|ℹ (tests|pass|fail)|✖ |FAIL:|ERROR:)/.test(line)).join('\n'));
  if (result.status) process.exitCode = 1;
}
