"""Nombres oficiales en árabe de PES 2018 para la Base de Datos.

El PES 2018 Editor no trae árabe, así que la fuente es la tabla de textos del propio juego:
``<lang>/string/all.str`` de los archivos originales (ara, eng, spa, mex). La clave (bloque, ID)
es la misma en todos los idiomas, de modo que cada término se ubica por su texto en inglés y se
confirma con el español del juego antes de tomar el árabe de esa misma clave.

Cuando el nombre del Editor difiere del texto del juego (por ejemplo «Body Control», que en el
juego es «Body Balance»), la clave se fija a mano en ``MANUAL_KEYS``; sigue siendo un texto oficial.
Solo lo que el juego no contiene (``NON_OFFICIAL``) usa una traducción propia, y queda listado en
``meta.arabicNonOfficial`` del diccionario generado.
"""
from __future__ import annotations

import os
import re
import struct
import zlib
from pathlib import Path

DEFAULT_GAME_STRINGS = Path(os.environ.get(
    "LAQP_PES2018_STRINGS_DIR",
    r"D:\Agustín\Proyectos codex\Trabajar sobre el PES\Datos del juego\Archivos PES 2018 ORIGINAL",
))

# Bloques del juego donde se busca cada grupo, en orden de preferencia.
PREFERRED_BLOCKS = {
    "stats": ("E5W",),
    "positions": ("Po1C",),
    "playingStyles": ("E6W",),
    "playerSkills": ("E15W",),
    "comStyles": ("E15W",),
    "appearanceFields": ("E4W", "G2W", "E10W"),
    "tacticValues": ("F8W", "Onml1W", "Org1C"),
    "messages": ("Onml1W", "F8W", "F5W", "F9W", "Org1C", "F7W"),
}

# Términos cuyo nombre en el Editor no coincide con el texto del juego: clave oficial fijada a mano.
MANUAL_KEYS: dict[str, dict[str, tuple[str, str]]] = {
    "stats": {
        "Dribbling": ("E4W", "179"), "Header": ("E5W", "38"), "Body Control": ("E5W", "4"),
    },
    "playingStyles": {"15": ("E6W", "101")},
    "playerSkills": {"S12": ("E15W", "83"), "S13": ("E15W", "84"), "S27": ("E15W", "48")},
    "appearanceFields": {
        "Outer Edyebrow Height": ("E4W", "429"), "Mouth Position": ("E4W", "444"),
        "Overall - Style": ("E4W", "461"), "Overall - Length": ("E4W", "460"),
        "Overall - Wave Level": ("E4W", "468"), "Overall - Hair Variation": ("E4W", "263"),
        "Font - Style": ("E4W", "461"), "Font - Parted": ("E4W", "472"), "Font - Hairline": ("E4W", "473"),
        "Font - Forehead Width": ("E4W", "474"), "Side/Back - Style": ("E4W", "461"),
        "Side/Back - Cropped": ("E4W", "479"), "Accessories": ("E4W", "165"),
        "Goalkeeper’s Gloves": ("E4W", "251"), "Wrist Tape Colou": ("E4W", "411"),
        "Wrist Tape Colour": ("E4W", "411"), "Drib. - Hunching": ("E4W", "401"),
        "Drib. - Arm Move.": ("E4W", "402"), "Run. - Hunching": ("E4W", "401"),
        "Run. - Arm Move.": ("E4W", "402"), "Drib. Hunching": ("E4W", "401"),
        "Drib. Arm Move.": ("E4W", "402"), "Run. Hunching": ("E4W", "401"), "Run. Arm Move.": ("E4W", "402"),
        "Free Kicks": ("E4W", "42"), "Penalty Kick": ("E4W", "137"), "Corner Kicks": ("E5W", "141"),
    },
    "tacticValues": {
        "sideCenter.0": ("F8W", "118"), "sideCenter.1": ("Lcm2W", "582"), "centerSide.0": ("Lcm2W", "582"),
        "centerSide.1": ("F8W", "118"), "positioning.0": ("F8W", "119"), "defenseStyle.1": ("F8W", "78"),
        "pressuring.0": ("F8W", "126"), "attackStyle.0": ("F8W", "116"),
    },
    "messages": {
        "tactics.attackStyle": ("F8W", "115"), "tactics.buildUp": ("Onml1W", "198"),
        "tactics.attackArea": ("F8W", "117"), "tactics.positioning": ("Onml1W", "200"),
        "tactics.supportRange": ("F8W", "121"), "tactics.numbersAttack": ("F8W", "122"),
        "tactics.defenseStyle": ("F8W", "123"), "tactics.containmentArea": ("F8W", "125"),
        "tactics.pressuring": ("Onml1W", "203"), "tactics.defensiveLine": ("F8W", "53"),
        "tactics.compactness": ("F8W", "54"), "tactics.numbersDefense": ("F8W", "127"),
        "assignments.longFreeKick": ("F5W", "10"), "assignments.shortFreeKick": ("F5W", "11"),
        "assignments.penalty": ("F5W", "14"), "assignments.captain": ("F9W", "33"),
        "team.general": ("F7W", "4"),
    },
}

