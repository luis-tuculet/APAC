import re
import math
import logging
from typing import Dict, Any, List, Optional

logger = logging.getLogger("PedagogicalSynthesizer")


class PedagogicalSynthesizer:
    """
    Motor pedagógico de síntesis heurística local de alta fidelidad.
    Permite generar instrumentos de evaluación auténtica (cuestionarios, problemas situados
    y simulaciones interactivas) y rúbricas analíticas MoodleTech adaptadas con precisión
    a la Materia, Unidad y Contenidos específicos subidos por el docente en la Base Curricular.
    """

    @staticmethod
    def parse_curriculum_context(user_prompt: str) -> Dict[str, Any]:
        """Extrae metadatos y contenido estructurado del prompt pedagógico del docente."""
        subject = "Materia General"
        unit = "Unidad 1"
        topic_title = "Contenido Curricular"

        # Función auxiliar para sanear títulos y evitar desbordes de syllabus en enunciados
        def clean_topic_str(t: str) -> str:
            if not t:
                return "Contenido Curricular"
            # Cortar antes de emojis de sección o palabras clave de temario/objetivos/bibliografía
            t = re.split(r"[\n\r]|🎯|📑|📖|Bibliografía|Objetivos|Temario|Contenidos", t, flags=re.IGNORECASE)[0]
            # Limpiar caracteres sobrantes
            t = re.sub(r"[\{\}\[\]\"'#\*\:]", "", t).strip()
            # Eliminar prefijos como "1 (Unidad 1 -" o números al inicio
            t = re.sub(r"^\d+\s*[\(\-–—\.]*\s*(?:Unidad\s*\d+\s*[\-–—\.]*)?", "", t, flags=re.IGNORECASE).strip()
            if len(t) > 60:
                t = t[:60].rsplit(' ', 1)[0].strip()
            return t or "Contenido Curricular"

        # 1. Extraer cabeceras explícitas de materia y unidad
        subj_match = re.search(r"MATERIA\s*(?:/\s*ASIGNATURA)?\s*:\s*([^\n\r]+)", user_prompt, re.IGNORECASE)
        if subj_match:
            subject = subj_match.group(1).strip()

        unit_match = re.search(r"UNIDAD\s*(?:/\s*MÓDULO)?\s*:\s*([^\n\r]+)", user_prompt, re.IGNORECASE)
        if unit_match:
            unit = unit_match.group(1).strip()

        title_match = re.search(r"(?:TÍTULO\s*CURRICULAR|Título|Titulo)\s*:\s*([^\n\r]+)", user_prompt, re.IGNORECASE)
        if title_match:
            raw_t = title_match.group(1).strip()
            topic_title = clean_topic_str(raw_t)

        # Detección alternativa si viene con formato [Materia - Unidad] Título
        tag_match = re.search(r"\[\s*([^-\]]+?)\s*-\s*([^\]]+?)\s*\]\s*([^\n\r]+)", user_prompt)
        if tag_match:
            if subject == "Materia General":
                subject = tag_match.group(1).strip()
            if unit == "Unidad 1":
                unit = tag_match.group(2).strip()
            if topic_title in ("Contenido Curricular", ""):
                topic_title = clean_topic_str(tag_match.group(3).strip())

        # Sanear unit si contiene texto excesivo
        if len(unit) > 20 or re.search(r"🎯|📑|📖|Objetivos", unit, re.IGNORECASE):
            u_clean = re.search(r"(?:Unidad|Módulo|Bloque)\s*\d+", unit, re.IGNORECASE)
            unit = u_clean.group(0).title() if u_clean else "Unidad 1"

        topic_title = clean_topic_str(topic_title)

        # Extraer bloques específicos de Temario y Bibliografía si vienen etiquetados
        thematic_content = ""
        tc_match = re.search(r"CONTENIDOS\s+TEMÁTICOS[^\n:]*:\s*([\s\S]+?)(?=\n\s*(?:BIBLIOGRAFÍA|CONTEXTO\s+CURRICULAR|FORMATO\s+SOLICITADO)|$)", user_prompt, re.IGNORECASE)
        if tc_match:
            thematic_content = tc_match.group(1).strip()

        bibliography = ""
        bib_match = re.search(r"BIBLIOGRAFÍA[^\n:]*:\s*([\s\S]+?)(?=\n\s*(?:CONTEXTO\s+CURRICULAR|FORMATO\s+SOLICITADO|REFERENCIAS)|$)", user_prompt, re.IGNORECASE)
        if bib_match:
            bibliography = bib_match.group(1).strip()

        # 2. Formato solicitado y parámetros de simulación
        user_lower = user_prompt.lower()
        format_req = "simulacion"
        if "formato solicitado: cuestionario" in user_lower:
            format_req = "cuestionario"
        elif "formato solicitado: problema" in user_lower:
            format_req = "problema"
        elif "formato solicitado: simulacion" in user_lower:
            format_req = "simulacion"
        elif "cuestionario" in user_lower and "simulacion" not in user_lower:
            format_req = "cuestionario"
        elif "problema situado" in user_lower and "simulacion" not in user_lower:
            format_req = "problema"

        scenario_perspective = "rol_primera_persona"
        if "auditoria_caso" in user_lower or "auditoría de caso" in user_lower or "auditoria de caso" in user_lower:
            scenario_perspective = "auditoria_caso"

        simulation_focus = "auto"
        focus_match = re.search(r"enfoque de simulación[^\n:]*:\s*([^\n\r]+)", user_lower)
        if focus_match:
            simulation_focus = focus_match.group(1).strip()

        scenario_depth = "estandar"
        depth_match = re.search(r"profundidad de escenario[^\n:]*:\s*([^\n\r]+)", user_lower)
        if depth_match:
            scenario_depth = depth_match.group(1).strip()

        problem_dynamic = "dos_tiempos"
        dyn_match = re.search(r"dinámica de resolución[^\n:]*:\s*([^\n\r]+)", user_lower)
        if dyn_match:
            problem_dynamic = dyn_match.group(1).strip()

        evidence_type = "auto"
        ev_match = re.search(r"tipo de evidencia[^\n:]*:\s*([^\n\r]+)", user_lower)
        if ev_match:
            evidence_type = ev_match.group(1).strip()

        case_nature = "documented"
        nat_match = re.search(r"naturaleza del caso[^\n:]*:\s*([^\n\r]+)", user_lower)
        if nat_match:
            case_nature = nat_match.group(1).strip()

        moment2_closure = "ai_contrast"
        m2_match = re.search(r"cierre momento 2[^\n:]*:\s*([^\n\r]+)", user_lower)
        if m2_match:
            moment2_closure = m2_match.group(1).strip()

        # 3. Cantidad y tipo de preguntas
        question_count = 5
        count_match = re.search(r"cantidad de preguntas[^\d]*(\d+)", user_lower)
        if count_match:
            try:
                question_count = max(1, min(20, int(count_match.group(1))))
            except Exception:
                question_count = 5

        question_type = "opcion_multiple"
        if "desarrollo" in user_lower:
            question_type = "desarrollo"
        elif "verdadero_falso" in user_lower or "verdadero / falso" in user_lower:
            question_type = "verdadero_falso"
        elif "mixto" in user_lower:
            question_type = "mixto"

        biblio_style = "conceptual"
        if "enfoque bibliográfico: autoral" in user_lower or "enfoque bibliografico: autoral" in user_lower:
            biblio_style = "autoral"
        elif "autoral" in user_lower and "enfoque bibliográfico" in user_lower:
            biblio_style = "autoral"

        # 4. Extraer texto central curricular (apuntes, criterios, conceptos)
        clean_lines = []
        for line in user_prompt.splitlines():
            line_str = line.strip()
            if not line_str:
                continue
            if any(line_str.upper().startswith(h) for h in [
                "MATERIA", "UNIDAD", "TÍTULO CURRICULAR", "MATERIAL/TEMA CURRICULAR",
                "CONTEXTO CURRICULAR", "FORMATO SOLICITADO", "CANTIDAD DE PREGUNTAS",
                "TIPO DE PREGUNTAS", "GENERA LA ESPECIFICACIÓN"
            ]):
                continue
            if line_str.startswith("- "):
                line_str = line_str[2:].strip()
            clean_lines.append(line_str)

        raw_content = " ".join(clean_lines) if clean_lines else topic_title

        # Si el topic_title sigue genérico, tomar la primera oración o frase
        if topic_title == "Contenido Curricular" and clean_lines:
            topic_title = clean_lines[0][:60]

        # 4.1 Extracción de secciones de escenario docente personalizado
        custom_sections = {}
        current_sec = "header"
        current_lines = []

        header_keywords = [
            (r"^(?:📌\s*)?(?:contexto\s+del\s+escenario\s+original|contexto\s+del\s+escenario|contexto\s+original|hecho\s+de\s+referencia)", "custom_original_context"),
            (r"^(?:🔀\s*)?(?:el\s+problema\s+contrafactual|tu\s+desafío|tu\s+desafio|el\s+desafío|desafío\s+contrafactual|problema\s+contrafactual)", "custom_what_if_challenge"),
            (r"^(?:responde\s+y\s+argumenta|preguntas\s+guía|preguntas\s+a\s+responder|consignas\s+específicas)", "custom_questions"),
            (r"^(?:contexto\s+curricular|referencias\s+didácticas|referencias\s+didacticas|formato\s+solicitado|enfoque\s+de\s+simulación|enfoque\s+de\s+simulacion|profundidad\s+de\s+escenario|dinámica\s+de\s+resolución|dinamica\s+de\s+resolucion|tipo\s+de\s+evidencia|naturaleza\s+del\s+caso|cierre\s+momento|cantidad\s+de\s+preguntas|tipo\s+de\s+preguntas|genera\s+la\s+especificación|genera\s+la\s+especificacion)", "prompt_metadata_boundary")
        ]

        for line in user_prompt.splitlines():
            trimmed = line.strip()
            matched_sec = None
            for pattern, sec_name in header_keywords:
                if re.search(pattern, trimmed, re.IGNORECASE):
                    matched_sec = sec_name
                    break
            if matched_sec:
                if current_lines:
                    custom_sections[current_sec] = "\n".join(current_lines).strip()
                    current_lines = []
                current_sec = matched_sec
            else:
                current_lines.append(line)

        if current_lines:
            custom_sections[current_sec] = "\n".join(current_lines).strip()

        custom_original_context = custom_sections.get("custom_original_context")
        custom_what_if_challenge = custom_sections.get("custom_what_if_challenge")
        custom_questions = custom_sections.get("custom_questions")

        scenario_custom_title = None
        consigna_match = re.search(r"Consigna:\s*(?:Simulación\s+Contrafactual\s*[—\-]\s*)?([^\n\r]+)", user_prompt, re.IGNORECASE)
        if consigna_match:
            scenario_custom_title = consigna_match.group(1).strip()

        # 4.2 Extracción de caso fáctico directo para problemas situados (ej: "Una persona roba 1 manzana en una verdulería...")
        custom_problem_narrative = None
        custom_problem_tasks = []

        q_start = None
        for marker in ["según el", "segun el", "determine", "analice", "responda y argumente", "responda", "¿", "qué pena", "que pena", "cuál sería", "cual seria", "consigna:", "consignas:"]:
            idx = user_prompt.lower().find(marker)
            if idx != -1:
                if q_start is None or idx < q_start:
                    q_start = idx

        if q_start is not None and q_start > 25:
            candidate_narrative = user_prompt[:q_start].strip().rstrip('.')
            candidate_narrative = re.sub(r'^(?:materia|unidad|título|formato|consigna)[^:\n]*:\s*', '', candidate_narrative, flags=re.IGNORECASE).strip()
            if len(candidate_narrative) > 25:
                custom_problem_narrative = candidate_narrative
                raw_tasks = user_prompt[q_start:].strip()
                for meta_pat in ["contexto curricular:", "referencias didácticas:", "referencias didacticas:", "formato solicitado:", "genera la especificación", "genera la especificacion"]:
                    m_idx = raw_tasks.lower().find(meta_pat)
                    if m_idx != -1:
                        raw_tasks = raw_tasks[:m_idx].strip()
                task_parts = re.split(r'[\?\n;]+|(?=según\s+el)|(?=qué\s+atenuantes)|(?=cuál\s+sería)', raw_tasks, flags=re.IGNORECASE)
                extracted_tasks = []
                for p in task_parts:
                    p_clean = p.strip().rstrip('?')
                    if len(p_clean) > 10:
                        if any(w in p_clean.lower() for w in ['qué', 'que', 'cuál', 'cual', 'cómo', 'como', 'según', 'segun']):
                            p_clean += '?'
                        extracted_tasks.append(p_clean)
                if extracted_tasks:
                    custom_problem_tasks = [f"{i+1}. {t.capitalize()}" for i, t in enumerate(extracted_tasks[:5])]

        # Extraer oraciones y términos conceptuales clave
        sentences = [s.strip() for s in re.split(r'[.;\n]+', raw_content) if len(s.strip()) > 10]
        words = re.findall(r'[a-zA-ZáéíóúÁÉÍÓÚñÑ]{4,}', raw_content)
        stopwords = {
            "para", "como", "este", "esta", "estos", "estas", "sobre", "entre", "hacia", "desde",
            "donde", "cuando", "quien", "cual", "cuales", "cada", "todo", "toda", "todos", "todas",
            "unidad", "materia", "cátedra", "catedra", "programa", "criterio", "logro", "estudiante",
            "aplica", "realiza", "evaluar", "evaluacion", "evaluación", "tema"
        }
        key_terms = [w.capitalize() for w in words if w.lower() not in stopwords]
        # Términos únicos preservando orden
        seen = set()
        unique_terms = []
        for t in key_terms:
            if t.lower() not in seen:
                seen.add(t.lower())
                unique_terms.append(t)

        return {
            "subject": subject,
            "unit": unit,
            "topic_title": topic_title,
            "raw_content": raw_content,
            "sentences": sentences,
            "unique_terms": unique_terms,
            "format_req": format_req,
            "question_count": question_count,
            "question_type": question_type,
            "simulation_focus": simulation_focus,
            "scenario_depth": scenario_depth,
            "problem_dynamic": problem_dynamic,
            "evidence_type": evidence_type,
            "case_nature": case_nature,
            "moment2_closure": moment2_closure,
            "custom_original_context": custom_original_context,
            "custom_what_if_challenge": custom_what_if_challenge,
            "custom_questions": custom_questions,
            "scenario_custom_title": scenario_custom_title,
            "custom_problem_narrative": custom_problem_narrative,
            "custom_problem_tasks": custom_problem_tasks,
            "biblio_style": biblio_style,
            "thematic_content": thematic_content,
            "bibliography": bibliography,
            "scenario_perspective": scenario_perspective
        }

    @classmethod
    def synthesize_tool(cls, user_prompt: str) -> Dict[str, Any]:
        """Genera la especificación completa de la herramienta evaluativa adaptada a la materia y unidad."""
        ctx = cls.parse_curriculum_context(user_prompt)
        fmt = ctx["format_req"]

        if fmt == "cuestionario":
            return cls._synthesize_quiz(ctx)
        elif fmt == "problema":
            return cls._synthesize_problem(ctx)
        else:
            return cls._synthesize_simulation(ctx)

    # =========================================================================
    # SÍNTESIS DE CUESTIONARIOS CONFIGURABLES BASADOS EN FALACIAS Y AUTORES
    # =========================================================================
    @classmethod
    def _synthesize_quiz(cls, ctx: Dict[str, Any]) -> Dict[str, Any]:
        from core.discipline_detector import detect_discipline
        subject = ctx["subject"]
        unit = ctx["unit"]
        topic = ctx["topic_title"]
        q_count = ctx["question_count"]
        q_type = ctx["question_type"]
        biblio_style = ctx.get("biblio_style", "conceptual")
        thematic_txt = ctx.get("thematic_content") or ctx.get("raw_content", "")
        biblio_txt = ctx.get("bibliography", "")
        sentences = ctx["sentences"] or [thematic_txt]
        terms = ctx["unique_terms"] or ["Conceptos Fundamentales", "Principios de Cátedra", "Métodos", "Modelos"]

        disc = detect_discipline(subject, topic, thematic_txt, biblio_txt)
        logger.info(f"Synthesizer Quiz detectó disciplina '{disc}' para '{subject}' (preguntas: {q_count}, tipo: {q_type})")

        # Extraer autores de la bibliografía cargada para citas en rationale
        biblio_lines = [b.strip() for b in biblio_txt.splitlines() if len(b.strip()) > 5]
        extracted_authors = []
        for bl in biblio_lines:
            author_match = re.match(r"^([A-ZÁÉÍÓÚÑ][a-záéíóúñA-ZÁÉÍÓÚÑ\s,\.&]+?)(?:\s*\(\d{4}\)|:|\.)", bl)
            if author_match:
                extracted_authors.append(author_match.group(1).strip())
            else:
                extracted_authors.append(bl[:40].strip())
        top_author = extracted_authors[0] if extracted_authors else "Bibliografía Obligatoria de Cátedra"

        questions: List[Dict[str, Any]] = []

        # Bancos disciplinarmente calibrados con distractores basados en falacias habituales
        if disc == "comunicacion_medios":
            quiz_bank = [
                {
                    "question": "¿Cuál es la diferencia conceptual determinante entre desinformación deliberada ('fake news') y error periodístico involuntario?",
                    "options": [
                        "La intencionalidad dolosa y planificada de inducir a error al público para obtener rédito político o económico, frente a la falla metodológica de contrastación sin dolo de fraude.",
                        "(Falacia de equiparación): Todo dato o afirmación inexacta publicada en un medio califica automáticamente como fake news, con prescindencia absoluta de la intención del emisor.",
                        "(Falacia subjetivista): La distinción radica en la opinión del receptor: si el público se siente engañado existe fake news, aunque los hechos hayan sido verificados rigurosamente.",
                        "(Falacia tecnológica): Las noticias falsas son exclusivas de algoritmos generativos y bots, mientras que el contenido redactado por periodistas humanos nunca califica como desinformación."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. Conforme a {top_author} y los estándares de cátedra, la desinformación deliberada exige dolo e intención de engaño preconcebido. El distractor 2 comete la falacia de equiparación habitual entre mala praxis metodológica y fraude informativo sistemático."
                },
                {
                    "question": f"Según la doctrina de verificación y lealtad hacia la ciudadanía en {subject}, ¿cuál es el principio fundante de la disciplina de verificación?",
                    "options": [
                        "El compromiso con la verdad y la lealtad prioritaria hacia los ciudadanos mediante un método científico, transparente y sistemático de comprobación de hechos independiente de sesgos personales.",
                        "(Falacia de inmediatez): La primacía de la velocidad digital por sobre el chequeo, asumiendo que las rectificaciones posteriores compensan el impacto del error inicial.",
                        "(Falacia de falso equilibrio / 'bothsidesism'): Otorgar idéntico espacio y credibilidad a dos versiones enfrentadas aun cuando una de ellas carezca por completo de sustento fáctico.",
                        "(Falacia de autoridad ciega): Considerar verídica cualquier aseveración emitida por un vocero o documento oficial sin requerir validación cruzada independiente."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. {top_author} postula que la esencia del periodismo es una disciplina de verificación cuyo pacto fundante es con la verdad de los hechos y la ciudadanía. El distractor 3 refleja la falacia de falso equilibrio ('bothsidesism'), donde equiparar hechos comprobados con desinformación degrada el rigor profesional."
                },
                {
                    "question": "En el análisis de la economía de la atención y periodismo digital, ¿por qué el clickbait sistemático vulnera la deontología profesional?",
                    "options": [
                        "Porque quiebra la promesa informativa del titular frustrando la expectativa del lector para monetizar tráfico vacuo, sacrificando la credibilidad institucional por rentabilidad efímera.",
                        "(Falacia instrumental): El clickbait es una técnica comercial legítima y neutral que no afecta el compromiso ético si el cuerpo de la nota contiene datos ciertos.",
                        "(Falacia de exención algorítmica): La responsabilidad de los titulares engañosos recae únicamente en los motores de búsqueda y plataformas que premian el tráfico.",
                        "(Falacia de inocuidad): El uso de anzuelos emocionales o interrogaciones engañosas es inocuo y no desgasta la confianza pública en el medio."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. Conforme a la bibliografía de {subject} ({top_author}), el clickbait pervierte el contrato de lectura y erosiona el capital más valioso de un medio: la confianza de la comunidad. Los distractores 2 y 3 expresan falacias utilitaristas frecuentes que el estudiante universitario debe deconstruir."
                },
                {
                    "question": "¿Cómo se articula el principio de libertad de expresión frente a la responsabilidad ulterior al difundir documentos apócrifos en entornos digitales?",
                    "options": [
                        "La prohibición de censura previa convive con responsabilidades civiles y deontológicas ulteriores por la difusión de acusaciones o documentos falsos no chequeados.",
                        "(Falacia de inmunidad absoluta): La libertad de expresión ampara la difusión de cualquier material recibido en redes, exonerando al periodista de verificar su autenticidad.",
                        "(Falacia de blindaje con condicionales): El empleo del tiempo potencial ('habría ocurrido') inmuniza deontológica y legalmente al comunicador frente a la falsedad del documento.",
                        "(Falacia de reserva anónima indiscriminada): El secreto profesional autoriza a publicar imputaciones graves anónimas sin realizar comprobación empírica independiente."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. La doctrina de {top_author} y la jurisprudencia constitucional señalan que la ausencia de censura previa no equivale a irresponsabilidad ulterior. Escudarse en potenciales (distractor 3) es una falacia retórica rechazada por los códigos deontológicos de prensa."
                },
                {
                    "question": "Respecto al fenómeno del 'framing' (encuadre discursivo) y los algoritmos de polarización en redes sociales, ¿cuál es el deber profesional del comunicador?",
                    "options": [
                        "Contextualizar con rigor metodológico los datos, evitando el sesgo de confirmación y desarmando activamente las cámaras de eco que distorsionan la deliberación pública.",
                        "(Falacia de neutralidad pasiva): Limitarse a replicar las tendencias virales de los algoritmos sin aportar contexto, asumiendo que la métrica refleja objetivamente la realidad.",
                        "(Falacia reduccionista): Atribuir la desinformación exclusivamente a la credulidad de los usuarios, obviando la arquitectura de incentivos de las plataformas digitales.",
                        "(Falacia de resignación técnica): Considerar imposible el fact-checking en plataformas masivas y abandonar los protocolos de verificación ante la velocidad viral."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. En la teoría de la comunicación y el chequeo de datos ({top_author}), el comunicador debe contrarrestar la fragmentación informativa contextualizando con rigor empírico y honestidad intelectual."
                }
            ]
        elif disc == "derecho_penal":
            quiz_bank = [
                {
                    "question": "En el análisis dogmático penal, ¿cuál es la diferencia sustancial entre subsunción típica formal y antijuridicidad material?",
                    "options": [
                        "La tipicidad describe la conducta abstracta, pero la antijuridicidad evalúa si medió una causa de justificación (ej. estado de necesidad) que descarte el disvalor del acto.",
                        "(Falacia de subsunción ciega): Toda conducta que encuadre en el tipo penal abstracto es automáticamente antijurídica y punible sin excepciones.",
                        "(Falacia de insignificancia absoluta): La escasa cuantía patrimonial extingue la tipicidad de origen sin requerir ponderación de bienes jurídicos.",
                        "(Falacia punitiva): El derecho penal debe sancionar con idéntico rigor la sustracción de alimentos por inanición que el desapoderamiento con dolo de lucro."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. Conforme al Código Penal y {top_author}, una acción típica puede estar justificada por estado de necesidad (Art. 34 inc. 3 CP) donde la tutela de la vida prima sobre la propiedad de bagatela."
                },
                {
                    "question": f"¿Qué requisitos dogmáticos exige la doctrina de {subject} para admitir el estado de necesidad justificante?",
                    "options": [
                        "Un peligro actual o inminente, ajeno a la voluntad del autor, insalvable por otros medios menos lesivos y donde el bien salvaguardado sea de mayor jerarquía que el dañado.",
                        "(Falacia subjetivista): La sola creencia íntima del imputado de hallarse en necesidad basta para justificar el hecho, sin ponderar la jerarquía de los bienes.",
                        "(Falacia de proporcionalidad matemática): El valor patrimonial del bien afectado debe ser equivalente exacto al daño evitado.",
                        "(Falacia procedimental): El estado de necesidad solo puede alegarse en juicio oral ordinario y nunca habilita el sobreseimiento previo en sede de instrucción."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. La doctrina de {top_author} exige peligro real e inminente y subsidiariedad insalvable. Los distractores incurren en confusiones procedimentales y subjetivistas comunes."
                }
            ]
        elif disc == "fisica_ingenieria":
            quiz_bank = [
                {
                    "question": "En el análisis pericial de frenado vehicular, ¿cómo influye el estado del asfalto (seco vs. mojado) en la desaceleración y distancia de detención?",
                    "options": [
                        "El coeficiente de rozamiento neumático-calzada (μ) se reduce a la mitad sobre asfalto mojado, duplicando la distancia de frenado mecánico para una misma velocidad inicial.",
                        "(Falacia de frenado constante): La distancia de detención depende exclusivamente del sistema de frenos del vehículo y no del estado de la calzada.",
                        "(Falacia lineal de velocidad): Si se duplica la velocidad de marcha, la distancia de frenado mecánico se duplica de forma directamente proporcional.",
                        "(Falacia de masa): Los vehículos de mayor masa siempre requieren una distancia de frenado sustancialmente menor por el aumento de la fuerza normal."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. La aceleración de frenado es a = μ·g. La distancia cinemática es d = v² / (2·μ·g), dependiendo cuadráticamente de la velocidad inicial y linealmente de la adherencia μ."
                }
            ]
        elif disc == "matematica_finanzas":
            quiz_bank = [
                {
                    "question": "En la evaluación financiera entre pago al contado con descuento vs. financiamiento en cuotas fijas, ¿qué principio metodológico debe aplicarse?",
                    "options": [
                        "Descontar el flujo de fondos futuro al Valor Actual Neto (VAN) incorporando la tasa de inflación mensual esperada y el costo de oportunidad del dinero.",
                        "(Falacia de ilusión nominal): Sumar aritméticamente el valor nominal de las cuotas futuras y compararlo directamente contra el precio de contado.",
                        "(Falacia de tasa cero): Asumir que toda cuota 'sin interés' representa automáticamente una ventaja económica frente a cualquier descuento por pago contado.",
                        "(Falacia de inflación estática): Considerar que la tasa de inflación mensual solo afecta al salario pero no erosiona el valor real de las cuotas fijas adeudadas."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. Conforme a {top_author}, la suma directa de cuotas futuras incurre en la falacia de ilusión nominal, ignorando que el dinero pierde poder adquisitivo en contextos inflacionarios."
                }
            ]
        else:  # general_contextual
            ref_sentence = sentences[0] if sentences else topic
            quiz_bank = [
                {
                    "question": f"En el marco de los contenidos fundamentales de {subject}, ¿cuál de las siguientes proposiciones formula con mayor rigor epistemológico los principios de la cátedra?",
                    "options": [
                        f"{ref_sentence.rstrip('.')}, constituyendo un principio teórico validado y articulado orgánicamente con los objetivos de la cátedra.",
                        "(Falacia de Inversión Causal): Los efectos empíricos determinan de forma retroactiva la validez intrínseca de los postulados epistemológicos.",
                        "(Falacia Reduccionista Unifactorial): La totalidad de los fenómenos pueden explicarse mediante una sola variable prescindiendo de las condiciones teóricas.",
                        "(Falacia de Falsa Exención Práctica): En la práctica profesional no rigen los criterios metodológicos ni las restricciones teóricas de la bibliografía de cátedra."
                    ],
                    "correct_index": 0,
                    "rationale": f"Opción 1 correcta. Concuerda con la formulación teórica de {subject} ({top_author}). Los distractores 2, 3 y 4 representan las falacias habituales de reduccionismo y exención práctica que contradicen el método de cátedra."
                }
            ]

        # Construir la lista de preguntas según question_count y question_type
        for i in range(q_count):
            q_id = f"q{i+1}"
            core_term = terms[i % len(terms)]
            next_term = terms[(i + 1) % len(terms)]

            item_type = q_type
            if q_type == "mixto":
                item_type = "opcion_multiple" if i % 2 == 0 else "desarrollo"

            clean_topic_phrase = f"con {topic.lower()}" if topic and len(topic) <= 45 else "con los contenidos de la cátedra"

            if item_type == "desarrollo":
                if biblio_style == "autoral":
                    q_text = f"Conforme a la bibliografía obligatoria ({top_author}) de {subject}, analiza y fundamenta la relevancia conceptual de '{core_term}' en relación {clean_topic_phrase}. ¿De qué manera la tesis de los autores sustenta este principio y qué falacias habituales deben evitarse en su aplicación?"
                    g_text = f"El estudiante debe explicar la definición precisa de {core_term}, contrastarla con la tesis de {top_author} y argumentar con rigor conceptual identificando las confusiones comunes de aprendizaje."
                else:
                    q_text = f"En el marco de {subject}, analiza y fundamenta la relevancia conceptual de '{core_term}' en relación {clean_topic_phrase}. ¿De qué manera este principio se aplica a situaciones concretas y qué inconsistencias metodológicas deben sortearse según los contenidos de la cátedra?"
                    g_text = f"El estudiante debe explicar la definición precisa de {core_term}, su articulación con {next_term.lower()} y argumentar con rigor conceptual basándose en los apuntes de la unidad."

                questions.append({
                    "id": q_id,
                    "type": "desarrollo",
                    "question": q_text,
                    "guidelines": g_text,
                    "expected_concepts": [core_term.lower(), next_term.lower(), subject.lower(), "fundamentación", "metodología"]
                })
            elif item_type == "verdadero_falso":
                bank_item = quiz_bank[i % len(quiz_bank)]
                is_true = (i % 2 == 0)
                if is_true:
                    clean_opt = bank_item['options'][0].rstrip('.')
                    statement = f"Afirmación: '{clean_opt}.'"
                    correct_idx = 0
                    rationale = f"Verdadero: El enunciado concuerda estrictamente con los contenidos curriculares y criterios de {top_author}."
                else:
                    fallacy_opt = bank_item['options'][1].rstrip('.')
                    statement = f"Afirmación: '{fallacy_opt}.'"
                    correct_idx = 1
                    rationale = f"Falso: Constituye una falacia conceptual habitual que vulnera el rigor metodológico según la bibliografía de cátedra ({top_author})."

                questions.append({
                    "id": q_id,
                    "type": "opcion_multiple",
                    "question": statement,
                    "options": [
                        f"Verdadero: Concuerda con la formulación conceptual y los criterios de {top_author}.",
                        f"Falso: Incurre en una falacia conceptual que contradice los principios de la cátedra."
                    ],
                    "correct_index": correct_idx,
                    "rationale": rationale
                })
            else:  # opcion_multiple
                bank_item = quiz_bank[i % len(quiz_bank)]
                questions.append({
                    "id": q_id,
                    "type": "opcion_multiple",
                    "question": bank_item["question"],
                    "options": bank_item["options"],
                    "correct_index": bank_item["correct_index"],
                    "rationale": bank_item["rationale"]
                })

        return {
            "title": f"Cuestionario Formativo y Sumativo: {subject} - {unit}",
            "format": "cuestionario",
            "instructions": f"Responde las siguientes {q_count} preguntas estructuradas sobre {topic}. Cada distractor evalúa tu capacidad para discernir entre fundamentos rigurosos y falacias conceptuales habituales de la disciplina.",
            "narrative": f"Instrumento formativo calibrado en Taxonomía de Bloom Nivel 2 (Comprender) y Nivel 4 (Analizar) sobre {subject} ({unit}: {topic}). Diseñado para diagnosticar adquisiciones conceptuales sólidas y prevenir confusiones comunes sustentadas en la bibliografía de cátedra ({top_author}).",
            "content_payload": {
                "question_format": q_type,
                "question_count": len(questions),
                "questions": questions
            },
            "bloom_level": "Comprender / Analizar (Nivel 2 y 4)",
            "competencies": [
                f"dominio_conceptual_{subject.lower().replace(' ', '_')}",
                "discriminacion_falacias_metodologicas",
                "transferencia_criterios_catedra"
            ]
        }

    # =========================================================================
    # SÍNTESIS DE PROBLEMAS SITUADOS MULTIDISCIPLINARES (CASOS REALES)
    # =========================================================================
    @classmethod
    def _synthesize_problem(cls, ctx: Dict[str, Any]) -> Dict[str, Any]:
        subject = ctx["subject"]
        unit = ctx["unit"]
        topic = ctx["topic_title"]
        terms = ctx["unique_terms"] or ["Variable A", "Variable B", "Parámetro C", "Indicador D"]
        content = ctx["raw_content"]

        problem_dynamic = ctx.get("problem_dynamic", "dos_tiempos")
        evidence_type = ctx.get("evidence_type", "auto")
        case_nature = ctx.get("case_nature", "documented")
        moment2_closure = ctx.get("moment2_closure", "ai_contrast")

        primary_text = (subject + " " + topic).lower()
        secondary_text = (primary_text + " " + content).lower()

        # Detección disciplinar ponderada precisa (evita falsos positivos legales)
        from core.discipline_detector import detect_discipline
        thematic_txt = ctx.get("thematic_content") or content
        biblio_txt = ctx.get("bibliography", "")
        disc = detect_discipline(subject, topic, thematic_txt, biblio_txt)

        is_legal = (disc == "derecho_penal")
        is_physics = (disc == "fisica_ingenieria")
        is_math = (disc == "matematica_finanzas")
        is_chemistry = (disc == "quimica_farmacia")
        is_media = (disc == "comunicacion_medios")
        is_history = (disc == "historia_sociedad")
        is_stats = (disc == "metodologia_estadistica")

        # ---------------------------------------------------------------------
        # 1. CASO DE DERECHO / ABOGACÍA / PENAL (VIDA COTIDIANA / HURTO FAMÉLICO)
        # ---------------------------------------------------------------------
        if is_legal:
            problem_type = "legal_case"
            evidence_attachment = {
                "type": "case_file",
                "title": "Actuaciones Policiales, Ficha Médica y Sumario Penal",
                "items": [
                    {"documento": "Acta Policial de Aprehensión", "detalle": "Aprehensión en vía pública frente a verdulería. Secuestro de una (1) manzana sustraída de cajón exterior. Sin violencia ni fuerza en las cosas.", "foja": "Fs. 1-2"},
                    {"documento": "Certificado Médico de Guardia", "detalle": "Examen clínico de urgencia: Paciente con hipoglucemia severa, debilidad extrema y sintomatología clínica de 5 días continuos de ayuno forzado.", "foja": "Fs. 3"},
                    {"documento": "Registro Nacional de Reincidencia", "detalle": "Informe de antecedentes: Cero (0) condenas computables ni causas abiertas. Situación de desamparo socioeconómico crítico.", "foja": "Fs. 4"},
                    {"documento": "Declaración Espontánea en Sumario", "detalle": "'No tenía dinero ni para pan. Llevo casi una semana sin comer y la desesperación me ganó; no pretendía causar daño a nadie.'", "foja": "Fs. 5"}
                ]
            }
            guiding_tasks = [
                "1. Tipicidad y Antijuridicidad: Analiza la adecuación típica preliminar bajo la figura de hurto simple (Art. 162 CP) frente a la eximente de estado de necesidad justificante (Art. 34 inc. 3 CP).",
                "2. Ponderación de Bienes Jurídicos: Contrasta el principio de insignificancia (delito de bagatela / escasa entidad patrimonial del objeto) frente a la tutela prioritaria de la vida y subsistencia humana.",
                "3. Atenuantes, Agravantes y Conducta Procesal: Evalúa la carencia de resistencia física, la ausencia de dolo de enriquecimiento lucrativo y el impacto de la vulnerabilidad socioeconómica del imputado.",
                "4. Dictamen Fiscal y Resolución del Caso: Redacta tu fundamentación y propuesta decisoria como fiscal a cargo (solicitud de sobreseimiento total, criterio de oportunidad o derivación a asistencia social)."
            ]
            documented_outcome = "En la doctrina penal y jurisprudencia comparada consolidada, este caso configura un típico supuesto de 'hurto famélico' amparado por el estado de necesidad justificante (Art. 34 inc. 3 del Código Penal), donde el bien jurídico de la vida y la integridad física prima de forma indiscutible sobre la propiedad privada de bagatela. Los tribunales disponen el sobreseimiento total del imputado por ausencia de antijuridicidad y dan intervención urgente a los servicios de asistencia social del Estado."
            context_desc = f"Caso penal y deontológico situado en {subject} ({unit}). Dilema de adecuación típica, estado de necesidad y garantías constitucionales en torno a {topic}."

            title = f"Problema Situado de Derecho: El Hurto Famélico y el Dilema de Imputación ({topic})"
            narrative = "Una persona roba 1 manzana en una verdulería, es atrapada por la policía, no ofrece resistencia y ante el fiscal alega llevar 5 días sin comer. Analiza el expediente policial y médico, evalúa atenuantes y eximentes según el Código Penal y fundamenta tu dictamen fiscal de resolución abierta."
            bloom_level = "Evaluar / Juzgar (Nivel 5 y 6)"
            competencies = ["tipificacion_penal", "ponderacion_bienes_juridicos", "estado_necesidad_justificante", "dictamen_fiscal_fundado"]

        # ---------------------------------------------------------------------
        # 2. CASO DE FÍSICA / DINÁMICA / CINEMÁTICA COTIDIANA (PERITAJE VIAL)
        # ---------------------------------------------------------------------
        elif is_physics:
            problem_type = "physics_case"
            evidence_attachment = {
                "type": "sensor_measurements",
                "title": "Acta Pericial Accidentológica y Telemetría Vial",
                "items": [
                    {"parametro": "Huella de Frenado Efectivo (d_frenado)", "sensor": "Relevamiento planimétrico calzada", "valor_registrado": "21.5", "unidad": "metros", "incertidumbre": "± 0.2 m"},
                    {"parametro": "Coeficiente Rozamiento Asfalto Húmedo (μ_mojado)", "sensor": "Péndulo de fricción británico", "valor_registrado": "0.35", "unidad": "adimensional", "incertidumbre": "± 0.02"},
                    {"parametro": "Coeficiente Rozamiento Asfalto Seco (μ_seco)", "sensor": "Péndulo de fricción británico", "valor_registrado": "0.70", "unidad": "adimensional", "incertidumbre": "± 0.03"},
                    {"parametro": "Tiempo Percepción-Reacción Repartidor (t_R)", "sensor": "Estándar pericial vial", "valor_registrado": "0.80", "unidad": "segundos", "incertidumbre": "± 0.1 s"},
                    {"parametro": "Velocidad Máxima Reglamentaria en Cruce", "sensor": "Señalización vial urbana", "valor_registrado": "40.0", "unidad": "km/h", "incertidumbre": "Límite legal"}
                ]
            }
            guiding_tasks = [
                "1. Modelado Dinámico y Desaceleración: Plantea el balance de fuerzas durante el bloqueo y calcula la desaceleración máxima por rozamiento (a = μ · g, con g = 9.8 m/s²) para calzada húmeda y seca.",
                "2. Cinemática Reconstructiva: A partir del teorema del trabajo y la energía o ecuaciones horarias de MRUV, calcula la velocidad exacta del motovehículo (en m/s y km/h) al momento de iniciar el frenado.",
                "3. Distancia Total de Detención: Calcula la distancia recorrida en el tiempo de reacción (d_R = v_0 · t_R) y determina la distancia total requerida para frenar por completo.",
                "4. Dictamen Pericial Concluyente: Determina si el conductor violó la velocidad máxima reglamentaria y concluye si en condiciones de asfalto seco habría evitado el impacto ante el cruce peatonal."
            ]
            documented_outcome = "El informe pericial accidentológico oficial determinó que la moto circulaba a 44.2 km/h (excediendo el límite reglamentario de 40 km/h). Con asfalto mojado (μ = 0.35), la distancia total de detención fue de 31.3 m (9.8 m de reacción + 21.5 m de frenado), lo que provocó el choque. Si hubiese circulado a la velocidad reglamentaria de 40 km/h sobre asfalto seco (μ = 0.70), la distancia total habría sido de apenas 17.9 m, logrando detenerse con total holgura antes de la senda peatonal."
            context_desc = f"Caso de peritaje físico reconstructivo situado en {subject} ({unit}). Cinemática y dinámica aplicadas a siniestro vial cotidiano en {topic}."

            title = f"Problema Situado de Física: Peritaje Vial de Frenado de Emergencia ({topic})"
            narrative = "Un repartidor en moto frena de emergencia ante un cruce peatonal sobre asfalto mojado dejando una huella de 21.5 m. Aplica las leyes de dinámica y cinemática, modela el coeficiente de rozamiento húmedo vs. seco y emite tu dictamen pericial reconstructivo."
            bloom_level = "Analizar / Evaluar (Nivel 4 y 5)"
            competencies = ["modelado_fisico_dinamico", "calculo_pericial_cinematico", "analisis_adherencia_rozamiento", "dictamen_tecnico"]

        # ---------------------------------------------------------------------
        # 3. CASO DE MATEMÁTICAS / FINANZAS COTIDIANAS (CUOTAS VS CONTADO)
        # ---------------------------------------------------------------------
        elif is_math:
            problem_type = "math_finance_case"
            evidence_attachment = {
                "type": "data_matrix",
                "title": "Ficha de Oferta Comercial y Parámetros Financieros",
                "items": [
                    {"parametro": "Precio de Lista Nominal", "valor": "$600.000", "unidad": "ARS", "observacion": "Precio fijado por el comercio"},
                    {"parametro": "Opción A: Pago Contado Efectivo / Débito", "valor": "$480.000", "unidad": "ARS", "observacion": "20% de descuento directo en 1 pago"},
                    {"parametro": "Opción B: Plan 12 Cuotas Fijas", "valor": "12 cuotas de $50.000", "unidad": "ARS/mes", "observacion": "Suma nominal $600.000"},
                    {"parametro": "Tasa de Inflación Mensual Proyectada", "valor": "4.0%", "unidad": "% mensual", "observacion": "Estimación constante IPC"},
                    {"parametro": "Rendimiento Mensual de Ahorro / Inversión", "valor": "3.5%", "unidad": "% mensual", "observacion": "Costo de oportunidad del capital"}
                ]
            }
            guiding_tasks = [
                "1. Modelado del Valor Presente Real: Aplica la fórmula de actualización por inflación para calcular el valor presente descontado de cada una de las 12 cuotas de $50.000 y suma su valor total actual.",
                "2. Tasa Implícita de la Financiación: Determina la Tasa Efectiva Mensual (TEM) y Tasa Efectiva Anual (TEA) que el comercio cobra implícitamente al comparar el precio contado ($480.000) con las 12 cuotas.",
                "3. Modelo de Rendimiento por Costo de Oportunidad: Simula qué ocurriría si la familia conserva los $480.000 en un instrumento al 3.5% mensual y extrae mensualmente los $50.000 de cada cuota.",
                "4. Dictamen Financiero y Punto de Indiferencia: Dictamina fundada y numéricamente cuál es la decisión financiera óptima para la familia e indica cuál es la tasa de inflación mensual umbral que vuelve indiferente ambas opciones."
            ]
            documented_outcome = "El cálculo del Valor Actual Neto (VAN) de las 12 cuotas con inflación del 4% mensual da un valor presente de $469.250, que ya es inferior a los $480.000 del contado. Además, si la familia mantiene los $480.000 colocados al 3.5% mensual y paga las cuotas debitando capital e intereses, al cabo de los 12 meses cancela la totalidad de la deuda y le queda un saldo favorable residual de más de $22.000. Por lo tanto, la resolución financiera óptima y documentada es optar por las 12 cuotas fijas, ya que la inflación y el rendimiento del capital licúan el costo real del plan."
            context_desc = f"Caso de toma de decisiones financieras cotidianas situado en {subject} ({unit}). Modelado matemático, tasas de descuento y análisis de oportunidad en {topic}."

            title = f"Problema Situado de Finanzas Cotidianas: 12 Cuotas Fijas vs. Contado con Descuento ({topic})"
            narrative = "Una familia debe comprar una heladera familiar: le ofrecen $600.000 en 12 cuotas fijas de $50.000 o $480.000 al contado (20% off). Con una inflación proyectada del 4% mensual, modela el valor presente, evalúa el costo de oportunidad y emite tu recomendación financiera."
            bloom_level = "Analizar / Evaluar (Nivel 4 y 5)"
            competencies = ["calculo_financiero_van", "analisis_inflacionario", "costo_oportunidad_capital", "toma_decisiones_cuantitativa"]

        # ---------------------------------------------------------------------
        # 4. CASO DE QUÍMICA COTIDIANA / SEGURIDAD TOXICOLÓGICA (LAVANDINA + ÁCIDO)
        # ---------------------------------------------------------------------
        elif is_chemistry:
            problem_type = "chemistry_safety_case"
            evidence_attachment = {
                "type": "data_matrix",
                "title": "Ficha Técnica de Reactivos y Parámetros del Recinto Doméstico",
                "items": [
                    {"parametro": "Dimensiones del Baño (Ambiente Cerrado)", "valor": "2.0 m x 1.8 m x 2.4 m", "unidad": "m", "detalle": "Volumen total de aire: 8.64 m³ sin ventilación forzada"},
                    {"parametro": "Solución Comercial de Lavandina (NaClO)", "valor": "500 mL al 5.0% p/v", "unidad": "mL / %", "detalle": "Concentración de hipoclorito de sodio (PM: 74.44 g/mol)"},
                    {"parametro": "Desincrustante Sarricida (HCl - Ácido Muriático)", "valor": "250 mL al 18.0% p/v", "unidad": "mL / %", "detalle": "Solución acuosa de cloruro de hidrógeno (PM: 36.46 g/mol)"},
                    {"parametro": "Límite de Exposición Inmediatamente Peligroso (IDLH Cl2)", "valor": "10.0 ppm (~29.0 mg/m³)", "unidad": "ppm", "detalle": "Norma NIOSH/OSHA de toxicidad respiratoria aguda aguda"},
                    {"parametro": "Reacción Redox Balanceada", "valor": "NaClO + 2 HCl -> Cl2(g) + NaCl + H2O", "unidad": "estequiometría", "detalle": "Desprendimiento violento de gas cloro a temperatura ambiente"}
                ]
            }
            guiding_tasks = [
                "1. Balance Químico y Reactivo Limitante: Calcula los moles iniciales de NaClO y HCl en las cantidades mezcladas y determina justificadamente cuál actúa como reactivo limitante y cuál en exceso.",
                "2. Cuantificación de Gas Cloro Liberado: Calcula la masa en gramos y el volumen en litros de gas cloro (Cl2, PM: 70.90 g/mol) desprendido a 20 °C y 1 atm (usando la ley de gases ideales P·V = n·R·T).",
                "3. Concentración Ambiental y Toxicología: Determina la concentración resultante de Cl2 en mg/m³ dentro del baño cerrado de 8.64 m³ y compárala con el límite IDLH explicando los síntomas fisiológicos esperables.",
                "4. Protocolo de Emergencia y Remediación Doméstica: Detalla el procedimiento inmediato de primeros auxilios para la persona expuesta y las normas de seguridad química para neutralizar y descartar la mezcla residual."
            ]
            documented_outcome = "El cálculo estequiométrico revela que 500 mL de lavandina al 5% p/v aportan 0.336 moles de NaClO, mientras que 250 mL de ácido muriático al 18% p/v aportan 1.234 moles de HCl. El NaClO es el reactivo limitante absoluto. La reacción genera 0.336 moles de Cl2 gaseoso, equivalentes a 23.8 gramos (8.08 litros a 20 °C). En el volumen de 8.64 m³ del baño cerrado, esto produce una concentración atmosférica letal de aproximadamente 2.750 mg/m³ (cerca de 950 ppm), lo cual supera en casi 100 veces el umbral IDLH (10 ppm), provocando edema pulmonar inmediato y quemaduras químicas en vías aéreas si no hay evacuación instantánea."
            context_desc = f"Caso de toxicología química doméstica situado en {subject} ({unit}). Estequiometría, gases ideales y protocolos de bioseguridad en {topic}."

            title = f"Problema Situado de Química: Accidente Doméstico por Mezcla de Lavandina y Ácido Muriático ({topic})"
            narrative = "Durante la limpieza de un baño cerrado de 8.64 m³, una persona mezcla 500 mL de lavandina (NaClO 5%) con 250 mL de ácido muriático (HCl 18%). Calcula estequiométricamente el gas cloro liberado, evalúa la concentración tóxica generada y define el protocolo de emergencia médica."
            bloom_level = "Analizar / Aplicar (Nivel 4 y 5)"
            competencies = ["estequiometria_reacciones_redox", "calculo_gases_ideales", "toxicologia_ambiental", "seguridad_quimica_hogar"]

        # ---------------------------------------------------------------------
        # 5. CASO DE COMUNICACIÓN SOCIAL Y CRISIS MEDIÁTICA
        # ---------------------------------------------------------------------
        elif is_media:
            problem_type = "media_case"
            evidence_attachment = {
                "type": "documentary_dossier" if evidence_type in ("auto", "dossier_medios") else evidence_type,
                "title": "Dossier Documental de Prensa, Redes y Declaraciones Públicas",
                "items": [
                    {"medio": "Cadena de Noticias 24h", "registro": f"Alerta 'Breaking News' difundiendo versión no contrastada sobre {topic} con alta viralidad y tono de alarma.", "audiencia": "2.8 millones de televidentes simultáneos."},
                    {"medio": "Plataforma X / Tendencias", "registro": f"Viralización de fragmentos sacados de contexto bajo el hashtag #{topic[:15].replace(' ', '')} con polarización comunitaria.", "audiencia": "Más de 60.000 menciones por hora."},
                    {"medio": "Comunicado de Vocería Oficial", "registro": "Reclamo formal de derecho a réplica y exigencia de rectificación ante afirmaciones erróneas.", "audiencia": "Difusión institucional restringida."}
                ]
            }
            guiding_tasks = [
                f"1. Diagnóstico del Ecosistema y Encuadre: Analiza el framing (encuadre discursivo) instalado en los medios y la velocidad de propagación de la versión errónea sobre {topic}.",
                "2. Evaluación Deontológica y Fuentes: Determina qué estándares de chequeo de datos y principios éticos fueron vulnerados en la cobertura inicial.",
                "3. Estrategia de Comunicación y Vocería: Diseña el plan de respuesta y gestión de crisis (mensajes clave, canales de difusión y voceros autorizados) fundamentando con teoría de la cátedra.",
                "4. Contraste con el Hecho Real Documentado: Compara tu estrategia con la resolución real adoptada por las organizaciones en este caso empírico, evaluando su impacto en la credibilidad."
            ]
            documented_outcome = "En la práctica profesional documentada, la institución emitió una fe de erratas transparente, transmitió una conferencia de prensa con documentación auditada en vivo y abrió un panel de fact-checking multiplataforma, logrando mitigar la toxicidad del ecosistema y recuperar la credibilidad comunitaria."
            context_desc = f"Caso empírico de gestión mediática y deontología periodística en {subject} ({unit}). Dilema de inmediatez vs verificación en torno a {topic}."

            title = f"Problema Situado de Comunicación: Crisis Mediática y Agenda en {topic}"
            narrative = f"La cátedra de {subject} presenta un caso real de crisis de comunicación en {unit} ({topic}). Analiza el dossier de prensa y redes, diseña tu estrategia de respuesta y contrástala con la resolución real documentada."
            bloom_level = "Evaluar / Crear (Nivel 5 y 6)"
            competencies = ["gestion_crisis_comunicacion", "analisis_agenda_setting", "deontologia_periodistica", "planificacion_estrategica"]

        # ---------------------------------------------------------------------
        # 6. CASO HISTÓRICO CON CONTRASTE FÁCTICO DOCUMENTADO
        # ---------------------------------------------------------------------
        elif is_history:
            problem_type = "historical_case"
            evidence_attachment = {
                "type": "sources_chronology" if evidence_type in ("auto", "fuentes_cronologia") else evidence_type,
                "title": "Ficha de Fuentes Primarias y Cronología de Actores Documentados",
                "items": [
                    {"fecha_actor": "Bando Oficial / Cabildo", "fuente": f"Convocatoria de emergencia ante la crisis de {topic}: se declara el cese de mandatos y se exige pronunciamiento capitular.", "impacto": "Movilización cívica en la plaza mayor e incertidumbre institucional."},
                    {"fecha_actor": "Comandancias Militares Urbanas", "fuente": "Pronunciamiento conjunto de oficiales: compromiso de no reprimir a los vecinos movilizados y fidelidad condicional a la soberanía comunitaria.", "impacto": "Quiebre del monopolio coercitivo de la autoridad preexistente."},
                    {"fecha_actor": "Sectores Mercantiles y Élite Propietaria", "fuente": "Exigencia de protección al comercio, apertura aduanera de urgencia y salvaguarda de caudales ante el bloqueo.", "impacto": "Tensión por recursos fiscales y presión diplomática extranjera."}
                ]
            }
            guiding_tasks = [
                f"1. Diagnóstico de la Encrucijada: Identifica las fuerzas en pugna, las demandas de los actores y la contradicción política central respecto a {topic}.",
                "2. Análisis de Restricciones Estructurales: Evalúa la capacidad militar, la solvencia fiscal y los apoyos geopolíticos disponibles en la fecha del conflicto según las fuentes.",
                "3. Formulación de tu Propuesta Resolutiva: Redacta el plan de acción político-institucional que ordenarías como actor protagónico para resolver la crisis con fundamentos teóricos.",
                "4. Contraste Crítico con el Hecho Real: Compara tu propuesta resolutiva con lo que históricamente ocurrió según la bibliografía de cátedra, evaluando aciertos, omisiones y factores contingentes."
            ]
            documented_outcome = f"Históricamente, tras intensas deliberaciones y presión de las milicias populares, se conformó una Junta Provisional que asumió el gobierno en nombre del pueblo, desplazando a la autoridad anterior, decretando la apertura aduanera de emergencia y enviando emisarios a las provincias para sostener el nuevo orden institucional frente al bloqueo."
            context_desc = f"Coyuntura histórica documentada en {subject} ({unit}). Los actores políticos deben resolver el dilema de soberanía e institucionalidad en {topic}."

            title = f"Problema Situado Histórico: La Encrucijada de {topic}"
            narrative = f"Te sitúas en el escenario histórico documentado de {topic} ({subject} · {unit}). Analiza las fuentes de época, propone tu resolución y contrástala con el hecho histórico real."
            bloom_level = "Evaluar / Crear (Nivel 5 y 6)"
            competencies = ["analisis_historico_critico", "evaluacion_fuentes_primarias", "pensamiento_contrafactico", "argumentacion_teorica"]

        # ---------------------------------------------------------------------
        # 7. CASO DE ESTADÍSTICA / METODOLOGÍA / EMPÍRICO GENERAL
        # ---------------------------------------------------------------------
        else:
            problem_type = "social_matrix_case"
            evidence_attachment = {
                "type": "data_matrix" if evidence_type in ("auto", "matriz_datos") else evidence_type,
                "title": "Matriz de Datos Empírica (Muestra N = 6 Casos)",
                "items": [
                    {"caso": "ID-01", "genero": "Mujer", "edad": 22, "nivel_educativo": "Secundario Completo", "condicion": "Ocupada Formal", "ingreso": 480000},
                    {"caso": "ID-02", "genero": "Varón", "edad": 19, "nivel_educativo": "Secundario Incompleto", "condicion": "Ocupado Informal", "ingreso": 270000},
                    {"caso": "ID-03", "genero": "Varón", "edad": 26, "nivel_educativo": "Terciario/Universitario", "condicion": "Ocupado Formal", "ingreso": 650000},
                    {"caso": "ID-04", "genero": "Mujer", "edad": 24, "nivel_educativo": "Secundario Completo", "condicion": "Desocupada", "ingreso": 0},
                    {"caso": "ID-05", "genero": "Mujer", "edad": 28, "nivel_educativo": "Terciario/Universitario", "condicion": "Ocupada Formal", "ingreso": 720000},
                    {"caso": "ID-06", "genero": "Varón", "edad": 21, "nivel_educativo": "Secundario Incompleto", "condicion": "Ocupado Informal", "ingreso": 310000}
                ]
            }
            guiding_tasks = [
                f"1. Delimitación y Estructura Matricial: Identifica la Unidad de Análisis, la población y la estructura fila-caso / columna-variable para {topic}.",
                "2. Clasificación de Variables: Clasifica las variables de la submuestra según su naturaleza matemática y nivel de medición (Nominal, Ordinal, Razón).",
                "3. Tabulación y Frecuencias: Construye la tabla de frecuencias absolutas y relativas porcentuales y fundamenta la aplicabilidad de acumuladas.",
                "4. Criterios Éticos de Visualización: Selecciona el gráfico estadístico pertinente y explica los recaudos éticos para no distorsionar la información."
            ]
            documented_outcome = "En el relevamiento censal documentado por la cátedra, la mediana salarial se ubicó en $480.000 con un sesgo asimétrico hacia la informalidad en jóvenes sin secundario completo, validando la correlación entre nivel educativo y formalidad laboral."
            context_desc = f"Investigación empírica y metodológica situada en {subject} ({unit}). Análisis y operacionalización de variables en torno a {topic}."

            title = f"Caso de Aplicación Metodológica y Matriz de Datos: {topic}"
            narrative = f"La cátedra de {subject} propone un caso situado para aplicar los contenidos de {unit} ({topic}). Analiza la matriz empírica y redacta tu resolución fundamentada."
            bloom_level = "Analizar / Aplicar (Nivel 3 y 4)"
            competencies = ["analisis_datos_empiricos", "operacionalizacion_variables", "tabulacion_frecuencias", "visualizacion_etica"]

        # ---------------------------------------------------------------------
        # PRIORIZACIÓN DE PLANTEOS Y CONSIGNAS PERSONALIZADAS DEL DOCENTE
        # ---------------------------------------------------------------------
        custom_narrative = ctx.get("custom_problem_narrative") or ctx.get("custom_original_context")
        custom_tasks = ctx.get("custom_problem_tasks") or []
        if not custom_tasks and ctx.get("custom_questions"):
            q_lines = [l.strip() for l in ctx["custom_questions"].splitlines() if len(l.strip()) > 10]
            if q_lines:
                custom_tasks = [f"{idx+1}. {l.lstrip('-*0123456789. ')}" for idx, l in enumerate(q_lines[:5])]

        if custom_narrative:
            narrative = custom_narrative
            context_desc = custom_narrative[:160] + "..." if len(custom_narrative) > 160 else custom_narrative

        if custom_tasks:
            guiding_tasks = custom_tasks

        # Adaptación según la naturaleza del caso (si fue pedido dilema abierto sin hecho cerrado)
        if case_nature == "open_dilemma":
            documented_outcome = "Caso abierto de la práctica profesional: no existe una única resolución unívoca. Se evalúa la coherencia de la argumentación, la justificación metodológica y la aplicación rigurosa del marco teórico de la cátedra."

        return {
            "title": title,
            "format": "problema",
            "instructions": f"Analiza la situación problemática propuesta, examina el anexo de evidencias y redacta tu resolución fundamentada respondiendo secuencialmente a cada una de las consignas pedagógicas.",
            "narrative": narrative,
            "content_payload": {
                "problem_type": problem_type,
                "research_context": {
                    "institucion": f"Cátedra de {subject} · {unit}",
                    "universo": context_desc,
                    "muestra": f"Evidencias fácticas y registros empíricos relevados para {topic}.",
                    "problema_teorico": narrative if len(narrative) < 300 else narrative[:297] + "..."
                },
                "evidence_attachment": evidence_attachment,
                "sample_data_matrix": evidence_attachment.get("items") if evidence_attachment.get("type") == "data_matrix" else [],
                "guiding_tasks": guiding_tasks,
                "documented_real_outcome": documented_outcome,
                "resolution_dynamic": problem_dynamic,
                "case_nature": case_nature,
                "moment2_closure": moment2_closure,
                "expected_deliverable": f"Resolución escrita y fundamentada respondiendo punto por punto a las consignas de {unit}."
            },
            "bloom_level": bloom_level,
            "competencies": competencies
        }

    # =========================================================================
    # SÍNTESIS DE SIMULACIONES INTERACTIVAS MULTIDISCIPLINARES (POLIMÓRFICAS)
    # =========================================================================
    @classmethod
    def _synthesize_simulation(cls, ctx: Dict[str, Any]) -> Dict[str, Any]:
        subject = ctx["subject"]
        unit = ctx["unit"]
        topic = ctx["topic_title"]
        content = ctx["raw_content"]
        focus = ctx.get("simulation_focus", "auto")
        depth = ctx.get("scenario_depth", "estandar")

        custom_orig = ctx.get("custom_original_context")
        custom_chal = ctx.get("custom_what_if_challenge")
        custom_q = ctx.get("custom_questions")
        custom_title = ctx.get("scenario_custom_title")

        primary_text = (subject + " " + topic).lower()
        secondary_text = (primary_text + " " + content).lower()

        # Detección de dominios disciplinares
        is_legal_domain = any(w in secondary_text for w in [
            "derecho", "abogac", "jurídic", "juridic", "litigio", "litigación", "tribunal", "amparo", "procesal", "fiscal", "delito", "penal", "civil", "constitucional", "contrato", "apelación"
        ])
        is_finance_domain = any(w in secondary_text for w in [
            "econom", "financ", "contabil", "auditor", "balance", "liquidez", "solvencia", "covenants", "tasa", "inflación", "deuda", "bancari", "quiebra", "flujo de caja", "wacc", "ebitda"
        ])
        is_urban_domain = any(w in secondary_text for w in [
            "arquitect", "urbanis", "ciudad", "territor", "hábitat", "habitat", "vivienda", "zonificación", "zonificacion", "catastr", "ambiental", "obra", "edific", "espacio público"
        ])
        is_audiovisual_domain = any(w in secondary_text for w in [
            "audiovisual", "rodaje", "cine", "film", "producción", "produccion", "guion", "cámara", "camara", "montaje", "actor", "sonido", "iluminación", "plano", "director"
        ])
        is_media_domain = any(w in secondary_text for w in [
            "comunicación", "comunicacion", "medios", "periodismo", "audiencia", "fake news", "clickbait", "clickbyte", "noticia", "editorial", "deontología", "deontologia", "posverdad"
        ])
        is_physics_domain = any(w in secondary_text for w in [
            "física", "fisica", "cinemátic", "movimiento", "velocidad", "aceleración", "dinámica", "mru", "trayectoria", "gravedad", "fuerza"
        ])
        is_stats_domain = any(w in secondary_text for w in [
            "estadístic", "variable", "frecuencia", "muestreo", "encuesta", "moreno", "datos", "histograma", "dispersión", "mediana", "moda"
        ])
        is_history_domain = any(w in secondary_text for w in [
            "historia", "revoluc", "polític", "sociedad", "gobierno", "filosofía", "guerra", "estado", "pacto", "crisis institucional", "cabildo"
        ])

        # Asignación de disciplina según selección explícita docente o heurística semántica
        if focus == "legal_case":
            discipline = "legal"
        elif focus == "finance_audit":
            discipline = "finance"
        elif focus == "urban_planning":
            discipline = "urban"
        elif focus == "audiovisual_prod":
            discipline = "audiovisual"
        elif focus == "media_crisis":
            discipline = "media"
        elif focus == "canvas_exact":
            discipline = "physics"
        elif focus == "what_if":
            discipline = "what_if"
        else:  # auto
            from core.discipline_detector import detect_discipline
            thematic_txt = ctx.get("thematic_content") or content
            biblio_txt = ctx.get("bibliography", "")
            disc = detect_discipline(subject, topic, thematic_txt, biblio_txt)
            if disc == "comunicacion_medios":
                discipline = "media"
            elif disc == "derecho_penal":
                discipline = "legal"
            elif disc == "fisica_ingenieria":
                discipline = "physics"
            elif disc == "matematica_finanzas":
                discipline = "finance"
            elif disc == "metodologia_estadistica":
                discipline = "stats"
            elif disc == "historia_sociedad":
                discipline = "what_if"
            else:
                if is_media_domain:
                    discipline = "media"
                elif is_legal_domain:
                    discipline = "legal"
                elif is_finance_domain:
                    discipline = "finance"
                elif is_physics_domain:
                    discipline = "physics"
                else:
                    discipline = "what_if"

        # ---------------------------------------------------------------------
        # 1. ESCENARIO HISTÓRICO CONTRAFÁCTICO "WHAT IF"
        # ---------------------------------------------------------------------
        if discipline == "what_if":
            default_orig = f"En la coyuntura crítica vinculada a {topic} ({unit} de {subject}), las tensiones institucionales alcanzaron su punto máximo. Históricamente, las facciones en pugna adoptaron una estrategia conservadora condicionada por factores socioeconómicos y presiones externas, lo que definió el curso de los acontecimientos posteriores."
            default_chal = f"Imagínate que te sitúas en el comité decisorio en el momento clave de la crisis. Tienes la oportunidad de plantear una alternativa contrafáctica ('What If'). ¿Modificarías la lealtad formal, romperías el orden o negociarías un pacto de transición? Cada opción alterará los equilibrios de legitimidad y apoyo popular."
            orig_ctx = custom_orig if custom_orig else default_orig
            what_if_chal = custom_chal if custom_chal else default_chal
            title_text = custom_title if custom_title else f"Simulación Contrafactual ('What If'): {topic}"

            final_prompt = f"Redacta un Informe Analítico Crítico (300 a 600 palabras) evaluando el recorrido de tu simulación contrafáctica sobre {topic}. Compara los resultados obtenidos con el devenir histórico real de acuerdo a la bibliografía de la cátedra de {subject}. Justifica qué condicionamientos estructurales habrían facilitado o frustrado la alternativa elegida."
            if custom_q:
                final_prompt += f"\n\nPreguntas específicas a fundamentar en tu informe:\n{custom_q}"

            return {
                "title": title_text,
                "format": "simulacion",
                "instructions": "Explora los dilemas cruciales del momento histórico, prueba cursos de acción contrafácticos ('What If'), monitorea el impacto en los indicadores sociopolíticos y fundamenta tu informe final.",
                "narrative": f"Simulación de toma de decisiones estratégicas situada en {topic} ({unit} - {subject}). Te sitúas en el comité decisorio frente a la encrucijada histórica.",
                "content_payload": {
                    "type": "interactive_scenario",
                    "scenario_type": "what_if_history",
                    "scenario_title": title_text,
                    "original_context": orig_ctx,
                    "what_if_challenge": what_if_chal,
                    "scenario_context": orig_ctx,
                    "state_indicators": [
                        {"id": "legitimidad", "label": "Legitimidad Política", "initial_value": 55, "unit": "%", "color": "blue"},
                        {"id": "apoyo_popular", "label": "Cohesión y Apoyo Popular", "initial_value": 60, "unit": "%", "color": "emerald"},
                        {"id": "presion_externa", "label": "Presión Geopolítica Externa", "initial_value": 45, "unit": "%", "color": "amber"},
                        {"id": "estabilidad_economica", "label": "Estabilidad Fiscal y Recursos", "initial_value": 50, "unit": "%", "color": "purple"}
                    ],
                    "stages": [
                        {
                            "id": "etapa_1",
                            "title": "Fase 1: El Estallido de la Encrucijada",
                            "narrative": f"La crisis se acelera respecto a {topic}. Se requiere una respuesta inmediata para fijar posición institucional antes de que las fuerzas opositoras tomen la iniciativa.",
                            "options": [
                                {
                                    "id": "opt_1a",
                                    "label": "Opción A (Ruptura Contrafáctica): Declarar la soberanía inmediata y desconocer a la autoridad preexistente.",
                                    "consequence": "Provoca una oleada de fervor en los sectores movilizados pero genera alarma extrema en las potencias extranjeras y élites económicas.",
                                    "effects": {"legitimidad": 20, "apoyo_popular": 25, "presion_externa": 30, "estabilidad_economica": -15}
                                },
                                {
                                    "id": "opt_1b",
                                    "label": "Opción B (Negociación Moderada): Formar una junta provisional conservando la lealtad formal condicional.",
                                    "consequence": "Gana tiempo diplomático y estabilidad crediticia, pero genera sospechas de tibieza y desmovilización popular.",
                                    "effects": {"legitimidad": -5, "apoyo_popular": -15, "presion_externa": -20, "estabilidad_economica": 15}
                                },
                                {
                                    "id": "opt_1c",
                                    "label": "Opción C (Estrategia Militar Disuasiva): Priorizar el control de arsenales y decretar estado de alerta armada.",
                                    "consequence": "Asegura el monopolio de la fuerza pero drena las arcas públicas e incrementa la tensión en las calles.",
                                    "effects": {"legitimidad": 10, "apoyo_popular": -5, "presion_externa": 15, "estabilidad_economica": -25}
                                }
                            ]
                        },
                        {
                            "id": "etapa_2",
                            "title": "Fase 2: El Choque de Consecuencias y Consolidación",
                            "narrative": f"Las consecuencias de la primera resolución se hacen sentir en todo el territorio. Las demandas de los sectores subalternos y el bloqueo comercial ponen a prueba el orden instituido.",
                            "options": [
                                {
                                    "id": "opt_2a",
                                    "label": "Opción A: Dictar reformas impositivas progresivas y reparto de suministros a la población.",
                                    "consequence": "Afianza una base popular incondicional pero desata el boicot financiero de los terratenientes y comerciantes de la capital.",
                                    "effects": {"legitimidad": 15, "apoyo_popular": 25, "presion_externa": 10, "estabilidad_economica": -20}
                                },
                                {
                                    "id": "opt_2b",
                                    "label": "Opción B: Pactar un armisticio y conceder prerrogativas mercantiles a los representantes extranjeros.",
                                    "consequence": "Garantiza préstamos y flujo aduanero de urgencia a costa de ceder soberanía y generar fractura interna.",
                                    "effects": {"legitimidad": -20, "apoyo_popular": -25, "presion_externa": -30, "estabilidad_economica": 30}
                                },
                                {
                                    "id": "opt_2c",
                                    "label": "Opción C: Convocar a un Cabildo / Congreso Abierto de representantes de las provincias.",
                                    "consequence": "Otorga máxima legitimidad de representación federal aunque dilata las decisiones ejecutivas urgentes.",
                                    "effects": {"legitimidad": 30, "apoyo_popular": 15, "presion_externa": 5, "estabilidad_economica": -5}
                                }
                            ]
                        }
                    ],
                    "final_deliverable_prompt": final_prompt
                },
                "bloom_level": "Evaluar / Analizar (Nivel 5)",
                "competencies": ["analisis_historico_critico", "pensamiento_contrafactico", "evaluacion_de_impacto_politico", "argumentacion_teorica"]
            }

        # ---------------------------------------------------------------------
        # 2. SIMULADOR DE CRISIS MEDIÁTICA Y COMUNICACIÓN SOCIAL
        # ---------------------------------------------------------------------
        elif discipline == "media":
            default_orig = (
                f"El pasado martes a las 18:30 h, un canal de Telegram con más de 45.000 miembros comenzó a viralizar un documento en PDF con membrete falso de un organismo público anunciando una medida de emergencia inminente y restricciones severas. "
                f"En la realidad mediática, un portal nativo digital con urgencia de monetización por clics (La Placa News) publicó de inmediato un titular alarmista sin contrastación: 'URGENTE: Medidas extremas desde la medianoche'. "
                f"A las dos horas la autoridad oficial desmintió la información falsa, pero el contenido ya había sido replicado 12.000 veces, provocando compras de pánico, colapso de servicios y un grave daño a la credibilidad del ecosistema informativo, vinculado a los contenidos de {topic}."
            )
            default_chal = (
                f"Imagínate que tú eres el Editor de Guardia de la redacción a las 18:35 h frente a este caso de {topic}. "
                f"Acabas de recibir el documento viralizado. Ningún otro medio de referencia lo ha chequeado aún y tus métricas de tráfico de la tarde están cayendo un 25%. La gerencia exige cumplir el objetivo diario de usuarios únicos para sostener la pauta publicitaria. "
                f"Sin embargo, los voceros oficiales no responden llamadas por ser fuera de horario y detectas inconsistencias tipográficas en el membrete. ¿Priorizas la primicia con potencial condicional, detienes la publicación para verificar o lanzas una cobertura de chequeo transparente?"
            )
            orig_ctx = custom_orig if custom_orig else default_orig
            what_if_chal = custom_chal if custom_chal else default_chal
            title_text = custom_title if custom_title else f"Simulador de Gestión de Crisis y Ética Periodística: {topic}"

            final_prompt = f"Redacta un Informe Profesional de Gestión de Medios y Deontología Periodística (300 a 600 palabras) sobre el caso simulado de {topic}. Justifica teóricamente tu estrategia editorial confrontando el dilema entre velocidad/monetización y veracidad, a la luz de los autores de la cátedra de {subject} (Kovach & Rosenstiel, Códigos de Deontología FIP y estudios sobre economía de la atención)."
            if custom_q:
                final_prompt += f"\n\nPreguntas específicas a fundamentar en tu informe:\n{custom_q}"

            return {
                "title": title_text,
                "format": "simulacion",
                "instructions": "Lidera la sala de redacción y el equipo de comunicación frente a la emergencia informativa. Toma decisiones en tiempo real sobre verificación, encuadre (framing) y plataformas, y defiende tu estrategia en el informe final.",
                "narrative": f"Simulación profesional situada en {topic} ({unit} - {subject}). Ensayas el equilibrio entre inmediatez informativa, rigor deontológico y control de la desinformación.",
                "content_payload": {
                    "type": "interactive_scenario",
                    "scenario_type": "media_crisis",
                    "scenario_title": title_text,
                    "original_context": orig_ctx,
                    "what_if_challenge": what_if_chal,
                    "scenario_context": orig_ctx,
                    "state_indicators": [
                        {"id": "credibilidad", "label": "Credibilidad Editorial", "initial_value": 75, "unit": "%", "color": "emerald"},
                        {"id": "audiencia_alcance", "label": "Tráfico Web & Clics", "initial_value": 35, "unit": "pts", "color": "blue"},
                        {"id": "riesgo_deontologico", "label": "Riesgo Deontológico / Sanción", "initial_value": 20, "unit": "%", "color": "amber"},
                        {"id": "confianza_fuentes", "label": "Confianza de la Audiencia", "initial_value": 65, "unit": "%", "color": "purple"}
                    ],
                    "stages": [
                        {
                            "id": "etapa_1",
                            "title": "Fase 1: El Dilema del 'Breaking News' y la Primicia Digital",
                            "narrative": f"El documento viral circula con fuerza en redes sociales. La competencia amenaza con adelantarse y la gerencia comercial presiona por el tráfico. ¿Qué curso de acción adoptas en tu redacción?",
                            "options": [
                                {
                                    "id": "opt_med_1a",
                                    "label": "Opción A (Publicación Inmediata con Potencial): Publicar en portada con titular urgente en condicional ('Habría cuarentena...') para asegurar los clics.",
                                    "consequence": "Pico masivo de 300% en tráfico inmediato, pero cuando se confirma la falsedad del documento, el medio es acusado de clickbait irresponsable y alarmismo social.",
                                    "effects": {"credibilidad": -30, "audiencia_alcance": 40, "riesgo_deontologico": 35, "confianza_fuentes": -25}
                                },
                                {
                                    "id": "opt_med_1b",
                                    "label": "Opción B (Pausa Informativa y Verificación Cruzada): Congelar la publicación hasta peritar el PDF y obtener confirmación directa de dos fuentes confiables.",
                                    "consequence": "Se pierde la primicia del primer cuarto de hora, pero cuando se desmiente el engaño, el medio se destaca como el único que no desinformó a sus lectores.",
                                    "effects": {"credibilidad": 20, "audiencia_alcance": -10, "riesgo_deontologico": -20, "confianza_fuentes": 20}
                                },
                                {
                                    "id": "opt_med_1c",
                                    "label": "Opción C (Nota de Fact-Checking en Tiempo Real): Publicar alertando sobre la circulación del documento y desglosando los indicios de sospecha.",
                                    "consequence": "La audiencia valora la pedagogía y la honestidad informativa en tiempo real, posicionando al portal como escudo anti-fake news.",
                                    "effects": {"credibilidad": 15, "audiencia_alcance": 25, "riesgo_deontologico": -10, "confianza_fuentes": 15}
                                }
                            ]
                        },
                        {
                            "id": "etapa_2",
                            "title": "Fase 2: Conferencia Oficial de Desmentida y Encuadre Editorial",
                            "narrative": f"El organismo oficial convoca a una conferencia urgente repudiando la difusión del documento falso. Se abre el debate ético sobre la monetización del sensacionalismo en torno a {topic}.",
                            "options": [
                                {
                                    "id": "opt_med_2a",
                                    "label": "Opción A (Justificación Corporativa Defensiva): Publicar que el medio 'solo reflejó lo que se decía en redes sociales' culpando a los algoritmos.",
                                    "consequence": "Rechazo de los colegas y pérdida de credibilidad ante organismos de regulación deontológica y anunciantes premium.",
                                    "effects": {"credibilidad": -20, "audiencia_alcance": 10, "riesgo_deontologico": 25, "confianza_fuentes": -20}
                                },
                                {
                                    "id": "opt_med_2b",
                                    "label": "Opción B (Autocrítica y Editorial Deontológico): Publicar una fe de erratas destacada y una investigación profunda sobre los grupos de desinformación.",
                                    "consequence": "Restituye la autoridad periodística y convierte el incidente en un caso testigo de rigor y aprendizaje institucional.",
                                    "effects": {"credibilidad": 25, "audiencia_alcance": 15, "riesgo_deontologico": -25, "confianza_fuentes": 25}
                                },
                                {
                                    "id": "opt_med_2c",
                                    "label": "Opción C (Manual de Protocolo Anti-Clickbait): Establecer un compromiso público de buenas prácticas prohibiendo titulares engañosos.",
                                    "consequence": "Aceptación masiva en la comunidad académica y de lectores fieles, asegurando suscripciones y reputación a largo plazo.",
                                    "effects": {"credibilidad": 20, "audiencia_alcance": 5, "riesgo_deontologico": -15, "confianza_fuentes": 20}
                                }
                            ]
                        }
                    ],
                    "final_deliverable_prompt": final_prompt
                },
                "bloom_level": "Evaluar / Crear (Nivel 5)",
                "competencies": ["gestion_crisis_comunicacion", "deontologia_periodistica", "fact_checking", "toma_decisiones_editorial"]
            }

        # ---------------------------------------------------------------------
        # 3. CASO DE LITIGACIÓN Y ESTRATEGIA PROCESAL (DERECHO / ABOGACÍA)
        # ---------------------------------------------------------------------
        elif discipline == "legal":
            default_orig = (
                f"En el marco del litigio judicial vinculado a {topic} ({unit} de {subject}), el expediente arriba a una instancia crítica de admisibilidad probatoria. "
                f"La contraparte introdujo un elemento probatorio determinante obtenido mediante un procedimiento que vulnera garantías de legalidad constitucional. "
                f"En la práctica forense ordinaria, las defensas suelen limitarse a una protesta genérica en los alegatos de clausura, convalidando involuntariamente el vicio procesal y comprometiendo el resultado del juicio."
            )
            default_chal = (
                f"Imagínate que eres el Abogado Litigante / Asesor Judicial a cargo de la defensa en {topic}. "
                f"La prueba cuestionada inclina la balanza probatoria en tu contra. Debes resolver la estrategia procesal inmediata: "
                f"¿planteas un incidente de exclusión probatoria con riesgo de dilación procesal y costas, formulas reserva federal, o buscas forzar una transacción extrajudicial antes de la apertura a juicio oral?"
            )
            orig_ctx = custom_orig if custom_orig else default_orig
            what_if_chal = custom_chal if custom_chal else default_chal
            title_text = custom_title if custom_title else f"Simulación de Litigación y Estrategia Procesal: {topic}"

            final_prompt = f"Redacta un Dictamen Jurídico y Alegato de Clausura (400 a 700 palabras) sobre el caso simulado de {topic}. Fundamenta la teoría del caso elegida conforme a la doctrina y jurisprudencia de la cátedra de {subject}. Justifica cómo ponderaste los riesgos procesales, la admisibilidad de las pruebas y la protección de los derechos fundamentales de tu patrocinado."
            if custom_q:
                final_prompt += f"\n\nPreguntas específicas a fundamentar en tu informe:\n{custom_q}"

            return {
                "title": title_text,
                "format": "simulacion",
                "instructions": "Conduce la estrategia jurídica en las audiencias clave. Resuelve incidentes probatorios, calibra los riesgos procesales y fundamenta tu alegato final.",
                "narrative": f"Simulación forense situada en {topic} ({unit} - {subject}). Ensayas la toma de decisiones en litigación procesal y deontología abogadil.",
                "content_payload": {
                    "type": "interactive_scenario",
                    "scenario_type": "legal_case",
                    "scenario_title": title_text,
                    "original_context": orig_ctx,
                    "what_if_challenge": what_if_chal,
                    "scenario_context": orig_ctx,
                    "state_indicators": [
                        {"id": "probabilidad_nulidad", "label": "Probabilidad de Nulidad Procesal", "initial_value": 40, "unit": "%", "color": "blue"},
                        {"id": "posicion_negociadora", "label": "Posición Negociadora Extrajudicial", "initial_value": 50, "unit": "%", "color": "emerald"},
                        {"id": "conviccion_tribunal", "label": "Convicción y Fuerza Argumental", "initial_value": 60, "unit": "%", "color": "amber"},
                        {"id": "costas_procesales", "label": "Riesgo de Costas y Dilación", "initial_value": 30, "unit": "%", "color": "purple"}
                    ],
                    "stages": [
                        {
                            "id": "etapa_1",
                            "title": "Fase 1: Incidente Previo de Exclusión Probatoria",
                            "narrative": f"La audiencia preliminar se inicia y la contraparte solicita incorporar el elemento viciado al debate en torno a {topic}. ¿Qué mecanismo procesal deduces?",
                            "options": [
                                {
                                    "id": "opt_leg_1a",
                                    "label": "Opción A (Incidente de Nulidad Absoluta por Fruto del Árbol Envenenado): Deducir la exclusión inmediata de la prueba por violación flagrante del debido proceso.",
                                    "consequence": "El juez suspende la audiencia para dar traslado. Ganas solvencia dogmática pero aumentas la dilación y el riesgo de costas si se desestima.",
                                    "effects": {"probabilidad_nulidad": 35, "conviccion_tribunal": 15, "costas_procesales": 25, "posicion_negociadora": 10}
                                },
                                {
                                    "id": "opt_leg_1b",
                                    "label": "Opción B (Reserva de Cuestión Federal y Tacha Oportuna): Dejar constancia formal de reserva federal e impugnar el valor probatorio en el alegato.",
                                    "consequence": "El juicio avanza sin dilación, pero la prueba ejerce una fuerte influencia psicológica en el ánimo del magistrado.",
                                    "effects": {"probabilidad_nulidad": -15, "conviccion_tribunal": -10, "costas_procesales": -20, "posicion_negociadora": -10}
                                },
                                {
                                    "id": "opt_leg_1c",
                                    "label": "Opción C (Estrategia Transaccional de Mediación Privada): Aprovechar la duda de legalidad para negociar un acuerdo abreviado favorable.",
                                    "consequence": "Cierras el expediente sin exposición pública ni riesgo de condena gravosa, con una reparación económica acotada.",
                                    "effects": {"posicion_negociadora": 35, "costas_procesales": -25, "conviccion_tribunal": 10, "probabilidad_nulidad": -10}
                                }
                            ]
                        },
                        {
                            "id": "etapa_2",
                            "title": "Fase 2: Alegato de Clausura y Teoría del Caso",
                            "narrative": f"Llega el momento de cerrar el debate oral frente al tribunal de {subject}. Debes articular la teoría fáctica, jurídica y probatoria definitiva.",
                            "options": [
                                {
                                    "id": "opt_leg_2a",
                                    "label": "Opción A (Ataque Epistemológico al Procedimiento Acusatorio): Centrar el alegato en la ilicitud del accionar de la contraparte y la mala fe procesal.",
                                    "consequence": "Fuerzas al tribunal a fundamentar exhaustivamente la validez garantista, sentando un precedente relevante.",
                                    "effects": {"probabilidad_nulidad": 20, "conviccion_tribunal": 20, "costas_procesales": 10, "posicion_negociadora": 15}
                                },
                                {
                                    "id": "opt_leg_2b",
                                    "label": "Opción B (Teoría del Caso Basada en Ausencia de Nexo Causal): Demostrar la inocencia material de los hechos sin confrontar agresivamente al juzgado.",
                                    "consequence": "El tribunal valora la sobriedad técnica del planteo, favoreciendo un fallo favorable por in dubio pro reo.",
                                    "effects": {"conviccion_tribunal": 25, "probabilidad_nulidad": -10, "posicion_negociadora": 20, "costas_procesales": -15}
                                },
                                {
                                    "id": "opt_leg_2c",
                                    "label": "Opción C (Planteo de Inconstitucionalidad Sobreviniente): Solicitar la inconstitucionalidad de la norma procedimental de fondo.",
                                    "consequence": "Abre la vía recursiva ante tribunales superiores, dilatando la resolución final varios meses.",
                                    "effects": {"probabilidad_nulidad": 30, "costas_procesales": 30, "conviccion_tribunal": 5, "posicion_negociadora": -5}
                                }
                            ]
                        }
                    ],
                    "final_deliverable_prompt": final_prompt
                },
                "bloom_level": "Evaluar / Crear (Nivel 5)",
                "competencies": ["estrategia_litigacion", "teoria_del_caso", "garantias_constitucionales", "deontologia_juridica"]
            }

        # ---------------------------------------------------------------------
        # 4. STRESS TEST FINANCIERO, FRAUDE Y AUDITORÍA (ECONOMÍA / CONTABILIDAD)
        # ---------------------------------------------------------------------
        elif discipline == "finance":
            default_orig = (
                f"En el ejercicio contable reciente vinculado a {topic} ({unit} de {subject}), la firma experimenta un incremento del 45% en cuentas a cobrar y un estrangulamiento de su ciclo de conversión de efectivo. "
                f"Para evitar la ruptura de covenants con los bancos acreedores, la gerencia propuso una reclasificación agresiva de activos diferidos y menor provisión por incobrabilidad. "
                f"En la historia corporativa, este tipo de prácticas enmascararon insolvencias estructurales hasta provocar intervenciones de los organismos de control bursátil."
            )
            default_chal = (
                f"Imagínate que eres el Director de Finanzas (CFO) o el Auditor Externo a cargo de {topic}. "
                f"El directorio exige sostener la calificación de grado de inversión, pero los tests de liquidez indican que la empresa no cubrirá sus obligaciones operativas en 60 días si el ciclo no se recompone. "
                f"¿Validas el diferimiento contable para ganar tiempo, emites un informe de auditoría con salvedades, o activas una reestructuración de pasivos inmediata con venta de activos?"
            )
            orig_ctx = custom_orig if custom_orig else default_orig
            what_if_chal = custom_chal if custom_chal else default_chal
            title_text = custom_title if custom_title else f"Simulador de Estrés Financiero, Riesgo y Auditoría: {topic}"

            final_prompt = f"Redacta un Memorándum de Auditoría y Estrategia Financiera (400 a 600 palabras) sobre la resolución del estrés en {topic}. Aplica las normas técnicas y modelos de valuación de la cátedra de {subject} (NIIF, análisis de flujos descontados y gestión del riesgo fiduciario). Fundamenta los tradeoffs asumidos entre liquidez, rentabilidad y transparencia regulatoria."
            if custom_q:
                final_prompt += f"\n\nPreguntas específicas a fundamentar en tu informe:\n{custom_q}"

            return {
                "title": title_text,
                "format": "simulacion",
                "instructions": "Monitorea la liquidez y solvencia corporativa ante el test de estrés. Toma decisiones contables y financieras clave, evalúa su impacto en el WACC y redacta el dictamen final.",
                "narrative": f"Simulación económica y contable situada en {topic} ({unit} - {subject}). Ensayas el equilibrio entre solvencia operativa, riesgo auditor y sostenibilidad fiduciaria.",
                "content_payload": {
                    "type": "interactive_scenario",
                    "scenario_type": "finance_audit",
                    "scenario_title": title_text,
                    "original_context": orig_ctx,
                    "what_if_challenge": what_if_chal,
                    "scenario_context": orig_ctx,
                    "state_indicators": [
                        {"id": "ratio_solvencia", "label": "Ratio de Solvencia y Cobertura", "initial_value": 55, "unit": "%", "color": "emerald"},
                        {"id": "flujo_caja", "label": "Liquidez Operativa de Corto Plazo", "initial_value": 40, "unit": "pts", "color": "blue"},
                        {"id": "wacc_costo_capital", "label": "Costo Ponderado de Capital (WACC)", "initial_value": 14, "unit": "%", "color": "amber"},
                        {"id": "riesgo_regulatorio", "label": "Riesgo de Observación de Auditoría", "initial_value": 25, "unit": "%", "color": "purple"}
                    ],
                    "stages": [
                        {
                            "id": "etapa_1",
                            "title": "Fase 1: El Descalce Financiero y la Presión Contable de Cierre",
                            "narrative": f"El comité de auditoría detecta el descalce en cuentas por cobrar de {topic}. La gerencia insiste en diferir el reconocimiento de pérdidas. ¿Qué política dictaminas?",
                            "options": [
                                {
                                    "id": "opt_fin_1a",
                                    "label": "Opción A (Provisión Conservadora Total por Incobrabilidad): Reconocer íntegramente el deterioro conforme a NIIF 9 en el ejercicio actual.",
                                    "consequence": "Cae el resultado del ejercicio y se tensionan los covenants, pero los estados contables reflejan con total prudencia la realidad patrimonial.",
                                    "effects": {"ratio_solvencia": -20, "flujo_caja": -15, "riesgo_regulatorio": -20, "wacc_costo_capital": 5}
                                },
                                {
                                    "id": "opt_fin_1b",
                                    "label": "Opción B (Maniobra de Activación Diferida / Window Dressing): Reclasificar partidas para suavizar la caída y proteger la calificación de crédito.",
                                    "consequence": "Mantiene transitoriamente el acceso al crédito bancario, pero expone al equipo financiero a sanciones severas de la comisión reguladora.",
                                    "effects": {"ratio_solvencia": 20, "flujo_caja": 5, "riesgo_regulatorio": 40, "wacc_costo_capital": -3}
                                },
                                {
                                    "id": "opt_fin_1c",
                                    "label": "Opción C (Plan de Liquidez Exprés: Sale & Leaseback): Vender activos no estratégicos y arrendarlos inmediatamente para fondear la caja.",
                                    "consequence": "Inyecta liquidez inmediata a la tesorería a costa de comprometer flujos de caja futuros por alquileres operativos.",
                                    "effects": {"flujo_caja": 30, "ratio_solvencia": 10, "riesgo_regulatorio": -10, "wacc_costo_capital": 2}
                                }
                            ]
                        },
                        {
                            "id": "etapa_2",
                            "title": "Fase 2: Negociación con Acreedores y Dictamen de Auditoría",
                            "narrative": f"Los acreedores convocan a una reunión extraordinaria para revisar el plan de reestructuración de pasivos de {topic}.",
                            "options": [
                                {
                                    "id": "opt_fin_2a",
                                    "label": "Opción A (Dictamen de Auditoría con Párrafo de Énfasis de Empresa en Marcha): Emitir opinión calificada advirtiendo incertidumbre fiduciaria.",
                                    "consequence": "Protege la responsabilidad legal del auditor y fuerza a los socios a capitalizar la compañía.",
                                    "effects": {"riesgo_regulatorio": -30, "ratio_solvencia": -15, "flujo_caja": -10, "wacc_costo_capital": 8}
                                },
                                {
                                    "id": "opt_fin_2b",
                                    "label": "Opción B (Canje de Deuda por Obligaciones Negociables a Largo Plazo): Reperfilamiento de la deuda bancaria con plazo de gracia.",
                                    "consequence": "Despeja el horizonte de pagos a 3 años y reduce el costo de fondeo promedio, sujeto a estrictas metas de ahorro.",
                                    "effects": {"flujo_caja": 25, "ratio_solvencia": 20, "wacc_costo_capital": -5, "riesgo_regulatorio": -15}
                                },
                                {
                                    "id": "opt_fin_2c",
                                    "label": "Opción C (Ampliación de Capital Accionario con Descuento): Emitir nuevas acciones con dilución patrimonial de los socios fundadores.",
                                    "consequence": "Desapalanca la estructura patrimonial a cero deuda adicional, a costa de tensiones internas por el control corporativo.",
                                    "effects": {"ratio_solvencia": 35, "flujo_caja": 20, "wacc_costo_capital": -8, "riesgo_regulatorio": -20}
                                }
                            ]
                        }
                    ],
                    "final_deliverable_prompt": final_prompt
                },
                "bloom_level": "Evaluar / Analizar (Nivel 5)",
                "competencies": ["analisis_estados_financieros", "gestion_riesgo_liquidez", "auditoria_niif", "toma_decisiones_corporativas"]
            }

        # ---------------------------------------------------------------------
        # 5. IMPACTO URBANO, AMBIENTAL Y SOCIAL (ARQUITECTURA / URBANISMO)
        # ---------------------------------------------------------------------
        elif discipline == "urban":
            default_orig = (
                f"En el polígono de intervención urbana vinculado a {topic} ({unit} de {subject}), convergen presiones de mercado por densificación en altura y una histórica carencia de infraestructura pluvial, espacios verdes y transporte público. "
                f"Tradicionalmente, las normativas aplicadas en la zona privilegiaron el aprovechamiento parcelario privado sin compensación comunitaria, generando fragmentación socio-espacial, islas de calor y desbordes hídricos."
            )
            default_chal = (
                f"Imagínate que eres el Director del Proyecto Urbano / Coordinador del Master Plan en {topic}. "
                f"Debes definir la implantación de la propuesta: ¿habilitas un incremento de FOS/FOT a cambio de plusvalía urbana destinada a equipamiento barrial, o preservas una baja densidad patrimonial arriesgando la viabilidad económica del desarrollo?"
            )
            orig_ctx = custom_orig if custom_orig else default_orig
            what_if_chal = custom_chal if custom_chal else default_chal
            title_text = custom_title if custom_title else f"Simulador de Planificación Urbana, Hábitat y Proyecto: {topic}"

            final_prompt = f"Redacta una Memoria Descriptiva y Defensa Proyectual (400 a 650 palabras) sobre la propuesta urbanística/arquitectónica para {topic}. Fundamenta las decisiones espaciales y constructivas a partir de la bibliografía de la cátedra de {subject} (morfología urbana, diseño bioclimático y derecho a la ciudad). Justifica el equilibrio alcanzado entre densidad, sostenibilidad ambiental y habitabilidad colectiva."
            if custom_q:
                final_prompt += f"\n\nPreguntas específicas a fundamentar en tu informe:\n{custom_q}"

            return {
                "title": title_text,
                "format": "simulacion",
                "instructions": "Calibra las variables de densidad, impacto ambiental y cohesión comunitaria en el master plan urbano. Resuelve las tensiones de zonificación y justifica tu memoria proyectual.",
                "narrative": f"Simulación proyectual situada en {topic} ({unit} - {subject}). Ensayas la resolución de conflictos urbano-ambientales y la gobernanza del hábitat.",
                "content_payload": {
                    "type": "interactive_scenario",
                    "scenario_type": "urban_planning",
                    "scenario_title": title_text,
                    "original_context": orig_ctx,
                    "what_if_challenge": what_if_chal,
                    "scenario_context": orig_ctx,
                    "state_indicators": [
                        {"id": "cohesion_comunitaria", "label": "Aceptación Comunitaria y Cohesión", "initial_value": 60, "unit": "%", "color": "emerald"},
                        {"id": "viabilidad_tecnica", "label": "Viabilidad Técnica y Constructiva", "initial_value": 70, "unit": "%", "color": "blue"},
                        {"id": "costo_fiscal_m2", "label": "Costo de Ejecución por m²", "initial_value": 50, "unit": "pts", "color": "amber"},
                        {"id": "huella_ambiental", "label": "Impacto y Huella Ecológica", "initial_value": 35, "unit": "%", "color": "purple"}
                    ],
                    "stages": [
                        {
                            "id": "etapa_1",
                            "title": "Fase 1: Zonificación, Densidad y Audiencia Participativa",
                            "narrative": f"La comisión de planeamiento debate la recalificación parcelaria en el sector de {topic}. ¿Qué directriz de ordenamiento estableces?",
                            "options": [
                                {
                                    "id": "opt_urb_1a",
                                    "label": "Opción A (Plusvalía Urbana y Mixtura de Usos): Aumentar la altura en el corredor central exigiendo destinar el 30% a espacio público verde y vivienda accesible.",
                                    "consequence": "Genera vitalidad urbana y consenso vecinal, requiriendo mayor supervisión en la ejecución de las obras de mitigación.",
                                    "effects": {"cohesion_comunitaria": 25, "viabilidad_tecnica": 10, "costo_fiscal_m2": 15, "huella_ambiental": 10}
                                },
                                {
                                    "id": "opt_urb_1b",
                                    "label": "Opción B (Zonificación Rígida de Protección Patrimonial): Congelar la densidad y preservar el perfil barrial de baja altura preexistente.",
                                    "consequence": "Apoyo unánime de los residentes históricos y mínima huella constructiva, pero expulsa a las nuevas generaciones a la periferia.",
                                    "effects": {"cohesion_comunitaria": 15, "viabilidad_tecnica": 15, "costo_fiscal_m2": -20, "huella_ambiental": -25}
                                },
                                {
                                    "id": "opt_urb_1c",
                                    "label": "Opción C (Corredor de Alta Rentabilidad Comercial e Inversión Libre): Liberar el FOT y subsuelos para atraer grandes desarrollos corporativos.",
                                    "consequence": "Máxima recaudación impositiva inmediata para el municipio, a costa de congestionar el tránsito y generar rechazo vecinal.",
                                    "effects": {"cohesion_comunitaria": -30, "viabilidad_tecnica": -15, "costo_fiscal_m2": 30, "huella_ambiental": 35}
                                }
                            ]
                        },
                        {
                            "id": "etapa_2",
                            "title": "Fase 2: Infraestructura Sostenible y Mitigación Bioclimática",
                            "narrative": f"Se definen los estándares de infraestructura ecológica y drenaje hídrico para {topic}.",
                            "options": [
                                {
                                    "id": "opt_urb_2a",
                                    "label": "Opción A (Sistemas de Drenaje Sostenible SUDS y Cubiertas Vegetales): Exigir techos verdes y reservorios de retardo biológico en cada edificio.",
                                    "consequence": "Mitiga los desbordes pluviales y disminuye la temperatura ambiental barrial con un sobrecosto constructivo moderado.",
                                    "effects": {"huella_ambiental": -35, "viabilidad_tecnica": 20, "cohesion_comunitaria": 20, "costo_fiscal_m2": 15}
                                },
                                {
                                    "id": "opt_urb_2b",
                                    "label": "Opción B (Red de Supermanzanas y Prioridad Peatonal/Ciclista): Reconvertir arterias en corredores peatonales con transporte colectivo electrificado.",
                                    "consequence": "Reducción radical de emisiones y ruidos, reactivando la vida de barrio y el comercio de proximidad.",
                                    "effects": {"cohesion_comunitaria": 30, "huella_ambiental": -25, "viabilidad_tecnica": 10, "costo_fiscal_m2": 10}
                                },
                                {
                                    "id": "opt_urb_2c",
                                    "label": "Opción C (Conductos Subterráneos de Hormigón Convencional): Obra de ingeniería dura tradicional priorizando la circulación vehicular rápida.",
                                    "consequence": "Solución técnica conocida de rápida construcción, pero agrava el anegamiento en áreas contiguas aguas abajo.",
                                    "effects": {"huella_ambiental": 25, "viabilidad_tecnica": 15, "cohesion_comunitaria": -15, "costo_fiscal_m2": 25}
                                }
                            ]
                        }
                    ],
                    "final_deliverable_prompt": final_prompt
                },
                "bloom_level": "Evaluar / Crear (Nivel 5)",
                "competencies": ["diseno_urbano_sostenible", "gestion_impacto_ambiental", "planificacion_territorial", "arquitectura_bioclimatica"]
            }

        # ---------------------------------------------------------------------
        # 6. INCIDENTES DE PRODUCCIÓN Y RODAJE (DISEÑO / REALIZACIÓN AUDIOVISUAL)
        # ---------------------------------------------------------------------
        elif discipline == "audiovisual":
            default_orig = (
                f"En la tercera semana de filmación de la obra vinculada a {topic} ({unit} de {subject}), el plan de rodaje ingresa en su jornada más costosa: la escena climática en exteriores. "
                f"En producciones tradicionales, las contingencias técnicas y meteorológicas suelen resolverse mediante parches improvisados en postproducción, lo que deteriora la coherencia estética del film y multiplica por cuatro los costos de retoque digital y sonorización."
            )
            default_chal = (
                f"Imagínate que eres el Director de Rodaje / Productor General en el set de {topic}. "
                f"Faltando 2 horas de luz solar natural, se desata una tormenta imprevista que inutiliza luminarias clave y el actor protagónico no tiene disponibilidad en las semanas subsiguientes. "
                f"¿Reescribes la escena en tiempo real para rodarla en interiores manteniendo el dramatismo, suspendes la jornada asumiendo penalizaciones, o ruedas bajo la lluvia asumiendo el doblaje posterior?"
            )
            orig_ctx = custom_orig if custom_orig else default_orig
            what_if_chal = custom_chal if custom_chal else default_chal
            title_text = custom_title if custom_title else f"Simulador de Dirección de Producción y Rodaje Audiovisual: {topic}"

            final_prompt = f"Redacta un Informe de Dirección y Producción Ejecutiva (350 a 600 palabras) sobre la resolución de las contingencias en {topic}. Articula tus decisiones con la teoría del lenguaje audiovisual de la cátedra de {subject} (puesta en escena, planificación de rodaje, montaje y economía de producción). Fundamenta cómo mantuviste la coherencia poética del relato sin comprometer la viabilidad material del proyecto."
            if custom_q:
                final_prompt += f"\n\nPreguntas específicas a fundamentar en tu informe:\n{custom_q}"

            return {
                "title": title_text,
                "format": "simulacion",
                "instructions": "Resuelve contingencias imprevistas en el set de filmación. Calibra la continuidad dramática, el presupuesto y la moral del equipo técnico antes de redactar tu informe de dirección.",
                "narrative": f"Simulación de rodaje situada en {topic} ({unit} - {subject}). Ensayas la toma de decisiones estéticas y operativas bajo presión de producción.",
                "content_payload": {
                    "type": "interactive_scenario",
                    "scenario_type": "audiovisual_prod",
                    "scenario_title": title_text,
                    "original_context": orig_ctx,
                    "what_if_challenge": what_if_chal,
                    "scenario_context": orig_ctx,
                    "state_indicators": [
                        {"id": "continuidad_dramatica", "label": "Continuidad Narrativa y Estética", "initial_value": 75, "unit": "%", "color": "emerald"},
                        {"id": "dias_desvio", "label": "Desvío del Plan de Rodaje", "initial_value": 10, "unit": "pts", "color": "blue"},
                        {"id": "margen_presupuestario", "label": "Presupuesto Restante", "initial_value": 65, "unit": "%", "color": "amber"},
                        {"id": "desgaste_equipo", "label": "Moral y Resistencia del Equipo", "initial_value": 80, "unit": "%", "color": "purple"}
                    ],
                    "stages": [
                        {
                            "id": "etapa_1",
                            "title": "Fase 1: Contingencia Crítica en Set y Decisión de Puesta en Escena",
                            "narrative": f"La lluvia interrumpe el plano principal exterior en {topic}. El tiempo de rodaje útil se agota rápidamente. ¿Qué decisión directiva tomas?",
                            "options": [
                                {
                                    "id": "opt_av_1a",
                                    "label": "Opción A (Reescritura de Escena a Interior Íntimo): Trasladar el conflicto a un espacio cerrado, ganando tensión psicológica entre los personajes.",
                                    "consequence": "Salvas la jornada sin sobrecostos y los actores lucen con mayor intensidad dramática, resignando el plano general planificado.",
                                    "effects": {"continuidad_dramatica": 15, "dias_desvio": 0, "margen_presupuestario": 5, "desgaste_equipo": -10}
                                },
                                {
                                    "id": "opt_av_1b",
                                    "label": "Opción B (Detener Rodaje, Activar Seguro y Reconvocar Set de Pick-ups): Cancelar la jornada para preservar fielmente el storyboard original.",
                                    "consequence": "Mantienes la espectacularidad visual concebida a costa de consumir el fondo de contingencia y generar tensiones contractuales.",
                                    "effects": {"continuidad_dramatica": 20, "dias_desvio": 25, "margen_presupuestario": -30, "desgaste_equipo": -15}
                                },
                                {
                                    "id": "opt_av_1c",
                                    "label": "Opción C (Rodaje Forzado Bajo Lluvia con Lentes Sellados): Incorporar la lluvia real a la dramaturgia de la escena, cubriendo equipos con impermeables.",
                                    "consequence": "Logras una textura fotográfica hiperrealista y épica, pero exiges al equipo técnico al límite y obligas a rehacer el audio en postproducción.",
                                    "effects": {"continuidad_dramatica": 25, "dias_desvio": 5, "margen_presupuestario": -15, "desgaste_equipo": -35}
                                }
                            ]
                        },
                        {
                            "id": "etapa_2",
                            "title": "Fase 2: Estrategia de Montaje y Corrección Estética",
                            "narrative": f"En la sala de edición se ensambla el material rodado con contingencias de {topic}.",
                            "options": [
                                {
                                    "id": "opt_av_2a",
                                    "label": "Opción A (Montaje Dinámico en Paralelo y Falso Raccord Expresivo): Aprovechar la discontinuidad temporal para generar un ritmo moderno y vibrante.",
                                    "consequence": "El film adquiere una personalidad autoral de vanguardia elogiada en festivales sin requerir gastos extras.",
                                    "effects": {"continuidad_dramatica": 20, "margen_presupuestario": 10, "desgaste_equipo": 10, "dias_desvio": -5}
                                },
                                {
                                    "id": "opt_av_2b",
                                    "label": "Opción B (Postproducción Digital Intensiva de VFX y Reiluminación): Contratar un estudio para corregir digitalmente fondos y luces.",
                                    "consequence": "Homogeneidad técnica perfecta a cambio de agotar el presupuesto de distribución y retrasar la copia final.",
                                    "effects": {"continuidad_dramatica": 15, "margen_presupuestario": -25, "desgaste_equipo": -10, "dias_desvio": 15}
                                },
                                {
                                    "id": "opt_av_2c",
                                    "label": "Opción C (Corte Directo Crudo y Estética Documental): Mantener la textura pura del rodaje sin maquillaje digital, exaltando la emoción orgánica.",
                                    "consequence": "Potencia la honestidad visceral del film con costo cero adicional y gran respaldo del circuito independiente.",
                                    "effects": {"continuidad_dramatica": 25, "margen_presupuestario": 20, "desgaste_equipo": 15, "dias_desvio": -10}
                                }
                            ]
                        }
                    ],
                    "final_deliverable_prompt": final_prompt
                },
                "bloom_level": "Evaluar / Crear (Nivel 5)",
                "competencies": ["direccion_produccion_audiovisual", "lenguaje_cinematografico", "resolucion_contingencias_set", "montaje_narrativo"]
            }

        # ---------------------------------------------------------------------
        # 3. LABORATORIO INTERACTIVO DE FÍSICA / CINEMÁTICA
        # ---------------------------------------------------------------------
        elif is_physics:
            return {
                "title": f"Laboratorio Interactivo de Cinemática y Movimiento: {topic}",
                "format": "simulacion",
                "instructions": "Modifica la velocidad inicial y el tiempo de desplazamiento para observar en tiempo real la animación del móvil, el gráfico de posición horaria y verificar la ley del movimiento en el Canvas.",
                "narrative": f"Simulador experimental en tiempo real para verificar las leyes físicas de {topic} en {subject}. Permite comprobar la relación lineal entre velocidad, tiempo y distancia recorrida.",
                "content_payload": {
                    "type": "canvas_physics_kinematics",
                    "canvas_width": 720,
                    "canvas_height": 380,
                    "default_params": {
                        "velocidad": 15.0,
                        "tiempo": 8.0,
                        "posicion_inicial": 0.0
                    },
                    "parameters_definition": [
                        {"id": "velocidad", "label": "Velocidad Constante (v)", "min": 2.0, "max": 40.0, "default": 15.0, "step": 1.0, "unit": "m/s"},
                        {"id": "tiempo", "label": "Tiempo Transcurrido (t)", "min": 1.0, "max": 20.0, "default": 8.0, "step": 0.5, "unit": "s"},
                        {"id": "posicion_inicial", "label": "Posición Inicial (x₀)", "min": 0.0, "max": 50.0, "default": 0.0, "step": 5.0, "unit": "m"}
                    ],
                    "target_question": "¿Cuál es la distancia total (en metros) alcanzada por el móvil con la velocidad y tiempo seleccionados?",
                    "correct_value": 120.0,
                    "tolerance": 1.5
                },
                "bloom_level": "Analizar / Experimentar (Nivel 4)",
                "competencies": ["experimentacion_fisica", "calculo_cinematico", "interpretacion_grafica"]
            }

        # ---------------------------------------------------------------------
        # 4. LABORATORIO INTERACTIVO DE ESTADÍSTICA Y FRECUENCIAS
        # ---------------------------------------------------------------------
        elif is_stats:
            return {
                "title": f"Laboratorio Interactivo de Organización de Datos y Frecuencias: {topic}",
                "format": "simulacion",
                "instructions": "Manipula el tamaño muestral (N) y los intervalos de clase (K) para observar en tiempo real la construcción de la tabla de frecuencias y la transición entre gráfico discreto e histograma continuo.",
                "narrative": f"Laboratorio de experimentación empírica para {topic} en {subject}. Permite examinar la densidad de frecuencias, la amplitud de intervalo y la pertinencia gráfica.",
                "content_payload": {
                    "type": "canvas_statistics_frequencies",
                    "canvas_width": 720,
                    "canvas_height": 380,
                    "default_params": {
                        "sample_size": 120,
                        "class_intervals": 6,
                        "variable_nature": "cuantitativa_continua"
                    },
                    "parameters_definition": [
                        {"id": "sample_size", "label": "Tamaño Muestral (N)", "min": 30, "max": 500, "default": 120, "step": 10, "unit": "casos"},
                        {"id": "class_intervals", "label": "Intervalos de Clase (K)", "min": 4, "max": 12, "default": 6, "step": 1, "unit": "intervalos"},
                        {"id": "is_continuous", "label": "Naturaleza de Escala", "options": ["Cualitativa (Barras)", "Cuantitativa Continua (Histograma)"]}
                    ],
                    "target_question": "¿Cuál es la frecuencia relativa porcentual (%) del intervalo central de mayor concentración?",
                    "correct_value": 32.5,
                    "tolerance": 2.0
                },
                "bloom_level": "Analizar / Experimentar (Nivel 4)",
                "competencies": ["experimentacion_estadistica", "distribucion_frecuencias", "representacion_grafica"]
            }

        # ---------------------------------------------------------------------
        # 5. LABORATORIO PARAMÉTRICO DINÁMICO GENERAL
        # ---------------------------------------------------------------------
        else:
            return {
                "title": f"Laboratorio de Simulación Paramétrica: {topic} ({subject})",
                "format": "simulacion",
                "instructions": "Ajusta las variables operativas en los controles para observar la dinámica del sistema experimental en el Canvas interactivo y calcular el punto de equilibrio o valor objetivo.",
                "narrative": f"Simulador conceptual interactivo para {topic} ({unit} en {subject}). Permite al estudiante manipular parámetros experimentales y observar sus efectos inmediatos.",
                "content_payload": {
                    "type": "canvas_parametric_dynamic",
                    "canvas_width": 720,
                    "canvas_height": 380,
                    "default_params": {
                        "param_intensidad": 50.0,
                        "param_tasa": 2.5,
                        "param_factor": 10.0
                    },
                    "parameters_definition": [
                        {"id": "param_intensidad", "label": f"Intensidad de {topic[:20]}", "min": 10.0, "max": 100.0, "default": 50.0, "step": 5.0, "unit": "pts"},
                        {"id": "param_tasa", "label": "Tasa de Variación", "min": 0.5, "max": 10.0, "default": 2.5, "step": 0.5, "unit": "x"},
                        {"id": "param_factor", "label": "Factor de Calibración", "min": 1.0, "max": 20.0, "default": 10.0, "step": 1.0, "unit": "%"}
                    ],
                    "target_question": "¿Cuál es el valor resultante del indicador de rendimiento bajo los parámetros fijados?",
                    "correct_value": 125.0,
                    "tolerance": 2.5
                },
                "bloom_level": "Analizar / Experimentar (Nivel 4)",
                "competencies": ["experimentacion_disciplinar", "analisis_sensibilidad", "pensamiento_sistemico"]
            }

    # =========================================================================
    # SÍNTESIS DE RÚBRICAS ANALÍTICAS (Moodle gradingform_rubric)
    # =========================================================================
    @classmethod
    def synthesize_rubric(cls, user_prompt: str, tool_spec: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Crea una rúbrica analítica rigurosa (100 pts) adaptada a los contenidos y competencias evaluadas."""
        ctx = cls.parse_curriculum_context(user_prompt)
        subject = ctx["subject"]
        unit = ctx["unit"]
        topic = ctx["topic_title"]

        criteria = [
            {
                "id": "crit_1",
                "name": f"Dominio Teórico y Conceptual de {topic[:35]}",
                "description": f"Comprensión, definición rigurosa y uso adecuado del vocabulario técnico de {unit} en {subject}.",
                "max_points": 25.0,
                "levels": [
                    {"name": "Insuficiente", "points": 5.0, "descriptor": f"Confunde conceptos clave de {topic.lower()} o emplea terminología imprecisa."},
                    {"name": "En Proceso", "points": 15.0, "descriptor": f"Identifica conceptos básicos de {unit} pero con inconsistencias teóricas menores."},
                    {"name": "Competente", "points": 20.0, "descriptor": f"Demuestra comprensión sólida de {topic.lower()} y maneja con precisión el marco teórico de la cátedra."},
                    {"name": "Sobresaliente", "points": 25.0, "descriptor": f"Dominio conceptual impecable, articulando {topic.lower()} con principios epistemológicos avanzados de {subject}."}
                ]
            },
            {
                "id": "crit_2",
                "name": "Aplicación Metodológica y Procedimental",
                "description": f"Rigor en la aplicación de modelos, fórmulas, matrices o procedimientos específicos de {unit}.",
                "max_points": 25.0,
                "levels": [
                    {"name": "Insuficiente", "points": 5.0, "descriptor": "Aplica procedimientos erróneos o descontextualizados respecto a la consigna."},
                    {"name": "En Proceso", "points": 15.0, "descriptor": "Sigue los pasos metodológicos pero comete errores operativos o de delimitación."},
                    {"name": "Competente", "points": 20.0, "descriptor": f"Procedimiento riguroso, consistente y bien estructurado conforme a las pautas de {unit}."},
                    {"name": "Sobresaliente", "points": 25.0, "descriptor": "Ejecución procedimental óptima, justificada paso a paso con exactitud técnica y metodológica."}
                ]
            },
            {
                "id": "crit_3",
                "name": "Análisis de Datos y Resolución Fundamentada",
                "description": "Capacidad para interpretar evidencias, contrastar resultados y resolver situaciones problemáticas.",
                "max_points": 25.0,
                "levels": [
                    {"name": "Insuficiente", "points": 5.0, "descriptor": "Respuestas inconexas, sin respaldo en los datos ni justificación pedagógica."},
                    {"name": "En Proceso", "points": 15.0, "descriptor": "Resolución parcial; interpreta datos pero con fundamentación débil o incompleta."},
                    {"name": "Competente", "points": 20.0, "descriptor": "Resolución completa, coherente y fundada en las evidencias y contenidos analizados."},
                    {"name": "Sobresaliente", "points": 25.0, "descriptor": "Análisis profundo y agudo, vinculando datos, teoría y conclusiones con alto sentido crítico."}
                ]
            },
            {
                "id": "crit_4",
                "name": "Comunicación Académica y Criterio Profesional / Ético",
                "description": f"Claridad argumentativa, pertinencia en la presentación y consideraciones éticas en {subject}.",
                "max_points": 25.0,
                "levels": [
                    {"name": "Insuficiente", "points": 5.0, "descriptor": "Expresión confusa, desarticulada o carente de rigor académico formal."},
                    {"name": "En Proceso", "points": 15.0, "descriptor": "Comunicación aceptable pero con fallas de redacción o justificación ética superficial."},
                    {"name": "Competente", "points": 20.0, "descriptor": "Comunicación académica clara, estructurada y respetuosa de los criterios de la disciplina."},
                    {"name": "Sobresaliente", "points": 25.0, "descriptor": "Presentación impecable, elocuente y con madurez reflexiva sobre las implicancias profesionales y éticas."}
                ]
            }
        ]

        return {
            "rubric_title": f"Rúbrica Analítica de Evaluación: {subject} - {unit} ({topic})",
            "total_score": 100,
            "criteria": criteria
        }
