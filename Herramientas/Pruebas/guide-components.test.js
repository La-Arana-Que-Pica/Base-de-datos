const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../..');
const moduleURL = pathToFileURL(path.join(root, 'js/guide-components/powershell-minifaces.js')).href;

test('validación y rutas conservadas como datos, fuera de la sintaxis PowerShell', async () => {
  const { buildPowerShell } = await import(moduleURL);
  for (const folder of [String.raw`D:\Mis Minifaces`, "D:\\Árbol [1]\\O'Brien $() ` ’", String.raw`\\servidor\recurso\imágenes`]) {
    const script = buildPowerShell(folder);
    const encoded = script.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/)[1];
    assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), folder);
    assert.equal(script.includes(folder), false);
    assert.equal(script.includes('-Recurse'), false);
    assert.equal(script.includes('-Force'), false);
  }
  for (const folder of ['', 'relativa', 'D:\\hola\nWrite-Host X', 'D:\\hola\u0000']) assert.throws(() => buildPowerShell(folder));
});

test('PowerShell real: selección, colisiones, caracteres especiales, repetición y carpeta inexistente', { skip: process.platform !== 'win32' }, async () => {
  const { buildPowerShell } = await import(moduleURL);
  const output = path.join(require('./externo.cjs').SALIDAS, 'guide-components');
  fs.mkdirSync(output, { recursive: true });
  // Las únicas operaciones de renombrado ocurren dentro de esta carpeta temporal.
  const fixture = fs.mkdtempSync(path.join(output, 'ps-fixture-'));
  const folder = path.join(fixture, "Minifaces á [1] O'Brien $() ` ’");
  fs.mkdirSync(folder);
  const files = ['12345.dds', '00007.DDS', '67890.dds', 'Player_67890.dds', 'Player_45678.dds', 'nombre.dds', '12a.dds', '１２.dds', '123.png', '2.dds.bak'];
  for (const name of files) fs.writeFileSync(path.join(folder, name), name);
  fs.mkdirSync(path.join(folder, 'subcarpeta'));
  fs.writeFileSync(path.join(folder, 'subcarpeta/456.dds'), 'nested');
  const scriptPath = path.join(fixture, 'run.ps1');
  const engine = process.env.POWERSHELL_EXE || path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  function run(folderPath) {
    fs.writeFileSync(scriptPath, '\ufeff' + buildPowerShell(folderPath), 'utf8');
    return cp.execFileSync(engine, ['-NoProfile', '-NonInteractive', '-File', scriptPath], { encoding: 'utf8', windowsHide: true });
  }
  const result = run(folder);
  assert.match(result, /Renombrados: 2\. Omitidos: 6\./);
  assert.equal(fs.readFileSync(path.join(folder, 'Player_12345.dds'), 'utf8'), '12345.dds');
  assert.equal(fs.readFileSync(path.join(folder, 'Player_00007.dds'), 'utf8'), '00007.DDS');
  for (const name of files.filter(name => !['12345.dds', '00007.DDS'].includes(name))) assert.equal(fs.readFileSync(path.join(folder, name), 'utf8'), name);
  assert.equal(fs.readFileSync(path.join(folder, 'subcarpeta/456.dds'), 'utf8'), 'nested');
  assert.match(run(folder), /Renombrados: 0\. Omitidos: 8\./);
  assert.match(run(path.join(fixture, 'inexistente')), /No se pudo abrir la carpeta/);
  assert.match(run(path.join(folder, '123.png')), /No se pudo abrir la carpeta/);
  assert.equal(fs.readdirSync(folder).length, files.length + 1);
  console.log('Fixtures conservados para inspección:', fixture);
});