# Sin texto equivalente en el juego: traducción propia (se informa como no oficial).
NON_OFFICIAL: dict[str, dict[str, str]] = {
    "playingStyles": {"0": "-", "18": "-"},
    "tacticValues": {"buildUp.0": "تمرير طويل", "buildUp.1": "تمرير قصير"},
    "messages": {
        "assignments.secondTaker": "المنفذ الثاني", "assignments.rightCorner": "ركنية يمنى",
        "assignments.leftCorner": "ركنية يسرى", "assignments.header1": "رأسية 1",
        "assignments.header2": "رأسية 2", "assignments.header3": "رأسية 3",
        "team.withBall": "التشكيل مع الكرة", "team.withoutBall": "التشكيل بدون كرة",
    },
}


# Grupos de i18n.js que el Editor no cubre. Clave estable -> texto inglés que se busca en el juego;
# el segundo valor es la traducción propia si el juego no lo trae.
EXTRA_GROUPS: dict[str, dict[str, tuple[str, str]]] = {
    "types": {"0": ("Clubs", "الأندية"), "1": ("Classic Teams", "فرق خاصة"), "2": ("National Teams", "الفرق الوطنية")},
    "positionGroups": {"GK": ("", "حراس المرمى"), "DEF": ("", "المدافعون"),
                       "MID": ("", "لاعبو الوسط"), "FWD": ("", "المهاجمون")},
    "appearanceSections": {
        "Cara": ("Face", "الوجه"), "Color de piel / Proporción de cabeza": ("Skin Colour/Head Proportions", "لون البشرة / نسب الرأس"),
        "Ojos": ("Eyes", "العينان"), "Frente / Cejas": ("Forehead/Brows", "الجبهة / الحاجبان"), "Nariz": ("Nose", "الأنف"),
        "Boca": ("Mouth", "الفم"), "Vello Facial": ("Facial Hair", "شعر الوجه"), "Mejillas / Maxilar / Mentón": ("Cheeks/Jaw/Chin", "الخدان / الفك / الذقن"),
        "Orejas": ("Ears", "الأذنان"), "Peinado": ("Hairstyle", "تسريحة الشعر"), "General": ("Overall", "عام"),
        "Delante": ("Front", "الأمام"), "Lateral / Atrás": ("Sides/Back", "الجانبان / الخلف"),
        "Color de pelo / Accesorios": ("Hair Colour/Accessories", "لون الشعر / الملحقات"), "Físico": ("Physique", "البنية الجسدية"),
        "Forma de vestir": ("Strip Style", "طريقة ارتداء الملابس"), "Movimiento": ("Movements", "الحركات"),
        "Drible": ("Dribbling", "جري بالكرة"), "Animación de carrera": ("Running", "حركة الجري"),
        "Animación de disparo": ("Shooting", "حركة التسديد"), "Celebración de goles": ("Goal Celebration", "الاحتفال بالأهداف"),
    },
    "advancedTactics": {
        "1": ("Hug the Touchline", ""), "2": ("False No. 9", ""), "3": ("False Full Backs", ""), "4": ("Attacking Full Backs", ""),
        "5": ("Wing Rotation", ""), "6": ("Tiki-Taka", ""), "7": ("Centring Targets", ""), "8": ("Defensive", ""),
        "9": ("False Winger", ""), "10": ("Swarm the Box", ""), "11": ("Deep Defensive Line", ""), "12": ("Gegenpress", ""),
        "13": ("Tight Marking", ""), "14": ("Counter Target", ""), "15": ("Defensive Wingers", "أجنحة دفاعية"),
    },
    "appearanceEnums": {
        "No": ("No", "لا"), "Sí": ("Yes", "نعم"), "Si": ("Yes", "نعم"), "Fina": ("Thin", "رفيع"), "Normal": ("Normal", "عادي"),
        "Gruesa": ("Thick", "سميك"), "Seco": ("Dry", "جاف"), "Mohicano": ("Mohawk", "موهوك"), "Afro": ("Afro", "أفرو"),
        "Rastas": ("Dreadlocks", "ضفائر راستا"), "Trenzado": ("Braided", "مضفور"), "Especial": ("Special", "خاص"),
        "Afeitado": ("Shaved", "محلوق"), "Muy corto": ("Very Short", "قصير جدًا"), "Corto": ("Short", "قصير"),
        "Mediano": ("Medium", "متوسط"), "Largo": ("Long", "طويل"), "Arriba": ("Up", "أعلى"), "Abajo": ("Down", "أسفل"),
        "Hacia atrás": ("Slicked Back", "للخلف"), "Izquierda 2": ("Left 2", "يسار 2"), "Izquierda 1": ("Left 1", "يسار 1"),
        "Centro": ("Centre", "الوسط"), "Derecha 1": ("Right 1", "يمين 1"), "Derecha 2": ("Right 2", "يمين 2"),
        "Tipo 1": ("Type 1", "النوع 1"), "Tipo 2": ("Type 2", "النوع 2"), "Tipo 3": ("Type 3", "النوع 3"),
        "Estrecha": ("Narrow", "ضيق"), "Amplia": ("Wide", "عريض"), "Menos volumen": ("Less Volume", "حجم أقل"),
        "Menos lateral": ("Less Side", "جوانب أقل"), "Recortado": ("Cropped", "مقصوص"),
        "Botines por defecto": ("Default Boots", "الحذاء الافتراضي"), "Derecha": ("Right", "يمين"), "Izquierda": ("Left", "يسار"),
        "Ambos": ("Both", "كلاهما"), "Color del Kit": ("Kit Colour", "لون الطقم"), "Color uniforme": ("Kit Colour", "لون الطقم"),
        "Blanco": ("White", "أبيض"), "Negro": ("Black", "أسود"), "Beige": ("Beige", "بيج"),
        "Para invierno": ("Winter Gloves", "قفازات شتوية"), "Guantes por defecto": ("Default Gloves", "القفازات الافتراضية"),
        "V: No / I: No": ("", "ص: لا / ش: لا"), "V: No / I: Largo": ("", "ص: لا / ش: طويل"),
        "V: Corto / I: Corto": ("", "ص: قصير / ش: قصير"), "V: Corto / I: Largo": ("", "ص: قصير / ش: طويل"),
        "Verano: No/Invierno: No": ("", "ص: لا / ش: لا"), "Verano: No/Invierno: Largo": ("", "ص: لا / ش: طويل"),
        "Verano: Corto/Invierno: Corto": ("", "ص: قصير / ش: قصير"), "Verano: Corto/Invierno: Largo": ("", "ص: قصير / ش: طويل"),
        "Dentro": ("Tucked In", "داخل الشورت"), "Fuera": ("Untucked", "خارج الشورت"),
        "Cuello tortuga": ("Turtleneck", "ياقة عالية"), "cuello tortuga": ("Turtleneck", "ياقة عالية"),
        "Playera int. manga larga": ("Long-sleeved Undershirt", "قميص داخلي بأكمام طويلة"), "-": ("", "-"),
    },
}


