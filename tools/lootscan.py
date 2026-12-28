"""lootscan.py – alles finden, was in einer Minecraft-Welt Loot aufnehmen kann, als CSV.

Teil des Datapack-Generators (https://tomsevf.github.io/Minecraft-Mobgenerator/) für alle,
die das Minecraft Server Panel nicht nutzen. Gleiche Logik und gleiches CSV-Format wie im
Panel (minecraft-server-panel/app/lootscan.py) – bei Änderungen beide anpassen.

Braucht nur Python 3.9+, keine Pakete. Die Welt nur lesen, am besten eine Kopie oder bei
gestopptem Server bzw. nach `save-all flush`.

    python3 lootscan.py /pfad/zur/welt --groesse 1000 > loot-stellen.csv
    python3 lootscan.py /pfad/zur/welt --groesse 1000 --mitte 0 0 --nether --redstone > loot-stellen.csv

Format (Trennzeichen ';', UTF-8 mit BOM):

    dimension;x;y;z;block;gruppe;plaetze;inhalt_jetzt;name;uuid;facing
"""

from __future__ import annotations

import csv
import gzip
import io
import logging
import re
import struct
import time
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable


log = logging.getLogger(__name__)


# -- NBT lesen ----------------------------------------------------------------------

class NBTError(ValueError):
    pass


def read_nbt(data: bytes, skip_arrays: bool | str = False) -> dict[str, Any]:
    """skip_arrays: Byte-/Int-/Long-Arrays überspringen (None) – macht Chunks viel schneller.
    skip_arrays="raw": Long-Arrays als rohe Bytes behalten (für Blockzustände), die anderen überspringen."""
    reader = _Reader(data, skip_arrays)
    tag_type = reader.u8()
    if tag_type != 10:
        raise NBTError("Datei beginnt nicht mit einem Compound")
    reader.string()  # Name des Wurzel-Compounds, meist leer
    return reader.payload(10)


class _Reader:
    def __init__(self, data: bytes, skip_arrays: bool | str = False) -> None:
        self.data = data
        self.pos = 0
        self.skip_arrays = skip_arrays

    def skip(self, n: int) -> None:
        if n < 0 or self.pos + n > len(self.data):
            raise NBTError("Datei endet zu früh")
        self.pos += n

    def take(self, n: int) -> bytes:
        if self.pos + n > len(self.data):
            raise NBTError("Datei endet zu früh")
        chunk = self.data[self.pos:self.pos + n]
        self.pos += n
        return chunk

    def unpack(self, fmt: str) -> Any:
        size = struct.calcsize(fmt)
        return struct.unpack(fmt, self.take(size))[0]

    def u8(self) -> int:
        return self.unpack(">B")

    def string(self) -> str:
        length = self.unpack(">H")
        # Java speichert "modified UTF-8"; für Namen und IDs reicht normales UTF-8
        return self.take(length).decode("utf-8", errors="replace")

    def payload(self, tag_type: int) -> Any:
        if tag_type == 1:
            return self.unpack(">b")
        if tag_type == 2:
            return self.unpack(">h")
        if tag_type == 3:
            return self.unpack(">i")
        if tag_type == 4:
            return self.unpack(">q")
        if tag_type == 5:
            return self.unpack(">f")
        if tag_type == 6:
            return self.unpack(">d")
        if tag_type == 7:
            length = self.unpack(">i")
            if self.skip_arrays:
                self.skip(length)
                return None
            return list(struct.unpack(f">{length}b", self.take(length)))
        if tag_type == 8:
            return self.string()
        if tag_type == 9:
            item_type = self.u8()
            length = self.unpack(">i")
            items = [self.payload(item_type) for _ in range(max(length, 0))]
            # ab 1.21.5: gemischte Listen; Einträge, die kein Compound sind, stehen als {"": wert} darin
            return [v[""] if isinstance(v, dict) and len(v) == 1 and "" in v else v for v in items]
        if tag_type == 10:
            result: dict[str, Any] = {}
            while True:
                child_type = self.u8()
                if child_type == 0:
                    return result
                name = self.string()
                result[name] = self.payload(child_type)
        if tag_type == 11:
            length = self.unpack(">i")
            if self.skip_arrays:
                self.skip(4 * length)
                return None
            return list(struct.unpack(f">{length}i", self.take(4 * length)))
        if tag_type == 12:
            length = self.unpack(">i")
            if self.skip_arrays == "raw":
                return self.take(8 * length)
            if self.skip_arrays:
                self.skip(8 * length)
                return None
            return list(struct.unpack(f">{length}q", self.take(8 * length)))
        raise NBTError(f"Unbekannter Tag-Typ {tag_type}")


