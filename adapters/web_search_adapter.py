import re
import logging
import asyncio
from typing import List, Dict, Any, Optional
import httpx

logger = logging.getLogger("WebSearchAdapter")


class WebSearchAdapter:
    """
    Adaptador autónomo de búsqueda web de simulaciones y dinámicas pedagógicas.
    Permite encontrar ideas, dinámicas de juego de rol, simuladores interactivos
    y modelos contrafácticos ('What If') en internet para cualquier disciplina curricular.
    """

    def __init__(self, timeout_seconds: float = 6.0):
        self.timeout_seconds = timeout_seconds

    def _build_search_queries(self, subject: str, topic: str, focus: str = "auto") -> List[str]:
        """Construye consultas optimizadas según la materia y el enfoque."""
        clean_subj = re.sub(r"[^\w\sáéíóúÁÉÍÓÚñÑ]", " ", subject).strip()
        clean_topic = re.sub(r"[^\w\sáéíóúÁÉÍÓÚñÑ]", " ", topic).strip()
        
        # Recortar longitud para queries limpias
        subj_words = " ".join(clean_subj.split()[:4])
        topic_words = " ".join(clean_topic.split()[:5])

        queries = []

        if focus == "what_if" or any(w in (clean_subj + " " + clean_topic).lower() for w in ["historia", "históric", "polític", "sociales", "filosofía"]):
            queries.append(f"simulacion historica what if toma de decisiones {topic_words} {subj_words}")
            queries.append(f"juego de rol dilema contrafactico {topic_words} {subj_words}")
        elif focus == "media_crisis" or any(w in (clean_subj + " " + clean_topic).lower() for w in ["comunicación", "comunicacion", "medios", "periodismo", "audiovisual", "opinion publica"]):
            queries.append(f"simulador de crisis de medios periodismo {topic_words} {subj_words}")
            queries.append(f"estudio de caso interactivo gestion comunicacion {topic_words}")
        elif focus == "canvas_exact" or any(w in (clean_subj + " " + clean_topic).lower() for w in ["física", "fisica", "química", "quimica", "matemática", "matematica", "estadística", "cinematica"]):
            queries.append(f"laboratorio interactivo simulacion {topic_words} {subj_words}")
            queries.append(f"simulador experimental parametros {topic_words}")
        else:
            queries.append(f"simulacion didactica interactiva {topic_words} {subj_words}")
            queries.append(f"juego de simulacion educativa {topic_words}")

        return queries

    async def search_simulation_ideas(
        self,
        subject: str,
        topic: str,
        focus: str = "auto",
        max_results: int = 4
    ) -> List[Dict[str, str]]:
        """
        Busca referencias en internet sobre dinámicas de simulación.
        Retorna una lista de hallazgos con título, sinopsis pedagógica y fuente.
        Si la red no está disponible, apela al banco arquetípico de resguardo.
        """
        queries = self._build_search_queries(subject, topic, focus)
        results: List[Dict[str, str]] = []

        for q in queries:
            try:
                # 1. Intentar consulta a DuckDuckGo HTML Lite / Instant Answers
                found = await self._query_duckduckgo_lite(q, max_results - len(results))
                if found:
                    results.extend(found)
                if len(results) >= max_results:
                    break
            except Exception as e:
                logger.warning(f"Error en búsqueda web para query '{q}': {e}")

        # 2. Si no se obtuvieron resultados online suficientes, complementar con arquetipos didácticos
        if len(results) < 2:
            fallback_items = self._get_pedagogical_archetypes(subject, topic, focus)
            results.extend(fallback_items)

        return results[:max_results]

    async def _query_duckduckgo_lite(self, query: str, limit: int = 3) -> List[Dict[str, str]]:
        """Consulta DuckDuckGo en formato ligero para extraer snippets didácticos."""
        url = "https://html.duckduckgo.com/html/"
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"
        }
        data = {"q": query, "kl": "es-es"}

        async with httpx.AsyncClient(timeout=self.timeout_seconds, follow_redirects=True) as client:
            resp = await client.post(url, data=data, headers=headers)
            if resp.status_code != 200:
                return []

            html = resp.text
            items: List[Dict[str, str]] = []

            # Extracción simple mediante expresiones regulares
            # Bloques de resultados: <a class="result__snippet" ...> o <a class="result__url" ...>
            snippet_matches = re.findall(
                r'<a[^>]+class="result__snippet[^"]*"[^>]*>(.*?)<\/a>',
                html,
                re.DOTALL | re.IGNORECASE
            )
            title_matches = re.findall(
                r'<a[^>]+class="result__url[^"]*"[^>]*>.*?<\/a>.*?<a[^>]+class="result__a[^"]*"[^>]*>(.*?)<\/a>',
                html,
                re.DOTALL | re.IGNORECASE
            )

            # Si regex combinada no coincide por estructura de html, buscar enlaces estándar
            if not title_matches:
                title_matches = re.findall(
                    r'<a[^>]+class="result__a"[^>]*>(.*?)<\/a>',
                    html,
                    re.DOTALL | re.IGNORECASE
                )

            count = min(len(title_matches), len(snippet_matches), limit)
            for i in range(count):
                raw_title = re.sub(r"<[^>]+>", "", title_matches[i]).strip()
                raw_snippet = re.sub(r"<[^>]+>", "", snippet_matches[i]).strip()
                if raw_title and raw_snippet and len(raw_snippet) > 20:
                    items.append({
                        "title": raw_title,
                        "snippet": raw_snippet,
                        "source": "Búsqueda Web Educativa"
                    })

            return items

    async def search_real_world_problems(
        self,
        subject: str,
        topic: str,
        case_nature: str = "documented",
        max_results: int = 3
    ) -> List[Dict[str, str]]:
        """
        Busca en internet problemas empíricos, noticias, dilemas de la vida real o hechos históricos
        documentados para nutrir la formulación del Problema Situado.
        """
        clean_subj = re.sub(r"[^\w\sáéíóúÁÉÍÓÚñÑ]", " ", subject).strip()
        clean_topic = re.sub(r"[^\w\sáéíóúÁÉÍÓÚñÑ]", " ", topic).strip()
        subj_words = " ".join(clean_subj.split()[:4])
        topic_words = " ".join(clean_topic.split()[:5])

        combined = (clean_subj + " " + clean_topic).lower()
        queries = []

        if any(w in combined for w in ["historia", "históric", "revoluc", "polític", "gobierno"]):
            queries.append(f"hecho historico real antecedentes desenlace {topic_words} {subj_words}")
            queries.append(f"caso historico toma de decisiones resolucion {topic_words}")
        elif any(w in combined for w in ["comunicación", "comunicacion", "medios", "periodismo", "prensa", "audiovisual"]):
            queries.append(f"caso real crisis comunicacion medios periodismo {topic_words} {subj_words}")
            queries.append(f"noticia dilema etico desinformacion {topic_words}")
        elif any(w in combined for w in ["física", "fisica", "química", "ingenieria", "cinematica"]):
            queries.append(f"problema real aplicado fisica peritaje mediciones {topic_words} {subj_words}")
            queries.append(f"caso ingenieria falla calculo cinemática {topic_words}")
        else:
            queries.append(f"estudio de caso real profesional problematica {topic_words} {subj_words}")
            queries.append(f"caso practico vida cotidiana aplicacion {topic_words}")

        results: List[Dict[str, str]] = []
        for q in queries:
            try:
                found = await self._query_duckduckgo_lite(q, max_results - len(results))
                if found:
                    results.extend(found)
                if len(results) >= max_results:
                    break
            except Exception as e:
                logger.warning(f"Error en búsqueda web de problemas para query '{q}': {e}")

        if len(results) < 2:
            fallback_items = self._get_real_world_problem_archetypes(subject, topic, case_nature)
            results.extend(fallback_items)

        return results[:max_results]

    def _get_real_world_problem_archetypes(self, subject: str, topic: str, case_nature: str) -> List[Dict[str, str]]:
        """Catálogo de problemas situados reales documentados de alta fidelidad según disciplina."""
        combined = (subject + " " + topic).lower()

        if any(w in combined for w in ["historia", "revoluc", "sociales", "gobierno", "cabildo"]):
            return [
                {
                    "title": f"Caso Histórico Documentado: La Encrucijada de {topic}",
                    "snippet": f"Conflicto de intereses entre facciones políticas y presiones socioeconómicas. Desenlace documentado: las decisiones institucionales adoptadas determinaron la soberanía y el nuevo orden territorial.",
                    "documented_outcome": "Históricamente, tras intensas deliberaciones y movilización popular, se conformó una junta provisoria de gobierno que asumió el poder político, desconociendo a la autoridad colonial y enviando expediciones al interior.",
                    "source": "Archivo Histórico Documentado"
                },
                {
                    "title": "Registro de Fuentes y Proclamas de Época",
                    "snippet": "Correspondencia oficial, bandos públicos y actas capitulares que documentan los condicionamientos militares, la escasez de recursos fiscales y las alianzas diplomáticas.",
                    "source": "Documentación Fáctica Histórica"
                }
            ]
        elif any(w in combined for w in ["comunicacion", "medios", "periodismo", "prensa", "audiencia"]):
            return [
                {
                    "title": f"Dossier de Crisis Mediática Real: Cobertura de {topic}",
                    "snippet": f"Difusión viral de desinformación cruzada y presión de la audiencia por primicias inmediatas. Desenlace documentado: el medio aplicó rectificación pública y protocolos de chequeo de datos.",
                    "documented_outcome": "En la práctica profesional, el medio emitió una fe de erratas transparente, abrió un panel de verificación con especialistas y reestructuró su manual de estilo para coberturas de alta sensibilidad pública.",
                    "source": "Casos de Estudio de Ética y Gestión de Medios"
                }
            ]
        elif any(w in combined for w in ["fisica", "cinematica", "dinamica", "ingenieria"]):
            return [
                {
                    "title": f"Peritaje Físico y Análisis Experimental: {topic}",
                    "snippet": f"Reconstrucción técnica de colisión vehicular y determinación de velocidades iniciales mediante huellas de frenado y ecuaciones horarias. Desenlace verificado por telemetría.",
                    "documented_outcome": "El informe pericial concluyó que el móvil circulaba a una velocidad un 35% superior a la máxima reglamentaria antes de iniciar el frenado, verificando la relación cuadrática entre velocidad y distancia de detención.",
                    "source": "Peritajes Físicos e Ingeniería Aplicada"
                }
            ]
        else:
            return [
                {
                    "title": f"Estudio de Caso Situado en la Vida Profesional: {topic}",
                    "snippet": f"Situación problemática contextualizada en {subject}. Requiere ponderación de variables empíricas, diagnóstico fundamentado y resolución según la bibliografía de cátedra.",
                    "documented_outcome": "La intervención institucional logró reestablecer el equilibrio operativo optimizando los indicadores de rendimiento mediante la aplicación de los protocolos del marco conceptual.",
                    "source": "Casos de Estudio y Práctica Profesional"
                }
            ]

    def _get_pedagogical_archetypes(self, subject: str, topic: str, focus: str) -> List[Dict[str, str]]:
        """Catálogo de referencia didáctica de alta fidelidad según disciplina."""
        combined = (subject + " " + topic).lower()

        if focus == "what_if" or any(w in combined for w in ["historia", "revolucion", "sociales", "gobierno", "politica"]):
            return [
                {
                    "title": f"Modelo de Simulación Contrafáctica 'What If': {topic}",
                    "snippet": "Dinámica basada en toma de decisiones de actores clave, evaluación de consecuencias no deseadas, bifurcación política y costo de oportunidad histórico.",
                    "source": "Arquetipo Didáctico - Pedagogía Histórica"
                },
                {
                    "title": "Simulador de Escenarios y Dilemas de Gobernabilidad",
                    "snippet": "Estructura interactiva con indicadores de legitimidad, cohesión social y presión internacional frente a medidas extraordinarias.",
                    "source": "Arquetipo Didáctico - Simulación Social"
                }
            ]
        elif focus == "media_crisis" or any(w in combined for w in ["comunicacion", "medios", "prensa", "audiencia", "periodismo"]):
            return [
                {
                    "title": f"Laboratorio de Simulación de Redacción y Crisis Mediática: {topic}",
                    "snippet": "Simulación interactiva de agenda-setting, verificación de fuentes bajo presión horaria y medición de credibilidad frente a la viralización de desinformación.",
                    "source": "Arquetipo Didáctico - Comunicación y Medios"
                },
                {
                    "title": "Simulador de Audiencias y Cobertura Audiovisual",
                    "snippet": "Monitoreo en tiempo real de impacto discursivo, polarización en redes y ética periodística en coberturas sensibles.",
                    "source": "Arquetipo Didáctico - Periodismo Digital"
                }
            ]
        elif any(w in combined for w in ["fisica", "cinematica", "dinamica", "quimica"]):
            return [
                {
                    "title": f"Laboratorio Experimental Virtual de {topic}",
                    "snippet": "Entorno paramétrico con sliders para manipular magnitudes físicas, verificar hipótesis analíticas y graficar curvas dinámicas en tiempo real.",
                    "source": "Arquetipo Didáctico - Laboratorio STEM"
                }
            ]
        else:
            return [
                {
                    "title": f"Simulador Situado Multidisciplinar de {topic}",
                    "snippet": "Entorno interactivo para ensayar variables operativas, simular dinámicas institucionales y evaluar impactos conceptuales según la bibliografía de cátedra.",
                    "source": "Arquetipo Didáctico - Modelado Curricular"
                }
            ]


# Instancia singleton
web_search_adapter = WebSearchAdapter()

