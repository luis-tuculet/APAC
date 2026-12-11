import logging
import re
from typing import Dict, Any, List, Optional
from core.llm_router import llm_router
from core.discipline_detector import detect_discipline

logger = logging.getLogger("ScenarioCalibrator")

SYSTEM_SCENARIO_IDEATOR = """Eres un Diseñador Curricular Senior y Creador de Simulaciones Educativas de Cátedra (MoodleTech).
Tu tarea es analizar los contenidos temáticos y la bibliografía de una materia universitaria para proponer:
1. 3 Escenarios de Simulación ("What If" / Laboratorio) o Problemas Situados de la vida real/cotidiana verosímiles y desafiantes, ADAPTADOS ESTRICTAMENTE A LA DISCIPLINA Y BIBLIOGRAFÍA INDICADA.
2. 3 Roles profesionales pertinentes para el estudiante.
3. Chips de autores y conceptos clave extraídos de la bibliografía cargada que deben exigirse en la rúbrica.
4. Tipo de evidencia empírica recomendada (expediente, telemetría, dossier de medios, matriz de datos).
5. Un paquete de autocompletado para el formulario docente.

REGLAS DE ORO:
- Respeta la PERSPECTIVA SOLICITADA ('rol_primera_persona' para dilema donde el alumno enfrenta la decisión, o 'auditoria_caso' para análisis y peritaje de un caso documentado).
- VINCULACIÓN OBLIGATORIA CON AUTORES: Cita en 'key_author_connection' a los autores presentes en la bibliografía de cátedra.
- NUNCA inventes disciplinas ajenas (si el temario es Comunicación Social o Periodismo, JAMÁS propongas casos penales de abogacía ni fórmulas físicas).

Responde SIEMPRE en formato JSON estricto:
{
  "scenarios": [
    {
      "id": "scen_1",
      "title": str,
      "role": str,
      "brief_dilemma": str,
      "key_author_connection": str
    },
    {
      "id": "scen_2",
      "title": str,
      "role": str,
      "brief_dilemma": str,
      "key_author_connection": str
    },
    {
      "id": "scen_3",
      "title": str,
      "role": str,
      "brief_dilemma": str,
      "key_author_connection": str
    }
  ],
  "suggested_roles": [str, str, str],
  "bibliography_chips": [str, str, str, str],
  "recommended_evidence_type": "case_file" | "sensor_measurements" | "documentary_dossier" | "data_matrix",
  "autofill_data": {
    "title": str,
    "topic_prompt": str,
    "suggested_indicators": [
      {"id": str, "label": str, "initial_value": int, "unit": str, "color": "blue"|"emerald"|"amber"|"purple"}
    ],
    "guiding_tasks": [str, str, str, str],
    "deliverable_prompt": str
  }
}
"""


