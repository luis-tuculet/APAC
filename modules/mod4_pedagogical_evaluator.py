import re
import json
import logging
from typing import Dict, Any, Optional, List, Tuple
from sqlalchemy.orm import Session
from core.llm_router import llm_router
from core.rag_engine import rag_engine
from core.pedagogical_prompts import SYSTEM_PEDAGOGICAL_EVALUATOR
from storage.models import EducationalActivity, StudentAttempt

logger = logging.getLogger("Module4_PedagogicalEvaluator")


class PedagogicalEvaluator:
    """
    Función 4: Evaluador y calibrador pedagógico de actividades generadas
    y calificador cualitativo/cuantitativo con Rúbrica Analítica (MoodleTech).
    
    Implementa:
    1. Calificación determinística y objetiva para preguntas de opción múltiple / V-F.
    2. Detector de incoherencia / gibberish y caracteres sin sentido para preguntas abiertas.
    3. Evaluación semántica auténtica basada en conceptos clave para desarrollo y problemas situados.
    4. Mapeo estricto a la Rúbrica Analítica de Cátedra (Moodle gradingform_rubric).
    """

    def detect_gibberish_or_nonsense(self, text: str) -> Tuple[bool, str]:
        """
        Detecta si una respuesta abierta o resolución es texto sin sentido,
        mashing de teclado, caracteres inconexos o demasiado breve para ser una argumentación.
        """
        if not text or not isinstance(text, str):
            return True, "Respuesta vacía o nula."

        clean = text.strip()
        if len(clean) < 12:
            return True, "Respuesta demasiado breve (menos de 12 caracteres)."

        words = re.findall(r'\b[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ0-9]+\b', clean)
        if len(words) < 2:
            return True, "Respuesta insuficiente (menos de 2 palabras estructuradas)."

        # Palabras excesivamente largas (típico de tecleo continuo sin barra espaciadora)
        long_words = [w for w in words if len(w) > 22]
        if long_words:
            return True, f"Contiene secuencias sin separación léxica comprensible ('{long_words[0][:15]}...')."

        # Repetición anómala de caracteres alfabéticos consecutivos (ej. 'aaaaa', 'zzzz')
        if re.search(r'([a-zA-ZáéíóúÁÉÍÓÚñÑ])\1{3,}', clean.lower()):
            return True, "Contiene repetición anómala de caracteres consecutivos."

        # Fonología y ratio vocálico en español
        letters = re.findall(r'[a-zA-ZáéíóúÁÉÍÓÚñÑ]', clean.lower())
        if len(letters) >= 10:
            vowels = [ch for ch in letters if ch in 'aeiouáéíóú']
            vowel_ratio = len(vowels) / len(letters)
            if vowel_ratio < 0.16 or vowel_ratio > 0.85:
                return True, "Proporción anómala de caracteres (texto no estructurado en lenguaje natural)."

        # Validación de vocabulario de dominio o conectores españoles
        domain_terms = {
            'unidad', 'analisis', 'caso', 'variable', 'nominal', 'ordinal', 'intervalar', 'razon',
            'dato', 'frecuencia', 'grafico', 'matriz', 'moreno', 'unm', 'investigacion', 'social',
            'educacion', 'empleo', 'genero', 'edad', 'ingreso', 'muestra', 'poblacion', 'censo',
            'estadistico', 'parametro', 'teoria', 'metodo', 'indicador', 'dimension', 'etica',
            'histograma', 'barras', 'medicion', 'escala', 'porcentaje', 'absoluta', 'relativa',
            'acumulada', 'estudio', 'cualitativa', 'cuantitativa', 'discreta', 'continua'
        }
        clean_lower = clean.lower()
        has_domain_term = any(t in clean_lower for t in domain_terms)

        common_spanish = {'el', 'la', 'los', 'las', 'un', 'una', 'de', 'en', 'es', 'son', 'que', 'por', 'para', 'con', 'se', 'no', 'si'}
        has_spanish_common = any(w.lower() in common_spanish for w in words)

        if not has_domain_term and not has_spanish_common:
            return True, "El texto carece de términos conceptuales y estructura gramatical en español."

        return False, "Texto válido"

    def evaluate_cuestionario(
        self,
        questions: List[Dict[str, Any]],
        submitted_answers: List[Dict[str, Any]],
        rubric_spec: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Calificación determinística de cuestionarios:
        - Opción múltiple / V-F: verificación exacta contra 'correct_index'.
        - Desarrollo: validación anti-gibberish y cotejo con 'expected_concepts'.
        - Desglose detallado por ítem y coherencia matemática en rúbrica.
        """
        total_questions = len(questions)
        if total_questions == 0:
            return {
                "total_score": 0.0,
                "item_results": [],
                "criteria_results": [],
                "overall_feedback": "Sin preguntas para calificar.",
                "correct_count": 0,
                "total_count": 0
            }

        pts_per_q = 100.0 / total_questions
        item_results = []
        total_earned = 0.0

        # Normalizar respuestas del estudiante en un diccionario por índice
        ans_map = {}
        for a in submitted_answers:
            q_idx = a.get("question_index")
            if q_idx is not None:
                try:
                    ans_map[int(q_idx)] = a
                except (ValueError, TypeError):
                    if isinstance(q_idx, str):
                        clean_idx = re.sub(r'^[a-zA-Z_]+', '', q_idx)
                        try:
                            ans_map[int(clean_idx)] = a
                        except ValueError:
                            ans_map[q_idx] = a
                    else:
                        ans_map[q_idx] = a

        for idx, q in enumerate(questions):
            q_type = q.get("type", "opcion_multiple")
            ans = ans_map.get(idx, {})
            q_title = q.get("question", f"Pregunta {idx + 1}")

            if q_type == "desarrollo":
                written_text = ans.get("written_text", "").strip()
                is_gibberish, reason = self.detect_gibberish_or_nonsense(written_text)

                if is_gibberish:
                    awarded = 0.0
                    status = "insuficiente"
                    feedback = f"0.0 / {pts_per_q:.1f} pts (Insuficiente): {reason}"
                else:
                    expected = [c.lower() for c in q.get("expected_concepts", [])]
                    text_lower = written_text.lower()
                    matched = [c for c in expected if c in text_lower]
                    match_ratio = len(matched) / len(expected) if expected else 0.5
                    words_count = len(re.findall(r'\w+', written_text))

                    if match_ratio >= 0.5 and words_count >= 18:
                        awarded = round(pts_per_q, 1)
                        status = "sobresaliente"
                        feedback = f"{awarded:.1f} / {pts_per_q:.1f} pts (Sobresaliente): Argumentación fundamentada con conceptos clave ({', '.join(matched)})."
                    elif match_ratio >= 0.25 or words_count >= 12:
                        awarded = round(pts_per_q * 0.6, 1)
                        status = "competente"
                        feedback = f"{awarded:.1f} / {pts_per_q:.1f} pts (Competente): Desarrollo conceptual básico. Faltó incorporar: {', '.join([c for c in expected if c not in matched])}."
                    else:
                        awarded = round(pts_per_q * 0.2, 1)
                        status = "en_proceso"
                        feedback = f"{awarded:.1f} / {pts_per_q:.1f} pts (En Proceso): Respuesta vaga o desvinculada de la bibliografía de referencia."

                item_results.append({
                    "question_index": idx + 1,
                    "type": "desarrollo",
                    "question_text": q_title,
                    "written_text": written_text,
                    "is_correct": awarded >= (pts_per_q * 0.6),
                    "points_awarded": awarded,
                    "max_points": round(pts_per_q, 1),
                    "status": status,
                    "feedback": feedback
                })
                total_earned += awarded

            else:
                # Opción múltiple / Verdadero o Falso
                correct_idx = q.get("correct_index", 0)
                options = q.get("options", [])
                rationale = q.get("rationale", "")
                selected = ans.get("selected_option")

                is_correct = (selected is not None and int(selected) == int(correct_idx))
                awarded = round(pts_per_q, 1) if is_correct else 0.0

                correct_text = options[correct_idx] if 0 <= correct_idx < len(options) else f"Opción {correct_idx + 1}"
                selected_text = options[selected] if (selected is not None and 0 <= selected < len(options)) else "No respondida / En blanco"

                if is_correct:
                    feedback = f"¡Correcto! (+{pts_per_q:.1f} pts). {rationale}"
                    status = "correcta"
                else:
                    feedback = f"Incorrecto (0.0 pts). Tu selección fue: '{selected_text}'. La respuesta correcta era: '{correct_text}'. Fundamentación: {rationale}"
                    status = "incorrecta"

                item_results.append({
                    "question_index": idx + 1,
                    "type": "opcion_multiple",
                    "question_text": q_title,
                    "selected_option": selected,
                    "correct_option": correct_idx,
                    "is_correct": is_correct,
                    "points_awarded": awarded,
                    "max_points": round(pts_per_q, 1),
                    "status": status,
                    "feedback": feedback
                })
                total_earned += awarded

        final_score = round(min(100.0, max(0.0, total_earned)), 1)
        correct_count = sum(1 for it in item_results if it["is_correct"])

        # Generar Rúbrica Analítica proporcional al desempeño real
        raw_criteria = (rubric_spec and rubric_spec.get("criteria")) or [
            {"id": "crit_1", "name": "Clasificación y Niveles de Medición", "max_points": 25.0},
            {"id": "crit_2", "name": "Operacionalización y Matriz de Datos", "max_points": 25.0},
            {"id": "crit_3", "name": "Tabulación y Frecuencias Estadísticas", "max_points": 25.0},
            {"id": "crit_4", "name": "Visualización Ética y Pertinencia Gráfica", "max_points": 25.0}
        ]

        score_ratio = final_score / 100.0
        criteria_results = []

        for crit in raw_criteria:
            crit_max = crit.get("max_points", 25.0)
            crit_pts = round(crit_max * score_ratio, 1)

            if score_ratio >= 0.85:
                lvl = "Sobresaliente"
                fb = f"{crit_pts}/{crit_max} pts: Dominio riguroso de las consignas vinculadas a este criterio."
            elif score_ratio >= 0.60:
                lvl = "Competente"
                fb = f"{crit_pts}/{crit_max} pts: Comprensión adecuada con aciertos conceptuales sólidos."
            elif score_ratio >= 0.25:
                lvl = "En Proceso"
                fb = f"{crit_pts}/{crit_max} pts: Desempeño parcial con dificultades en la aplicación de conceptos."
            else:
                lvl = "Insuficiente"
                fb = f"0.0/{crit_max} pts: Respuestas erradas o consignas sin fundamentación metodológica."

            criteria_results.append({
                "criterion_id": crit.get("id", "crit"),
                "criterion_name": crit.get("name", "Criterio de Evaluación"),
                "level_achieved": lvl,
                "points_awarded": crit_pts,
                "max_points": crit_max,
                "qualitative_feedback": fb
            })

        if final_score >= 80.0:
            overall_fb = f"Calificación Final: {final_score}/100 ({correct_count}/{total_questions} correctas). ¡Felicitaciones! Demostraste un dominio sólido de los contenidos evaluados."
        elif final_score >= 50.0:
            overall_fb = f"Calificación Final: {final_score}/100 ({correct_count}/{total_questions} correctas). Desempeño Regular / En Proceso. Se sugiere repasar los conceptos fundamentales de la unidad temática."
        elif final_score > 0.0:
            overall_fb = f"Calificación Final: {final_score}/100 ({correct_count}/{total_questions} correctas). Desempeño Insuficiente. La mayoría de las respuestas fueron incorrectas o incompletas. Se recomienda releer el material curricular."
        else:
            overall_fb = f"Calificación Final: 0.0/100 (0/{total_questions} correctas). Desempeño Insuficiente. Las respuestas fueron incorrectas o carecieron de fundamentación conceptual válida. Debes estudiar los conceptos antes de reintentar."

        return {
            "total_score": final_score,
            "item_results": item_results,
            "criteria_results": criteria_results,
            "overall_feedback": overall_fb,
            "correct_count": correct_count,
            "total_count": total_questions
        }

    def evaluate_problema_situado(
        self,
        simulation_payload: Dict[str, Any],
        submission_payload: Dict[str, Any],
        rubric_spec: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Calificación analítica adaptativa de problemas situados multidisciplinares:
        - Valida extensión, coherencia y detección de caracteres sin sentido (anti-gibberish).
        - Evalúa de forma dinámica cada criterio de la rúbrica contrastándolo con los conceptos disciplinares,
          el anexo de evidencias empíricas (fuentes primarias, dossiers de prensa, telemetría o matrices),
          las consignas orientadoras y el hecho real documentado (Momento 2 / Meta-reflexión).
        """
        text = submission_payload.get("solution_text", "").strip()
        meta_reflection = submission_payload.get("meta_reflection", "").strip()
        is_gibberish, reason = self.detect_gibberish_or_nonsense(text)

        raw_criteria = (rubric_spec and rubric_spec.get("criteria")) or [
            {"id": "crit_1", "name": "Identificación de Elementos Conceptuales y Contexto Empírico", "max_points": 25.0},
            {"id": "crit_2", "name": "Análisis Crítico de Variables, Fuentes o Parámetros", "max_points": 25.0},
            {"id": "crit_3", "name": "Fundamentación Metodológica y Rigor Argumentativo", "max_points": 25.0},
            {"id": "crit_4", "name": "Articulación Resolutiva y Contraste con la Evidencia Real", "max_points": 25.0}
        ]

        # Si el texto está vacío o es gibberish, calificar 0.0 de forma transparente
        if is_gibberish or len(text) < 15:
            criteria_results = []
            for crit in raw_criteria:
                crit_max = crit.get("max_points", 25.0)
                criteria_results.append({
                    "criterion_id": crit.get("id", "crit"),
                    "criterion_name": crit.get("name", "Criterio"),
                    "level_achieved": "Insuficiente",
                    "points_awarded": 0.0,
                    "max_points": crit_max,
                    "qualitative_feedback": f"0.0/{crit_max} pts (Insuficiente): {reason if is_gibberish else 'Texto demasiado breve o ausente.'} No se fundamentó la consigna metodológica."
                })
            return {
                "total_score": 0.0,
                "item_results": [],
                "criteria_results": criteria_results,
                "overall_feedback": f"Calificación Final: 0.0/100. Entrega Insuficiente: {reason if is_gibberish else 'No se redactó una resolución válida.'} El texto enviado no aborda las consignas del caso."
            }

        # Texto conjunto para análisis de vocabulario y profundidad
        combined_text = f"{text} {meta_reflection}".strip()
        text_lower = combined_text.lower()
        word_count = len(re.findall(r'\w+', text))
        meta_word_count = len(re.findall(r'\w+', meta_reflection)) if meta_reflection else 0

        stopwords = {
            "de", "la", "el", "los", "las", "en", "y", "o", "a", "por", "para", "con", "un", "una",
            "del", "al", "se", "su", "sus", "como", "que", "este", "esta", "estos", "estas", "pero",
            "sobre", "entre", "hacia", "desde", "hasta", "durante", "mediante", "sin", "tras"
        }

        # 1. Extraer términos de evidencia polimórfica (fuentes primarias, prensa, telemetría o matriz)
        evidence = simulation_payload.get("evidence_attachment") or {}
        evidence_items = evidence.get("items") or simulation_payload.get("sample_data_matrix") or []
        evidence_terms = set()
        if isinstance(evidence_items, list):
            for item in evidence_items:
                if isinstance(item, dict):
                    for k, v in item.items():
                        evidence_terms.add(k.replace('_', ' ').lower())
                        if isinstance(v, str):
                            words = [w.lower() for w in re.findall(r'[a-záéíóúñ]{4,}', v) if w.lower() not in stopwords]
                            evidence_terms.update(words)

        matched_evidence = [t for t in evidence_terms if t in text_lower]
        evidence_score = min(1.0, len(matched_evidence) / 2.0) if evidence_terms else 0.8

        # 2. Contexto de Investigación y Hecho Real Documentado
        research_context = simulation_payload.get("research_context", {})
        context_str = f"{research_context.get('universo', '')} {research_context.get('problema_teorico', '')} {research_context.get('muestra', '')}".lower()
        context_keywords = [w for w in re.findall(r'[a-záéíóúñ]{4,}', context_str) if w not in stopwords]

        guiding_tasks = simulation_payload.get("guiding_tasks", [])
        documented_real_outcome = simulation_payload.get("documented_real_outcome", "").strip()
        outcome_keywords = [w.lower() for w in re.findall(r'[a-záéíóúñ]{4,}', documented_real_outcome) if w.lower() not in stopwords]

        criteria_results = []
        total_earned = 0.0

        for i, crit in enumerate(raw_criteria):
            crit_max = crit.get("max_points", 25.0)
            crit_name = crit.get("name", f"Criterio {i+1}").lower()
            crit_desc = crit.get("description", "").lower()

            # Extraer términos clave del criterio y de la consigna correspondiente
            task_text = guiding_tasks[i].lower() if i < len(guiding_tasks) else ""
            combined_prompt_context = f"{crit_name} {crit_desc} {task_text}"
            crit_keywords = [w for w in re.findall(r'[a-záéíóúñ]{4,}', combined_prompt_context) if w not in stopwords]

            # Coincidencia conceptual de palabras clave del criterio (meta pedagógica: 2 a 3 conceptos articulados)
            matched_kw = [kw for kw in set(crit_keywords) if kw in text_lower]
            target_kw_count = min(3, max(1, len(set(crit_keywords))))
            kw_ratio = min(1.0, len(matched_kw) / float(target_kw_count))

            # Coincidencia de contexto de investigación
            matched_ctx = [w for w in set(context_keywords) if w in text_lower]
            ctx_ratio = min(1.0, len(matched_ctx) / 2.0) if context_keywords else 0.8

            # Evaluar si este criterio atañe a contraste, reflexión o desenlace fáctico
            is_contrast_crit = any(k in crit_name or k in crit_desc for k in ["contraste", "realidad", "hecho", "desenlace", "reflexi", "conclusi", "evalua"])
            contrast_boost = 0.0
            if is_contrast_crit:
                matched_outcome = [w for w in set(outcome_keywords) if w in text_lower]
                outcome_ratio = min(1.0, len(matched_outcome) / 2.0) if outcome_keywords else 0.6
                if meta_word_count >= 15:
                    contrast_boost = min(1.0, 0.4 + (outcome_ratio * 0.6))
                else:
                    contrast_boost = outcome_ratio * 0.75

            # Ponderación combinada
            if is_contrast_crit and documented_real_outcome:
                crit_ratio = min(1.0, (kw_ratio * 0.35) + (contrast_boost * 0.45) + (evidence_score * 0.20))
            else:
                crit_ratio = min(1.0, (kw_ratio * 0.50) + (evidence_score * 0.30) + (ctx_ratio * 0.20))

            # Factor de profundidad por extensión mínima de argumentación
            if word_count < 25:
                crit_ratio = min(crit_ratio, 0.35)
            elif word_count < 45:
                crit_ratio = min(crit_ratio, 0.70)

            pts = round(crit_max * crit_ratio, 1)

            if crit_ratio >= 0.80:
                lvl = "Sobresaliente"
                fb = f"{pts}/{crit_max} pts: Justificación sólida y rigurosa, articulando conceptos ({', '.join(matched_kw[:3]) if matched_kw else 'claves'}) y evidencia fáctica."
            elif crit_ratio >= 0.55:
                lvl = "Competente"
                fb = f"{pts}/{crit_max} pts: Abordaje adecuado de la consigna con fundamentación metodológica satisfactoria."
            elif crit_ratio >= 0.25:
                lvl = "En Proceso"
                fb = f"{pts}/{crit_max} pts: Desarrollo parcial. Se sugiere profundizar en la evidencia empírica y contrastar los supuestos."
            else:
                lvl = "Insuficiente"
                fb = f"{pts}/{crit_max} pts: No se identifican los conceptos ni los elementos empíricos pertinentes a este criterio."

            criteria_results.append({
                "criterion_id": crit.get("id", f"crit_{i+1}"),
                "criterion_name": crit.get("name", f"Criterio {i+1}"),
                "level_achieved": lvl,
                "points_awarded": pts,
                "max_points": crit_max,
                "qualitative_feedback": fb
            })
            total_earned += pts

        final_score = round(min(100.0, max(0.0, total_earned)), 1)

        # Devolución general con contraste fáctico formativo
        contrast_paragraph = ""
        if documented_real_outcome:
            outcome_snippet = (documented_real_outcome[:220] + "...") if len(documented_real_outcome) > 220 else documented_real_outcome
            contrast_paragraph = f"\n\n🏛️ Contraste con el Hecho Real Fáctico: En el registro documental histórico/profesional, el desenlace verificado fue: '{outcome_snippet}'."
            if meta_reflection:
                contrast_paragraph += " Tu meta-reflexión analizó críticamente la relación entre tu propuesta y la realidad observada, fortaleciendo la competencia para la toma de decisiones en entornos complejos."
            else:
                contrast_paragraph += " Te sugerimos contrastar tus supuestos iniciales con este desenlace para evaluar qué variables contextuales o restricciones operativas incidieron en la práctica."

        return {
            "total_score": final_score,
            "item_results": [],
            "criteria_results": criteria_results,
            "overall_feedback": f"Calificación Final: {final_score}/100. Resolución evaluada con la Rúbrica Analítica de Cátedra (MoodleTech).{contrast_paragraph}"
        }

    def evaluate_escenario_interactivo(
        self,
        simulation_payload: Dict[str, Any],
        submission_payload: Dict[str, Any],
        rubric_spec: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Calificación analítica integral para Escenarios de Simulación Interactiva
        ('What If', Gestión de Medios y Crisis, Dilemas Sociales).
        Evalúa el informe final del estudiante contrastándolo con los criterios de la Rúbrica
        y la consistencia de las decisiones tomadas en el simulador.
        """
        deliverable_text = (
            submission_payload.get("deliverable_text")
            or submission_payload.get("solution_text")
            or submission_payload.get("scenario_deliverable")
            or submission_payload.get("text")
            or ""
        )
        interaction_log = submission_payload.get("interaction_log") or []

        # 1. Validación anti-gibberish
        is_gibberish, reason = self.detect_gibberish_or_nonsense(deliverable_text)
        if is_gibberish or len(deliverable_text.strip()) < 15:
            raw_criteria = (rubric_spec and rubric_spec.get("criteria")) or []
            return {
                "total_score": 0.0,
                "item_results": [],
                "criteria_results": [
                    {
                        "criterion_id": crit.get("id", f"crit_{i+1}"),
                        "criterion_name": crit.get("name", f"Criterio {i+1}"),
                        "level_achieved": "Insuficiente",
                        "points_awarded": 0.0,
                        "max_points": crit.get("max_points", 25.0),
                        "qualitative_feedback": f"0.0 pts (Insuficiente): {reason if is_gibberish else 'Texto demasiado breve o ausente.'} No se fundamentó la consigna del escenario."
                    }
                    for i, crit in enumerate(raw_criteria)
                ],
                "overall_feedback": f"Calificación Final: 0.0/100 (Insuficiente). {reason if is_gibberish else 'Informe no válido.'} No se presentó una justificación analítica válida sobre las decisiones del simulador."
            }

        text_lower = deliverable_text.lower()
        word_count = len(re.findall(r'\w+', deliverable_text))
        raw_criteria = (rubric_spec and rubric_spec.get("criteria")) or []

        # Contexto del escenario para evaluar pertinencia temática
        original_context = simulation_payload.get("original_context") or simulation_payload.get("scenario_context", "")
        what_if_challenge = simulation_payload.get("what_if_challenge", "")
        combined_context = f"{original_context} {what_if_challenge}".lower()

        indicators = [ind.get("label", "").lower() for ind in simulation_payload.get("state_indicators", [])]
        final_indicators = submission_payload.get("final_indicators") or {}
        
        criteria_results = []
        total_earned = 0.0

        for i, crit in enumerate(raw_criteria):
            crit_max = crit.get("max_points", 25.0)
            crit_name = crit.get("name", f"Criterio {i+1}").lower()
            crit_desc = crit.get("description", "").lower()

            # Extraer palabras clave del criterio y del contexto del caso
            stopwords = {"de", "la", "el", "los", "las", "en", "y", "o", "a", "por", "para", "con", "un", "una", "del", "al", "se", "su", "sus", "como"}
            crit_keywords = [w for w in re.findall(r'[a-záéíóúñ]{4,}', f"{crit_name} {crit_desc} {combined_context}") if w not in stopwords]

            # Coincidencia conceptual
            matched_kw = [kw for kw in set(crit_keywords) if kw in text_lower]
            kw_ratio = min(1.0, len(matched_kw) / max(3, len(set(crit_keywords)) * 0.25))

            # Coincidencia con indicadores del simulador y justificación de impacto
            matched_indicators = [ind for ind in indicators if any(w in text_lower for w in ind.split())]
            ind_ratio = len(matched_indicators) / max(1, len(indicators))

            # Evaluación integral dual: articulación entre conceptos, indicadores y decisiones tomadas
            crit_ratio = min(1.0, (kw_ratio * 0.60) + (ind_ratio * 0.40))

            # Factor de extensión argumentativa (mínimo 25 a 50 palabras)
            if word_count < 25:
                crit_ratio = min(crit_ratio, 0.35)
            elif word_count < 50:
                crit_ratio = min(crit_ratio, 0.65)

            # Bonus por exploración activa de opciones en el simulador
            if len(interaction_log) >= 1:
                crit_ratio = min(1.0, crit_ratio + 0.1)

            pts = round(crit_max * crit_ratio, 1)

            if crit_ratio >= 0.80:
                lvl = "Sobresaliente"
                fb = f"{pts}/{crit_max} pts: Excelente argumentación crítica articulando conceptos de cátedra ({', '.join(matched_kw[:3]) if matched_kw else 'fundamentales'}) y análisis de las decisiones tomadas en el simulador."
            elif crit_ratio >= 0.55:
                lvl = "Competente"
                fb = f"{pts}/{crit_max} pts: Fundamentación teórica adecuada de las alternativas exploradas en el simulador."
            elif crit_ratio >= 0.25:
                lvl = "En Proceso"
                fb = f"{pts}/{crit_max} pts: Desarrollo parcial. Se sugiere vincular más estrechamente las consecuencias con el marco conceptual."
            else:
                lvl = "Insuficiente"
                fb = f"{pts}/{crit_max} pts: No se articulan los conceptos clave ni los indicadores requeridos en este criterio."

            criteria_results.append({
                "criterion_id": crit.get("id", f"crit_{i+1}"),
                "criterion_name": crit.get("name", f"Criterio {i+1}"),
                "level_achieved": lvl,
                "points_awarded": pts,
                "max_points": crit_max,
                "qualitative_feedback": fb
            })
            total_earned += pts

        final_score = round(min(100.0, max(0.0, total_earned)), 1)
        return {
            "total_score": final_score,
            "item_results": [],
            "criteria_results": criteria_results,
            "overall_feedback": f"Calificación Final: {final_score}/100. Simulación evaluada integralmente con la Rúbrica Analítica de Cátedra (MoodleTech)."
        }

    def evaluate_simulacion(
        self,
        simulation_payload: Dict[str, Any],
        submission_payload: Dict[str, Any],
        rubric_spec: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Calificación paramétrica en simulaciones de Canvas o analítica en Escenarios Interactivos.
        """
        # Si es un escenario interactivo de toma de decisiones ("What If", Medios, etc.)
        if simulation_payload.get("type") == "interactive_scenario" or "deliverable_text" in submission_payload:
            return self.evaluate_escenario_interactivo(simulation_payload, submission_payload, rubric_spec)

        calc_val = submission_payload.get("calculated_value")
        target_val = simulation_payload.get("correct_value", 32.5)
        tolerance = simulation_payload.get("tolerance", 2.0)

        if calc_val is None:
            final_score = 0.0
            feedback = "No se ingresó ningún valor para el cálculo experimental."
        else:
            try:
                calc_float = float(calc_val)
                err = abs(calc_float - target_val)
                if err <= tolerance:
                    final_score = 100.0
                    feedback = f"¡Cálculo experimental exacto! ({calc_float} vs esperado {target_val} ±{tolerance})."
                elif err <= (tolerance * 3):
                    final_score = 70.0
                    feedback = f"Cálculo cercano pero fuera de la tolerancia exacta ({calc_float} vs esperado {target_val})."
                elif err <= (tolerance * 6):
                    final_score = 40.0
                    feedback = f"Desviación apreciable en el cálculo ({calc_float} vs esperado {target_val})."
                else:
                    final_score = 0.0
                    feedback = f"Cálculo incorrecto ({calc_float} vs esperado {target_val})."
            except (ValueError, TypeError):
                final_score = 0.0
                feedback = "El valor ingresado no es numérico."

        raw_criteria = (rubric_spec and rubric_spec.get("criteria")) or []
        criteria_results = []
        score_ratio = final_score / 100.0

        for crit in raw_criteria:
            max_p = crit.get("max_points", 25.0)
            pts = round(max_p * score_ratio, 1)
            lvl = "Sobresaliente" if score_ratio >= 0.85 else ("Competente" if score_ratio >= 0.60 else ("En Proceso" if score_ratio >= 0.30 else "Insuficiente"))
            criteria_results.append({
                "criterion_id": crit.get("id", "crit"),
                "criterion_name": crit.get("name", "Criterio"),
                "level_achieved": lvl,
                "points_awarded": pts,
                "max_points": max_p,
                "qualitative_feedback": feedback
            })

        return {
            "total_score": final_score,
            "item_results": [],
            "criteria_results": criteria_results,
            "overall_feedback": feedback
        }

    async def evaluate_submission_with_rubric(
        self,
        attempt_id: int,
        db: Session,
        teacher_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Punto de entrada único de evaluación oficial.
        Aplica calificación determinística y anti-gibberish según el formato.
        Actualiza el StudentAttempt en la base de datos de forma persistente.
        """
        attempt = db.query(StudentAttempt).filter(StudentAttempt.id == attempt_id).first()
        if not attempt:
            raise ValueError(f"Intento {attempt_id} no encontrado.")

        activity = attempt.activity
        fmt = (activity.evaluation_format or "").lower()

        if fmt == "cuestionario":
            questions = activity.simulation_payload.get("questions", [])
            submitted_answers = attempt.submission_payload.get("answers", [])
            eval_result = self.evaluate_cuestionario(questions, submitted_answers, activity.rubric_spec)
        elif fmt == "problema":
            eval_result = self.evaluate_problema_situado(activity.simulation_payload, attempt.submission_payload, activity.rubric_spec)
        elif fmt == "simulacion":
            eval_result = self.evaluate_simulacion(activity.simulation_payload, attempt.submission_payload, activity.rubric_spec)
        else:
            eval_result = self.evaluate_problema_situado(activity.simulation_payload, attempt.submission_payload, activity.rubric_spec)

        # Actualizar intento con calificación oficial autoritativa y doble registro
        attempt.score = float(eval_result.get("total_score", 0.0))
        attempt.ai_score = attempt.score
        attempt.ai_provider_used = "heuristic"
        attempt.rubric_evaluation = eval_result
        attempt.evaluation_status = "evaluated_ai"
        attempt.socratic_feedback = eval_result.get("overall_feedback", "")

        # Recalcular ganancia longitudinal con la calificación oficial
        previous_attempts = db.query(StudentAttempt).filter(
            StudentAttempt.student_id == attempt.student_id,
            StudentAttempt.activity_id == attempt.activity_id,
            StudentAttempt.id != attempt.id
        ).order_by(StudentAttempt.created_at.desc()).all()
        if previous_attempts:
            baseline_score = previous_attempts[0].score
            attempt.learning_gain = round(attempt.score - baseline_score, 2)
        else:
            attempt.learning_gain = round(attempt.score, 2)

        db.commit()
        db.refresh(attempt)
        return eval_result

    async def generate_ai_assisted_evaluation(
        self,
        attempt_id: int,
        provider: str = "heuristic",  # "gemini", "groq", "heuristic"
        custom_instructions: Optional[str] = None,
        db: Optional[Session] = None,
        teacher_id: Optional[str] = "docente_demo"
    ) -> Dict[str, Any]:
        """
        Genera una evaluación analítica asistida por IA para una entrega de estudiante
        utilizando el proveedor seleccionado (Gemini, Groq o Motor Heurístico de Cátedra)
        y la rúbrica asociada a la actividad, manteniendo el doble registro inmutable.
        """
        if not db:
            raise ValueError("Sesión de base de datos no disponible.")

        attempt = db.query(StudentAttempt).filter(StudentAttempt.id == attempt_id).first()
        if not attempt:
            raise ValueError(f"Intento {attempt_id} no encontrado.")

        activity = attempt.activity
        rubric_spec = activity.rubric_spec or {}

        # 1. Si el proveedor solicitado es gemini o groq, intentar invocar LLMRouter
        eval_result = None
        if provider in ["gemini", "groq"]:
            try:
                system_prompt = """Eres un evaluador pedagógico universitario experto (MoodleTech).
Tu tarea es calificar y dar retroalimentación analítica rigurosa a la entrega de un estudiante
según la Rúbrica Analítica de Cátedra proporcionada.
Debes devolver un JSON con la siguiente estructura exacta:
{
    "total_score": <float entre 0.0 y 100.0>,
    "overall_feedback": "<comentario diagnóstico y formativo comprensivo>",
    "criteria_results": [
        {
            "criterion_id": "<id del criterio>",
            "criterion_name": "<nombre del criterio>",
            "level_achieved": "<Sobresaliente | Competente | En Proceso | Insuficiente>",
            "points_awarded": <float>,
            "max_points": <float>,
            "qualitative_feedback": "<justificación pedagógica del nivel>"
        }
    ]
}"""
                user_prompt = f"""ACTIVIDAD: {activity.title}
FORMATO: {activity.evaluation_format}
CONSIGNA: {activity.prompt_spec.get('narrative', '')}
RÚBRICA DE CÁTEDRA: {json.dumps(rubric_spec, ensure_ascii=False)}
RESOLUCIÓN DEL ESTUDIANTE:
{json.dumps(attempt.submission_payload, ensure_ascii=False)}
{f'PAUTA ESPECÍFICA DEL DOCENTE: {custom_instructions}' if custom_instructions else ''}"""

                ai_response = await llm_router.generate_response(
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    preferred_provider=provider,
                    db=db,
                    teacher_id=teacher_id,
                    json_output=True
                )

                if isinstance(ai_response, dict) and "criteria_results" in ai_response:
                    eval_result = ai_response
                    if "total_score" not in eval_result:
                        eval_result["total_score"] = sum(c.get("points_awarded", 0.0) for c in eval_result["criteria_results"])
            except Exception as e:
                logger.warning(f"Fallo en evaluación con {provider}: {e}. Aplicando motor heurístico local.")

        # 2. Si no se generó con LLM o se eligió heuristic, recurrir al motor heurístico determinístico
        if not eval_result:
            fmt = (activity.evaluation_format or "").lower()
            if fmt == "cuestionario":
                questions = activity.simulation_payload.get("questions", [])
                submitted_answers = attempt.submission_payload.get("answers", [])
                eval_result = self.evaluate_cuestionario(questions, submitted_answers, rubric_spec)
            elif fmt == "problema":
                eval_result = self.evaluate_problema_situado(activity.simulation_payload, attempt.submission_payload, rubric_spec)
            elif fmt == "simulacion":
                eval_result = self.evaluate_simulacion(activity.simulation_payload, attempt.submission_payload, rubric_spec)
            else:
                eval_result = self.evaluate_problema_situado(activity.simulation_payload, attempt.submission_payload, rubric_spec)

        # Actualizar campos de la IA en el intento (preservando el Doble Registro)
        attempt.ai_score = float(eval_result.get("total_score", 0.0))
        attempt.ai_provider_used = provider
        attempt.rubric_evaluation = eval_result
        attempt.socratic_feedback = eval_result.get("overall_feedback", "")
        attempt.evaluation_status = "evaluated_ai"

        # Si aún no tiene calificación docente, la nota principal toma el score de la IA
        if attempt.teacher_score is None:
            attempt.score = attempt.ai_score

        db.commit()
        db.refresh(attempt)
        return eval_result

    async def calibrate_activity(
        self,
        activity_id: int,
        db: Session,
        teacher_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Calibra la actividad con apoyo del motor RAG y actualiza la base de datos."""
        activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
        if not activity:
            raise ValueError(f"Actividad {activity_id} no encontrada.")

        rag_context = rag_engine.query_context(f"{activity.title} {activity.evaluation_format}", n_results=2)
        curriculum_notes = "\n".join([doc["text"] for doc in rag_context]) if rag_context else "Diseño curricular general."

        user_prompt = f"""Evalúa pedagógicamente la siguiente actividad:
Título: {activity.title}
Formato: {activity.evaluation_format}
Consigna: {activity.prompt_spec.get('narrative', '')}
Competencias declaradas: {activity.competencies_tags}
Contexto curricular RAG:
{curriculum_notes}

Proporciona el nivel Bloom, índice de dificultad psicométrica y recomendaciones de mejora."""

        calibration_result = await llm_router.generate_response(
            system_prompt=SYSTEM_PEDAGOGICAL_EVALUATOR,
            user_prompt=user_prompt,
            preferred_provider="gemini",
            db=db,
            teacher_id=teacher_id,
            json_output=True,
            temperature=0.2
        )

        activity.pedagogical_calibration = calibration_result
        db.commit()
        db.refresh(activity)
        return calibration_result


# Instancia singleton
mod4_evaluator = PedagogicalEvaluator()
