import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from database_statistics import calculate_statistics, synchronize_statistics, validate_statistics
from generador_database import load_data, SilentIssues, DatabaseGenerator


class StatisticsTests(unittest.TestCase):
    def test_partial_missing_only_refreshes_statistics_page(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            for name in ('spider-patch-db/index.html',):
                source = (ROOT / name).read_text(encoding='utf-8')
                source = source.replace('>6.547<', '>999<')
                (output / name).parent.mkdir(parents=True, exist_ok=True)
                (output / name).write_text(source, encoding='utf-8')
            generator = DatabaseGenerator(ROOT, output_root=output)
            try:
                with patch('generar_traducciones_pes.generate_pes2018_translations'), \
                     patch.object(generator, '_generate_content_index'):
                    generator.run(content_index_only=True, missing_only=True)
                validate_statistics(output, load_data(ROOT / 'database', SilentIssues()))
                self.assertTrue(generator.missing_only)
            finally:
                generator.issues.close()

    def test_public_scope_and_duplicates(self):
        entry = lambda pid: SimpleNamespace(player={'Id': pid})
        data = SimpleNamespace(
            team_by_id={'1': {'Name': 'Club'}, '2': {'Name': 'Selección'},
                        '3': {'Name': '-'}, '4': {'Name': 'Interno'}},
            team_leagues={'1': [], '2': [], '3': []},
            rosters={'1': [entry('10'), entry('10')], '2': [entry('10'), entry('11')],
                     '3': [entry('12')], '4': [entry('13')]},
            leagues=[{'league_id': '1', 'league_name': 'Liga'}] * 2)
        self.assertEqual(calculate_statistics(data),
                         dict(players=2, teams=2, leagues=1, memberships=3))

    def test_regeneration_and_stale_detection(self):
        data = load_data(ROOT / 'database', SilentIssues())
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            generator = DatabaseGenerator(ROOT, output_root=output)
            try:
                writer = generator._record_write
                synchronize_statistics(ROOT, output, data, writer)
                validate_statistics(output, data)
                original = (output / 'spider-patch-db/index.html').read_bytes()
                synchronize_statistics(ROOT, output, data, writer)
                self.assertEqual(original, (output / 'spider-patch-db/index.html').read_bytes())
                self.assertFalse((output / 'index.html').exists())
                tid = next(t for t in data.rosters if t in data.team_leagues and data.rosters[t])
                import copy
                extra = copy.deepcopy(data.rosters[tid][0])
                extra.player['Id'] = 'fixture-new-player'
                data.rosters[tid].append(extra)
                with self.assertRaises(ValueError):
                    validate_statistics(output, data)
                before = calculate_statistics(data)['players']
                synchronize_statistics(ROOT, output, data, writer)
                self.assertEqual(validate_statistics(output, data)['players'], before)
                # A later pass must keep the new totals.
                synchronize_statistics(ROOT, output, data, writer)
                validate_statistics(output, data)
            finally:
                generator.issues.close()

    def test_checked_in_totals(self):
        validate_statistics(ROOT, load_data(ROOT / 'database', SilentIssues()))


if __name__ == '__main__':
    unittest.main()
