/* Función de servidor «avatar»: archivos reales y falsificados, y el recorrido completo contra un Supabase simulado. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');
const load = name => import(pathToFileURL(path.resolve(__dirname, '../../supabase/functions/avatar', name)));
const picture = (width, height, options = { quality: 80 }, alpha = 0.5) => sharp({ create: { width, height, channels: 4, background: { r: 20, g: 180, b: 60, alpha } } }).webp(options).toBuffer();
const URL_ = 'https://npyvbqzgcdoujfxefsdr.supabase.co', PREFIX = `${URL_}/storage/v1/object/public/avatars/`, SITE = 'https://laqp.website';
const OWNER = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';

test('acepta WebP reales y conserva proporción, transparencia y píxeles', async () => {
  const { checkWebp } = await load('webp.mjs');
  for (const [w, h, options, alpha] of [[400, 400, { quality: 80 }, 1], [400, 225, { quality: 80 }, 0.5], [1, 1, { lossless: true }, 0], [257, 400, { lossless: true }, 0.4], [399, 1, { quality: 10 }, 1]]) {
    const source = await picture(w, h, options, alpha);
    const result = checkWebp(source);
    assert.deepEqual([result.width, result.height], [w, h]);
    const [before, after] = await Promise.all([source, Buffer.from(result.bytes)].map(data => sharp(data).ensureAlpha().raw().toBuffer()));
    assert.ok(before.equals(after), 'los mismos píxeles');
  }
});

test('rechaza lo que no cumple, diga lo que diga la cabecera', async () => {
  const { checkWebp } = await load('webp.mjs');
  const reason = (bytes, expected) => assert.throws(() => checkWebp(new Uint8Array(bytes)), error => { assert.equal(error.reason, expected); return true; });
  for (const [w, h] of [[401, 400], [400, 401], [1200, 1200]]) for (const options of [{ quality: 5 }, { lossless: true }]) reason(await picture(w, h, options), 'image_too_large');
  // Lienzo que declara 400 × 400 con un cuadro más grande adentro.
  const lying = Buffer.from(await picture(800, 800, { quality: 5 }));
  assert.equal(lying.toString('latin1', 12, 16), 'VP8X'); lying.writeUIntLE(399, 24, 3); lying.writeUIntLE(399, 27, 3);
  reason(lying, 'invalid_image');
  for (const format of ['png', 'jpeg', 'gif', 'avif']) reason(await sharp(await picture(50, 50)).toFormat(format).toBuffer(), 'not_webp');
  reason(Buffer.from('<svg onload=alert(1)>xxxxxxxxxxxxxxxxxxxxxx'), 'not_webp'); reason([], 'not_webp');
  const good = await picture(300, 300);
  reason(good.subarray(0, good.length - 40), 'invalid_image');
  reason(Buffer.concat([good, Buffer.from('PK\x03\x04 archivo escondido')]), 'invalid_image');
  reason(Buffer.alloc(300 * 1024 + 1), 'image_too_heavy');
  const frames = await Promise.all(['#f00', '#00f'].map(background => sharp({ create: { width: 40, height: 40, channels: 4, background } }).png().toBuffer()));
  const pages = await sharp(frames, { join: { animated: true } }).webp({ loop: 0 }).toBuffer();
  reason(pages, 'animated_image');
  // Miles de archivos alterados al azar: nunca se cuelga ni deja pasar una imagen más grande.
  let seed = 7; const random = max => { seed = (seed * 48271) % 2147483647; return seed % max; };
  for (let n = 0; n < 4000; n += 1) {
    const broken = Buffer.from(good); for (let k = 0; k < 3; k += 1) broken[random(40)] = random(256);
    try { const result = checkWebp(broken); assert.ok(result.width <= 400 && result.height <= 400); } catch (error) { assert.ok(error.reason, error.stack); }
  }
});

test('quita ubicación y demás metadatos', async () => {
  const { checkWebp } = await load('webp.mjs');
  const tagged = await sharp(await picture(200, 100)).withExif({ IFD0: { Copyright: 'SECRETO-GPS' } }).webp().toBuffer();
  assert.ok(tagged.includes('SECRETO-GPS'));
  const clean = Buffer.from(checkWebp(tagged).bytes);
  assert.ok(!clean.includes('SECRETO-GPS') && !clean.includes('EXIF'));
  assert.deepEqual([(await sharp(clean).metadata()).width, (await sharp(clean).metadata()).hasAlpha], [200, true]);
});

async function service(options = {}) {
  const { createHandler } = await load('handler.mjs');
  const state = { avatar: `${PREFIX}${OWNER}/vieja.webp`, files: new Set([`${OWNER}/vieja.webp`]), calls: [], ...options };
  const answer = (status, body) => new Response(JSON.stringify(body), { status });
  let number = 0;
  const handler = createHandler({ url: URL_, serviceKey: 'clave-de-servicio', uuid: () => `${String(++number).padStart(8, '0')}-0000-4000-8000-000000000000`, async fetcher(address, request = {}) {
    const url = new URL(address); state.calls.push(`${request.method || 'GET'} ${url.pathname}`);
    if (url.pathname === '/auth/v1/user') return request.headers.Authorization === 'Bearer sesion' ? answer(200, { id: OWNER }) : answer(401, {});
    assert.equal(request.headers.Authorization, 'Bearer clave-de-servicio');
    if (url.pathname.endsWith('/avatar_change_gate')) { assert.deepEqual(JSON.parse(request.body), { p_user: OWNER }); return answer(200, state.limited ? null : { avatar_url: state.avatar }); }
    if (request.method === 'DELETE') { const [name] = JSON.parse(request.body).prefixes; if (state.stuck || state.avatar === PREFIX + name) return answer(400, {}); return answer(200, state.files.delete(name) ? [{ name }] : []); }
    if (url.pathname.startsWith('/storage/')) { if (state.storageDown) return answer(500, {}); assert.equal(request.headers['x-upsert'], 'false'); assert.equal(request.headers['Cache-Control'], 'max-age=3600'); state.files.add(url.pathname.split('/avatars/')[1]); if (state.cut) throw new Error('se cortó'); return answer(200, {}); }
    assert.equal(url.pathname, '/rest/v1/profiles'); assert.equal(url.searchParams.get('id'), `eq.${OWNER}`);
    if (state.meanwhile) state.avatar = state.meanwhile;
    const expected = url.searchParams.get('avatar_url');
    if (expected !== (state.avatar === null ? 'is.null' : `eq.${state.avatar}`)) return answer(200, []);
    state.avatar = JSON.parse(request.body).avatar_url;
    return state.lost ? answer(504, {}) : answer(200, [{ avatar_url: state.avatar }]);
  } });
  const send = async (body, { origin = SITE, token = 'sesion', method = 'POST' } = {}) => {
    const response = await handler(new Request(`${URL_}/functions/v1/avatar`, { method, ...(method === 'POST' ? { body } : {}), headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) } }));
    return { status: response.status, cors: response.headers.get('Access-Control-Allow-Origin'), ...(await response.json().catch(() => ({}))) };
  };
  return { state, send };
}

test('cambio completo: sube, actualiza y recién entonces borra la anterior', async () => {
  const { state, send } = await service(), image = await picture(400, 300);
  const result = await send(image);
  assert.deepEqual([result.status, result.width, result.height, result.cleanup_pending, result.cors], [200, 400, 300, false, SITE]);
  assert.equal(state.avatar, result.avatar_url); assert.deepEqual([...state.files].map(name => PREFIX + name), [state.avatar]);
  assert.deepEqual(state.calls.map(call => call.split(' ')[0]), ['GET', 'POST', 'POST', 'PATCH', 'POST', 'DELETE']);
  await send(image); assert.equal(state.files.size, 1, 'no se acumulan archivos');
  for (const avatar of [null, '/assets/avatars/avatar-2.svg', 'https://lh3.googleusercontent.com/a', `${PREFIX}${OTHER}/ajena.webp`]) {
    const other = await service({ avatar, files: new Set([`${OTHER}/ajena.webp`]) });
    assert.equal((await other.send(image)).status, 200); assert.ok(other.state.files.has(`${OTHER}/ajena.webp`)); assert.ok(!other.state.calls.some(call => call.startsWith('DELETE')));
  }
});

test('sin sesión, desde otro sitio, sobre el límite o con un archivo inválido no se escribe nada', async () => {
  const image = await picture(400, 400), big = await picture(500, 500);
  for (const [body, options, status, extra] of [[image, { token: '' }, 401], [image, { token: 'falsa' }, 401], [image, { origin: 'https://otro.test' }, 403], [image, { method: 'GET' }, 405],
    [big, {}, 422], [Buffer.from('no es una imagen'), {}, 422], [Buffer.alloc(400 * 1024), {}, 413], [image, {}, 429, { limited: true }]]) {
    const { state, send } = await service(extra); const result = await send(body, options);
    assert.equal(result.status, status); assert.ok(!JSON.stringify(result).includes('clave-de-servicio'));
    assert.ok(!state.calls.some(call => /^(POST \/storage|PATCH|DELETE)/.test(call)));
    assert.equal(state.files.size, 1);
  }
});

test('fallas a mitad de camino: nunca se pierde una foto en uso ni queda una suelta', async t => {
  t.mock.method(console, 'error', () => {});
  const image = await picture(400, 400);
  const down = await service({ storageDown: true }); assert.equal((await down.send(image)).status, 503); assert.equal(down.state.files.size, 1);
  const cut = await service({ cut: true }); assert.equal((await cut.send(image)).status, 503); assert.deepEqual([...cut.state.files], [`${OWNER}/vieja.webp`]); // Se subió, pero se cortó la respuesta.
  const raced = await service({ meanwhile: '/assets/avatars/avatar-3.svg' }); assert.equal((await raced.send(image)).status, 409);
  assert.deepEqual([...raced.state.files], [`${OWNER}/vieja.webp`]); assert.equal(raced.state.avatar, '/assets/avatars/avatar-3.svg');
  const lost = await service({ lost: true }); assert.equal((await lost.send(image)).status, 503); // Se guardó, pero se cortó la respuesta.
  assert.ok(lost.state.files.has(lost.state.avatar.slice(PREFIX.length)));
  const stuck = await service({ stuck: true }); const result = await stuck.send(image); assert.deepEqual([result.status, result.cleanup_pending], [200, true]);
});
