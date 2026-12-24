"""Avatar maintenance. Default: read-only dry run; all backups stay outside public assets.

python Herramientas/Mantenimiento/avatars.py --inventory D:/Agustín/Respaldos/LAqP-avatares-privado/avatars-inventory.json
Later, with explicit approval and server guards installed:
  --migrate --approve-production-change
  --cleanup --approve-production-change  (separate, after reviewing migration)
Credentials: SUPABASE_SERVICE_ROLE_KEY environment variable, never a browser asset.
Requires Pillow. Uses only the Storage API to delete blobs.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
from datetime import datetime, timezone, timedelta
from urllib.request import Request, urlopen
from urllib.parse import quote, urlencode
import uuid

ROOT = Path(__file__).resolve().parents[2]
PRIVADO = ROOT.parents[1] / 'Respaldos' / 'LAqP-avatares-privado'

from PIL import Image, ImageOps

BASE = 'https://npyvbqzgcdoujfxefsdr.supabase.co'
PREFIX = BASE + '/storage/v1/object/public/avatars/'


def optimize(data):
    with Image.open(io.BytesIO(data)) as source:
        source.load()
        image = ImageOps.exif_transpose(source).convert('RGBA')
        # Hasta 400 px por lado, con la proporción original: no recorta ni agranda. Sin EXIF ni otros metadatos.
        image.thumbnail((400, 400), Image.Resampling.LANCZOS)
        for quality in (82, 76, 70):
            out = io.BytesIO()
            image.save(out, format='WEBP', quality=quality, method=6)
            result = out.getvalue()
            if len(result) <= 80 * 1024:
                break
        with Image.open(io.BytesIO(result)) as check:
            check.load()
            assert check.format == 'WEBP' and max(check.size) <= 400
        return result, list(source.size), list(image.size), source.format


def api(path, method='GET', data=None, content_type='application/json', headers=None):
    key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
    if not key:
        raise RuntimeError('Falta SUPABASE_SERVICE_ROLE_KEY para la operación administrativa.')
    raw = json.dumps(data).encode() if isinstance(data, (dict, list)) else data
    req = Request(BASE + path, data=raw, method=method, headers={
        'apikey': key, 'Authorization': 'Bearer ' + key,
        'Content-Type': content_type, **(headers or {})})
    with urlopen(req, timeout=60) as response:
        body = response.read()
        return json.loads(body) if body and 'json' in response.headers.get('Content-Type', '') else body


def inventory():
    return api('/rest/v1/rpc/avatar_maintenance_inventory', 'POST', {})


def public_bytes(name):
    with urlopen(PREFIX + quote(name, safe='/'), timeout=60) as response:
        return response.read()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_new(path, data):
    # Never overwrite a backup on rerun. Verify it instead.
    if path.exists():
        if path.read_bytes() != data:
            raise RuntimeError('El archivo cambió; conservar el respaldo anterior y generar otro inventario.')
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as target:
            target.write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inventory', type=Path, help='Snapshot SQL local; omitir para leer RPC administrativa')
    parser.add_argument('--output', type=Path, default=PRIVADO / 'avatars-maintenance')
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--migrate', action='store_true')
    action.add_argument('--cleanup', action='store_true')
    parser.add_argument('--approve-production-change', action='store_true')
    args = parser.parse_args()
    if (args.migrate or args.cleanup) and not args.approve_production_change:
        parser.error('La escritura requiere --approve-production-change tras aprobación explícita.')
    output = args.output.resolve()
    # Keep recoverable originals and personal references outside published paths.
    if output.is_relative_to(ROOT):
        parser.error('--output debe estar fuera del proyecto: guarda copias privadas.')
    output.mkdir(parents=True, exist_ok=True)
    snapshot = inventory() if args.migrate or args.cleanup or not args.inventory else json.loads(args.inventory.read_text())
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%f')
    (output / (stamp + '-inventory.json')).write_text(json.dumps(snapshot, indent=2))
    owners = {}
    for profile in snapshot['profiles']:
        owners.setdefault(profile['avatar_url'], []).append(profile['id'])
    report = {'mode': 'cleanup' if args.cleanup else 'migration' if args.migrate else 'dry-run',
              'original_bytes': 0, 'optimized_bytes': 0, 'candidates': [], 'files': []}
    migrations = {}
    for previous in sorted(output.glob('*-report.json')):
        for record in json.loads(previous.read_text()).get('files', []):
            if record.get('new_url'):
                migrations[record['name']] = record
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    for item in snapshot['objects']:
        name = item['name']
        parts = name.split('/')
        # Reject path traversal, unknown ownership, nested paths and ambiguous names.
        if len(parts) != 2 or str(uuid.UUID(parts[0])) != parts[0] or not parts[1] or any(c not in 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-' for c in parts[1]) or parts[1] in ('.', '..'):
            raise RuntimeError('Ruta de Storage no admitida para mantenimiento.')
        modified = datetime.fromisoformat(item['updated_at'].replace('Z', '+00:00'))
        created = datetime.fromisoformat(item['created_at'].replace('Z', '+00:00'))
        referenced = item.get('referenced', True)  # Unknown => retain.
        pending_migration = name in migrations and not migrations[name].get('migration_verified', False)
        if not referenced and not pending_migration and max(modified, created) < cutoff:
            report['candidates'].append(name)
        url = PREFIX + name
        original = public_bytes(name)
        original_hash = digest(original)
        folder = output / 'backups' / parts[0] / original_hash
        write_new(folder / parts[1], original)
        optimized, dimensions, final_size, original_format = optimize(original)
        write_new(folder / 'optimized.webp', optimized)
        record = {'name': name, 'owners': owners.get(url, []), 'dimensions': dimensions,
                  'optimized_dimensions': final_size, 'original_bytes': len(original),
                  'optimized_bytes': len(optimized), 'sha256': original_hash,
                  'optimized_sha256': digest(optimized), 'backup': str(folder / parts[1]),
                  # Volver a comprimir un WebP que ya cumple sólo le quitaría calidad.
                  'needs_optimization': original_format != 'WEBP' or max(dimensions) > 400 or len(original) > 300 * 1024,
                  'referenced': referenced}
        report['files'].append(record)
        report['original_bytes'] += len(original)
        report['optimized_bytes'] += len(optimized)
        # Persist recoverable journal BEFORE any remote write.
        journal = output / (stamp + '-report.json')
        journal.write_text(json.dumps(report, indent=2))
        if args.migrate and record['owners'] == [parts[0]] and record['needs_optimization']:
            new_name = parts[0] + '/' + str(uuid.uuid4()) + '.webp'
            new_url = PREFIX + new_name
            record['new_name'] = new_name
            record['new_url'] = new_url
            journal.write_text(json.dumps(report, indent=2))
            # No overwrite and no original deletion in the migration phase.
            api('/storage/v1/object/avatars/' + new_name, 'POST', optimized, 'image/webp',
                {'Cache-Control': 'max-age=3600', 'x-upsert': 'false'})
            delivered = public_bytes(new_name)
            if digest(delivered) != digest(optimized):
                raise RuntimeError('Falló la verificación pública de la imagen nueva; conservar ambos archivos.')
            query = urlencode({'id': 'eq.' + parts[0], 'avatar_url': 'eq.' + url, 'select': 'id,avatar_url'})
            result = api('/rest/v1/profiles?' + query, 'PATCH', {'avatar_url': new_url},
                         headers={'Prefer': 'return=representation'})
            if len(result) != 1 or result[0]['avatar_url'] != new_url:
                raise RuntimeError('Conflicto al actualizar perfil; conservar archivos para mantenimiento.')
            verified = api('/rest/v1/profiles?' + urlencode({'id': 'eq.' + parts[0], 'select': 'avatar_url'}))
            if len(verified) != 1 or verified[0]['avatar_url'] != new_url:
                raise RuntimeError('No se pudo confirmar el perfil; conservar archivos para mantenimiento.')
            record['migration_verified'] = True
            journal.write_text(json.dumps(report, indent=2))
        if args.cleanup and name in report['candidates']:
            # Fresh reference scan; DB trigger independently checks again at delete.
            fresh_snapshot = inventory()
            fresh = next((o for o in fresh_snapshot['objects'] if o['name'] == name), None)
            if fresh and not fresh.get('referenced', True) and fresh['updated_at'] == item['updated_at']:
                # If the owner now uses another stored image, verify delivery
                # before deleting a possible migration original.
                for profile in fresh_snapshot['profiles']:
                    if profile['id'] == parts[0] and profile['avatar_url'].startswith(PREFIX):
                        replacement = public_bytes(profile['avatar_url'][len(PREFIX):])
                        with Image.open(io.BytesIO(replacement)) as image:
                            image.verify()
                if digest(public_bytes(name)) != original_hash:
                    raise RuntimeError('El archivo cambió durante la limpieza; no borrar.')
                api('/storage/v1/object/avatars', 'DELETE', {'prefixes': [name]})
                if any(o['name'] == name for o in inventory()['objects']):
                    raise RuntimeError('Storage no confirmó el borrado.')
                record['deleted'] = True
            journal.write_text(json.dumps(report, indent=2))
    (output / (stamp + '-report.json')).write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
