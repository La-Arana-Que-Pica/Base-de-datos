"""Prueba de arranque y controles Tk, sin modificar el registro público."""
import sys
import tkinter as tk
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Herramientas/Caras'))
import gestionar_caras as faces

original_init = tk.Tk.__init__
saved = []


def hidden(window, *args, **kwargs):
    original_init(window, *args, **kwargs)
    window.withdraw()


def check_controls(window):
    widgets = []

    def walk(widget):
        widgets.append(widget)
        for child in widget.winfo_children():
            walk(child)

    walk(window)
    table = next(w for w in widgets if w.winfo_class() == 'Treeview')
    buttons = {w.cget('text'): w for w in widgets if w.winfo_class() == 'TButton'}
    assert table.get_children(), 'El equipo inicial debe cargar jugadores'
    buttons['Marcar TODO el equipo'].invoke()
    assert all(table.item(pid, 'values')[0] in ('✓', 'Escaneada') for pid in table.get_children())
    buttons['Guardar CSV (Ctrl+S)'].invoke()
    assert saved and all(saved[-1].values())
    assert not set(saved[-1]).intersection(faces.load_scanned())
    buttons['Desmarcar TODO el equipo'].invoke()
    assert all(table.item(pid, 'values')[0] in ('—', 'Escaneada') for pid in table.get_children())
    pid = next(pid for pid in table.get_children() if table.item(pid, 'values')[0] != 'Escaneada')
    table.selection_set(pid)
    window.deiconify()
    window.update()
    table.focus_force()
    window.update()
    table.event_generate('<space>')
    window.update()
    assert table.item(pid, 'values')[0] == '✓'
    locked = next((pid for pid in table.get_children() if table.item(pid, 'values')[0] == 'Escaneada'), None)
    if locked:
        table.selection_set(locked)
        table.event_generate('<space>')
        window.update()
        assert table.item(locked, 'values')[0] == 'Escaneada'
    buttons['Siguiente →'].invoke()
    assert table.get_children()
    buttons['← Anterior'].invoke()
    assert table.item(pid, 'values')[0] == '✓', 'La marca se conserva al navegar'
    print('OK: ventana, plantel, marcar/desmarcar equipo, selección, navegación y guardado')
    window.destroy()


def fail(title, message):
    raise AssertionError(f'{title}: {message}')


with patch.object(tk.Tk, '__init__', hidden), patch.object(tk.Tk, 'mainloop', check_controls), \
     patch.object(faces, 'load_status', return_value={}), \
     patch.object(faces, 'save_status', side_effect=lambda status, **_: saved.append(dict(status))), \
     patch('tkinter.messagebox.showerror', side_effect=fail):
    faces.main()
