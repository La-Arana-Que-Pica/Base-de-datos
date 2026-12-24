"""Elimina por completo una cuenta de LAqP. Por defecto SÓLO SIMULA: muestra qué se borraría.

python Herramientas/Mantenimiento/eliminar_cuenta.py ID_DE_LA_CUENTA
Con autorización expresa para esa cuenta:
  python Herramientas/Mantenimiento/eliminar_cuenta.py ID_DE_LA_CUENTA --eliminar --confirmar ID_DE_LA_CUENTA

Archivos que quedaron de cuentas ya eliminadas (los servidores lo reintentan solos; esto lo hace en el momento):
  python Herramientas/Mantenimiento/eliminar_cuenta.py --pendientes            (sólo muestra)
  python Herramientas/Mantenimiento/eliminar_cuenta.py --pendientes --eliminar

Requiere supabase/comunidad/08-cuentas.sql y la variable de entorno SUPABASE_SERVICE_ROLE_KEY (nunca un archivo).
Orden: elimina la cuenta en Auth (la base borra todos sus datos en la misma transacción) → borra sus archivos con la API de
Storage. Si falla lo primero, no se borró nada. Si falla lo segundo, los archivos quedan anotados: usá --pendientes.
La cuenta oficial está protegida. Es irreversible: hacé antes un respaldo.
"""
import argparse
import json
import uuid

from avatars import api


def prepare(user):
    return api('/rest/v1/rpc/account_prepare_deletion', 'POST', {'p_user': user})


def clean(user=None):
    files = api('/rest/v1/rpc/account_pending_files', 'POST', {'p_user': user})
    if files:
        api('/storage/v1/object/avatars', 'DELETE', {'prefixes': files})
    left = api('/rest/v1/rpc/account_pending_files', 'POST', {'p_user': user})
    if left:
        raise RuntimeError(f'Quedaron {len(left)} archivos anotados. Volvé a ejecutar con --pendientes --eliminar.')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('cuenta', nargs='?', type=lambda value: str(uuid.UUID(value)))
    parser.add_argument('--pendientes', action='store_true')
    parser.add_argument('--eliminar', action='store_true')
    parser.add_argument('--confirmar', default='')
    args = parser.parse_args()
    if args.pendientes == bool(args.cuenta):
        parser.error('Indicá el ID de una cuenta o --pendientes.')
    if args.pendientes:
        files = api('/rest/v1/rpc/account_pending_files', 'POST', {'p_user': None})
        print(json.dumps({'simulacion': not args.eliminar, 'files': files}, indent=2, ensure_ascii=False))
        if args.eliminar:
            clean()
        return
    if args.eliminar and args.confirmar != args.cuenta:
        parser.error('Para eliminar hay que repetir el ID con --confirmar.')
    plan = prepare(args.cuenta)
    if any(not name.startswith(args.cuenta + '/') for name in plan['files']):
        raise RuntimeError('Hay un archivo que no pertenece a la cuenta. No se borró nada.')
    print(json.dumps({'simulacion': not args.eliminar, **plan}, indent=2, ensure_ascii=False))
    if not args.eliminar:
        return
    if plan['exists']:
        api('/auth/v1/admin/users/' + args.cuenta, 'DELETE')
        if prepare(args.cuenta)['exists']:
            raise RuntimeError('Supabase no confirmó la eliminación. La cuenta sigue entera: volvé a ejecutar.')
    clean(args.cuenta)
    print('Cuenta eliminada.')


if __name__ == '__main__':
    main()
