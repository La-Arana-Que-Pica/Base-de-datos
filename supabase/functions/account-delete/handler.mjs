// Eliminación voluntaria de la propia cuenta. Irreversible.
// Orden: sesión → identidad recién comprobada → nombre de usuario escrito → límite → cuenta → archivos.
// Nunca queda a medias. La cuenta y todos sus datos caen juntos, en una sola transacción de la base: si falla, no se borró
// nada. Los archivos van después; si alguno no se pudo borrar, la base lo recuerda y lo reintenta la próxima baja o el
// próximo cambio de foto de cualquier persona (account_pending_files, en supabase/comunidad/08-cuentas.sql).
import { ORIGINS, createService, readBody, withSession } from '../_shared/servidor.mjs';
export const RECENT_SECONDS = 600;

// ¿La persona volvió a entrar hace instantes? Lo dice Supabase Auth dentro de la sesión (`amr`), cuya firma ya se
// comprobó. Renovar la sesión no cuenta, y vale igual para contraseña y para Google. La contraseña nunca llega acá.
export function recentLogin(token, owner, now) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(part));
    const at = Math.max(0, ...claims.amr.filter(item => ['password', 'oauth'].includes(item.method)).map(item => Number(item.timestamp) || 0));
    return claims.sub === owner && Math.abs(now / 1000 - at) <= RECENT_SECONDS;
  } catch { return false; }
}

export function createHandler({ url, serviceKey, origins = ORIGINS, fetcher = fetch, now = Date.now }) {
  const service = createService({ url, serviceKey, fetcher });

  return withSession('account-delete', service, origins, async ({ request, owner, token, reply }) => {
    if (!recentLogin(token, owner, now())) return reply(403, { message: 'reauth_required' });
    const body = await readBody(request, 1024);
    let username;
    try { username = JSON.parse(new TextDecoder().decode(body)).username; } catch { /* se rechaza abajo */ }
    if (typeof username !== 'string') return reply(400, { message: 'confirmation_mismatch' });

    const plan = await service.rpc('account_delete_request', { p_user: owner, p_username: username });
    if (plan.error) return reply({ rate_limited: 429, official_admin_protected: 403 }[plan.error] || 400, { message: plan.error });

    // Punto sin retorno: hasta acá no se borró nada.
    const removed = await service.server(`/auth/v1/admin/users/${owner}`, { method: 'DELETE', body: JSON.stringify({ should_soft_delete: false }) }).catch(() => ({ status: 'sin respuesta' }));
    // Se confirma con la base, aunque se haya perdido la respuesta. Si la cuenta sigue, está entera.
    if ((await service.rpc('account_prepare_deletion', { p_user: owner })).exists) throw new Error(`auth ${removed.status}`);
    try {
      await service.cleanDeletedAccounts(owner);
      await service.cleanDeletedAccounts();
    } catch (error) { console.error('account-delete: quedaron archivos anotados para reintentar:', error.message); }
    return reply(200, { deleted: true });
  });
}
