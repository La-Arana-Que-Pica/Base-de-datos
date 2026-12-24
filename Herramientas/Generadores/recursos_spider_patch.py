"""Importa los recursos gráficos de Spider Patch a la web (minifaces, escudos, logos y kits).

Solo LEE los archivos del parche y del juego; escribe únicamente en ``img/`` de la web.
Cada imagen se reescribe solo si cambió de verdad (diferencia visual media > umbral), así
una reimportación no genera miles de cambios innecesarios en git.

Fuentes (configurables con argumentos o variables de entorno):
- Spider Patch extraído: ``LAQP_SPIDER_PATCH_DIR`` (carpeta con ``common/`` y ``Asset/``).
- Juego instalado (CPK de Konami, respaldo de escudos): ``LAQP_PES2018_DIR``.
- Salida de LAqP Kit Preview: ``LAQP_KIT_PREVIEW_OUT`` (carpeta ``<id>/<id>_<slot>.webp``).

Reglas de nombres verificadas en el proyecto «Escudos» (HALLAZGOS.md):
- Escudo de club: ``common/render/symbol/flag/emblem_<ID & 0x3FFF:04d>_<r|f><''|_l|_ll>.png``.
- Logo de competición: ``common/render/symbol/emblemLc/emb_<ID:04d><variante>_<l|ll>.png``.
- Miniface: ``common/render/symbol/player/player_<ID>.dds`` (128 px).

Uso: python recursos_spider_patch.py [--minifaces] [--escudos] [--ligas] [--kits] [--simular]
Sin opciones importa todo. ``--simular`` informa sin escribir.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import re
import shutil
import sys
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import numpy as np

from externo import salidas
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PES_WORKSPACE = Path(os.environ.get("LAQP_PES_WORKSPACE", r"D:\Agustín\Proyectos codex\Trabajar sobre el PES"))
SPIDER_PATCH_DIR = Path(os.environ.get("LAQP_SPIDER_PATCH_DIR", PES_WORKSPACE / "Spider_Patch_V5"))
GAME_DIR = Path(os.environ.get("LAQP_PES2018_DIR", r"D:\Program Files\KONAMI\Pro Evolution Soccer 2018"))
KIT_PREVIEW_OUT = Path(os.environ.get(
    "LAQP_KIT_PREVIEW_OUT", PES_WORKSPACE / "Proyectos" / "Kit_Preview" / "Salidas" / "2026-12-18_spider_patch_v5"))
CPK_READER_DIR = PES_WORKSPACE / "Proyectos" / "Conversor_Caras" / "Herramientas" / "Conversor V3" / "etapa1_PES2018" / "herramientas"

MINIFACE_SIZE, MINIFACE_QUALITY = 128, 82
EMBLEM_SIZE, EMBLEM_QUALITY = 256, 88
CHANGE_THRESHOLD = 2.0  # diferencia media por canal (0-255) para considerar que la imagen cambió

# ID de liga de la web -> logo del juego. Las categorías agrupadas usan los íconos genéricos del juego.
LEAGUE_LOGOS: dict[str, str] = {
    "204": "emblemLc/emb_0009", "29": "emblemLc/emb_0066", "208": "emblemLc/emb_0012",
    "68": "emblemLc/emb_0068_w", "215": "emblemLc/emb_0010", "32": "emblemLc/emb_0069",
    "1000": "emblemLc/emb_0013_b", "236": "emblemLc/emb_0011", "30": "emblemLc/emb_0067",
    "210": "emblemLc/emb_0039", "1001": "emblemLc/emb_0014", "146": "emblemLc/emb_0021",
    "144": "emblemLc/emb_0022", "147": "emblemLc/emb_0023", "31": "emblemLc/emb_0041",
    "9004": "emblemLc/emb_0040",
    "9003": "other/emblemOther-clublEurope", "9005": "other/emblemOther-clubLatinAmerica",
    "9010": "other/emblemOther-clubAsia", "9009": "other/emblemOther-nationalEurope",
    "9006": "other/emblemOther-nationalAfrica", "9007": "other/emblemOther-nationalNorthAmerica",
    "9001": "other/emblemOther-nationalLatinAmerica", "9008": "other/emblemOther-nationalAsia",
    "9002": "other/emblemOther-classic",
}


@dataclass
class Report:
    written: dict[str, int] = field(default_factory=dict)
    unchanged: dict[str, int] = field(default_factory=dict)
    missing: dict[str, list[str]] = field(default_factory=dict)
    sources: dict[str, dict[str, int]] = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)

    def count(self, kind: str, wrote: bool) -> None:
        bucket = self.written if wrote else self.unchanged
        bucket[kind] = bucket.get(kind, 0) + 1

    def source(self, kind: str, name: str) -> None:
        self.sources.setdefault(kind, {})
        self.sources[kind][name] = self.sources[kind].get(name, 0) + 1


def published_team_ids(root: Path = ROOT) -> list[str]:
    ids: list[str] = []
    with open(root / "database" / "All leagues exported.csv", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle, delimiter=";"):
            for team_id in (row.get("team_ids") or "").split(","):
                team_id = team_id.strip()
                if team_id and team_id not in ids:
                    ids.append(team_id)
    return ids


def _fit(image: Image.Image, size: int) -> Image.Image:
    """Escala manteniendo proporción y centra en un lienzo cuadrado transparente."""
    image = image.convert("RGBA")
    if image.size != (size, size):
        image = image.copy()
        image.thumbnail((size, size), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        canvas.alpha_composite(image, ((size - image.width) // 2, (size - image.height) // 2))
        image = canvas
    return image


def _premultiplied(image: Image.Image) -> np.ndarray:
    array = np.asarray(image.convert("RGBA"), dtype=np.float32)
    array[..., :3] *= array[..., 3:4] / 255.0
    return array


def _differs(new: Image.Image, target: Path) -> bool:
    if not target.is_file():
        return True
    try:
        old = Image.open(target).convert("RGBA")
    except Exception:
        return True
    if old.size != new.size:
        return True
    return float(np.abs(_premultiplied(new) - _premultiplied(old)).mean()) > CHANGE_THRESHOLD


def _save_webp(image: Image.Image, target: Path, quality: int, dry_run: bool) -> bool:
    """Guarda si cambió. Devuelve True si (se) escribió."""
    if not _differs(image, target):
        return False
    if not dry_run:
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", quality=quality, alpha_quality=90, method=6)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(buffer.getvalue())
    return True


# ───────────── minifaces ─────────────
def import_minifaces(report: Report, *, dry_run: bool = False, root: Path = ROOT) -> None:
    folder = SPIDER_PATCH_DIR / "common" / "render" / "symbol" / "player"
    if not folder.is_dir():
        report.notes.append(f"Sin minifaces: no existe {folder}.")
        return
    for source in sorted(folder.glob("player_*.dds")):
        match = re.fullmatch(r"player_(\d+)\.dds", source.name, flags=re.IGNORECASE)
        if not match:
            continue
        try:
            image = _fit(Image.open(source), MINIFACE_SIZE)
        except Exception as error:
            report.missing.setdefault("minifaces_ilegibles", []).append(f"{source.name}: {error}")
            continue
        target = root / "img" / "players" / f"player_{match.group(1)}.webp"
        report.count("minifaces", _save_webp(image, target, MINIFACE_QUALITY, dry_run))


# ───────────── escudos de club ─────────────
class KonamiEmblems:
    """Escudos de los CPK originales de Konami (Data/ y download/, en orden de carga). Solo lectura."""

    PATTERN = re.compile(r"render/symbol/flag/emblem_(\d{4})_([rf])(_l|_ll)?\.png$")

    def __init__(self) -> None:
        self.entries: dict[int, dict[str, tuple[object, dict]]] = {}
        try:
            sys.path.insert(0, str(CPK_READER_DIR))
            from cpk import Cpk  # type: ignore
        except Exception as error:  # lector no disponible: se sigue sin este respaldo
            self.error = f"Lector CPK no disponible ({error})."
            return
        self.error = ""
        archives = sorted((GAME_DIR / "Data").glob("dt*.cpk")) + sorted((GAME_DIR / "download").glob("dt*.cpk"))
        for archive_path in archives:
            try:
                archive = Cpk(archive_path)
            except Exception:
                continue
            for entry in archive.entradas:
                match = self.PATTERN.search(entry["ruta"])
                if match:
                    # el CPK que carga después (DLC) gana, igual que en el juego
                    self.entries.setdefault(int(match[1]), {})[match[2] + (match[3] or "")] = (archive, entry)

    def best(self, file_id: int) -> Image.Image | None:
        variants = self.entries.get(file_id, {})
        for key in ("r_ll", "f_ll", "r_l", "f_l", "r", "f"):
            if key in variants:
                archive, entry = variants[key]
                return Image.open(io.BytesIO(archive.leer(entry)))
        return None


def _patch_emblem(file_id: int, letter_hint: str | None) -> Path | None:
    folder = SPIDER_PATCH_DIR / "common" / "render" / "symbol" / "flag"
    letters = (letter_hint, "r", "f") if letter_hint else ("r", "f")
    for suffix in ("_ll", "_l", ""):
        for letter in letters:
            candidate = folder / f"emblem_{file_id:04d}_{letter}{suffix}.png"
            if candidate.is_file():
                return candidate
    return None


def import_team_emblems(report: Report, *, dry_run: bool = False, root: Path = ROOT,
                        team_ids: list[str] | None = None) -> None:
    with open(root / "database" / "All teams exported.csv", encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    countries = {row["Id"]: row.get("Country", "") for row in rows}
    team_types = {row["Id"]: row.get("Type", "") for row in rows}
    konami = KonamiEmblems()
    if konami.error:
        report.notes.append(konami.error)
    for team_id in team_ids or published_team_ids(root):
        file_id = int(team_id) & 0x3FFF
        konami_letter = None
        variants = konami.entries.get(file_id, {})
        if variants:
            konami_letter = "r" if any(key.startswith("r") for key in variants) else "f"
        image = None
        source = _patch_emblem(file_id, konami_letter)
        if source:
            image = Image.open(source)
            report.source("escudos", "spider_patch")
        else:
            image = konami.best(file_id)
            if image is not None:
                report.source("escudos", "konami")
        target = root / "img" / "teams" / f"{team_id}.webp"
        if image is None:
            if target.is_file():
                report.source("escudos", "web_existente")
                # Se normaliza el tamaño de la imagen existente para que todas pesen parecido.
                existing = Image.open(target)
                if existing.size != (EMBLEM_SIZE, EMBLEM_SIZE):
                    report.count("escudos", _save_webp(_fit(existing, EMBLEM_SIZE), target, EMBLEM_QUALITY, dry_run))
                else:
                    report.count("escudos", False)
            else:
                flag = root / "img" / "flags" / f"{countries.get(team_id, '')}.webp"
                if team_types.get(team_id) == "2" and flag.is_file():
                    # Selección sin escudo en el juego: en PES se identifica con su bandera.
                    report.source("escudos", "bandera_seleccion")
                    report.count("escudos", _save_webp(_fit(Image.open(flag), EMBLEM_SIZE), target, EMBLEM_QUALITY, dry_run))
                else:
                    report.missing.setdefault("escudos", []).append(team_id)
            continue
        report.count("escudos", _save_webp(_fit(image, EMBLEM_SIZE), target, EMBLEM_QUALITY, dry_run))


# ───────────── logos de competiciones ─────────────
def import_league_logos(report: Report, *, dry_run: bool = False, root: Path = ROOT) -> None:
    symbols = SPIDER_PATCH_DIR / "common" / "render" / "symbol"
    league_ids = []
    with open(root / "database" / "All leagues exported.csv", encoding="utf-8-sig") as handle:
        league_ids = [row["league_id"].strip() for row in csv.DictReader(handle, delimiter=";")]
    for league_id in league_ids:
        base = LEAGUE_LOGOS.get(league_id)
        source = next((symbols / f"{base}{suffix}.png" for suffix in ("_ll", "_l")
                       if base and (symbols / f"{base}{suffix}.png").is_file()), None)
        target = root / "img" / "leagues" / f"{league_id}.webp"
        if not source:
            if not target.is_file():
                report.missing.setdefault("logos_competiciones", []).append(league_id)
            continue
        report.count("logos_competiciones", _save_webp(_fit(Image.open(source), EMBLEM_SIZE), target, EMBLEM_QUALITY, dry_run))


# ───────────── vistas previas de kits ─────────────
def import_kits(report: Report, *, dry_run: bool = False, root: Path = ROOT,
                source_dir: Path | None = None, team_ids: list[str] | None = None) -> None:
    """Copia la salida de LAqP Kit Preview (el programa que genera las miniaturas)."""
    source_dir = source_dir or KIT_PREVIEW_OUT
    if not source_dir.is_dir():
        report.notes.append(f"Sin kits: falta la salida de Kit Preview en {source_dir}.")
        return
    wanted = set(team_ids or published_team_ids(root))
    for team_id in sorted(wanted, key=lambda value: int(value)):
        folder = source_dir / team_id
        if not folder.is_dir():
            if not (root / "img" / "kits_preview" / team_id).is_dir():
                report.missing.setdefault("kits", []).append(team_id)
            continue
        current = {source.name for source in folder.glob("*.webp")}
        for stale in sorted((root / "img" / "kits_preview" / team_id).glob("*.webp")):
            if stale.name not in current:  # slot que el parche ya no trae para este equipo
                if not dry_run:
                    stale.unlink()
                report.count("kits_retirados", True)
        for source in sorted(folder.glob("*.webp")):
            target = root / "img" / "kits_preview" / team_id / source.name
            if target.is_file() and target.read_bytes() == source.read_bytes():
                report.count("kits", False)
                continue
            if not dry_run:
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
            report.count("kits", True)


def run(kinds: set[str], *, dry_run: bool = False, root: Path = ROOT) -> Report:
    report = Report()
    if "minifaces" in kinds:
        import_minifaces(report, dry_run=dry_run, root=root)
    if "escudos" in kinds:
        import_team_emblems(report, dry_run=dry_run, root=root)
    if "ligas" in kinds:
        import_league_logos(report, dry_run=dry_run, root=root)
    if "kits" in kinds:
        import_kits(report, dry_run=dry_run, root=root)
    if not dry_run:
        out = salidas(root) / "recursos"
        out.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
        (out / f"recursos_{stamp}.json").write_text(
            json.dumps(report.__dict__, ensure_ascii=False, indent=1), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    for kind in ("minifaces", "escudos", "ligas", "kits"):
        parser.add_argument(f"--{kind}", action="store_true")
    parser.add_argument("--simular", action="store_true", help="Informa sin escribir archivos.")
    args = parser.parse_args(argv)
    kinds = {kind for kind in ("minifaces", "escudos", "ligas", "kits") if getattr(args, kind)} or {
        "minifaces", "escudos", "ligas", "kits"}
    report = run(kinds, dry_run=args.simular)
    print(json.dumps({"escritos": report.written, "sin_cambios": report.unchanged, "fuentes": report.sources,
                      "faltantes": {k: len(v) for k, v in report.missing.items()}, "notas": report.notes},
                     ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