CSV_FIELDS = ("dimension", "x", "y", "z", "block", "gruppe", "plaetze", "inhalt_jetzt", "name", "uuid", "facing")

# Gruppe -> (Anzeigename, Plätze, standardmäßig im Export)
GROUPS: dict[str, tuple[str, int, bool]] = {
    "behaelter": ("Behälter", 27, True),
    "regal": ("Regal", 3, True),
    "buecherregal": ("Gemeißeltes Bücherregal", 6, True),
    "topf": ("Deko-Topf", 1, True),
    "ofen": ("Ofen", 3, True),
    "braustand": ("Braustand", 5, True),
    "lagerfeuer": ("Lagerfeuer", 4, True),
    "archaeologie": ("Seltsamer Sand/Kies", 0, True),
    "rahmen": ("Item-Rahmen", 1, True),
    "lesepult": ("Lesepult", 1, True),
    "plattenspieler": ("Plattenspieler", 1, True),
    "ruestungsstaender": ("Rüstungsständer", 6, True),
    "fahrzeug": ("Lore/Boot mit Truhe", 27, True),  # Trichterlore 5, siehe slots_of
    "redstone": ("Redstone", 0, False),  # Plätze je nach Block, siehe _REDSTONE_SLOTS
}
_REDSTONE_SLOTS = {"dispenser": 9, "dropper": 9, "hopper": 5, "crafter": 9}
_EXACT = {
    "chest": "behaelter", "trapped_chest": "behaelter", "barrel": "behaelter",
    "shelf": "regal", "chiseled_bookshelf": "buecherregal", "decorated_pot": "topf",
    "furnace": "ofen", "blast_furnace": "ofen", "smoker": "ofen", "brewing_stand": "braustand",
    "campfire": "lagerfeuer", "soul_campfire": "lagerfeuer",  # Blockobjekt beider Lagerfeuer heißt campfire
    "brushable_block": "archaeologie", "suspicious_sand": "archaeologie", "suspicious_gravel": "archaeologie",
    "dispenser": "redstone", "dropper": "redstone", "hopper": "redstone", "crafter": "redstone",
    "item_frame": "rahmen", "glow_item_frame": "rahmen",
    "lectern": "lesepult", "jukebox": "plattenspieler", "armor_stand": "ruestungsstaender",
    "chest_minecart": "fahrzeug", "hopper_minecart": "fahrzeug", "bamboo_chest_raft": "fahrzeug",
    "chest_boat": "fahrzeug",  # bis 1.21.1; danach ein Entity-Typ je Holzart
}
# Gruppen, die Entities sind (mit UUID) – alle anderen sind Blockobjekte
ENTITY_GROUPS = {"rahmen", "ruestungsstaender", "fahrzeug"}
DIMENSION_LABELS = {"minecraft:overworld": "Oberwelt", "minecraft:the_nether": "Nether", "minecraft:the_end": "End"}
_REGION_RE = re.compile(r"^r\.(-?\d+)\.(-?\d+)\.mca$")


def group_of(object_id: str) -> str | None:
    """Gruppe zu einer Block-Entity- oder Entity-ID, None für alles ohne Loot."""
    name = object_id.split(":", 1)[-1]
    if name in _EXACT:
        return _EXACT[name]
    if name.endswith("shulker_box") or name.endswith("copper_chest"):
        return "behaelter"
    if name.endswith("_shelf"):
        return "regal"
    if name.endswith("_chest_boat") or name.endswith("_chest_raft"):
        return "fahrzeug"
    return None


