import uuid
import secrets
import logging
import re
from typing import Dict, Any, Optional, List
from sqlalchemy.orm import Session
from core.llm_router import llm_router
from core.rag_engine import rag_engine
from adapters.web_search_adapter import web_search_adapter
from core.prompt_governance import prompt_governance
from core.pedagogical_prompts import (
    SYSTEM_PROBLEM_SIM_GENERATOR,
    SYSTEM_EVALUATION_TOOL_BUILDER,
    SYSTEM_RUBRIC_GENERATOR,
    SYSTEM_INTERDISCIPLINARY_TOOL_BUILDER,
    SYSTEM_INTERDISCIPLINARY_RUBRIC_BUILDER
)
from storage.models import EducationalActivity, ActivitySubject, Subject, CurriculumMaterial, CourseContext

logger = logging.getLogger("Module1_ProblemSimGenerator")


class ProblemSimulationGenerator:
    """
    Función 1: Generador de Herramientas de Evaluación de Adquisición de Conocimientos.
    Diseñado para producir de manera polimórfica:
    - Cuestionarios conceptuales interactivos (con cantidad y tipo seleccionables)
    - Simulaciones paramétricas (HTML5/Canvas) y Escenarios Interactivos ('What If', Medios, Crisis)
    - Problemas situados de la vida real con matriz de datos y rúbrica analítica
    """

    def _ensure_course_context(self, db: Session, course_id: int = 1) -> int:
        """
        Garantiza la existencia de un CourseContext válido para evitar violaciones de clave foránea.
        Si course_id no existe o course_contexts está vacío, obtiene el primero disponible o crea uno institucional base.
        """
        course = db.query(CourseContext).filter(CourseContext.id == course_id).first()
        if not course:
            course = db.query(CourseContext).first()
        if not course:
            course = CourseContext(
                id=course_id or 1,
                fullname="Contexto Académico General UNM",
                shortname="UNM-GEN",
                summary="Curso institucional unificado para articulación curricular y actividades evaluativas",
                category_name="Institucional"
            )
            db.add(course)
            db.flush()
        return course.id

    def _sanitize_pedagogical_payload(
        self,
        content_payload: Dict[str, Any],
        prompt_spec: Dict[str, Any],
        topic_prompt: str,
        format_type: str,
        subject_hint: str = ""
    ) -> None:
        """
        Guardián de Calidad Pedagógica:
        1. Limpia metadatos curriculares residuales (UNIDAD / MÓDULO, CONTENIDOS TEMÁTICOS, etc.).
        2. Sanea el 'problema_teorico' (Dilema Central del Caso) para que sea un conflicto fáctico real y no syllabus.
        3. Filtra ítems espurios en 'guiding_tasks' (encabezados de plantilla como 'Consigna: ...', 'Contexto...')
           y garantiza 3 a 4 consignas de orden superior adaptadas a la disciplina (Exactas, Económicas o Sociales).
        """
        # Identificar la rama disciplinar
        combined_text = f"{topic_prompt} {prompt_spec.get('narrative', '')} {subject_hint}".lower()
        if any(k in combined_text for k in ["vial", "frenado", "física", "velocidad", "aceleración", "químic", "lavandina", "laboratorio", "ingeniería", "estructura", "resistencia", "topografía", "cinemática"]):
            discipline_stream = "exactas"
        elif any(k in combined_text for k in ["cuota", "inflación", "financ", "banco", "préstamo", "inversión", "tasa", "contabilidad", "costo", "balance", "presupuesto", "van", "tir", "rentabilidad"]):
            discipline_stream = "economicas"
        else:
            discipline_stream = "sociales"

        # 1. Sanitizar 'guiding_tasks'
        raw_tasks = content_payload.get("guiding_tasks") or prompt_spec.get("guiding_tasks") or []
        cleaned_tasks = []

        spurious_patterns = [
            r"^\d+[\.\)]\s*consigna\s*:",
            r"^\d+[\.\)]\s*[\U00010000-\U0010ffff\u2600-\u27ff]",
            r"contexto\s+del\s+escenario",
            r"hecho\s+de\s+referencia",
            r"el\s+dilema\s+contrafactual",
            r"tu\s+desafío\s*\(\"what\s+if\"\)",
            r"en\s+el\s+marco\s+de\s+",
            r"unidad\s*/\s*módulo",
            r"título\s+curricular",
            r"contenidos\s+temáticos",
            r"bibliografía\s+obligatoria",
            r"imagínate\s+que\s+tú\s+eres\s+el",
            r"^consigna\s*:"
        ]

        for t in raw_tasks:
            t_str = str(t).strip()
            # Limpiar numeración anidada como "1. 1. ..."
            t_str = re.sub(r"^(\d+[\.\)]\s*)+", "", t_str).strip()
            if not t_str:
                continue
            is_spurious = any(re.search(pat, t_str, re.IGNORECASE) for pat in spurious_patterns)
            if not is_spurious and len(t_str) > 15:
                cleaned_tasks.append(t_str)

        # Si no quedaron suficientes preguntas genuinas, generar consignas de orden superior según disciplina
        if len(cleaned_tasks) < 3:
            if discipline_stream == "exactas":
                cleaned_tasks = [
                    "Relevamiento y Modelado Físico-Técnico: Identificá las variables críticas, condiciones de contorno y mediciones registradas en el caso.",
                    "Cálculo y Validación Operativa: Aplicá las ecuaciones analíticas o tolerancias de diseño para cuantificar el desvío o la magnitud del fenómeno.",
                    "Dictamen Técnico y Criterio de Seguridad: Determiná fundadamente si el caso cumple los márgenes de seguridad o qué medidas de remediación técnica deben adoptarse.",
                    "Evaluación de Sensibilidad: Analizá cómo varía la conclusión ante cambios en los parámetros empíricos o condiciones ambientales."
                ]
            elif discipline_stream == "economicas":
                cleaned_tasks = [
                    "Diagnóstico Financiero y Flujo de Fondos: Relevá los flujos proyectados, tasas de descuento y costos implícitos del escenario presentado.",
                    "Evaluación de Valor Actual y Costo de Oportunidad: Calculá el Valor Actual Neto (VAN), tasa efectiva o ratio de solvencia comparativo.",
                    "Dictamen de Decisión Económica: Emití una recomendación fundada para el decisor indicando cuál alternativa es financieramente óptima y por qué.",
                    "Análisis de Riesgo y Sensibilidad: Evaluá el impacto que tendrían cambios en la inflación o ingresos familiares sobre la viabilidad del dictamen."
                ]
            else: # sociales, derecho, comunicación, humanidades
                cleaned_tasks = [
                    "Diagnóstico Fáctico y Encuadre Disciplinar: Analizá los hechos documentados identificando los actores, derechos o bienes en pugna y fuentes de información.",
                    "Contraste Doctrinario y Deontológico: Confrontá las decisiones del caso con el marco normativo, ético o teórico de los autores de cátedra.",
                    "Dictamen Resolutivo Fundado: Determiná con fundamentación rigurosa cuál es el curso de acción ético y técnico que corresponde adoptar.",
                    "Evaluación de Impacto Institucional y Social: Analizá las consecuencias directas de tu resolución sobre la credibilidad, la justicia material o la cohesión comunitaria."
                ]

        # Normalizar numeración limpia "1. ...", "2. ..."
        final_tasks = []
        for idx, task in enumerate(cleaned_tasks[:4], start=1):
            clean_t = re.sub(r"^\d+[\.\)]\s*", "", task).strip()
            final_tasks.append(f"{idx}. {clean_t}")

        content_payload["guiding_tasks"] = final_tasks
        prompt_spec["guiding_tasks"] = final_tasks

        # 2. Sanitizar 'research_context' y 'problema_teorico' (Dilema Central del Caso)
        rc = content_payload.get("research_context")
        if isinstance(rc, dict):
            inst = rc.get("institucion", "")
            if "unidad" in inst.lower() and not "cátedra" in inst.lower():
                rc["institucion"] = f"Cátedra Universitaria · {subject_hint or 'Área Disciplinar'}"

            universo = rc.get("universo", "")
            if any(k in universo.lower() for k in ["unidad / módulo", "título curricular", "contenidos temáticos"]):
                rc["universo"] = "Ámbito de actuación profesional y operativo de la disciplina"

            muestra = rc.get("muestra", "")
            if any(k in muestra.lower() for k in ["unidad / módulo", "título curricular", "contenidos temáticos"]):
                rc["muestra"] = "Dossier de actuaciones y evidencias empíricas del caso"

            pt = rc.get("problema_teorico", "")
            syllabus_leak = any(k in pt.lower() for k in ["unidad / módulo", "título curricular", "contenidos temáticos", "bibliografía obligatoria", "introducción a los conceptos"])
            if syllabus_leak or len(pt.strip()) < 20:
                mision = prompt_spec.get("role_mission") or content_payload.get("what_if_challenge") or ""
                if mision and not any(k in mision.lower() for k in ["unidad / módulo", "contenidos temáticos"]):
                    rc["problema_teorico"] = mision
                else:
                    if discipline_stream == "exactas":
                        rc["problema_teorico"] = "El peritaje exige determinar si las variables físicas e instrumentales registradas cumplen las tolerancias normativas de seguridad o si existió falla operativa imputable."
                    elif discipline_stream == "economicas":
                        rc["problema_teorico"] = "El caso plantea determinar la decisión óptima de asignación de recursos o financiamiento bajo condiciones de restricción presupuestaria e incertidumbre inflacionaria."
                    else:
                        rc["problema_teorico"] = "El escenario plantea una encrucijada institucional y profesional entre principios normativos/éticos en pugna y la necesidad de una resolución efectiva e inmediata."

        # 3. Sanitizar 'narrative'
        narrative = prompt_spec.get("narrative", "")
        if any(k in narrative.lower() for k in ["unidad / módulo", "título curricular", "contenidos temáticos"]):
            clean_narr = re.sub(r"MATERIA\s*/\s*ASIGNATURA:[^\n]+", "", narrative, flags=re.IGNORECASE)
            clean_narr = re.sub(r"UNIDAD\s*/\s*MÓDULO:[^\n]+", "", clean_narr, flags=re.IGNORECASE)
            clean_narr = re.sub(r"TÍTULO\s*CURRICULAR:[^\n]+", "", clean_narr, flags=re.IGNORECASE)
            clean_narr = re.sub(r"CONTENIDOS\s*TEMÁTICOS\s*DE\s*LA\s*UNIDAD:[^\n]+", "", clean_narr, flags=re.IGNORECASE)
            clean_narr = re.sub(r"BIBLIOGRAFÍA\s*OBLIGATORIA\s*DE\s*CÁTEDRA:[^\n]+", "", clean_narr, flags=re.IGNORECASE)
            prompt_spec["narrative"] = clean_narr.strip()

        return content_payload

    async def generate_evaluation_tool(
        self,
        format_type: str,  # 'cuestionario', 'simulacion', 'problema'
        topic_prompt: str,
        course_id: int = 1,
        with_rubric: bool = True,
        question_count: int = 5,
        question_type: str = "opcion_multiple",
        teacher_id: Optional[str] = "docente_demo",
        material_id: Optional[int] = None,
        search_web: bool = True,
        simulation_focus: str = "auto",
        scenario_depth: str = "estandar",
        problem_dynamic: str = "dos_tiempos",
        evidence_type: str = "auto",
        case_nature: str = "documented",
        moment2_closure: str = "ai_contrast",
        allow_reattempts: bool = True,
        biblio_style: str = "conceptual",
        created_by_role: str = "teacher",
        created_by_user_id: Optional[int] = None,
        scope_type: str = "class_session",
        career_id: Optional[int] = None,
        department_id: Optional[int] = None,
        subject_id: Optional[int] = None,
        db: Optional[Session] = None
    ) -> Dict[str, Any]:
        """
        Punto de partida del docente: toma el contexto curricular (RAG),
        organizado por materia y unidad, busca referencias didácticas en internet si aplica,
        genera la herramienta de evaluación solicitada y opcionalmente su rúbrica.
        """
        # 1. Si se especificó un material_id, obtener metadatos para filtrar RAG
        filter_meta = None
        material_header = ""
        subject_name = "Materia General"
        mat = None
        if material_id and db:
            from storage.models import CurriculumMaterial
            mat = db.query(CurriculumMaterial).filter(CurriculumMaterial.id == material_id).first()
            if mat:
                filter_meta = {"subject": mat.subject}
                subject_name = mat.subject
                thematic_body = mat.thematic_content or mat.content or ""
                biblio_body = mat.bibliography or ""
                material_header = (
                    f"MATERIA / ASIGNATURA: {mat.subject}\n"
                    f"UNIDAD / MÓDULO: {mat.unit}\n"
                    f"TÍTULO CURRICULAR: {mat.topic_title}\n"
                    f"CONTENIDOS TEMÁTICOS DE LA UNIDAD:\n{thematic_body}\n\n"
                    f"BIBLIOGRAFÍA OBLIGATORIA DE CÁTEDRA:\n{biblio_body}\n\n"
                )

        # 2. Consultar contexto curricular en ChromaDB RAG
        rag_context = rag_engine.query_context(topic_prompt, n_results=3, filter_metadata=filter_meta)
        curriculum_context = "\n".join([f"- {d['text']}" for d in rag_context]) if rag_context else "Diseño curricular general estándar."

        # 3. Búsqueda web autónoma de referencias según el formato
        web_references = []
        web_section = ""
        search_subject = subject_name if subject_name != "Materia General" else topic_prompt[:30]

        if search_web:
            try:
                if format_type == "simulacion":
                    web_references = await web_search_adapter.search_simulation_ideas(
                        subject=search_subject,
                        topic=topic_prompt[:60],
                        focus=simulation_focus,
                        max_results=3
                    )
                    if web_references:
                        web_lines = [f"- [{w['title']}] ({w.get('source', 'Web')}): {w['snippet']}" for w in web_references]
                        web_section = "\nREFERENCIAS DIDÁCTICAS Y SIMULACIONES RECUPERADAS DE INTERNET:\n" + "\n".join(web_lines) + "\n"
                elif format_type == "problema":
                    web_references = await web_search_adapter.search_real_world_problems(
                        subject=search_subject,
                        topic=topic_prompt[:60],
                        case_nature=case_nature,
                        max_results=3
                    )
                    if web_references:
                        web_lines = [f"- [{w['title']}] ({w.get('source', 'Web')}): {w['snippet']}" for w in web_references]
                        web_section = "\nCASOS REALES Y ANTECEDENTES RECUPERADOS DE INTERNET:\n" + "\n".join(web_lines) + "\n"
            except Exception as e:
                logger.warning(f"Error al buscar referencias en internet: {e}")

        user_prompt = f"""{material_header}MATERIAL/TEMA CURRICULAR DOCENTE:
{topic_prompt}

CONTEXTO CURRICULAR RECUPERADO DE RAG:
{curriculum_context}
{web_section}
FORMATO SOLICITADO: {format_type.upper()}
ENFOQUE DE SIMULACIÓN (si aplica): {simulation_focus}
PROFUNDIDAD DE ESCENARIO (si aplica): {scenario_depth}
DINÁMICA DE RESOLUCIÓN (si aplica problema): {problem_dynamic}
TIPO DE EVIDENCIA (si aplica problema): {evidence_type}
NATURALEZA DEL CASO (si aplica problema): {case_nature}
CIERRE MOMENTO 2 (si aplica problema): {moment2_closure}
CANTIDAD DE PREGUNTAS (si aplica cuestionario): {question_count}
TIPO DE PREGUNTAS (si aplica cuestionario): {question_type}
ENFOQUE BIBLIOGRÁFICO: {biblio_style}

Genera la especificación completa de la herramienta de evaluación en formato JSON estricto."""

        # Resolver Política Pedagógica Institucional en Cascada (Rectorado -> Decanato -> Carrera -> Cátedra)
        effective_policy = None
        if db:
            resolved_subject_id = subject_id
            if not resolved_subject_id and mat:
                # Buscar subject por nombre si existe
                subj_record = db.query(Subject).filter(Subject.name == mat.subject).first()
                if subj_record:
                    resolved_subject_id = subj_record.id

            effective_policy = prompt_governance.resolve_effective_policy(
                db=db,
                prompt_target="evaluation_builder",
                subject_id=resolved_subject_id,
                career_id=career_id,
                department_id=department_id
            )

        system_prompt_to_use = prompt_governance.build_sandwich_system_prompt(
            base_system_prompt=SYSTEM_EVALUATION_TOOL_BUILDER,
            effective_policy=effective_policy
        )

        tool_spec = await llm_router.generate_response(
            system_prompt=system_prompt_to_use,
            user_prompt=user_prompt,
            preferred_provider="gemini",
            db=db,
            teacher_id=teacher_id,
            json_output=True
        )

        title = tool_spec.get("title", f"Evaluación de {topic_prompt[:40]}")
        narrative = tool_spec.get("narrative", tool_spec.get("instructions", "Consigna de evaluación."))
        competencies = tool_spec.get("competencies", ["adquisicion_conocimientos", "resolucion_problemas"])
        content_payload = tool_spec.get("content_payload", {})

        # Extracción y calibración de Rol, Misión y Preguntas Guía en Segunda Persona
        role_title = tool_spec.get("role_title") or content_payload.get("role_title")
        role_mission = tool_spec.get("role_mission") or content_payload.get("role_mission")
        guiding_tasks = tool_spec.get("guiding_tasks") or content_payload.get("guiding_tasks") or []

        # Fallbacks disciplinarios pedagógicos si no vinieron explícitos del LLM
        if not role_title:
            p_text = f"{title} {narrative} {topic_prompt}".lower()
            if any(k in p_text for k in ["penal", "delito", "derecho", "jurídic", "ley", "justicia"]):
                role_title = "Dictaminante Jurídico / Abogado Litigante"
            elif any(k in p_text for k in ["vial", "frenado", "siniestro", "choque", "velocidad", "física"]):
                role_title = "Perito Técnico Vial Reconstructivo"
            elif any(k in p_text for k in ["cuota", "inflación", "financ", "banco", "inversión", "tasa"]):
                role_title = "Asesor Financiero Familiar"
            elif any(k in p_text for k in ["químic", "lavandina", "gas", "cloro", "reacción", "tóxic"]):
                role_title = "Perito de Seguridad Química y Toxicológica"
            elif any(k in p_text for k in ["noticia", "periodis", "editorial", "whatsapp", "redacción", "comunic"]):
                role_title = "Editor Periodístico de Guardia"
            elif any(k in p_text for k in ["arquitect", "obra", "edific", "suelo", "urban"]):
                role_title = "Proyectista y Director de Obra"
            else:
                role_title = "Especialista y Consultor Profesional"

        if not role_mission:
            if content_payload.get("what_if_challenge"):
                role_mission = content_payload["what_if_challenge"]
            elif content_payload.get("final_deliverable_prompt"):
                role_mission = content_payload["final_deliverable_prompt"]
            else:
                role_mission = f"En base al escenario y los antecedentes presentados, analiza la situación desde tu rol de {role_title}, determina el curso de acción óptimo y fundamenta tu dictamen técnico ante la cátedra."

        if not guiding_tasks and content_payload.get("guiding_tasks"):
            guiding_tasks = content_payload["guiding_tasks"]

        temp_prompt_spec = {
            "role_title": role_title,
            "role_mission": role_mission,
            "narrative": narrative,
            "instructions": tool_spec.get("instructions", ""),
            "guiding_tasks": guiding_tasks,
            "bloom_level": tool_spec.get("bloom_level", "Analizar / Aplicar")
        }

        # Ejecutar Guardián de Sanitización Pedagógica (elimina fugas de syllabus y preguntas espurias)
        self._sanitize_pedagogical_payload(
            content_payload=content_payload,
            prompt_spec=temp_prompt_spec,
            topic_prompt=topic_prompt,
            format_type=format_type,
            subject_hint=subject_name
        )

        role_title = temp_prompt_spec["role_title"]
        role_mission = temp_prompt_spec["role_mission"]
        narrative = temp_prompt_spec["narrative"]
        guiding_tasks = temp_prompt_spec["guiding_tasks"]

        content_payload["role_title"] = role_title
        content_payload["role_mission"] = role_mission
        if guiding_tasks:
            content_payload["guiding_tasks"] = guiding_tasks

        # Si el formato es cuestionario y se especificó cantidad, ajustar o recortar
        if format_type == "cuestionario" and "questions" in content_payload:
            content_payload["question_format"] = question_type
            if len(content_payload["questions"]) > question_count:
                content_payload["questions"] = content_payload["questions"][:question_count]

        # 2. Generar Rúbrica Pedagógica si fue solicitada por el docente
        rubric_spec = {}
        if with_rubric:
            subj_line = f"MATERIA: {mat.subject}\nUNIDAD: {mat.unit}\n" if (material_id and mat) else ""
            rubric_prompt = f"""Genera una rúbrica analítica rigurosa (compatible con Moodle gradingform_rubric) para la siguiente herramienta:
{subj_line}Título: {title}
Formato: {format_type}
Rol profesional asignado: {role_title}
Misión / Consigna central: {role_mission}
Consigna: {narrative}
Preguntas guía: {guiding_tasks}
Competencias evaluadas: {competencies}
Contenido: {content_payload}"""

            rubric_spec = await llm_router.generate_response(
                system_prompt=SYSTEM_RUBRIC_GENERATOR,
                user_prompt=rubric_prompt,
                preferred_provider="gemini",
                db=db,
                teacher_id=teacher_id,
                json_output=True
            )

        # Token criptográficamente seguro para enviar al estudiante
        shareable_token = secrets.token_hex(6).upper()

        activity_data = {
            "title": title,
            "activity_type": f"eval_{format_type}",
            "evaluation_format": format_type,
            "shareable_token": shareable_token,
            "prompt_spec": {
                "role_title": role_title,
                "role_mission": role_mission,
                "narrative": narrative,
                "instructions": tool_spec.get("instructions", ""),
                "guiding_tasks": guiding_tasks,
                "bloom_level": tool_spec.get("bloom_level", "Analizar / Aplicar")
            },
            "simulation_payload": content_payload,
            "rubric_spec": rubric_spec,
            "competencies_tags": competencies,
            "allow_reattempts": allow_reattempts,
            "pedagogical_calibration": {
                "bloom_level": tool_spec.get("bloom_level", "Analizar / Aplicar"),
                "estimated_difficulty": 0.55,
                "format": format_type,
                "simulation_focus": simulation_focus,
                "scenario_depth": scenario_depth,
                "problem_dynamic": problem_dynamic,
                "evidence_type": evidence_type,
                "case_nature": case_nature,
                "moment2_closure": moment2_closure,
                "web_references": web_references
            }
        }

        # 3. Persistir en la base de datos
        if db:
            valid_course_id = self._ensure_course_context(db, course_id)
            activity = EducationalActivity(
                course_id=valid_course_id,
                title=activity_data["title"],
                activity_type=activity_data["activity_type"],
                evaluation_format=format_type,
                shareable_token=shareable_token,
                created_by_role=created_by_role,
                created_by_user_id=created_by_user_id,
                scope_type=scope_type,
                originating_policy_id=effective_policy.id if effective_policy else None,
                prompt_spec=activity_data["prompt_spec"],
                simulation_payload=activity_data["simulation_payload"],
                rubric_spec=rubric_spec,
                competencies_tags=activity_data["competencies_tags"],
                pedagogical_calibration=activity_data["pedagogical_calibration"],
                allow_reattempts=allow_reattempts,
                is_published=True,
                is_open=True,
                expires_at=None
            )
            db.add(activity)
            db.commit()
            db.refresh(activity)
            activity_data["id"] = activity.id

        return activity_data

    async def generate_interdisciplinary_tool(
        self,
        format_type: str,
        topic_prompt: str,
        subject_ids: List[int],
        interdisciplinary_mode: str = "pure",
        primary_subject_id: Optional[int] = None,
        teacher_id: Optional[str] = "docente_demo",
        course_id: int = 1,
        with_rubric: bool = True,
        created_by_role: str = "coordinator",
        created_by_user_id: Optional[int] = None,
        scope_type: str = "career",
        career_id: Optional[int] = None,
        department_id: Optional[int] = None,
        db: Optional[Session] = None
    ) -> Dict[str, Any]:
        """
        Generador Interdisciplinar V2:
        Conecta transversalmente 2 o más materias / áreas epistémicas mediante retrieval particionado
        equitativo en ChromaDB, asegurando que ninguna disciplina monopolice el contexto.
        """
        if not subject_ids and not primary_subject_id:
            raise ValueError("Debe seleccionar al menos una materia para la actividad interdisciplinar.")

        all_subject_ids = list(subject_ids)
        if primary_subject_id and primary_subject_id not in all_subject_ids:
            all_subject_ids.insert(0, primary_subject_id)

        subjects_objs = []
        if db:
            subjects_objs = db.query(Subject).filter(Subject.id.in_(all_subject_ids)).all()

        # 1. Retrieval Particionado Equitativo por Materia
        curriculum_blocks = []
        quota_per_subject = max(1, 4 // len(all_subject_ids)) if all_subject_ids else 2

        for subj in subjects_objs:
            subj_name = subj.name
            rag_chunks = rag_engine.query_context(
                query_text=topic_prompt,
                n_results=quota_per_subject,
                filter_metadata={"subject": subj_name}
            )
            chunks_text = "\n".join([f"  • {c['text']}" for c in rag_chunks]) if rag_chunks else "  (Programa analítico general y criterios de cátedra)"

            # Buscar materiales adicionales en SQLite
            mat_info = ""
            if db:
                mats = db.query(CurriculumMaterial).filter(CurriculumMaterial.subject == subj_name).all()
                if mats:
                    m_lines = [f"  - Unidad: {m.unit} | Tema: {m.topic_title}\n    Contenido: {m.thematic_content or m.content or ''}\n    Bibliografía: {m.bibliography or ''}" for m in mats[:2]]
                    mat_info = "\n" + "\n".join(m_lines)

            role_tag = "[CÁTEDRA ANCLA / PRINCIPAL]" if (interdisciplinary_mode == "anchor" and subj.id == primary_subject_id) else "[DISCIPLINA PARTICIPANTE]"
            block = (
                f"{role_tag} {subj_name} (Código: {subj.code}, Nivel: {subj.default_year_level}° Año):\n"
                f"Contenidos y Núcleos Conceptuales:\n{chunks_text}{mat_info}\n"
            )
            curriculum_blocks.append(block)

        consolidated_context = "\n---\n".join(curriculum_blocks)

        mode_instruction = ""
        if interdisciplinary_mode == "anchor":
            primary_name = next((s.name for s in subjects_objs if s.id == primary_subject_id), "Principal")
            mode_instruction = f"\nMODO: CÁTEDRA ANCLA ('{primary_name}'). El caso se centra en el objetivo de esta materia, pero sus decisiones finales DEBEN estar fuertemente restringidas y justificadas por los conocimientos de las materias satélites convocadas."
        else:
            mode_instruction = "\nMODO: INTERDISCIPLINAR PARITARIO. Las materias convocadas tienen igual jerarquía en el problema; ninguna disciplina es subordinada a la otra."

        user_prompt = f"""DESAFÍO INTERDISCIPLINAR SOLICITADO:
Tema / Consigna base: {topic_prompt}
Formato de entrega: {format_type}
Materias involucradas: {', '.join([s.name for s in subjects_objs])}
{mode_instruction}

CONTEXTO CURRICULAR RECUPERADO DE LAS CÁTEDRAS (RAG BALANCEADO):
{consolidated_context}

Genera la herramienta interdisciplinar completa con sus consignas secuenciales y entregable relacional."""

        # 2. Generación con LLM y Resolución de Política Institucional
        effective_policy = None
        if db:
            effective_policy = prompt_governance.resolve_effective_policy(
                db=db,
                prompt_target="evaluation_builder",
                subject_id=primary_subject_id or (all_subject_ids[0] if all_subject_ids else None),
                career_id=career_id,
                department_id=department_id
            )

        interdisc_system_prompt = prompt_governance.build_sandwich_system_prompt(
            base_system_prompt=SYSTEM_INTERDISCIPLINARY_TOOL_BUILDER,
            effective_policy=effective_policy
        )

        tool_spec = await llm_router.generate_response(
            system_prompt=interdisc_system_prompt,
            user_prompt=user_prompt,
            preferred_provider="gemini",
            db=db,
            teacher_id=teacher_id,
            json_output=True,
            temperature=0.3
        )

        title = tool_spec.get("title", f"Desafío Interdisciplinar: {topic_prompt[:40]}")
        narrative = tool_spec.get("narrative", topic_prompt)
        competencies = tool_spec.get("competencies", [s.name for s in subjects_objs])
        content_payload = tool_spec.get("simulation_payload", {})

        # 3. Generación de Rúbrica Analítica Multidimensional
        rubric_spec = None
        if with_rubric:
            rubric_prompt = f"""Construye la Rúbrica Analítica Multidimensional para el siguiente desafío interdisciplinar:
Título: {title}
Materias evaluadas: {', '.join([s.name for s in subjects_objs])}
Consigna: {narrative}
Consignas Guía: {tool_spec.get('guiding_tasks', [])}
Entregable y justificación final: {tool_spec.get('deliverable_prompt', '')}"""

            rubric_spec = await llm_router.generate_response(
                system_prompt=SYSTEM_INTERDISCIPLINARY_RUBRIC_BUILDER,
                user_prompt=rubric_prompt,
                preferred_provider="gemini",
                db=db,
                teacher_id=teacher_id,
                json_output=True,
                temperature=0.2
            )

        shareable_token = secrets.token_hex(6).upper()

        role_title = tool_spec.get("role_title") or content_payload.get("role_title") or "Coordinador de Proyecto Interdisciplinario"
        role_mission = tool_spec.get("role_mission") or content_payload.get("role_mission") or tool_spec.get("deliverable_prompt") or f"Analiza la situación desde tu rol de {role_title}, articula las disciplinas convocadas y fundamenta tu dictamen final."
        guiding_tasks = tool_spec.get("guiding_tasks") or content_payload.get("guiding_tasks") or []

        temp_prompt_spec = {
            "role_title": role_title,
            "role_mission": role_mission,
            "narrative": narrative,
            "instructions": tool_spec.get("instructions", ""),
            "guiding_tasks": guiding_tasks,
            "bloom_level": tool_spec.get("bloom_level", "Analizar / Aplicar")
        }

        # Ejecutar Guardián de Sanitización Pedagógica (elimina fugas de syllabus y preguntas espurias)
        self._sanitize_pedagogical_payload(
            content_payload=content_payload,
            prompt_spec=temp_prompt_spec,
            topic_prompt=topic_prompt,
            format_type=format_type,
            subject_hint=", ".join([s.name for s in subjects_objs])
        )

        role_title = temp_prompt_spec["role_title"]
        role_mission = temp_prompt_spec["role_mission"]
        narrative = temp_prompt_spec["narrative"]
        guiding_tasks = temp_prompt_spec["guiding_tasks"]

        content_payload["role_title"] = role_title
        content_payload["role_mission"] = role_mission
        if guiding_tasks:
            content_payload["guiding_tasks"] = guiding_tasks

        activity_data = {
            "title": title,
            "activity_type": "interdisciplinary_cross",
            "evaluation_format": format_type,
            "shareable_token": shareable_token,
            "prompt_spec": {
                "role_title": role_title,
                "role_mission": role_mission,
                "narrative": narrative,
                "guiding_tasks": guiding_tasks,
                "deliverable_prompt": tool_spec.get("deliverable_prompt", ""),
                "participating_disciplines": tool_spec.get("participating_disciplines", [s.name for s in subjects_objs]),
                "interdisciplinary_mode": interdisciplinary_mode,
                "bloom_level": tool_spec.get("bloom_level", "Analizar / Evaluar / Crear")
            },
            "simulation_payload": content_payload,
            "rubric_spec": rubric_spec,
            "competencies_tags": competencies,
            "allow_reattempts": True,
            "pedagogical_calibration": {
                "bloom_level": tool_spec.get("bloom_level", "Analizar / Evaluar / Crear"),
                "format": format_type,
                "interdisciplinary_mode": interdisciplinary_mode,
                "subjects": [s.name for s in subjects_objs]
            }
        }

        # 4. Persistir en Base de Datos
        if db:
            valid_course_id = self._ensure_course_context(db, course_id)
            activity = EducationalActivity(
                course_id=valid_course_id,
                title=activity_data["title"],
                activity_type=activity_data["activity_type"],
                evaluation_format=format_type,
                shareable_token=shareable_token,
                created_by_role=created_by_role,
                created_by_user_id=created_by_user_id,
                scope_type=scope_type,
                originating_policy_id=effective_policy.id if effective_policy else None,
                prompt_spec=activity_data["prompt_spec"],
                simulation_payload=activity_data["simulation_payload"],
                rubric_spec=rubric_spec,
                competencies_tags=activity_data["competencies_tags"],
                pedagogical_calibration=activity_data["pedagogical_calibration"],
                allow_reattempts=True,
                is_published=True,
                is_open=True,
                expires_at=None
            )
            db.add(activity)
            db.flush()

            # Asociar materias en ActivitySubject
            for subj in subjects_objs:
                s_role = "primary" if (interdisciplinary_mode == "anchor" and subj.id == primary_subject_id) else "satellite"
                db.add(ActivitySubject(activity_id=activity.id, subject_id=subj.id, role=s_role))

            db.commit()
            db.refresh(activity)
            activity_data["id"] = activity.id

        return activity_data

    async def generate_trigonometry_case(
        self,
        db: Optional[Session] = None,
        course_id: int = 1,
        teacher_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Caso canónico de trigonometría inicial."""
        return await self.generate_evaluation_tool(
            format_type="simulacion",
            topic_prompt="Cálculo de altura inaccesible de una torre mediante vara métrica y sombra solar proyectada.",
            course_id=course_id,
            with_rubric=True,
            teacher_id=teacher_id or "docente_demo",
            db=db
        )


# Instancia singleton
mod1_generator = ProblemSimulationGenerator()