def build_extra_arabic(country_names_es: dict[str, str] | None = None, game_dir: Path | None = None) -> tuple[dict, list[str]]:
    """Mapas árabes de los grupos que no vienen del Editor. Los países no están en all.str (el bloque Nm9W
    es una lista en inglés igual en todos los idiomas): se traducen en js/spider-patch-db-i18n.js."""
    tables = _load(game_dir or DEFAULT_GAME_STRINGS)
    eng, ara = tables["eng"], tables["ara"]
    by_english: dict[str, list[tuple[str, str]]] = {}
    for key, text in eng.items():
        by_english.setdefault(text.strip().lower(), []).append(key)
    non_official: list[str] = []
    result: dict[str, dict[str, str]] = {}
    for group, items in EXTRA_GROUPS.items():
        result[group] = {}
        for item, (english_text, fallback) in items.items():
            keys = sorted(by_english.get(english_text.strip().lower(), []) if english_text else [],
                          key=lambda key: (key[0] not in ("E4W", "F8W", "Po1C", "All1C", "E10W"), key))
            value = next((ara[key].strip() for key in keys if ara.get(key, "").strip()), "")
            if not value:
                value = fallback or english_text
                non_official.append(f"{group}.{item}")
            result[group][item] = value
    return result, non_official


def read_all_str(path: Path) -> dict[tuple[str, str], str]:
    """Lee ``all.str``: WESYS de 16 B + zlib; u32 nº de bloques, u32, y por bloque (posición, tamaño,
    posición del nombre). Formato verificado en Video_Generator/Experimentos/2026-10-21 (12.926 cadenas)."""
    raw = path.read_bytes()
    if raw[3:8] == b"WESYS":
        raw = zlib.decompress(raw[16:])
    count = struct.unpack_from("<I", raw, 0)[0]
    table: dict[tuple[str, str], str] = {}
    for index in range(count):
        block_offset, size, name_offset = struct.unpack_from("<III", raw, 8 + 12 * index)
        name = raw[name_offset:raw.index(b"\0", name_offset)].decode("latin-1")
        block = raw[block_offset:block_offset + size]
        records = struct.unpack_from("<I", block, 0)[0]
        for record in range(records):
            item_id, length, _, start = struct.unpack_from("<IHHI", block, 8 + 12 * record)
            table[(name, str(item_id))] = block[start:start + length].split(b"\0")[0].decode("utf-8", "replace")
    return table


