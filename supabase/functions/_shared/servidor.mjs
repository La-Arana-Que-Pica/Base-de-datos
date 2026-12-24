// Lo común a las funciones con sesión: origen, identidad y pedidos a Supabase con la clave de servicio.
// Corre igual en Supabase (Deno) y en las pruebas locales (Node).
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const ORIGINS = ['https://laqp.website', 'https://www.laqp.website', 'http://127.0.0.1:5500'];

// Las claves las provee Supabase: no hay secretos que configurar ni que guardar en el repositorio.
// LAQP_ALLOWED_ORIGINS es opcional: agrega dominios separados por comas (por ejemplo, el de preproducción).
export function settings(env) {
  const extra = (env.get('LAQP_ALLOWED_ORIGINS') || '').split(',').map(item => item.trim()).filter(Boolean);
  return { url: env.get('SUPABASE_URL'), serviceKey: env.get('SUPABASE_SERVICE_ROLE_KEY'), origins: [...new Set([...ORIGINS, ...extra])] };
}

export function createService({ url, serviceKey, fetcher = fetch }) {
  const base = url.replace(/\/$/, '');
  const server = (path, options = {}) => fetcher(base + path, {
    ...options, signal: AbortSignal.timeout(10000),
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', ...options.headers },
  });
  const json = async (path, options) => {
    const response = await server(path, options);
    if (!response.ok) throw new Error(`servicio ${response.status}`);
    return response.json();
  };
  const rpc = (name, body) => json(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(body) });
  // Devuelve los nombres que Storage confirmó. La base impide borrar una foto en uso (trigger avatars_delete_guard).
  async function removeAvatars(names) {
    const deleted = await json('/storage/v1/object/avatars', { method: 'DELETE', body: JSON.stringify({ prefixes: names }) });
    return Array.isArray(deleted) ? deleted.map(item => item.name) : [];
  }
  return {
    base, server, json, rpc, removeAvatars,
    // Borra los archivos de cuentas ya eliminadas: los de `owner` o, sin él, los que hubieran quedado de otras.
    // Si falla no se pierde nada: la base conserva la lista y se vuelve a intentar.
    async cleanDeletedAccounts(owner = null) {
      const names = await rpc('account_pending_files', { p_user: owner });
      if (names.length) await removeAvatars(names);
    },
    // La identidad sale de la sesión, comprobada contra Auth; nunca de un dato enviado por el navegador.
    async person(authorization) {
      const response = await fetcher(`${base}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: authorization }, signal: AbortSignal.timeout(10000) });
      const id = response.ok ? (await response.json())?.id : null;
      return UUID.test(id || '') ? id : null;
    },
  };
}

// Lee el cuerpo sin confiar en el tamaño declarado. Nulo si se pasa del límite.
export async function readBody(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) return null;
  const reader = request.body?.getReader();
  const parts = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.byteLength; }
  return bytes;
}

// Envuelve una función: sólo POST, desde el sitio y con sesión vigente. `work` recibe { request, owner, token, reply }.
export function withSession(name, service, origins, work) {
  return async request => {
    const origin = request.headers.get('Origin') || '';
    const headers = {
      'Access-Control-Allow-Origin': origins.includes(origin) ? origin : 'null', Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8',
    };
    const reply = (status, body) => new Response(body && JSON.stringify(body), { status, headers });
    if (!origins.includes(origin)) return reply(403, { message: 'origin_not_allowed' });
    if (request.method === 'OPTIONS') return reply(204, null);
    if (request.method !== 'POST') return reply(405, { message: 'method_not_allowed' });
    try {
      const authorization = request.headers.get('Authorization') || '';
      const owner = /^Bearer \S+$/.test(authorization) ? await service.person(authorization) : null;
      if (!owner) return reply(401, { message: 'login_required' });
      return await work({ request, owner, token: authorization.slice(7), reply });
    } catch (error) {
      console.error(`${name}:`, error.message); // Sin datos de la persona, de la sesión ni de lo enviado.
      return reply(503, { message: 'unavailable' });
    }
  };
}