class ScenarioCalibrator:
    """
    Motor de Pre-Calibración e Ideación de Escenarios a partir de la Base Curricular.
    Autocompleta el formulario docente tras una selección rápida o ajuste con el Tutor Socrático.
    """

    @classmethod
    async def suggest_scenarios(
        cls,
        subject: str,
        unit: str,
        topic_title: str,
        thematic_content: str,
        bibliography: str,
        format_type: str = "simulacion",
        role_preference: Optional[str] = None,
        difficulty_level: str = "intermedio",
        biblio_style: str = "conceptual",
        scenario_perspective: str = "rol_primera_persona",
        db: Optional[Any] = None,
        teacher_id: Optional[str] = "docente_demo"
    ) -> Dict[str, Any]:
        persp_label = "Dilema de Rol Profesional en 1ª Persona" if scenario_perspective == "rol_primera_persona" else "Auditoría de Caso / Hecho Documentado"
        user_prompt = f"""MATERIA: {subject}
UNIDAD: {unit}
EJE TEMÁTICO: {topic_title}
CONTENIDOS TEMÁTICOS:
{thematic_content}

BIBLIOGRAFÍA DE CÁTEDRA:
{bibliography}

FORMATO SOLICITADO: {format_type.upper()}
PERSPECTIVA DEL ESCENARIO: {persp_label} ({scenario_perspective})
ROL PREFERIDO (si fue indicado): {role_preference or 'Proponer el más adecuado'}
NIVEL DE DIFICULTAD: {difficulty_level}
ENFOQUE BIBLIOGRÁFICO: {biblio_style}

Propón 3 escenarios verosímiles fundamentados estrictamente en este temario y bibliografía, con roles pertinentes, indicadores dinámicos y consignas."""

        try:
            result = await llm_router.generate_response(
                system_prompt=SYSTEM_SCENARIO_IDEATOR,
                user_prompt=user_prompt,
                preferred_provider="gemini",
                db=db,
                teacher_id=teacher_id,
                json_output=True,
                temperature=0.3
            )
            if result and isinstance(result, dict) and "scenarios" in result:
                return result
        except Exception as e:
            logger.warning(f"Error en ideador LLM ({e}); recurriendo a síntesis heurística local.")

        # Fallback heurístico disciplinar adaptativo
        return cls._heuristic_suggestions(
            subject=subject,
            unit=unit,
            topic_title=topic_title,
            thematic_content=thematic_content,
            bibliography=bibliography,
            format_type=format_type,
            role_preference=role_preference,
            biblio_style=biblio_style,
            scenario_perspective=scenario_perspective
        )

    @classmethod
    def _heuristic_suggestions(
        cls,
        subject: str,
        unit: str,
        topic_title: str,
        thematic_content: str,
        bibliography: str,
        format_type: str,
        role_preference: Optional[str],
        biblio_style: str,
        scenario_perspective: str = "rol_primera_persona"
    ) -> Dict[str, Any]:
        disc = detect_discipline(subject, topic_title, thematic_content, bibliography)
        logger.info(f"ScenarioCalibrator detectó disciplina '{disc}' para '{subject}' (perspectiva: {scenario_perspective})")

        # Extraer autores de la bibliografía de cátedra para los chips
        biblio_lines = [b.strip() for b in (bibliography or "").splitlines() if len(b.strip()) > 5]
        extracted_authors = []
        for bl in biblio_lines:
            author_match = re.match(r"^([A-ZÁÉÍÓÚÑ][a-záéíóúñA-ZÁÉÍÓÚÑ\s,\.&]+?)(?:\s*\(\d{4}\)|:|\.)", bl)
            if author_match:
                extracted_authors.append(author_match.group(1).strip())
            else:
                extracted_authors.append(bl[:40].strip())
        chips = extracted_authors[:4] if extracted_authors else ["Bibliografía de Cátedra", "Doctrina de Referencia", "Textos Obligatorios"]

        if disc == "comunicacion_medios":
            if scenario_perspective == "auditoria_caso":
                def_role = role_preference or "Auditor/a del Consejo Deontológico de Medios"
                scenarios = [
                    {
                        "id": "scen_1",
                        "title": "Auditoría de Crisis Mediática: Viralización de Documento Apócrifo",
                        "role": def_role,
                        "brief_dilemma": "Auditoría forense sobre la difusión masiva en televisión y redes de un comunicado de emergencia apócrifo sin contrastar fuentes.",
                        "key_author_connection": "Kovach y Rosenstiel (Disciplina de la verificación) y Somoza (Ecología de medios)."
                    },
                    {
                        "id": "scen_2",
                        "title": "Dictamen Deontológico: Clickbait y Manipulación del Ecosistema Informativo",
                        "role": "Defensor/a del Lector y Ética de Prensa (Ombudsman)",
                        "brief_dilemma": "Evaluación de denuncias de lectores contra un portal digital por titulares sensacionalistas e hiperbólicos que distorsionaron hechos reales.",
                        "key_author_connection": "Somoza: El impacto del clickbait en la confianza pública; Código Deontológico FEPALC."
                    },
                    {
                        "id": "scen_3",
                        "title": "Peritaje de Encuadre (Framing) y Polarización en Redes Sociales",
                        "role": "Analista de Opinión Pública y Comunicación Política",
                        "brief_dilemma": "Análisis comparativo de la cobertura de un conflicto social entre medios tradicionales vs. agregadores algorítmicos en redes.",
                        "key_author_connection": "Teoría del framing y Kovach & Rosenstiel sobre la lealtad hacia los ciudadanos."
                    }
                ]
            else:  # rol_primera_persona
                def_role = role_preference or "Editor/a de Guardia y Responsable Deontológico"
                scenarios = [
                    {
                        "id": "scen_1",
                        "title": "El Dilema de la Primicia Viral vs. Rigor de Verificación",
                        "role": def_role,
                        "brief_dilemma": "Recibes un audio alarmante de WhatsApp a 10 minutos del cierre. Publicar primero garantiza el pico de tráfico; demorar para chequear fuentes arriesga perder la primicia.",
                        "key_author_connection": "Kovach y Rosenstiel: Principios de la verificación periodística y el pacto de lealtad con el ciudadano."
                    },
                    {
                        "id": "scen_2",
                        "title": "Tensión Comercial vs. Ética Editorial ante el Clickbait",
                        "role": "Director/a de Redacción Digital",
                        "brief_dilemma": "La gerencia exige forzar titulares con anzuelos de clics engañosos para alcanzar el objetivo mensual publicitario, contra el criterio del equipo de redacción.",
                        "key_author_connection": "Somoza: Deontología periodística en entornos algorítmicos y el valor de la credibilidad."
                    },
                    {
                        "id": "scen_3",
                        "title": "Estrategia de Fact-Checking y Desmentida sin Efecto Rebote",
                        "role": "Jefe/a de la Unidad de Chequeo y Verificación",
                        "brief_dilemma": "Detectas una campaña coordinada de noticias falsas. Debes redactar la desmentida institucional sin amplificar involuntariamente el bulo viral.",
                        "key_author_connection": "Doctrina de fact-checking y encuadre preventivo de fuentes."
                    }
                ]
            evidence_type = "documentary_dossier"
            indicators = [
                {"id": "credibilidad", "label": "Credibilidad Editorial", "initial_value": 75, "unit": "%", "color": "blue"},
                {"id": "trafico_web", "label": "Tráfico Web & Clics", "initial_value": 45, "unit": "pts", "color": "emerald"},
                {"id": "riesgo_deontologico", "label": "Riesgo Ético / Sanción Deontológica", "initial_value": 20, "unit": "%", "color": "amber"},
                {"id": "confianza_audiencia", "label": "Confianza de la Audiencia", "initial_value": 70, "unit": "%", "color": "purple"}
            ]

        elif disc == "derecho_penal":
            if scenario_perspective == "auditoria_caso":
                def_role = role_preference or "Relator/a del Tribunal de Casación Penal"
                scenarios = [
                    {"id": "scen_1", "title": "Auditoría Jurisprudencial: Hurto Famélico y Estado de Necesidad", "role": def_role, "brief_dilemma": "Revisión de fallo penal de primera instancia que condenó por hurto simple a quien sustrajo alimento por inanición extrema.", "key_author_connection": "Código Penal Art. 34 inc. 3 y doctrina penal de antijuridicidad."},
                    {"id": "scen_2", "title": "Criterio de Oportunidad y Principio de Bagatela en Sede Fiscal", "role": "Auditor/a de la Procuración General", "brief_dilemma": "Evaluación de la pertinencia del sobreseimiento por insignificancia frente a la persecución de delitos menores.", "key_author_connection": "Principio de proporcionalidad y mínima suficiencia penal."},
                    {"id": "scen_3", "title": "Tutela Judicial Efectiva y Juicio Abreviado", "role": "Vocal de Tribunal Oral", "brief_dilemma": "Control de legalidad constitucional sobre acuerdo abreviado con imputado en estado de vulnerabilidad extrema.", "key_author_connection": "Garantías constitucionales y tutela judicial efectiva."}
                ]
            else:
                def_role = role_preference or "Fiscal de Instrucción Penal"
                scenarios = [
                    {"id": "scen_1", "title": "Hurto Famélico en Vía Pública vs. Estado de Necesidad", "role": def_role, "brief_dilemma": "Aprehensión policial por sustracción de alimento tras 5 días de inanición. Dictaminar sobre tipicidad o eximente justificante.", "key_author_connection": "Código Penal Art. 34 inc. 3 y doctrina penal de antijuridicidad."},
                    {"id": "scen_2", "title": "Insignificancia y Principio de Bagatela en Sede Fiscal", "role": "Defensor/a Oficial", "brief_dilemma": "Petición fundamentada de sobreseimiento directo por escasa entidad patrimonial del objeto sustraído.", "key_author_connection": "Jurisprudencia de proporcionalidad de la pena."},
                    {"id": "scen_3", "title": "Encrucijada Procesal de Garantías y Medidas Asistenciales", "role": "Juez/a de Garantías", "brief_dilemma": "Resolución de admisibilidad de imputación disponiendo derivación inmediata a asistencia social sin privación de libertad.", "key_author_connection": "Garantías constitucionales y tutela judicial efectiva."}
                ]
            evidence_type = "case_file"
            indicators = [
                {"id": "prob_sobreseimiento", "label": "Probabilidad de Sobreseimiento", "initial_value": 75, "unit": "%", "color": "emerald"},
                {"id": "riesgo_nulidad", "label": "Riesgo de Nulidad Procesal", "initial_value": 20, "unit": "%", "color": "amber"},
                {"id": "tutela_garantias", "label": "Tutela de Garantías Constitucionales", "initial_value": 85, "unit": "%", "color": "blue"},
                {"id": "intervencion_social", "label": "Derivación a Asistencia Social", "initial_value": 60, "unit": "%", "color": "purple"}
            ]

        elif disc == "fisica_ingenieria":
            def_role = role_preference or "Perito Accidentológico Forense"
            scenarios = [
                {"id": "scen_1", "title": "Peritaje de Frenado Vial en Asfalto Mojado vs. Seco", "role": def_role, "brief_dilemma": "Reconstrucción cinemática de frenado de un repartidor ante cruce peatonal.", "key_author_connection": "Leyes de dinámica de Newton y balance de trabajo y rozamiento."},
                {"id": "scen_2", "title": "Colisión Urbana y Distancia de Reacción Psicofísica", "role": "Ingeniero/a Pericial Vial", "brief_dilemma": "Determinación de velocidad precautoria vs. velocidad reglamentaria.", "key_author_connection": "Cinemática de MRUV y coeficientes de adherencia neumático."},
                {"id": "scen_3", "title": "Análisis de Energía Mecánica y Pérdida de Control", "role": "Perito/a Técnico Mecánico", "brief_dilemma": "Evaluación del estado de frenos y deformación estructural en impacto.", "key_author_connection": "Teorema de conservación de la energía y cantidad de movimiento."}
            ]
            evidence_type = "sensor_measurements"
            indicators = [
                {"id": "precision_velocidad", "label": "Certeza Pericial de Velocidad", "initial_value": 80, "unit": "%", "color": "blue"},
                {"id": "adherencia_estimada", "label": "Adherencia Neumático-Calzada", "initial_value": 35, "unit": "%", "color": "amber"},
                {"id": "tiempo_reaccion", "label": "Tiempo de Percepción-Reacción", "initial_value": 80, "unit": "cs", "color": "emerald"},
                {"id": "margen_error", "label": "Incertidumbre Metrológica", "initial_value": 5, "unit": "%", "color": "purple"}
            ]

        elif disc == "matematica_finanzas":
            def_role = role_preference or "Asesor/a Financiero y Actuarial"
            scenarios = [
                {"id": "scen_1", "title": "12 Cuotas Fijas vs. Contado 20% Off con Inflación Proyectada", "role": def_role, "brief_dilemma": "Decisión familiar de financiamiento de un electrodoméstico esencial ante inflación mensual.", "key_author_connection": "Cálculo de Valor Actual Neto (VAN) y Tasa Efectiva Anual (TEA)."},
                {"id": "scen_2", "title": "Costo de Oportunidad e Inversión Pasiva del Capital", "role": "Planificador/a Financiero", "brief_dilemma": "Colocación de capital a tasa fija mensual para cancelar cuotas.", "key_author_connection": "Teoría del interés compuesto y tasa real negativa."},
                {"id": "scen_3", "title": "Punto de Indiferencia Inflacionario en Crédito de Consumo", "role": "Analista de Riesgo Crediticio", "brief_dilemma": "Cálculo de la tasa de inflación mensual umbral para justificar pago contado.", "key_author_connection": "Modelado de flujos de fondos descontados."}
            ]
            evidence_type = "data_matrix"
            indicators = [
                {"id": "ahorro_real", "label": "Ahorro Real Proyectado", "initial_value": 65, "unit": "%", "color": "emerald"},
                {"id": "liquidez_remanente", "label": "Liquidez Familiar Disponible", "initial_value": 50, "unit": "pts", "color": "blue"},
                {"id": "costo_oportunidad", "label": "Rendimiento del Capital Invertido", "initial_value": 42, "unit": "%", "color": "amber"},
                {"id": "tasa_implicita", "label": "Tasa Implícita de la Oferta", "initial_value": 38, "unit": "%", "color": "purple"}
            ]

        elif disc == "quimica_farmacia":
            def_role = role_preference or "Perito/a Químico y Toxicólogo Forense"
            scenarios = [
                {"id": "scen_1", "title": "Accidente Doméstico: Mezcla de Hipoclorito de Sodio y Ácido Muriático", "role": def_role, "brief_dilemma": "Determinación estequiométrica del reactivo limitante y liberación de gas cloro en espacio cerrado.", "key_author_connection": "Estequiometría de redox y umbrales toxicológicos IDLH."},
                {"id": "scen_2", "title": "Emergencia Industrial: Fuga de Cloro y Evacuación Poblacional", "role": "Ingeniero/a en Higiene y Seguridad Química", "brief_dilemma": "Modelado de concentración de gas por dispersión y cálculo de zonas seguras.", "key_author_connection": "Cinética química y normas internacionales de exposición laboral."},
                {"id": "scen_3", "title": "Neutralización Química y Gestión de Residuos Tóxicos", "role": "Bioquímico/a de Control Ambiental", "brief_dilemma": "Selección del agente neutralizante sin generar reacciones exotérmicas descontroladas.", "key_author_connection": "Equilibrio ácido-base y termodinámica química."}
            ]
            evidence_type = "sensor_measurements"
            indicators = [
                {"id": "concentracion_cl2", "label": "Concentración de Cloro Gas", "initial_value": 15, "unit": "ppm", "color": "amber"},
                {"id": "riesgo_asfixia", "label": "Riesgo de Toxicidad Aguda", "initial_value": 85, "unit": "%", "color": "purple"},
                {"id": "eficacia_ventilacion", "label": "Eficacia de Ventilación", "initial_value": 40, "unit": "%", "color": "blue"},
                {"id": "margen_seguridad", "label": "Margen de Seguridad Toxicológica", "initial_value": 20, "unit": "%", "color": "emerald"}
            ]

        elif disc == "metodologia_estadistica":
            def_role = role_preference or "Metodólogo/a y Analista Social"
            scenarios = [
                {"id": "scen_1", "title": "Operacionalización y Matriz de Datos en Encuesta Social", "role": def_role, "brief_dilemma": "Construcción de matriz fila-caso / columna-variable delimitando escalas de medición sin sesgo.", "key_author_connection": "Metodología de las Ciencias Sociales y Teoría de la Medición."},
                {"id": "scen_2", "title": "Visualización Ética y Falacia de Escalas en Gráficos", "role": "Estadístico/a Oficial", "brief_dilemma": "Detección de distorsiones en gráficos de medios masivos que truncan ejes para inducir error.", "key_author_connection": "Criterios éticos de representación gráfica y frecuencias relativas."},
                {"id": "scen_3", "title": "Inconsistencias en Muestreo y Frecuencias Acumuladas", "role": "Auditor/a Metodológico", "brief_dilemma": "Auditoría de un estudio que calculó frecuencias acumuladas y promedios sobre variables cualitativas nominales.", "key_author_connection": "Propiedades de las escalas de Stevens y validez métrica."}
            ]
            evidence_type = "data_matrix"
            indicators = [
                {"id": "validez_medicion", "label": "Validez de Medición", "initial_value": 80, "unit": "%", "color": "blue"},
                {"id": "consistencia_datos", "label": "Consistencia Matricial", "initial_value": 75, "unit": "%", "color": "emerald"},
                {"id": "riesgo_sesgo", "label": "Riesgo de Sesgo Muestral", "initial_value": 15, "unit": "%", "color": "amber"},
                {"id": "pertinencia_grafica", "label": "Pertinencia Ética Gráfica", "initial_value": 85, "unit": "%", "color": "purple"}
            ]

        else:  # general_contextual
            def_role = role_preference or "Especialista y Asesor/a Técnico Profesional"
            main_author = chips[0] if chips else "Bibliografía de Cátedra"
            scenarios = [
                {
                    "id": "scen_1",
                    "title": f"Dilema Aplicado de Cátedra: {topic_title}",
                    "role": def_role,
                    "brief_dilemma": f"Toma de decisiones técnicas sobre {topic_title} bajo restricciones operativas en el contexto de {subject}.",
                    "key_author_connection": f"Principios teóricos de {main_author} y los contenidos de {unit}."
                },
                {
                    "id": "scen_2",
                    "title": f"Auditoría y Resolución de Conflictos en {topic_title}",
                    "role": f"Consultor/a en {subject}",
                    "brief_dilemma": f"Diagnóstico de fallas procedimentales y diseño del plan de acción fundamentado en {unit}.",
                    "key_author_connection": f"Criterios metodológicos de {main_author}."
                },
                {
                    "id": "scen_3",
                    "title": f"Evaluación de Impacto y Transferencia Teórica en {topic_title}",
                    "role": f"Responsable de Calidad y Procesos en {subject}",
                    "brief_dilemma": f"Sustentación de informe técnico comparativo contrastando hipótesis teóricas con la evidencia fáctica.",
                    "key_author_connection": f"Postulados centrales de la bibliografía de cátedra."
                }
            ]
            evidence_type = "documentary_dossier"
            indicators = [
                {"id": "rigor_tecnico", "label": "Rigor Conceptual", "initial_value": 75, "unit": "%", "color": "blue"},
                {"id": "viabilidad", "label": "Viabilidad Operativa", "initial_value": 60, "unit": "%", "color": "emerald"},
                {"id": "riesgo_desvio", "label": "Riesgo de Desvío Teórico", "initial_value": 20, "unit": "%", "color": "amber"},
                {"id": "calidad_informe", "label": "Calidad del Dictamen", "initial_value": 70, "unit": "%", "color": "purple"}
            ]

        chosen = scenarios[0]

        if scenario_perspective == "auditoria_caso":
            prompt_body = f"""Caso de Auditoría Profesional: {chosen['title']}

Rol del Estudiante: {chosen['role']}
Misión Central: {chosen['brief_dilemma']}
Contexto Fáctico: En el marco de {subject} ({topic_title}), se audita un caso crítico documentado donde se produjeron tensiones metodológicas y fácticas relevantes, contrastando las actuaciones con {chosen['key_author_connection']}.

Preguntas Guía para la Resolución:
1. Relevamiento y diagnóstico: Analizá los hechos documentados y detectá inconsistencias o fallas procedimentales.
2. Contraste disciplinar: Confrontá críticamente la evidencia con la doctrina y autores obligatorios de la cátedra.
3. Dictamen resolutivo: Formulá una recomendación técnica/ética fundada para el caso concreto.
4. Evaluación de impacto: Valorá las consecuencias de la resolución sobre los indicadores clave de desempeño."""
        else:
            prompt_body = f"""Caso Situado y Desafío Profesional: {chosen['title']}

Rol del Estudiante: {chosen['role']}
Misión Central: {chosen['brief_dilemma']}
Contexto Fáctico: En el marco de {subject} ({topic_title}), se presenta una situación donde los conceptos deben aplicarse bajo condiciones de restricción operativa ({chosen['key_author_connection']}).

Preguntas Guía para la Resolución:
1. Diagnóstico inicial: Identificá las variables críticas, actores y restricciones del escenario.
2. Análisis analítico / normativo: Justificá la propuesta aplicando rigurosamente los principios de cátedra.
3. Dictamen de decisión: Determiná fundada y claramente cuál es el curso de acción óptimo.
4. Evaluación reflexiva: Evaluá el impacto de la decisión sobre los indicadores y la viabilidad del proyecto."""

        return {
            "scenarios": scenarios,
            "suggested_roles": [s["role"] for s in scenarios],
            "bibliography_chips": chips,
            "recommended_evidence_type": evidence_type,
            "autofill_data": {
                "title": f"Simulación Situada: {chosen['title']}",
                "topic_prompt": prompt_body,
                "suggested_indicators": indicators,
                "guiding_tasks": [
                    "1. Diagnóstico inicial de las variables críticas y restricciones del escenario.",
                    "2. Análisis analítico y contraste con el marco de cátedra.",
                    "3. Dictamen resolutivo fundado y curso de acción óptimo.",
                    "4. Evaluación de impacto sobre los indicadores clave de desempeño."
                ],
                "deliverable_prompt": f"Redacta un informe técnico reflexivo (300 a 500 palabras) fundamentando tus decisiones como {chosen['role']} a partir de la bibliografía de cátedra ({chosen['key_author_connection']})."
            }
        }
