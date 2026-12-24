/* Sitio local + Supabase simulado para probar la comunidad en un navegador con varias cuentas.
 * El navegador usa el SDK real; sus pedidos se interceptan y los responde PostgreSQL (PGlite) con el esquema y
 * las migraciones reales, RLS incluida. Ningún pedido sale a internet. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createDatabase, root } = require('./comunidad-db.cjs');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const SUPABASE = 'https://npyvbqzgcdoujfxefsdr.supabase.co';
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const name = value => `"${value.replace(/"/g, '')}"`;

function serve() {
  const server = http.createServer((request, response) => {
    let file = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (!file.startsWith(root)) return response.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (error, body) => (error ? response.writeHead(404).end() : response.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body)));
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

async function startCommunity(people) {
  const db = await createDatabase({ async seed(database) {
    for (const [index, person] of people.entries()) {
      await database.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [id(index + 1), `${person.username}@prueba.test`, { username: person.username, display_name: person.display_name }]);
      if (person.role) await database.query('insert into public.staff_roles(user_id,role) values($1,$2)', [id(index + 1), person.role]);
    }
  } });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let queue = Promise.resolve(); // Una consulta por vez: la identidad vive en la sesión de PostgreSQL.
  const turn = task => { const run = queue.then(task); queue = run.catch(() => {}); return run; };

  // Storage simulado: los bytes van en memoria y las reglas (políticas y triggers) son las de la base.
  const files = new Map();
  const functions = {};
  for (const fn of ['avatar', 'account-delete']) functions[fn] = (await import(pathToFileURL(path.join(root, `supabase/functions/${fn}/handler.mjs`)))).createHandler;

  // Sesiones simuladas, con la misma forma que las de Supabase Auth: `amr` dice cómo y cuándo entró la persona.
  let sessions = 0;
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = token => { try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); } catch { return {}; } };
  const account = (number, providers = ['email']) => { const email = `${people[number - 1].username}@prueba.test`; return { id: id(number), email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
    identities: providers.map((provider, index) => ({ id: String(index), identity_id: String(index), user_id: id(number), provider, identity_data: { email } })) }; };
  function login(user, method, ago = 0) {
    const now = Math.floor(Date.now() / 1000);
    const token = `${part({ alg: 'HS256' })}.${part({ sub: user.id, exp: now + 36000, role: 'authenticated', session_id: `sesion-${++sessions}`, amr: [{ method, timestamp: now - ago }] })}.firma`;
    return { access_token: token, refresh_token: `r${sessions}`, token_type: 'bearer', expires_in: 36000, expires_at: now + 36000, user };
  }
  const exists = async user => user && (await turn(() => db.query('select 1 from auth.users where id=$1', [user]))).rows.length > 0;
  const failures = new Set(); // Pruebas: 'baja' corta la eliminación en Auth; 'respuesta' pierde la respuesta final.
  const wrap = (method, url, headers, body) => ({ url: () => String(url), method: () => method, headers: () => headers, postDataJSON: () => (body ? JSON.parse(body) : null) });
  async function storage(user, method, url, body, headers) {
    if (method === 'DELETE') {
      const done = [];
      for (const file of JSON.parse(body).prefixes) for (const row of await turn(() => db.as(user, "delete from storage.objects where bucket_id = 'avatars' and name = $1 returning name", [file]))) { files.delete(row.name); done.push(row); }
      return done;
    }
    const file = decodeURIComponent(url.pathname.split('/object/avatars/')[1]);
    const [bucket] = (await turn(() => db.query("select * from storage.buckets where id = 'avatars'"))).rows;
    const type = headers['content-type'] || headers['Content-Type'];
    if (body.length > bucket.file_size_limit || !bucket.allowed_mime_types.includes(type)) throw new Error('Rechazado por el bucket');
    await turn(() => db.as(user, "insert into storage.objects(bucket_id, name, metadata) values ('avatars', $1, $2)", [file, JSON.stringify({ mimetype: type, size: body.length })]));
    files.set(file, Buffer.from(body));
    return { Key: `avatars/${file}` };
  }
  // Las funciones reales, con un Supabase local del otro lado.
  const runFunction = (fn, request) => functions[fn]({ url: SUPABASE, serviceKey: 'servicio', origins: [base], fetcher: async (address, options = {}) => {
    const url = new URL(address);
    const answer = (status, value) => new Response(JSON.stringify(value), { status });
    if (url.pathname === '/auth/v1/user') { const { sub } = claims(options.headers.Authorization); return await exists(sub) ? answer(200, { id: sub }) : answer(403, {}); }
    if (url.pathname.startsWith('/auth/v1/admin/users/')) {
      if (failures.has('baja')) return answer(500, {});
      await turn(() => db.query('delete from auth.users where id=$1', [url.pathname.split('/').pop()]));
      return answer(200, {});
    }
    try {
      if (url.pathname.startsWith('/storage/')) return answer(200, await storage('servidor', options.method, url, options.body, options.headers));
      return answer(200, await turn(() => rest('servidor', wrap(options.method, url, { prefer: options.headers.Prefer }, options.body))));
    } catch (error) { return answer(400, { message: error.message }); }
  } })(request);

  // Lo justo de PostgREST para las consultas que hace el sitio.
  async function rest(user, request) {
    const url = new URL(request.url());
    const [, , , target, fn] = url.pathname.split('/');
    const method = request.method();
    const headers = request.headers();
    const body = request.postDataJSON?.() ?? null;
    const values = [];
    const bind = value => { values.push(value); return `$${values.length}`; };
    if (target === 'rpc') {
      const keys = Object.keys(body || {});
      const json = value => (value && typeof value === 'object' && !Array.isArray(value) ? JSON.stringify(value) : value);
      const rows = await db.as(user, `select public.${name(fn)}(${keys.map(key => `${name(key)} => ${bind(json(body[key]))}`).join(', ')}) as value`, values);
      return rows[0].value;
    }
    const where = [];
    for (const [key, raw] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;
      if (raw === 'is.null') { where.push(`${name(key)} is null`); continue; }
      if (!raw.startsWith('eq.')) throw new Error(`Filtro sin simular: ${key}=${raw}`);
      where.push(`${name(key)} = ${bind(raw.slice(3))}`);
    }
    const select = (url.searchParams.get('select') || '*').split(',').map(column => (column === '*' ? '*' : name(column))).join(',');
    const filter = where.length ? ` where ${where.join(' and ')}` : '';
    const returning = /return=representation/.test(headers.prefer || '') ? ` returning ${select}` : '';
    let sql;
    if (method === 'GET') {
      const order = url.searchParams.get('order')?.split(',').map(item => { const [column, direction] = item.split('.'); return `${name(column)} ${direction === 'desc' ? 'desc' : 'asc'}`; }).join(',');
      sql = `select ${select} from public.${name(target)}${filter}${order ? ` order by ${order}` : ''} limit ${Number(url.searchParams.get('limit')) || 1000} offset ${Number(url.searchParams.get('offset')) || 0}`;
    } else if (method === 'DELETE') sql = `delete from public.${name(target)}${filter}${returning}`;
    else {
      const row = Array.isArray(body) ? body[0] : body;
      const keys = Object.keys(row);
      const json = value => (value && typeof value === 'object' && !Array.isArray(value) ? JSON.stringify(value) : value);
      if (method === 'PATCH') sql = `update public.${name(target)} set ${keys.map(key => `${name(key)} = ${bind(json(row[key]))}`).join(', ')}${filter}${returning}`;
      else {
        const conflict = url.searchParams.get('on_conflict');
        const upsert = conflict ? ` on conflict (${conflict.split(',').map(name).join(',')}) do update set ${keys.map(key => `${name(key)} = excluded.${name(key)}`).join(', ')}` : '';
        sql = `insert into public.${name(target)}(${keys.map(name).join(',')}) values(${keys.map(key => bind(json(row[key]))).join(',')})${upsert}${returning}`;
      }
    }
    const rows = await db.as(user, sql, values);
    if (!/vnd\.pgrst\.object/.test(headers.accept || '')) return rows;
    if (rows.length !== 1) throw Object.assign(new Error('JSON object requested, multiple (or no) rows returned'), { code: 'PGRST116', status: 406 });
    return rows[0];
  }

  // Contexto de navegador con la sesión de una persona (0 = visitante). `calls` junta los pedidos a Supabase.
  // providers: formas de ingreso de la cuenta. google: qué persona elige en la pantalla de Google (0 = cancela).
  async function contextFor(browser, number, { providers, google = number, ...options } = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'es-AR', ...options });
    const calls = [];
    if (number) await context.addInitScript(value => { try { if (!sessionStorage.getItem('prueba')) { sessionStorage.setItem('prueba', '1'); localStorage.setItem('laqp-auth-v1', value); } } catch { /* about:blank */ } }, JSON.stringify(login(account(number, providers), 'password', 86400)));
    await context.addInitScript(() => { try { localStorage.setItem('laqp-cookie-consent', 'denied'); } catch { /* sin almacenamiento */ } });
    await context.route(url => url.origin !== base, async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname.includes('/supabase-js@2')) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, 'draft/vendor/supabase-sdk.js')) });
      if (url.origin !== SUPABASE) return route.abort();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
      if (url.pathname.startsWith('/storage/v1/object/public/avatars/')) {
        const file = files.get(decodeURIComponent(url.pathname.split('/public/avatars/')[1]));
        return file ? route.fulfill({ contentType: 'image/webp', headers: cors, body: file }) : route.fulfill({ status: 404, headers: cors, body: '' });
      }
      const reply = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const call = { name: `${request.method()} ${url.pathname.replace('/rest/v1/', '')}`, bytes: 0 };
      calls.push(call);
      const sub = claims(request.headers().authorization || '').sub || null;
      if (url.pathname === '/auth/v1/user') {
        if (!sub) return reply(401, { message: 'sin sesión' });
        return await exists(sub) ? reply(200, account(Number(sub.slice(-12)), providers)) : reply(403, { code: 'user_not_found', error_code: 'user_not_found', msg: 'User from sub claim in JWT does not exist' });
      }
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        const { email, password } = request.postDataJSON();
        const user = account(people.findIndex(person => email.startsWith(`${person.username}@`)) + 1, providers);
        return password === 'correcta' && await exists(user.id) ? reply(200, login(user, 'password')) : reply(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      if (url.pathname === '/auth/v1/authorize') {
        call.name = `GOOGLE ${url.searchParams.get('prompt')}`;
        const session = google && login(account(google, providers), 'oauth');
        const answer = google ? `access_token=${session.access_token}&refresh_token=${session.refresh_token}&token_type=bearer&expires_in=36000&expires_at=${session.expires_at}` : 'error=access_denied&error_code=access_denied&error_description=cancelado';
        return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${url.searchParams.get('redirect_to')}#${answer}`)})</script>` });
      }
      if (url.pathname.startsWith('/auth/')) return reply(200, {});
      if (url.pathname.startsWith('/functions/v1/')) {
        const response = await runFunction(url.pathname.split('/').pop(), new Request(request.url(), { method: 'POST', body: request.postDataBuffer(), headers: { Origin: base, Authorization: request.headers().authorization } }));
        if (failures.has('respuesta')) return route.abort();
        return reply(response.status, await response.json());
      }
      try {
        if (url.pathname.startsWith('/storage/')) return reply(200, await storage(sub, request.method(), url, request.postDataBuffer(), request.headers()));
        const data = await turn(() => rest(sub, request));
        call.bytes = JSON.stringify(data ?? null).length;
        return reply(200, data ?? null);
      } catch (error) { call.error = error.message; return reply(error.status || 400, { message: error.message, code: error.code || 'P0001' }); }
    });
    return { context, calls };
  }
  // Las pruebas también pasan por la fila, para no mezclar identidades con los pedidos de las páginas.
  const queued = Object.fromEntries(['as', 'rpc', 'query', 'exec'].map(method => [method, (...args) => turn(() => db[method](...args))]));
  return { db: queued, files, failures, base, id, contextFor, stop: () => server.close() };
}

module.exports = { startCommunity, id };
