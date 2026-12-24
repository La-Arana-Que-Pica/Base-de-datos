// Carpeta externa del proyecto: dependencias, capturas y temporales de las pruebas.
// Misma regla que Herramientas/Generadores/externo.py.
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '../..');
const EXTERNO = process.env.LAQP_EXTERNO || path.resolve(ROOT, '../../LAqP-externo');
const DEPENDENCIAS = path.join(EXTERNO, 'Dependencias-de-pruebas');
const SALIDAS = path.join(EXTERNO, 'Salidas', path.basename(ROOT));
const TEMPORALES = path.join(EXTERNO, 'temporales');
fs.mkdirSync(TEMPORALES, { recursive: true });
fs.mkdirSync(SALIDAS, { recursive: true });

module.exports = { EXTERNO, DEPENDENCIAS, SALIDAS, TEMPORALES };
