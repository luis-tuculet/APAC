import re
import json
import logging
from typing import Dict, Any, List, Optional
from core.llm_router import llm_router

logger = logging.getLogger("SyllabusParser")

SYSTEM_SYLLABUS_PARSER = """Eres un Diseñador Curricular y Analista Académico Universitario de Moodle.
Tu tarea es analizar el texto completo de un programa de cátedra (syllabus) y extraer su estructura curricular estandarizada.

Debes extraer:
1. "subject": Nombre exacto de la materia o asignatura.
2. "units": Lista ordenada de unidades temáticas. Cada unidad debe contener:
   - "unit": Número o denominación formal (ej. "Unidad 1", "Unidad 2").
   - "topic_title": Título descriptivo o eje problemático central de la unidad.
   - "thematic_content": Síntesis exhaustiva de los contenidos conceptuales, núcleos problemáticos y subtemas de esa unidad.
   - "bibliography": Bibliografía obligatoria y complementaria correspondiente a esa unidad (autores, títulos de libros, artículos, fallos o leyes), explicitando los autores principales.

Responde SIEMPRE en formato JSON estricto:
{
  "subject": "Nombre de la Materia",
  "units": [
    {
      "unit": "Unidad 1",
      "topic_title": "Eje Temático de la Unidad",
      "thematic_content": "Texto detallado con los temas y conceptos...",
      "bibliography": "Autores y textos de referencia..."
    }
  ]
}
"""


class SyllabusParser:
    """
    Parser inteligente de programas de cátedra completos.
    Extrae materias, unidades temáticas, contenidos desagregados y bibliografía.
    """

    @classmethod
    async def parse_syllabus(
        cls,
        syllabus_text: str,
        default_subject: Optional[str] = None,
        db: Optional[Any] = None,
        teacher_id: Optional[str] = "docente_demo"
    ) -> Dict[str, Any]:
        """Extrae la estructura curricular usando LLM con fallback heurístico robusto."""
        if not syllabus_text or len(syllabus_text.strip()) < 15:
            raise ValueError("El texto del programa analítico es demasiado breve para ser procesado.")

        user_prompt = f"""Analiza el siguiente programa de cátedra y extrae todas las unidades temáticas con sus contenidos y bibliografía correspondiente:

{syllabus_text}

Materia sugerida (si aplica): {default_subject or 'Inferir del texto'}
"""

        try:
            # 1. Intento con LLM (Gemini / Groq / Router)
            result = await llm_router.generate_response(
                system_prompt=SYSTEM_SYLLABUS_PARSER,
                user_prompt=user_prompt,
                preferred_provider="gemini",
                db=db,
                teacher_id=teacher_id,
                json_output=True,
                temperature=0.2
            )
            if result and isinstance(result, dict) and "units" in result and len(result["units"]) > 0:
                subj = result.get("subject") or default_subject or "Materia Curricular"
                return {
                    "subject": subj,
                    "units": result["units"],
                    "method": "ai_parser"
                }
        except Exception as e:
            logger.warning(f"Fallo en parser LLM de syllabus ({e}); aplicando extractor heurístico.")

        # 2. Fallback Heurístico / Regex
        return cls._parse_heuristic(syllabus_text, default_subject)

    @classmethod
    def _parse_heuristic(cls, text: str, default_subject: Optional[str]) -> Dict[str, Any]:
        """Extractor determinístico basado en patrones de títulos, unidades y bibliografía."""
        lines = [l.strip() for l in text.splitlines() if l.strip()]

        subject = default_subject or ""
        if not subject:
            for l in lines[:10]:
                m = re.search(r"(?:programa\s+(?:de\s+cátedra|analítico|de\s+la\s+materia|de)|asignatura|materia|cátedra)\s*[:\-]?\s*([^\n\r.]+)", l, re.IGNORECASE)
                if m:
                    subject = m.group(1).strip()
                    break

        subject = re.sub(r'^(?:programa\s+(?:de\s+)?cátedra|programa\s+analítico|cátedra|materia|asignatura)\s*[:\-]?\s*', '', subject, flags=re.IGNORECASE).strip()
        if not subject:
            subject = default_subject or "Materia Curricular"

        # Detectar bloques de unidades
        unit_splits = re.split(r"(?=(?:unidad|módulo|eje|bloque)\s+(?:[0-9IVX]+|[A-Z]))", text, flags=re.IGNORECASE)
        valid_units = []

        unit_idx = 1
        for block in unit_splits:
            block = block.strip()
            if not block or len(block) < 20:
                continue

            header_match = re.match(r"^((?:unidad|módulo|eje|bloque)\s+[0-9IVX]+)[\s:\-—]+([^\n\r]+)", block, re.IGNORECASE)
            if not header_match and not re.match(r"^(?:unidad|módulo|eje|bloque)", block, re.IGNORECASE):
                # Es preámbulo / cabecera del programa
                continue

            if header_match:
                unit_label = header_match.group(1).title()
                topic_title = header_match.group(2).strip()
                body = block[header_match.end():].strip()
            else:
                unit_label = f"Unidad {unit_idx}"
                first_line = block.splitlines()[0]
                topic_title = first_line[:80].strip(":- ")
                body = "\n".join(block.splitlines()[1:]).strip() if len(block.splitlines()) > 1 else block

            # Separar contenidos de bibliografía si hay sección de bibliografía
            biblio_parts = re.split(r"(?:bibliografía\s+(?:obligatoria|de\s+cátedra)|bibliografía|bibliografia|lecturas\s+obligatorias|textos\s+de\s+referencia|fuentes)\s*[:\-]", body, flags=re.IGNORECASE)
            if len(biblio_parts) > 1:
                thematic = biblio_parts[0].strip()
                biblio = "\n".join([p.strip() for p in biblio_parts[1:] if p.strip()])
            else:
                thematic = body
                biblio = "Bibliografía general de cátedra."

            thematic = re.sub(r'^(?:contenidos\s+temáticos|contenidos|temario)\s*[:\-]?\s*', '', thematic, flags=re.IGNORECASE).strip()
            biblio = re.sub(r'^(?:bibliografía\s+(?:obligatoria|de\s+cátedra)|bibliografía|fuentes)\s*[:\-]?\s*', '', biblio, flags=re.IGNORECASE).strip()

            valid_units.append({
                "unit": unit_label,
                "topic_title": topic_title or f"Eje Temático {unit_idx}",
                "thematic_content": thematic or topic_title,
                "bibliography": biblio
            })
            unit_idx += 1

        if not valid_units:
            # Fallback a unidad única si el texto no tenía separadores
            valid_units.append({
                "unit": "Unidad 1",
                "topic_title": "Contenidos Curriculares de Cátedra",
                "thematic_content": text[:1500].strip(),
                "bibliography": "Bibliografía especificada en el programa."
            })

        return {
            "subject": subject,
            "units": valid_units,
            "method": "heuristic_fallback"
        }

