// Cambio de foto de perfil. Es la única puerta de entrada al bucket «avatars» cuando se aplica 09-cierre.sql.
// Orden: sesión → límite de frecuencia → contenido del archivo → subida → perfil → borrado de la foto anterior.
import { checkWebp, MAX_BYTES } from './webp.mjs';
import { ORIGINS, createService, readBody, withSession } from '../_shared/servidor.mjs';

export function createHandler({ url, serviceKey, origins = ORIGINS, fetcher = fetch, uuid = () => crypto.randomUUID() }) {
  const service = createService({ url, serviceKey, fetcher });
  const prefix = `${service.base}/storage/v1/object/public/avatars/`;
  // Si no se pudo borrar, queda para el mantenimiento: nunca se arriesga una foto en uso.
  const remove = async path => { try { return (await service.removeAvatars([path])).includes(path); } catch { return false; } };

  return withSession('avatar', service, origins, async ({ request, owner, reply }) => {
    const body = await readBody(request, MAX_BYTES);
    if (!body) return reply(413, { message: 'image_too_heavy' });
    let image;
    try { image = checkWebp(body); } catch (error) { if (!error.reason) throw error; return reply(422, { message: error.reason }); }

    const gate = await service.rpc('avatar_change_gate', { p_user: owner });
    if (!gate) return reply(429, { message: 'rate_limited' });
    const previous = gate.avatar_url;

    const path = `${owner}/${uuid()}.webp`;
    // Una hora de caché, no más: la dirección es pública y una foto borrada tiene que dejar de verse pronto.
    const upload = await service.server(`/storage/v1/object/avatars/${path}`, {
      method: 'POST', body: image.bytes, headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=3600', 'x-upsert': 'false' } }).catch(() => ({ status: 'sin respuesta' }));
    if (!upload.ok) { await remove(path); throw new Error(`storage ${upload.status}`); } // Pudo guardarse y perderse la respuesta.

    // Sólo si el perfil sigue teniendo la foto que se leyó: dos cambios a la vez no dejan un archivo suelto.
    const filter = new URLSearchParams({ id: `eq.${owner}`, avatar_url: previous === null ? 'is.null' : `eq.${previous}`, select: 'avatar_url' });
    let saved;
    try {
      saved = await service.json(`/rest/v1/profiles?${filter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ avatar_url: prefix + path }) });
    } catch (error) { await remove(path); throw error; } // Si en realidad se guardó, la base impide borrarla.
    if (saved.length !== 1) { await remove(path); return reply(409, { message: 'profile_changed' }); }

    await service.cleanDeletedAccounts().catch(() => {}); // Aprovecha el pedido para reintentar lo pendiente de bajas anteriores.
    const old = previous?.startsWith(`${prefix}${owner}/`) ? previous.slice(prefix.length) : null;
    return reply(200, { avatar_url: prefix + path, width: image.width, height: image.height, bytes: image.bytes.length, cleanup_pending: old ? !await remove(old) : false });
  });
}
