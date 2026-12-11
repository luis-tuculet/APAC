import re
from typing import Dict, Any, List

DISCIPLINE_KEYWORDS = {
    "comunicacion_medios": [
        "comunicación", "comunicacion", "medios", "periodismo", "periodística", "periodistica",
        "prensa", "editorial", "noticia", "noticias", "fake news", "clickbait", "desinformación",
        "desinformacion", "audiovisual", "opinión pública", "agenda setting", "redes sociales",
        "kovach", "rosenstiel", "somoza", "deontología periodística", "audiencia", "fact-checking",
        "verificación de fuentes", "primicia", "fuente periodística"
    ],
    "derecho_penal": [
        "abogacía", "abogacia", "derecho penal", "delito", "hurto", "imputación", "imputacion",
        "fiscalía", "fiscalia", "sobreseimiento", "código penal", "antijuridicidad", "tipicidad",
        "juez de garantías", "garantías constitucionales", "jurisprudencia penal", "bien jurídico",
        "estado de necesidad", "atenuante", "agravante", "legítima defensa"
    ],
    "fisica_ingenieria": [
        "física", "fisica", "cinemática", "cinematica", "dinámica", "dinamica", "rozamiento",
        "frenado", "velocidad", "aceleración", "aceleracion", "newton", "mecánica", "energia mecánica",
        "mruv", "adherencia", "neumático", "calzada", "trayectoria"
    ],
    "matematica_finanzas": [
        "matemática", "matematica", "financiera", "cuotas", "inflación", "inflacion", "descuento",
        "tasa de interés", "interés compuesto", "valor actual neto", "van", "tea", "costo de oportunidad",
        "flujo de fondos", "actuarial", "capitalización", "anualidad"
    ],
    "quimica_farmacia": [
        "química", "quimica", "estequiometría", "reactivo limitante", "concentración", "moles",
        "ph", "ácido", "lavandina", "hipoclorito", "gas cloro", "muriático", "idlh", "reacción química",
        "molaridad", "solución"
    ],
    "metodologia_estadistica": [
        "estadística", "estadistica", "metodología", "metodologia", "matriz de datos",
        "variable nominal", "variable ordinal", "escala de medición", "frecuencia", "muestreo",
        "encuesta", "censo", "histograma", "operacionalización"
    ],
    "historia_sociedad": [
        "historia", "revolución", "revolucion", "cabildo", "pacto federal", "crisis institucional",
        "fuentes primarias", "bando oficial", "soberanía capitular", "emancipación", "virreinato"
    ]
}


def detect_discipline(
    subject: str = "",
    topic_title: str = "",
    thematic_content: str = "",
    bibliography: str = ""
) -> str:
    """
    Calcula la afinidad disciplinar mediante ponderación multivariable:
    - Materia / Asignatura: Peso 12x (máxima prioridad)
    - Título del Tema: Peso 6x
    - Bibliografía de cátedra: Peso 2.5x
    - Contenidos temáticos: Peso 1.0x
    """
    subj_lower = (subject or "").lower()
    topic_lower = (topic_title or "").lower()
    bib_lower = (bibliography or "").lower()
    text_lower = (thematic_content or "").lower()

    scores = {disc: 0.0 for disc in DISCIPLINE_KEYWORDS}

    for disc, kws in DISCIPLINE_KEYWORDS.items():
        for kw in kws:
            if kw in subj_lower:
                scores[disc] += 12.0
            if kw in topic_lower:
                scores[disc] += 6.0
            if kw in bib_lower:
                scores[disc] += 2.5
            if kw in text_lower:
                scores[disc] += 1.0

    best_disc = max(scores, key=scores.get)
    if scores[best_disc] >= 2.0:
        return best_disc

    return "general_contextual"

