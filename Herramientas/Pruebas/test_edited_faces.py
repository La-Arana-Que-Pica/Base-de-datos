"""Persistencia por ID, relación de planteles y salida estática del indicador."""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Herramientas/Caras"))
sys.path.insert(0, str(ROOT / "Herramientas/Generadores"))
from gestionar_caras import load_catalog, load_status, save_status, normalized, load_scanned
from generador_database import DatabaseGenerator, load_data, slugify


class Issues:
    def info(self, *_): pass
    def warning(self, *_): pass
    def error(self, *_, **__): pass


class EditedFaceTests(unittest.TestCase):
    def test_empty_roundtrip_and_retained_ids(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "caras.csv"
            save_status({}, path)
            self.assertEqual(load_status(path), {})
            save_status({"123": True, "456": False, "999999999": True}, path)
            state = load_status(path)
            self.assertEqual(state, {"123": True, "456": False, "999999999": True})
            backup = Path(folder) / "backup.csv"
            state["123"] = False
            save_status(state, path, backup)
            self.assertTrue(load_status(backup)["123"])
            self.assertFalse(load_status(path)["123"])
            self.assertTrue(load_status(path)["999999999"])

    def test_invalid_status_is_not_silently_lost(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "caras.csv"
            path.write_text("Id;Edited\n123;quizás\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                load_status(path)

    def test_scanned_faces_never_export_as_edited(self):
        scanned = load_scanned()
        self.assertTrue(scanned)
        pid = next(iter(scanned))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'caras.csv'
            save_status({pid: True, '999999999': True}, path)
            self.assertNotIn(pid, load_status(path))
            self.assertTrue(load_status(path)['999999999'])

    def test_real_rosters_use_exact_pes_ids(self):
        players, teams, rosters = load_catalog()
        self.assertGreater(len(rosters), 100)
        for tid, roster in rosters.items():
            self.assertIn(tid, teams)
            self.assertEqual(len(roster), len({pid for pid, _ in roster}))
            self.assertTrue(all(pid in players for pid, _ in roster))
        self.assertEqual(normalized("ÁNGEL"), "angel")

    def test_generation_preserves_indicator(self):
        data = load_data(ROOT / "database", Issues())
        tid = next(t for t in data.rosters if t in data.team_leagues and data.rosters[t])
        entry = data.rosters[tid][0]
        pid = entry.player["Id"]
        data.scanned_face_ids.discard(pid)
        data.copied_face_ids.pop(pid, None)
        data.generated_face_ids.discard(pid)
        data.rosters = {tid: [entry]}
        paths = {(tid, pid): f"/player/{tid}/{slugify(entry.player['Name'])}-{pid}/"}
        with tempfile.TemporaryDirectory() as folder:
            generator = DatabaseGenerator(ROOT, output_root=Path(folder))
            try:
                for edited in (True, False):
                    data.edited_face_ids = {pid} if edited else set()
                    generator._generate_players(data, {}, {tid: f"/team/{tid}/"}, paths, {})
                    source = (Path(folder) / paths[(tid, pid)].strip("/") / "index.html").read_text(encoding="utf-8")
                    self.assertIn(f'data-face-edited="{int(edited)}"', source)
                    self.assertIn("Cara editada manualmente por LAqP" if edited else "Apariencia sin modificaciones", source)
                    self.assertIn(f'data-face-origin="{"laqp" if edited else "none"}"', source)
                    self.assertNotIn("{{FACE_", source)
                data.scanned_face_ids.add(pid)
                data.edited_face_ids.add(pid)
                generator._generate_players(data, {}, {tid: f"/team/{tid}/"}, paths, {})
                source = (Path(folder) / paths[(tid, pid)].strip("/") / "index.html").read_text(encoding="utf-8")
                self.assertIn('Cara original escaneada en PES 2018', source)
                self.assertIn('data-face-edited="0"', source)
                self.assertNotIn('Cara editada manualmente por LAqP', source)
                # Generada y copiada: la copia (Id_Face) manda sobre la marca de LAqP.
                data.scanned_face_ids.discard(pid)
                data.edited_face_ids = set()
                data.generated_face_ids = {pid}
                generator._generate_players(data, {}, {tid: f"/team/{tid}/"}, paths, {})
                source = (Path(folder) / paths[(tid, pid)].strip("/") / "index.html").read_text(encoding="utf-8")
                self.assertIn('data-face-origin="generated"', source)
                self.assertIn('Cara generada automáticamente con el programa de LAqP', source)
                data.edited_face_ids = {pid}
                data.copied_face_ids = {pid: "1"}
                generator._generate_players(data, {}, {tid: f"/team/{tid}/"}, paths, {})
                source = (Path(folder) / paths[(tid, pid)].strip("/") / "index.html").read_text(encoding="utf-8")
                self.assertIn('data-face-origin="copied"', source)
                self.assertIn('Cara copiada de otro jugador', source)
            finally:
                generator.issues.close()


    def test_full_faces_requires_nonempty_complete_edited_roster(self):
        from types import SimpleNamespace
        from generador_clubes import full_faces, face_badge
        entries = [SimpleNamespace(player={"Id": pid}) for pid in ("123", "456")]
        data = SimpleNamespace(rosters={"team": entries}, edited_face_ids={"123", "456"}, scanned_face_ids=set())
        self.assertTrue(full_faces(data, "team"))
        self.assertFalse(full_faces(data, "missing"))
        data.edited_face_ids.remove("456")
        self.assertFalse(full_faces(data, "team"))
        data.edited_face_ids.add("456")
        data.scanned_face_ids.add("456")
        data.edited_face_ids.remove("456")
        self.assertTrue(full_faces(data, "team"))
        self.assertEqual(face_badge(False), "")
        self.assertIn('faces.full', face_badge(True, True))

    def test_origin_precedence_and_listing_icon(self):
        from types import SimpleNamespace
        from generador_clubes import face_origin, face_icon
        data = SimpleNamespace(scanned_face_ids={"1"}, copied_face_ids={"2": "9", "1": "9"},
                               edited_face_ids={"2", "3"}, generated_face_ids={"4", "3"})
        self.assertEqual([face_origin(data, pid) for pid in "123456"],
                         ["scanned", "copied", "laqp", "generated", "none", "none"])
        self.assertEqual(face_icon("none"), "")
        self.assertIn('class="laqp-face-icon is-generated"', face_icon("generated"))
        self.assertIn('aria-label="Cara copiada de otro jugador"', face_icon("copied"))

    def test_real_sources_do_not_overlap_wrongly(self):
        data = load_data(ROOT / "database", Issues())
        self.assertFalse(data.edited_face_ids & data.scanned_face_ids)
        self.assertFalse(data.generated_face_ids & data.scanned_face_ids)
        for pid, source in data.copied_face_ids.items():
            self.assertNotEqual(source, "0")
            self.assertNotEqual(pid, source)


if __name__ == "__main__":
    unittest.main()
