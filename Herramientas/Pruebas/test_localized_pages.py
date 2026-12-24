"""Las páginas en los cinco idiomas están completas y al día con su fuente en español."""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class LocalizedPages(unittest.TestCase):
    def test_complete_and_current(self):
        run = subprocess.run([sys.executable, str(ROOT / "Herramientas/Generadores/paginas_localizadas.py"), "--check"],
                             capture_output=True, text=True, encoding="utf-8", env={**__import__("os").environ, "PYTHONIOENCODING": "utf-8"})
        self.assertEqual(run.returncode, 0, run.stdout[-3000:] + run.stderr[-2000:])

    def test_rows_have_five_languages(self):
        for path in (ROOT / "Herramientas/Recursos/Paginas").glob("*.json"):
            if path.name == "paginas.json":
                continue
            for row in json.loads(path.read_text("utf-8")):
                with self.subTest(archivo=path.name, texto=row[0][:60]):
                    self.assertIn(len(row), (1, 5, 6))
                    self.assertTrue(all(str(cell).strip() for cell in row))

    def test_game_labels_in_capitals(self):
        """Los rótulos en mayúsculas de los juegos se dibujan en un lienzo y el generador los toma por siglas: acá se controlan."""
        filas = {row[0] for name in ("shootout", "comun") for row in json.loads((ROOT / f"Herramientas/Recursos/Paginas/{name}.json").read_text("utf-8"))}
        siglas = {"ARCADE", "ABCDEFGH", "ABCDEFGHIJKL", "CONCACAF", "CONMEBOL", "UEFA"}
        for path in (ROOT / "js/shootout-cup").rglob("*.js"):
            if path.name == "lab.js":
                continue
            for text in re.findall(r"'([¡¿]?[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ]{3,}[!?]?)'", path.read_text("utf-8")):
                self.assertIn(text, filas | siglas, path.name)

    def test_guide_search_has_every_language(self):
        base = json.loads((ROOT / "database/guides-search.json").read_text("utf-8"))["documents"]
        for lang in ("en", "pt", "it", "ar"):
            docs = json.loads((ROOT / f"database/guides-search.{lang}.json").read_text("utf-8"))["documents"]
            self.assertEqual([d["id"] for d in docs], [d["id"] for d in base])
            for doc, spanish in zip(docs, base):
                self.assertNotEqual(doc["title"], spanish["title"])
                self.assertTrue((ROOT / doc["url"].strip("/") / "index.html").is_file(), doc["url"])


if __name__ == "__main__":
    unittest.main()