def slots_of(object_id: str, group: str) -> int:
    if group == "redstone":
        return _REDSTONE_SLOTS.get(object_id.split(":", 1)[-1], 0)
    if group == "fahrzeug" and object_id.split(":", 1)[-1] == "hopper_minecart":
        return 5
    return GROUPS[group][1]


@dataclass
class LootSpot:
    dimension: str
    x: int
    y: int
    z: int
    block: str
    group: str
    slots: int
    items: int = 0
    name: str = ""
    uuid: str = ""  # nur bei Entities (Item-Rahmen, Rüstungsständer, Loren und Boote mit Truhe)
    facing: str = ""  # Blickrichtung (Blockzustand „facing“ bzw. Ausrichtung der Entity), sonst leer

    @property
    def dimension_label(self) -> str:
        return DIMENSION_LABELS.get(self.dimension, self.dimension.split(":", 1)[-1])

    @property
    def block_label(self) -> str:
        return self.block.split(":", 1)[-1].replace("_", " ")

    def row(self) -> dict[str, Any]:
        return {"dimension": self.dimension, "x": self.x, "y": self.y, "z": self.z, "block": self.block,
                "gruppe": self.group, "plaetze": self.slots, "inhalt_jetzt": self.items,
                "name": self.name, "uuid": self.uuid, "facing": self.facing}


@dataclass
class Area:
    """Quadratischer Bereich (Weltgrenze). size None = keine Begrenzung."""
    size: float | None = None
    center_x: float = 0.0
    center_z: float = 0.0

    def contains(self, x: int, z: int) -> bool:
        if self.size is None:
            return True
        half = self.size / 2
        return (self.center_x - half <= x and x + 1 <= self.center_x + half
                and self.center_z - half <= z and z + 1 <= self.center_z + half)

    def touches_region(self, rx: int, rz: int) -> bool:
        if self.size is None:
            return True
        half = self.size / 2
        x0, z0 = rx * 512, rz * 512
        return (x0 < self.center_x + half and x0 + 512 > self.center_x - half
                and z0 < self.center_z + half and z0 + 512 > self.center_z - half)


@dataclass
class ScanResult:
    spots: list[LootSpot] = field(default_factory=list)
    scanned_at: float = 0.0
    chunks: int = 0
    skipped: int = 0  # nicht lesbare Chunks (z. B. LZ4-Kompression)
    dimensions: list[str] = field(default_factory=list)
    area: Area = field(default_factory=Area)


# -- Text ----------------------------------------------------------------------------

def text_of(component: Any) -> str:
    """Eigenen Namen (Textkomponente, auch als JSON-Text älterer Versionen) zu einfachem Text."""
    if isinstance(component, str):
        if component.startswith(("{", "[", '"')):
            try:
                import json
                return text_of(json.loads(component))
            except ValueError:
                return component
        return component
    if isinstance(component, list):
        return "".join(text_of(c) for c in component)
    if isinstance(component, dict):
        extra = component.get("extra", [])
        return str(component.get("text", "")) + (text_of(extra) if isinstance(extra, list) else "")
    return ""


def uuid_of(value: Any) -> str:
    if isinstance(value, list) and len(value) == 4 and all(isinstance(v, int) for v in value):
        raw = b"".join(struct.pack(">i", v) for v in value).hex()
        return f"{raw[:8]}-{raw[8:12]}-{raw[12:16]}-{raw[16:20]}-{raw[20:]}"
    return ""


# -- Dateien ---------------------------------------------------------------------------

def dimension_dirs(world: Path) -> list[tuple[str, Path]]:
    """Ordner jeder Dimension (darin region/ und entities/) – ab 26.1 alle unter dimensions/."""
    found: list[tuple[str, Path]] = []
    for dim, rel in (("minecraft:overworld", "."), ("minecraft:the_nether", "DIM-1"), ("minecraft:the_end", "DIM1")):
        if (world / "dimensions" / dim.replace(":", "/") / "region").is_dir():
            continue  # neues Format; ein alter Ordner daneben wäre nur ein Rest von früher
        if (world / rel / "region").is_dir():
            found.append((dim, (world / rel).resolve() if rel != "." else world))
    dims = world / "dimensions"
    if dims.is_dir():
        known = {d for d, _ in found}
        for region in sorted(dims.glob("*/**/region")):
            parts = region.parent.relative_to(dims).parts
            if len(parts) >= 2:
                dim = f"{parts[0]}:{'/'.join(parts[1:])}"
                if dim not in known:
                    found.append((dim, region.parent))
                    known.add(dim)
    return found


