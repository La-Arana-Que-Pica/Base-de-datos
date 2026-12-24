import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('avatars', ROOT / 'Herramientas/Mantenimiento/avatars.py')
avatars = importlib.util.module_from_spec(spec)
spec.loader.exec_module(avatars)
OWNER = '11111111-1111-4111-8111-111111111111'
NAME = OWNER + '/old.jpg'


class AvatarMaintenanceTests(unittest.TestCase):
    def setUp(self):
        self.data = io.BytesIO()
        Image.new('RGB', (1200, 800), 'red').save(self.data, 'JPEG')
        self.data = self.data.getvalue()
        self.snapshot = {'profiles': [{'id': OWNER, 'avatar_url': avatars.PREFIX + NAME}],
                         'objects': [{'name': NAME, 'referenced': True,
                                      'created_at': '2026-01-01T00:00:00+00:00',
                                      'updated_at': '2026-01-01T00:00:00+00:00'}]}

    def run_cli(self, output, *flags):
        with patch('sys.argv', ['avatars.py', '--output', str(output), *flags]), contextlib.redirect_stdout(io.StringIO()):
            avatars.main()
        return json.loads(next(output.glob('*-report.json')).read_text())

    def test_optimization_keeps_proportion_transparency_and_small_images(self):
        for size, expected in [((1200, 800), (400, 267)), ((300, 1500), (80, 400)), ((90, 60), (90, 60))]:
            source = io.BytesIO()
            Image.new('RGBA', size, (20, 180, 60, 128)).save(source, 'PNG')
            data, before, after, _ = avatars.optimize(source.getvalue())
            with Image.open(io.BytesIO(data)) as image:
                self.assertEqual((image.format, image.size, before, after), ('WEBP', expected, list(size), list(expected)))
                self.assertAlmostEqual(image.convert('RGBA').getpixel((5, 5))[3], 128, delta=8)

    def test_account_deletion_simulates_by_default_and_follows_a_safe_order(self):
        plan = {'exists': True, 'files': [NAME], 'comments': 2, 'kept_as_deleted': 1}
        calls = []

        def api(route, method='GET', data=None):
            calls.append((method, route.split('/')[1]))
            if route.endswith('account_pending_files'):
                self.assertFalse(data['p_user'] and plan['exists'])  # Los archivos, sólo cuando la cuenta ya no está.
                return list(plan['files'])
            if method == 'DELETE' and 'storage' in route:
                self.assertEqual(data, {'prefixes': [NAME]})
                plan['files'] = []
            elif method == 'DELETE':
                self.assertEqual((route, plan['files']), ('/auth/v1/admin/users/' + OWNER, [NAME]))
                plan['exists'] = False
            return dict(plan)
        with patch.dict('sys.modules', {'avatars': avatars}):
            module = importlib.util.spec_from_file_location('eliminar_cuenta', ROOT / 'Herramientas/Mantenimiento/eliminar_cuenta.py')
            tool = importlib.util.module_from_spec(module)
            module.loader.exec_module(tool)
        with patch.object(tool, 'api', side_effect=api), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            with patch('sys.argv', ['x', OWNER]):
                tool.main()
            self.assertEqual(calls, [('POST', 'rest')])
            with patch('sys.argv', ['x', OWNER, '--eliminar']), self.assertRaises(SystemExit):
                tool.main()
            with patch('sys.argv', ['x', OWNER, '--eliminar', '--confirmar', OWNER]):
                tool.main()
            for argv in (['x'], ['x', OWNER, '--pendientes']):
                with patch('sys.argv', argv), self.assertRaises(SystemExit):
                    tool.main()
            plan['files'] = [NAME]
            with patch('sys.argv', ['x', '--pendientes']):
                tool.main()
            self.assertEqual(plan['files'], [NAME])  # Sólo muestra.
            with patch('sys.argv', ['x', '--pendientes', '--eliminar']):
                tool.main()
            self.assertEqual(plan['files'], [])
            del calls[7:]
        self.assertEqual(calls[1:], [('POST', 'rest'), ('DELETE', 'auth'), ('POST', 'rest'), ('POST', 'rest'), ('DELETE', 'storage'), ('POST', 'rest')])

    def test_dry_run_preserves_backup_without_remote_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            inventory = output / 'input.json'
            inventory.write_text(json.dumps(self.snapshot))
            with patch.object(avatars, 'api') as api, patch.object(avatars, 'public_bytes', return_value=self.data):
                report = self.run_cli(output, '--inventory', str(inventory))
            api.assert_not_called()
            self.assertEqual(report['candidates'], [])
            self.assertEqual(Path(report['files'][0]['backup']).read_bytes(), self.data)
            self.assertLess(report['optimized_bytes'], report['original_bytes'])

    def test_migration_backs_up_then_uploads_verifies_and_updates_without_deleting(self):
        objects = {NAME: self.data}
        calls = []
        def api(route, method='GET', data=None, content_type=None, headers=None):
            calls.append(method)
            self.assertTrue(list(output.glob('backups/**/*old.jpg')))
            if route.startswith('/storage/v1/object/avatars/'):
                objects[route.split('/avatars/', 1)[1]] = data
                return {}
            if method == 'PATCH':
                self.snapshot['profiles'][0]['avatar_url'] = data['avatar_url']
                return [self.snapshot['profiles'][0]]
            return self.snapshot['profiles']
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            with patch.object(avatars, 'inventory', return_value=self.snapshot), patch.object(avatars, 'api', side_effect=api), patch.object(avatars, 'public_bytes', side_effect=lambda n: objects[n]):
                report = self.run_cli(output, '--migrate', '--approve-production-change')
            self.assertTrue(report['files'][0]['migration_verified'])
            self.assertEqual(calls, ['POST', 'PATCH', 'GET'])
            self.assertIn(NAME, objects)

    def test_cleanup_retains_recent_unknown_and_referenced_objects(self):
        for referenced, date in [(True, '2026-01-01'), (None, '2026-01-01'), (False, '2099-01-01')]:
            with self.subTest(referenced=referenced, date=date), tempfile.TemporaryDirectory() as tmp:
                row = self.snapshot['objects'][0]
                if referenced is None:
                    row.pop('referenced', None)
                else:
                    row['referenced'] = referenced
                row['updated_at'] = date + 'T00:00:00+00:00'
                with patch.object(avatars, 'inventory', return_value=self.snapshot), patch.object(avatars, 'api') as api, patch.object(avatars, 'public_bytes', return_value=self.data):
                    report = self.run_cli(Path(tmp), '--cleanup', '--approve-production-change')
                self.assertEqual(report['candidates'], [])
                api.assert_not_called()

    def test_cleanup_rechecks_new_reference_before_deleting(self):
        self.snapshot['objects'][0]['referenced'] = False
        fresh = json.loads(json.dumps(self.snapshot))
        fresh['objects'][0]['referenced'] = True
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(avatars, 'inventory', side_effect=[self.snapshot, fresh]), patch.object(avatars, 'api') as api, patch.object(avatars, 'public_bytes', return_value=self.data):
                self.run_cli(Path(tmp), '--cleanup', '--approve-production-change')
            api.assert_not_called()

    def test_cleanup_confirmed_orphan_uses_storage_api_after_backup(self):
        self.snapshot['objects'][0]['referenced'] = False
        removed = {**self.snapshot, 'objects': []}
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            def delete(route, method, data):
                self.assertTrue(list(output.glob('backups/**/*old.jpg')))
                self.assertEqual((route, method, data), ('/storage/v1/object/avatars', 'DELETE', {'prefixes': [NAME]}))
            with patch.object(avatars, 'inventory', side_effect=[self.snapshot, self.snapshot, removed]), patch.object(avatars, 'api', side_effect=delete), patch.object(avatars, 'public_bytes', return_value=self.data):
                report = self.run_cli(output, '--cleanup', '--approve-production-change')
            self.assertTrue(report['files'][0]['deleted'])

    def test_mutations_require_explicit_switch(self):
        with tempfile.TemporaryDirectory() as tmp, patch('sys.stderr', io.StringIO()):
            with self.assertRaises(SystemExit), patch.object(avatars, 'api') as api:
                self.run_cli(Path(tmp), '--migrate')
            api.assert_not_called()

    def test_unverified_migration_retains_original(self):
        self.snapshot['objects'][0]['referenced'] = False
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            (output / '2000-report.json').write_text(json.dumps({'files': [
                {'name': NAME, 'new_url': avatars.PREFIX + OWNER + '/new.webp', 'migration_verified': False}
            ]}))
            with patch.object(avatars, 'inventory', return_value=self.snapshot), patch.object(avatars, 'api') as api, patch.object(avatars, 'public_bytes', return_value=self.data):
                report = self.run_cli(output, '--cleanup', '--approve-production-change')
            api.assert_not_called()
            latest = sorted(output.glob('*-report.json'))[-1]
            self.assertEqual(json.loads(latest.read_text())['candidates'], [])


if __name__ == '__main__':
    unittest.main()