def _load(game_dir: Path) -> dict[str, dict[tuple[str, str], str]]:
    tables = {}
    for lang in ("eng", "ara", "spa", "mex"):
        path = game_dir / lang / "string" / "all.str"
        if not path.is_file():
            raise FileNotFoundError(f"Falta {path}")
        tables[lang] = read_all_str(path)
    return tables


def build_arabic(english: dict, spanish: dict, english_messages: dict, spanish_messages: dict,
                 game_dir: Path | None = None) -> tuple[dict, dict, list[str]]:
    """Devuelve (mapas árabes, mensajes árabes, claves no oficiales).

    ``english``/``spanish`` son los mapas por grupo del diccionario oficial (dict o lista de pares).
    """
    tables = _load(game_dir or DEFAULT_GAME_STRINGS)
    eng, ara = tables["eng"], tables["ara"]
    spanish_texts = (tables["spa"], tables["mex"])
    by_english: dict[str, list[tuple[str, str]]] = {}
    for key, text in eng.items():
        by_english.setdefault(text.strip().lower(), []).append(key)
    non_official: list[str] = []

    def resolve(group: str, item: str, english_text: str, spanish_text: str) -> str:
        manual = MANUAL_KEYS.get(group, {}).get(item)
        if manual and ara.get(manual):
            return ara[manual].strip()
        if item in NON_OFFICIAL.get(group, {}):
            non_official.append(f"{group}.{item}")
            return NON_OFFICIAL[group][item]
        keys = by_english.get(str(english_text).strip().lower(), [])
        preferred = PREFERRED_BLOCKS.get(group, ())

        def rank(key: tuple[str, str]) -> tuple[int, int, int]:
            confirmed = any(table.get(key, "").strip().lower() == str(spanish_text).strip().lower()
                            for table in spanish_texts)
            block = preferred.index(key[0]) if key[0] in preferred else len(preferred)
            return (0 if confirmed else 1, block, int(key[1]) if key[1].isdigit() else 0)

        for key in sorted(keys, key=rank):
            if ara.get(key, "").strip():
                return ara[key].strip()
        non_official.append(f"{group}.{item} (sin texto en el juego)")
        return english_text  # se deja visible el nombre en inglés antes que inventar

    maps: dict[str, object] = {}
    for group, values in english.items():
        spanish_values = spanish.get(group, {})
        if isinstance(values, list):
            spanish_pairs = dict(spanish_values) if isinstance(spanish_values, list) else {}
            maps[group] = [[code, resolve(group, code, label, spanish_pairs.get(code, ""))] for code, label in values]
        else:
            maps[group] = {item: resolve(group, item, label, (spanish_values or {}).get(item, ""))
                           for item, label in values.items()}
    messages = {key: resolve("messages", key, label, spanish_messages.get(key, ""))
                for key, label in english_messages.items()}
    return maps, messages, non_official
