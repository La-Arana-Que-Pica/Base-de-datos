"""Registro local de caras editadas por LAqP. Sólo usa la biblioteca de Python."""
from __future__ import annotations

import csv
import io
import os
from pathlib import Path
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Generadores'))
from externo import salidas  # noqa: E402
DATABASE = ROOT / "database"
STATUS_FILE = DATABASE / "caras_editadas.csv"


def read_rows(path: Path, required: tuple[str, ...]) -> list[dict[str, str]]:
    text = path.read_text(encoding="utf-8-sig")
    reader = csv.DictReader(io.StringIO(text), delimiter=";")
    if not set(required).issubset(reader.fieldnames or []):
        raise ValueError(f"{path.name}: faltan columnas {', '.join(required)}")
    return [{k: (v or "").strip() for k, v in row.items() if k is not None}
            for row in reader]


def load_scanned(database: Path = DATABASE) -> set[str]:
    return {row['Id'] for row in read_rows(database / 'scanned_players.csv', ('Id',)) if row['Id']}


def load_status(path: Path = STATUS_FILE) -> dict[str, bool]:
    if not path.exists():
        return {}
    statuses = {}
    for row in read_rows(path, ("Id", "Edited")):
        if not row["Id"]:
            continue
        value = row["Edited"].lower()
        if value not in {"1", "0", "true", "false"}:
            raise ValueError(f"Estado inválido para el jugador {row['Id']}: {row['Edited']}")
        if row["Id"] in statuses:
            raise ValueError(f"ID duplicado en {path.name}: {row['Id']}")
        statuses[row["Id"]] = value in {"1", "true"}
    return statuses


def load_catalog(database: Path = DATABASE):
    players = {row["Id"]: row for row in read_rows(database / "All players exported.csv", ("Id", "Name"))}
    teams = {row["Id"]: row for row in read_rows(database / "All teams exported.csv", ("Id", "Name"))
             if row["Name"] and row["Name"] != "-"}
    squads = read_rows(database / "All squads exported.csv", ("Id", "Player 1"))
    rosters = {}
    for squad in squads:
        seen = set()
        roster = []
        for slot in range(1, 33):
            pid = squad.get(f"Player {slot}", "")
            if pid in players and pid not in seen:
                seen.add(pid)
                roster.append((pid, squad.get(f"Shirt number {slot}", "")))
        if squad["Id"] in teams:
            rosters[squad["Id"]] = roster
    return players, teams, rosters


def save_status(statuses: dict[str, bool], path: Path = STATUS_FILE,
                backup: Path | None = None, scanned_ids: set[str] | None = None):
    """Conserva IDs antiguos y reemplaza el CSV de manera atómica."""
    blocked = load_scanned() if scanned_ids is None else scanned_ids
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and backup:
        backup.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, backup)
    handle, temp_name = tempfile.mkstemp(prefix=".caras-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(handle, "w", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream, delimiter=";", lineterminator="\n")
            writer.writerow(("Id", "Edited"))
            for pid in sorted(statuses, key=lambda value: (len(value), value)):
                if pid in blocked:
                    continue
                writer.writerow((pid, "1" if statuses[pid] else "0"))
        os.replace(temp_name, path)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)


def normalized(text):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", text.casefold())
                   if unicodedata.category(c) != "Mn")


