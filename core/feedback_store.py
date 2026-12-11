import os
import io
import json
import sqlite3
import logging
import threading
from contextlib import closing
from datetime import datetime
from typing import List, Dict, Any, Optional

logger = logging.getLogger("FeedbackStore")

BASE_DIR = os.environ.get("TUTOR_BASE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORAGE_DIR = os.path.join(BASE_DIR, "storage")
FEEDBACK_DB_PATH = os.path.join(STORAGE_DIR, "feedback_report.db")


class FeedbackReportStore:
    """
    Almacén persistente independiente (storage/feedback_report.db) para que el evaluador/colega
    registre observaciones, bugs y sugerencias de mejora durante las pruebas de APIA,
    sin que se pierdan al reiniciar datos de prueba en tutor.db.
    """

    def __init__(self, db_path: str = FEEDBACK_DB_PATH):
        self.db_path = db_path
        self._lock = threading.RLock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._lock:
            with closing(self._connect()) as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS feedback_notes (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        tester_name TEXT NOT NULL,
                        category TEXT NOT NULL,
                        priority TEXT NOT NULL,
                        page_context TEXT NOT NULL,
                        active_tab TEXT,
                        active_role TEXT,
                        title TEXT NOT NULL,
                        description TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    """
                )
                conn.commit()

    def list_notes(self) -> List[Dict[str, Any]]:
        with self._lock:
            with closing(self._connect()) as conn:
                rows = conn.execute(
                    "SELECT * FROM feedback_notes ORDER BY id DESC"
                ).fetchall()
                return [dict(r) for r in rows]

    def add_note(
        self,
        tester_name: str,
        category: str,
        priority: str,
        page_context: str,
        active_tab: str,
        active_role: str,
        title: str,
        description: str,
    ) -> Dict[str, Any]:
        now = datetime.now().strftime("%Y-%m-%d %H:%M")
        with self._lock:
            with closing(self._connect()) as conn:
                cur = conn.execute(
                    """
                    INSERT INTO feedback_notes
                        (tester_name, category, priority, page_context, active_tab, active_role, title, description, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        (tester_name or "Evaluador UNM").strip(),
                        (category or "mejora").strip().lower(),
                        (priority or "media").strip().lower(),
                        (page_context or "Consola").strip(),
                        (active_tab or "").strip(),
                        (active_role or "").strip(),
                        title.strip(),
                        description.strip(),
                        now,
                    ),
                )
                note_id = cur.lastrowid
                conn.commit()
                row = conn.execute("SELECT * FROM feedback_notes WHERE id = ?", (note_id,)).fetchone()
                return dict(row)

    def delete_note(self, note_id: int) -> bool:
        with self._lock:
            with closing(self._connect()) as conn:
                cur = conn.execute("DELETE FROM feedback_notes WHERE id = ?", (int(note_id),))
                conn.commit()
                return cur.rowcount > 0

    def build_txt_report(self) -> str:
        notes = self.list_notes()
        notes_asc = list(reversed(notes))
        cat_labels = {
            "mejora": "Sugerencia de Mejora",
            "bug": "Error / Incidencia Técnica",
            "ux": "Diseño / Usabilidad (UX)",
            "pedagogia": "Enfoque Pedagógico / Contenidos",
            "acierto": "Punto Fuerte / Valoración Positiva",
        }
        lines = [
            "=" * 74,
            "REPORTE DE EVALUACIÓN Y SUGERENCIAS DE MEJORA · APIA (TUTOR IA UNM)",
            "=" * 74,
            f"Fecha de exportación: {datetime.now().strftime('%d/%m/%Y %H:%M')}",
            f"Total de observaciones registradas: {len(notes_asc)}",
            "",
        ]
        if not notes_asc:
            lines.append("No se registraron observaciones aún.")
            return "\n".join(lines)

        testers = sorted({n["tester_name"] for n in notes_asc if n.get("tester_name")})
        lines.append(f"Evaluador(es): {', '.join(testers)}")
        lines.append("-" * 74)
        lines.append("")

        for idx, n in enumerate(notes_asc, 1):
            cat = cat_labels.get(n["category"], n["category"].title())
            lines.append(f"[{idx}] {n['title']}")
            lines.append(f"    Categoría : {cat}  |  Prioridad: {n['priority'].upper()}")
            lines.append(f"    Contexto  : {n['page_context']} / {n.get('active_tab') or '-'} (Rol: {n.get('active_role') or '-'})")
            lines.append(f"    Fecha     : {n['created_at']}  |  Autor: {n['tester_name']}")
            lines.append("    Detalle   :")
            for dline in (n["description"] or "").splitlines():
                lines.append(f"      {dline}")
            lines.append("")

        return "\n".join(lines)

    def build_docx_report(self) -> Optional[bytes]:
        """Genera un archivo Word (.docx) estructurado con resumen y detalle de observaciones."""
        try:
            from docx import Document
            from docx.shared import Pt, RGBColor, Inches
            from docx.enum.table import WD_TABLE_ALIGNMENT
        except Exception as e:
            logger.warning("python-docx no disponible para reporte Word: %s", e)
            return None

        notes = list(reversed(self.list_notes()))
        cat_labels = {
            "mejora": "Sugerencia de Mejora",
            "bug": "Error / Incidencia Técnica",
            "ux": "Diseño / Usabilidad (UX)",
            "pedagogia": "Enfoque Pedagógico",
            "acierto": "Punto Fuerte",
        }

        doc = Document()
        for sec in doc.sections:
            sec.top_margin = Inches(0.8)
            sec.bottom_margin = Inches(0.8)
            sec.left_margin = Inches(0.85)
            sec.right_margin = Inches(0.85)

        h = doc.add_heading("Reporte de Evaluación y Sugerencias de Mejora", level=0)
        for r in h.runs:
            r.font.color.rgb = RGBColor(13, 95, 78)

        p_sub = doc.add_paragraph()
        p_sub.add_run("Plataforma APIA · Tutor IA (Universidad Nacional de Moreno)\n").bold = True
        testers = sorted({n["tester_name"] for n in notes if n.get("tester_name")}) or ["Sin especificar"]
        p_sub.add_run(
            f"Evaluador(es): {', '.join(testers)}   |   "
            f"Fecha de emisión: {datetime.now().strftime('%d/%m/%Y %H:%M')}   |   "
            f"Observaciones: {len(notes)}"
        )

        if not notes:
            doc.add_paragraph("No se han registrado observaciones hasta el momento.")
        else:
            # Resumen por categoría
            doc.add_heading("1. Resumen Ejecutivo", level=1)
            counts: Dict[str, int] = {}
            for n in notes:
                k = cat_labels.get(n["category"], n["category"])
                counts[k] = counts.get(k, 0) + 1
            tbl = doc.add_table(rows=len(counts) + 1, cols=2)
            tbl.alignment = WD_TABLE_ALIGNMENT.LEFT
            tbl.style = "Table Grid"
            tbl.cell(0, 0).text = "Categoría"
            tbl.cell(0, 1).text = "Cantidad"
            for i, (k, v) in enumerate(counts.items(), 1):
                tbl.cell(i, 0).text = k
                tbl.cell(i, 1).text = str(v)

            doc.add_heading("2. Detalle de Observaciones y Sugerencias", level=1)
            for idx, n in enumerate(notes, 1):
                cat = cat_labels.get(n["category"], n["category"])
                hp = doc.add_heading(f"{idx}. {n['title']}", level=2)
                for r in hp.runs:
                    r.font.size = Pt(11.5)
                    r.font.color.rgb = RGBColor(15, 23, 42)

                meta_p = doc.add_paragraph()
                meta_p.paragraph_format.space_after = Pt(4)
                rm = meta_p.add_run(
                    f"Categoría: {cat}  •  Prioridad: {n['priority'].upper()}  •  "
                    f"Vista: {n['page_context']} / {n.get('active_tab') or 'General'}  •  "
                    f"Rol: {n.get('active_role') or 'N/A'}  •  Fecha: {n['created_at']}"
                )
                rm.font.size = Pt(8.5)
                rm.font.color.rgb = RGBColor(100, 116, 139)

                body_p = doc.add_paragraph(n["description"] or "")
                body_p.paragraph_format.space_after = Pt(10)

        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue()


feedback_store = FeedbackReportStore()