def _chunks(region_file: Path, skip_arrays: bool) -> tuple[list[dict[str, Any]], int]:
    match = _REGION_RE.match(region_file.name)
    if not match:
        return [], 0
    rx, rz = int(match.group(1)), int(match.group(2))
    data = region_file.read_bytes()
    chunks: list[dict[str, Any]] = []
    skipped = 0
    if len(data) < 8192:
        return chunks, 0
    for i in range(1024):
        offset = int.from_bytes(data[i * 4:i * 4 + 3], "big")
        if offset == 0 or data[i * 4 + 3] == 0:
            continue
        start = offset * 4096
        if start + 5 > len(data):
            skipped += 1
            continue
        length = struct.unpack_from(">i", data, start)[0]
        compression = data[start + 4]
        raw = data[start + 5:start + 4 + length]
        try:
            if compression & 0x80:  # sehr große Chunks liegen in einer eigenen Datei
                raw = (region_file.parent / f"c.{rx * 32 + i % 32}.{rz * 32 + i // 32}.mcc").read_bytes()
                compression &= 0x7F
            if compression == 1:
                raw = gzip.decompress(raw)
            elif compression == 2:
                raw = zlib.decompress(raw)
            elif compression != 3:
                skipped += 1  # 4 = LZ4
                continue
            chunks.append(read_nbt(raw, skip_arrays=skip_arrays))
        except (OSError, zlib.error, EOFError, NBTError, struct.error) as exc:
            log.info("Chunk %d in %s nicht lesbar: %s", i, region_file, exc)
            skipped += 1
    return chunks, skipped


def _region_files(directory: Path, area: Area) -> Iterable[Path]:
    for path in sorted(directory.glob("r.*.mca")):
        match = _REGION_RE.match(path.name)
        if match and area.touches_region(int(match.group(1)), int(match.group(2))):
            yield path


