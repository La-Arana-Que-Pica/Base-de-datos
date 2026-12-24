// Immutable object names are the cache version. Never overwrite an avatar.
export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const FIELDS = 'id,username,display_name,avatar_url,bio,created_at,fan_team_ids,national_team_id';

export function storagePath(url, base, owner) {
  const prefix = `${base}/storage/v1/object/public/avatars/`;
  if (!String(url || '').startsWith(prefix)) return null;
  const path = url.slice(prefix.length);
  return new RegExp(`^${owner}/[A-Za-z0-9._-]+$`).test(path) ? path : null;
}

export async function decodeAvatar(file) {
  if (file.size > MAX_INPUT_BYTES) throw new Error('La imagen supera los 20 MB máximos permitidos.');
  const url = URL.createObjectURL(file);
  try {
    // Modern image decoders apply EXIF orientation before drawing to canvas.
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('El navegador no pudo abrir la imagen. Probá con JPG, PNG o WebP.');
    }
    if (image.naturalWidth * image.naturalHeight > 40_000_000) throw new Error('La imagen supera los 40 megapíxeles.');
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('La imagen no tiene dimensiones válidas.');
    return image;
  } finally { URL.revokeObjectURL(url); }
}

export function drawAvatarCrop(image, canvas, { zoom = 1, x = 0.5, y = 0.5 } = {}) {
  const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
  canvas.width = canvas.height = Math.max(1, Math.min(400, Math.round(side)));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar el recorte.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (image.naturalWidth - side) * x, (image.naturalHeight - side) * y,
    side, side, 0, 0, canvas.width, canvas.height);
}

export async function encodeAvatar(canvas) {
  let blob;
  for (const quality of [0.82, 0.76, 0.70, 0.55]) {
    blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob || blob.type !== 'image/webp') throw new Error('Este navegador no permite convertir a WebP.');
    if (blob.size <= 80 * 1024) break;
  }
  // Mismo tope que el servidor (supabase/functions/avatar/webp.mjs) y el bucket.
  if (blob.size > 300 * 1024) throw new Error('No se pudo comprimir la imagen.');
  return blob;
}

export async function optimizeAvatar(file) {
  const canvas = document.createElement('canvas');
  drawAvatarCrop(await decodeAvatar(file), canvas);
  return encodeAvatar(canvas);
}

export async function readProfile(client, id) {
  const { data, error } = await client.from('profiles').select(FIELDS).eq('id', id).single();
  if (error || !data) throw error || new Error('No se pudo comprobar el perfil.');
  return data;
}

export async function cleanupAvatar(client, owner, url) {
  const path = storagePath(url, client.supabaseUrl, owner);
  if (!path) return true;
  // Fail closed until the server reference guard has been installed and tested.
  const ready = await client.rpc('avatar_cleanup_ready');
  if (ready.error || ready.data !== true) return false;
  const current = await readProfile(client, owner);
  if (current.avatar_url === url) return false;
  const result = await client.storage.from('avatars').remove([path]);
  if (result.error) return false;
  return Array.isArray(result.data) && result.data.some(item => item.name === path);
}

export async function updateProfileAvatar(client, owner, expected, values) {
  let query = client.from('profiles').update(values).eq('id', owner);
  query = expected == null ? query.is('avatar_url', null) : query.eq('avatar_url', expected);
  const { data, error } = await query.select(FIELDS).single();
  if (error || !data) throw error || new Error('El perfil cambió en otra ventana. Volvé a cargarlo.');
  const verified = await readProfile(client, owner);
  if (verified.avatar_url !== values.avatar_url) throw new Error('El perfil cambió en otra ventana. Volvé a cargarlo.');
  const cleanupPending = expected !== verified.avatar_url && expected
    ? !await cleanupAvatar(client, owner, expected).catch(() => false) : false;
  return { profile: verified, cleanupPending };
}

// La foto la guarda la función de servidor «avatar»: comprueba el contenido real del archivo y sus dimensiones, lo sube,
// actualiza el perfil y borra el anterior. El navegador no escribe en el bucket (supabase/comunidad/09-cierre.sql).
export async function uploadAvatar(client, owner, blob) {
  const { data, error } = await client.functions.invoke('avatar', { body: blob });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(String(detail?.message || error.message || '').replaceAll('_', ' '));
  }
  const profile = await readProfile(client, owner);
  if (!data?.avatar_url || profile.avatar_url !== data.avatar_url) throw new Error('El perfil cambió en otra ventana. Volvé a cargarlo.');
  return { profile, cleanupPending: data.cleanup_pending === true };
}