def main():
    import tkinter as tk
    from tkinter import ttk, messagebox

    class App:
        def __init__(self, window):
            self.window = window
            self.dirty = False
            self.team_id = None
            self.players, self.teams, self.rosters = load_catalog()
            self.scanned = load_scanned()
            self.statuses = {pid: edited for pid, edited in load_status().items() if pid not in self.scanned}
            window.title("LAqP · Caras editadas")
            window.geometry("1080x700")
            window.minsize(800, 520)
            window.protocol("WM_DELETE_WINDOW", self.close)
            window.bind("<Control-s>", lambda _event: self.save())
            outer = ttk.Frame(window, padding=16)
            outer.pack(fill="both", expand=True)
            ttk.Label(outer, text="Caras editadas por LAqP", font=("Segoe UI", 18, "bold")).pack(anchor="w")
            ttk.Label(outer, text="Marcá las caras que editaste. Las escaneadas están bloqueadas y se excluyen del marcado masivo.").pack(anchor="w", pady=(4, 12))
            panes = ttk.Panedwindow(outer, orient="horizontal")
            panes.pack(fill="both", expand=True)
            left, right = ttk.Frame(panes, padding=(0, 0, 12, 0)), ttk.Frame(panes)
            panes.add(left, weight=1)
            panes.add(right, weight=3)
            ttk.Label(left, text="Equipo (nombre o ID)").pack(anchor="w")
            self.team_search = tk.StringVar()
            ttk.Entry(left, textvariable=self.team_search).pack(fill="x", pady=(4, 8))
            self.team_search.trace_add("write", lambda *_: self.refresh_teams())
            team_wrap = ttk.Frame(left)
            team_wrap.pack(fill="both", expand=True)
            self.team_list = tk.Listbox(team_wrap, exportselection=False, width=32)
            self.team_list.pack(side="left", fill="both", expand=True)
            team_scroll = ttk.Scrollbar(team_wrap, command=self.team_list.yview)
            team_scroll.pack(side="right", fill="y")
            self.team_list.configure(yscrollcommand=team_scroll.set)
            self.team_list.bind("<<ListboxSelect>>", self.choose_team)
            nav = ttk.Frame(left)
            nav.pack(fill="x", pady=(8, 0))
            ttk.Button(nav, text="← Anterior", command=lambda: self.move_team(-1)).pack(side="left")
            ttk.Button(nav, text="Siguiente →", command=lambda: self.move_team(1)).pack(side="right")
            self.heading = ttk.Label(right, font=("Segoe UI", 14, "bold"))
            self.heading.pack(anchor="w")
            self.player_search = tk.StringVar()
            ttk.Label(right, text="Buscar jugador por nombre o ID").pack(anchor="w", pady=(10, 0))
            ttk.Entry(right, textvariable=self.player_search).pack(fill="x", pady=(4, 8))
            self.player_search.trace_add("write", lambda *_: self.refresh_players())
            buttons = ttk.Frame(right)
            buttons.pack(fill="x", pady=(0, 8))
            ttk.Button(buttons, text="Marcar TODO el equipo", command=lambda: self.mark_team(True)).pack(side="left")
            ttk.Button(buttons, text="Desmarcar TODO el equipo", command=lambda: self.mark_team(False)).pack(side="left", padx=8)
            table = ttk.Frame(right)
            table.pack(fill="both", expand=True)
            self.table = ttk.Treeview(table, columns=("edited", "number", "name", "id"), show="headings", selectmode="extended")
            self.table.tag_configure('scanned', foreground='#777777')
            for key, text, width in (("edited", "Cara", 100), ("number", "Dorsal", 55), ("name", "Jugador", 280), ("id", "ID PES", 100)):
                self.table.heading(key, text=text)
                self.table.column(key, width=width, stretch=key == "name")
            scroll = ttk.Scrollbar(table, command=self.table.yview)
            self.table.configure(yscrollcommand=scroll.set)
            self.table.pack(side="left", fill="both", expand=True)
            scroll.pack(side="right", fill="y")
            self.table.bind("<Button-1>", self.click_mark)
            self.table.bind("<Double-1>", self.double_mark)
            self.table.bind("<space>", self.toggle_selected)
            ttk.Label(right, text="Clic en Cara para cambiar la marca · Espacio sobre la selección · Escaneada = bloqueada.").pack(anchor="w", pady=(8, 0))
            self.summary = ttk.Label(right)
            self.summary.pack(anchor="w", pady=8)
            footer = ttk.Frame(outer)
            footer.pack(fill="x", pady=(12, 0))
            self.notice = ttk.Label(footer)
            self.notice.pack(side="left")
            ttk.Button(footer, text="Guardar CSV (Ctrl+S)", command=self.save).pack(side="right")
            self.refresh_teams()
            self.notice.configure(text="CSV: database/caras_editadas.csv")

        def refresh_teams(self):
            query = normalized(self.team_search.get())
            self.visible_teams = sorted((tid for tid in self.rosters
                                         if query in normalized(self.teams[tid]["Name"] + " " + tid)),
                                        key=lambda tid: normalized(self.teams[tid]["Name"]))
            self.team_list.delete(0, "end")
            for tid in self.visible_teams:
                self.team_list.insert("end", f"{self.teams[tid]['Name']} · {tid}")
            if self.visible_teams:
                index = self.visible_teams.index(self.team_id) if self.team_id in self.visible_teams else 0
                self.team_list.selection_set(index)
                self.choose_team()
            else:
                self.team_id = None
                self.refresh_players()

        def choose_team(self, _event=None):
            selection = self.team_list.curselection()
            if selection:
                self.team_id = self.visible_teams[selection[0]]
                self.player_search.set("")
                self.refresh_players()

        def move_team(self, step):
            if not self.visible_teams:
                return
            current = self.team_list.curselection()
            index = max(0, min(len(self.visible_teams) - 1, (current[0] if current else 0) + step))
            self.team_list.selection_clear(0, "end")
            self.team_list.selection_set(index)
            self.team_list.see(index)
            self.choose_team()

        def refresh_players(self):
            selected = self.table.selection()
            self.table.delete(*self.table.get_children())
            roster = self.rosters.get(self.team_id, [])
            self.heading.configure(text=self.teams.get(self.team_id, {}).get("Name", "Sin equipos coincidentes"))
            query = normalized(self.player_search.get())
            for pid, number in roster:
                player = self.players[pid]
                if query not in normalized(player["Name"] + " " + pid):
                    continue
                state = 'Escaneada' if pid in self.scanned else "✓" if self.statuses.get(pid, False) else "—"
                self.table.insert("", "end", iid=pid, values=(state, number or "—", player["Name"], pid), tags=('scanned',) if pid in self.scanned else ())
            self.table.selection_set([pid for pid in selected if self.table.exists(pid)])
            marked = sum(self.statuses.get(pid, False) for pid, _ in roster)
            scanned_count = sum(pid in self.scanned for pid, _ in roster)
            self.summary.configure(text=f"{marked} de {len(roster) - scanned_count} editables marcadas · {scanned_count} escaneadas bloqueadas · {sum(self.statuses.values())} en total")

        def changed(self):
            self.dirty = True
            self.notice.configure(text="Cambios sin guardar")
            self.refresh_players()

        def click_mark(self, event):
            if self.table.identify_region(event.x, event.y) == "cell" and self.table.identify_column(event.x) == "#1":
                pid = self.table.identify_row(event.y)
                if pid and pid not in self.scanned:
                    self.statuses[pid] = not self.statuses.get(pid, False)
                    self.changed()
                    return "break"

        def double_mark(self, event):
            if self.table.identify_column(event.x) != "#1":
                pid = self.table.identify_row(event.y)
                if pid and pid not in self.scanned:
                    self.statuses[pid] = not self.statuses.get(pid, False)
                    self.changed()
            return "break"

        def toggle_selected(self, _event=None):
            selected = [pid for pid in self.table.selection() if pid not in self.scanned]
            if selected:
                value = not all(self.statuses.get(pid, False) for pid in selected)
                self.statuses.update({pid: value for pid in selected})
                self.changed()
            return "break"

        def mark_team(self, value):
            roster = self.rosters.get(self.team_id, [])
            if roster:
                self.statuses.update({pid: value for pid, _ in roster if pid not in self.scanned})
                self.changed()

        def save(self):
            try:
                save_status(self.statuses, backup=salidas(ROOT) / "caras_editadas/anterior.csv", scanned_ids=self.scanned)
            except (OSError, ValueError) as error:
                messagebox.showerror("No se pudo guardar", str(error))
                return False
            self.dirty = False
            self.notice.configure(text="Guardado en database/caras_editadas.csv")
            return True

        def close(self):
            if self.dirty:
                answer = messagebox.askyesnocancel("Cambios sin guardar", "¿Guardar las marcas antes de salir?")
                if answer is None or (answer and not self.save()):
                    return
            self.window.destroy()

    window = tk.Tk()
    try:
        App(window)
    except (OSError, ValueError) as error:
        messagebox.showerror("No se pudieron cargar los CSV", str(error))
        window.destroy()
        return
    window.mainloop()


if __name__ == "__main__":
    main()
