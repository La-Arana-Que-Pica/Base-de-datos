// Comprueba un WebP leyendo sus bytes, sin decodificarlo: no necesita bibliotecas y tarda microsegundos.
// Las medidas salen de la cabecera del cuadro comprimido, la misma que usa el navegador para reservar la imagen,
// así que un archivo no puede declarar una y mostrar otra. Devuelve una copia sin metadatos (EXIF, ubicación, XMP).
export const MAX_BYTES = 300 * 1024;
export const MAX_SIDE = 400;
const fail = reason => { throw Object.assign(new Error(reason), { reason }); };

function frameSize(type, data) {
  if (type === 'VP8 ') { // Con pérdida: etiqueta de 3 bytes, código de inicio y 14 bits por lado.
    if (data.length < 10 || data[0] & 1 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) fail('invalid_image');
    const firstPartition = (data[0] | data[1] << 8 | data[2] << 16) >> 5;
    if (firstPartition === 0 || firstPartition > data.length - 10) fail('invalid_image');
    return [(data[6] | data[7] << 8) & 0x3fff, (data[8] | data[9] << 8) & 0x3fff];
  }
  // Sin pérdida: firma 0x2f, 14 bits por lado (menos uno), transparencia y versión 0.
  if (data.length < 6 || data[0] !== 0x2f || data[4] >> 5) fail('invalid_image');
  const bits = data[1] | data[2] << 8 | data[3] << 16;
  return [(bits & 0x3fff) + 1, ((bits >> 14) | (data[4] & 0x0f) << 10) + 1];
}

export function checkWebp(bytes) {
  if (bytes.length > MAX_BYTES) fail('image_too_heavy');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') fail('not_webp');
  if (view.getUint32(4, true) + 8 !== bytes.length) fail('invalid_image'); // Recortado, o con algo pegado al final.
  let frame = null, alpha = null, canvas = null;
  for (let at = 12, index = 0; at < bytes.length; index += 1) {
    if (at + 8 > bytes.length) fail('invalid_image');
    const type = tag(at);
    const size = view.getUint32(at + 4, true);
    const end = at + 8 + size + (size & 1);
    if (end > bytes.length) fail('invalid_image');
    const data = bytes.subarray(at + 8, at + 8 + size);
    if (type === 'VP8X') {
      if (index || size !== 10) fail('invalid_image');
      if (data[0] & 0x02) fail('animated_image');
      canvas = [(data[4] | data[5] << 8 | data[6] << 16) + 1, (data[7] | data[8] << 8 | data[9] << 16) + 1];
    } else if (type === 'ANIM' || type === 'ANMF') fail('animated_image');
    else if (type === 'ALPH') { if (alpha || frame) fail('invalid_image'); alpha = data; }
    else if (type === 'VP8 ' || type === 'VP8L') { if (frame) fail('invalid_image'); frame = { type, data }; }
    at = end;
  }
  if (!frame || (alpha && (!canvas || frame.type !== 'VP8 '))) fail('invalid_image');
  const [width, height] = frameSize(frame.type, frame.data);
  if (!width || !height || (canvas && (canvas[0] !== width || canvas[1] !== height))) fail('invalid_image');
  if (width > MAX_SIDE || height > MAX_SIDE) fail('image_too_large');

  const chunks = [];
  if (alpha) {
    const header = new Uint8Array(10);
    header[0] = 0x10; // Sólo transparencia.
    header.set([width - 1 & 255, width - 1 >> 8, 0, height - 1 & 255, height - 1 >> 8, 0], 4);
    chunks.push(['VP8X', header], ['ALPH', alpha]);
  }
  chunks.push([frame.type, frame.data]);
  const total = 12 + chunks.reduce((sum, [, data]) => sum + 8 + data.length + (data.length & 1), 0);
  const clean = new Uint8Array(total);
  const out = new DataView(clean.buffer);
  const write = (at, text) => { for (let i = 0; i < 4; i += 1) clean[at + i] = text.charCodeAt(i); };
  write(0, 'RIFF'); out.setUint32(4, total - 8, true); write(8, 'WEBP');
  let at = 12;
  for (const [type, data] of chunks) { write(at, type); out.setUint32(at + 4, data.length, true); clean.set(data, at + 8); at += 8 + data.length + (data.length & 1); }
  return { width, height, bytes: clean };
}