def _int(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _block_state(chunk: dict[str, Any], x: int, y: int, z: int) -> dict[str, Any] | None:
    """Blockzustand an einer Stelle aus den Abschnitten des Chunks (ab 1.18, Long-Arrays roh gelesen)."""
    sections = chunk.get("sections")
    if not isinstance(sections, list):
        return None
    for sec in sections:
        if not isinstance(sec, dict) or sec.get("Y") != y >> 4:
            continue
        states = sec.get("block_states")
        palette = states.get("palette") if isinstance(states, dict) else None
        if not isinstance(palette, list) or not palette:
            return None
        data = states.get("data")
        if len(palette) == 1 or not isinstance(data, (bytes, bytearray)):
            return palette[0]
        bits = max(4, (len(palette) - 1).bit_length())
        per_long = 64 // bits
        index = (y & 15) * 256 + (z & 15) * 16 + (x & 15)
        start = (index // per_long) * 8
        if start + 8 > len(data):
            return None
        word = struct.unpack_from(">Q", data, start)[0]
        value = (word >> ((index % per_long) * bits)) & ((1 << bits) - 1)
        return palette[value] if value < len(palette) else None
    return None


def _default_facing(block_id: str) -> str:
    """Blickrichtung im Standardzustand (ab 26.3 steht ein Block im Standardzustand nur als Name in der Palette)."""
    name = block_id.split(":", 1)[-1]
    if name.endswith("shulker_box"):
        return "up"
    if name == "hopper":
        return "down"
    if name == "crafter":
        return "north_up"  # Blockzustand „orientation“
    if name in ("brewing_stand", "suspicious_sand", "suspicious_gravel", "jukebox") or "facing" in name:
        return ""
    return "north"  # Truhen, Fässer, Öfen, Lesepulte, Lagerfeuer, Regale, Töpfe, Spender …


def _facing_of_block(chunk: dict[str, Any], x: int, y: int, z: int) -> str:
    state = _block_state(chunk, x, y, z)
    if isinstance(state, str):
        return _default_facing(state)
    # bis 26.2: {Name, Properties}, ab 26.3: {id, properties}; Blöcke im Standardzustand ab 26.3 als einfacher Text
    props = (state.get("Properties") or state.get("properties")) if isinstance(state, dict) else None
    # Werkzeugbank: „orientation“ (z. B. up_east) statt „facing“
    facing = (props.get("facing") or props.get("orientation")) if isinstance(props, dict) else None
    return facing if isinstance(facing, str) else ""


_FRAME_FACING = ("down", "up", "north", "south", "west", "east")


def _facing_of_entity(entity: dict[str, Any]) -> str:
    """Item-Rahmen: Facing (0–5); sonst die Drehung (Yaw): 0 = Süden, 90 = Westen, 180 = Norden, 270 = Osten."""
    facing = _int(entity.get("Facing"))
    if facing is None:
        facing = _int(entity.get("facing"))
    if facing is not None and 0 <= facing < 6:
        return _FRAME_FACING[facing]
    rot = entity.get("Rotation")
    if isinstance(rot, list) and rot and isinstance(rot[0], (int, float)):
        return ("south", "west", "north", "east")[int(((rot[0] % 360) + 45) // 90) % 4]
    return ""


def _block_spots(dim: str, chunk: dict[str, Any]) -> Iterable[LootSpot]:
    entities = chunk.get("block_entities")
    if entities is None:  # vor 1.18
        level = chunk.get("Level")
        entities = level.get("TileEntities") if isinstance(level, dict) else None
    for entity in entities if isinstance(entities, list) else []:
        if not isinstance(entity, dict):
            continue
        block = str(entity.get("id", ""))
        group = group_of(block)
        x, y, z = _int(entity.get("x")), _int(entity.get("y")), _int(entity.get("z"))
        if group is None or group in ENTITY_GROUPS or None in (x, y, z):
            continue
        items = entity.get("Items")
        # Topf und Archäologie: item, Lesepult: Book, Plattenspieler: RecordItem
        single = next((entity.get(k) for k in ("item", "Book", "RecordItem") if isinstance(entity.get(k), dict)), None)
        count = len(items) if isinstance(items, list) else (1 if isinstance(single, dict) else 0)
        yield LootSpot(dim, x, y, z, block, group, slots_of(block, group), count, text_of(entity.get("CustomName", "")),
                       facing=_facing_of_block(chunk, x, y, z))


def _frame_pos(entity: dict[str, Any]) -> tuple[int, int, int] | None:
    pos = entity.get("block_pos")  # ab 1.21.5
    if isinstance(pos, list) and len(pos) == 3 and all(isinstance(v, int) for v in pos):
        return pos[0], pos[1], pos[2]
    tile = tuple(_int(entity.get(k)) for k in ("TileX", "TileY", "TileZ"))
    if None not in tile:
        return tile  # type: ignore[return-value]
    pos = entity.get("Pos")
    if isinstance(pos, list) and len(pos) == 3 and all(isinstance(v, (int, float)) for v in pos):
        return int(pos[0] // 1), int(pos[1] // 1), int(pos[2] // 1)
    return None


def _equipment_count(entity: dict[str, Any]) -> int:
    """Belegte Ausrüstungsplätze: ab 1.21.5 „equipment“, davor ArmorItems/HandItems."""
    eq = entity.get("equipment")
    if isinstance(eq, dict):
        return sum(1 for v in eq.values() if isinstance(v, dict) and v.get("id"))
    lists = [entity.get("ArmorItems"), entity.get("HandItems")]
    return sum(1 for lst in lists if isinstance(lst, list) for v in lst if isinstance(v, dict) and v.get("id"))


def _frame_spots(dim: str, chunk: dict[str, Any]) -> Iterable[LootSpot]:
    """Entities: Item-Rahmen, Rüstungsständer, Loren und Boote mit Truhe (mit UUID)."""
    for entity in chunk.get("Entities", []) if isinstance(chunk.get("Entities"), list) else []:
        if not isinstance(entity, dict):
            continue
        kind = str(entity.get("id", ""))
        group = group_of(kind)
        pos = _frame_pos(entity) if group == "rahmen" else _entity_pos(entity)
        if group not in ENTITY_GROUPS or pos is None:
            continue
        if group == "rahmen":
            count = 1 if isinstance(entity.get("Item"), dict) else 0
        elif group == "ruestungsstaender":
            count = _equipment_count(entity)
        else:
            items = entity.get("Items")
            count = len(items) if isinstance(items, list) else 0
        yield LootSpot(dim, *pos, kind, group, slots_of(kind, group), count,
                       text_of(entity.get("CustomName", "")), uuid_of(entity.get("UUID")),
                       "" if group == "fahrzeug" else _facing_of_entity(entity))


def _entity_pos(entity: dict[str, Any]) -> tuple[int, int, int] | None:
    pos = entity.get("Pos")
    if isinstance(pos, list) and len(pos) == 3 and all(isinstance(v, (int, float)) for v in pos):
        return int(pos[0] // 1), int(pos[1] // 1), int(pos[2] // 1)
    return None


_GROUP_ORDER = list(GROUPS)


def scan(world: Path, area: Area | None = None, dimensions: Iterable[str] = ("minecraft:overworld",)) -> ScanResult:
    """Alle Loot-Stellen der gewählten Dimensionen. Der Bereich gilt nur für die Oberwelt."""
    wanted = set(dimensions)
    result = ScanResult(scanned_at=time.time(), area=area or Area())
    for dim, base in dimension_dirs(world):
        if dim not in wanted:
            continue
        result.dimensions.append(dim)
        dim_area = result.area if dim == "minecraft:overworld" else Area()
        # region: Long-Arrays roh (für „facing“ aus den Blockzuständen), entities: alles lesen
        for kind, skip_arrays, reader in (("region", "raw", _block_spots), ("entities", False, _frame_spots)):
            directory = base / kind
            if not directory.is_dir():
                continue
            for region_file in _region_files(directory, dim_area):
                try:
                    chunks, skipped = _chunks(region_file, skip_arrays)
                except OSError as exc:
                    log.warning("%s nicht lesbar: %s", region_file, exc)
                    continue
                result.skipped += skipped
                if kind == "region":
                    result.chunks += len(chunks)
                for chunk in chunks:
                    result.spots.extend(s for s in reader(dim, chunk) if dim_area.contains(s.x, s.z))
    result.spots.sort(key=lambda s: (s.dimension != "minecraft:overworld", s.dimension,
                                     _GROUP_ORDER.index(s.group), s.x, s.z, s.y))
    return result


def to_csv(spots: Iterable[LootSpot]) -> str:
    """CSV mit ';' und BOM, damit Excel und Numbers Umlaute richtig zeigen."""
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=CSV_FIELDS, delimiter=";", lineterminator="\n")
    writer.writeheader()
    for spot in spots:
        writer.writerow(spot.row())
    return "﻿" + out.getvalue()


def main(argv: list[str] | None = None) -> int:
    import argparse
    import sys
    parser = argparse.ArgumentParser(description="Loot-Stellen einer Minecraft-Welt als CSV ausgeben.")
    parser.add_argument("welt", type=Path, help="Weltordner (mit level.dat)")
    parser.add_argument("--groesse", type=float, help="Kantenlänge des Bereichs, z. B. 1000 für die Weltgrenze")
    parser.add_argument("--mitte", type=float, nargs=2, default=(0.0, 0.0), metavar=("X", "Z"))
    parser.add_argument("--nether", action="store_true")
    parser.add_argument("--end", action="store_true")
    parser.add_argument("--redstone", action="store_true", help="auch Spender, Werfer, Trichter, Werkzeugbank")
    args = parser.parse_args(argv)
    dims = ["minecraft:overworld"] + (["minecraft:the_nether"] if args.nether else []) + (["minecraft:the_end"] if args.end else [])
    result = scan(args.welt, Area(args.groesse, *args.mitte), dims)
    spots = [s for s in result.spots if args.redstone or s.group != "redstone"]
    sys.stdout.write(to_csv(spots))
    print(f"{len(spots)} Stellen in {result.chunks} Chunks.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
