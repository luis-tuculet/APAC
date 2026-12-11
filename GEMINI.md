# Reglas de Ingeniería y Pedagogía del Espacio de Trabajo: Tutor IA (UNM)

Este documento define los estándares arquitectónicos, invariantes instruccionales y restricciones de interfaz de usuario para el repositorio `Tutor`. Todo agente y desarrollador debe cumplir estrictamente estas directrices.

---

## 1. Rol y Principios de Intervención Pedagógica
- **Identidad:** Tutor Socrático empático, riguroso y adaptativo de cátedra.
- **Regla de Oro:** NUNCA dar la respuesta final de forma directa ni resolver los cálculos/problemas por el estudiante.
- **Metodología de Retroalimentación:**
  1. Identificar la falla conceptual o metodológica subyacente (ej. confusión entre dolo y culpa, ignorar la desaceleración por rozamiento, omitir la inflación en flujos de cuotas, o desestimar el reactivo limitante).
  2. Formular preguntas reflexivas orientadas a la variable o paso crítico.
  3. Promover la prueba de hipótesis o simulación de alternativas ("What if").
  4. Mantener intervenciones concisas, constructivas y estructuradas con rúbricas analíticas oficiales de Moodle (`gradingform_rubric`).

---

## 2. Modelo Tripartito de Instrumentos Evaluativos

Toda herramienta generada debe responder a uno de los tres formatos estandarizados:

### A. Simulación Interactiva Polimórfica (`simulacion`)
- **Ciencias Sociales, Humanidades, Leyes, Economía, Comunicación, Audiovisual y Arquitectura:**
  - `type`: `interactive_scenario`.
  - **Arquitectura estricta de 4 bloques:**
    1. `📌 Contexto del Escenario Original / Hecho de Referencia`: Descripción de antecedentes fácticos, actores institucionales y desenlace real documentado.
    2. `🔀 El Dilema Contrafactual / Tu Desafío ("What If")`: Definición del rol profesional en primera persona y encrucijada inmediata.
    3. `⚡ Consola de Fases e Indicadores Dinámicos`: 3 o 4 indicadores orgánicos que reaccionan numéricamente a cada decisión (ej. credibilidad editorial, ratio de solvencia, riesgo deontológico, probabilidad de nulidad).
    4. `✍️ Informe Final y Justificación de Decisiones`: Espacio de entrega reflexiva precedido de las preguntas de cátedra.
  - **Aislamiento visual:** Ocultar estrictamente el contenedor `<canvas>` y los sliders de física para disciplinas no-STEM.
- **Ciencias Exactas y Físico-Química STEM:**
  - `type`: `canvas_laboratory`.
  - Sliders interactivos con unidades físicas, comprobación numérica y tolerancias analíticas.

### B. Problema Situado Auténtico y Fáctico (`problema`)
- **Definición:** Caso situado de la vida cotidiana o de la práctica profesional auténtica, con un anexo de evidencias empíricas (expedientes, sensores, telemetría o matrices) y 4 consignas de orden superior para **resolución abierta a cargo del estudiante**.
- **Dinámica:** Puede configurarse con revelación en dos tiempos (`dos_tiempos`) para contrastar la propuesta inicial del alumno contra el desenlace real documentado por la cátedra.
- **Casos Cotidianos Estandarizados por Disciplina:**
  - **Derecho / Abogacía:** Caso penal de *hurto famélico de una manzana en una verdulería* (persona con 5 días de ayuno, aprehensión policial sin resistencia; tipicidad bajo Art. 162 CP vs. Art. 34 inc. 3 CP de estado de necesidad justificante, insignificancia y dictamen fiscal abierto).
  - **Física:** Peritaje vial urbano de *frenado de repartidor en moto ante cruce peatonal sobre asfalto húmedo vs. seco* ($a = \mu \cdot g$, $\mu_{\text{mojado}} = 0.35$ vs. $\mu_{\text{seco}} = 0.70$, $t_R = 0.8\text{ s}$, huella de $21.5\text{ m}$ y cálculo pericial de velocidad).
  - **Matemáticas / Finanzas:** Decisión económica familiar de compra de electrodoméstico en *12 cuotas fijas de \$50.000 vs. \$480.000 al contado (20% off) con 4% de inflación mensual proyectada* (Valor Actual Neto, Tasa Efectiva Implícita y costo de oportunidad).
  - **Química:** Accidente doméstico por *mezcla de lavandina (hipoclorito de sodio) con desincrustante sarricida (ácido muriático)* en un baño cerrado de $8.64\text{ m}^3$ (cálculo de reactivo limitante, liberación de gas cloro $\text{Cl}_2$ y comparación con el umbral letal IDLH).
  - **Comunicación Social:** Crisis mediática por viralización de documento apócrifo de emergencia en WhatsApp (inmediatez vs. verificación, encuadre y código deontológico).
  - **Historia:** Encrucijada institucional con dossier de fuentes primarias de época y contraposición con el desenlace histórico documentado.
  - **Metodología y Estadística:** Matriz de microdatos empíricos ($N \times K$) para operacionalización y tabulación ética.

### C. Cuestionario Formativo y Sumativo (`cuestionario`)
- Instrumento estructurado de 3 a 10 ítems calibrados en Taxonomía de Bloom Nivel 2 (*Comprender*) y Nivel 4 (*Analizar*).
- Formatos: `opcion_multiple` (con justificación didáctica y distractores basados en falacias habituales), `desarrollo` (con conceptos esperados y rúbrica docente) y `verdadero_falso` justificado.

---

## 3. Prioridad Absoluta de la Consigna del Docente
- Si el docente redacta o pega una consigna en el formulario (sea un escenario "What If" o un caso fáctico cotidiano como la manzana en la verdulería):
  - El motor de análisis debe extraer e inyectar literalmente la narrativa en `narrative` y las preguntas en `guiding_tasks`.
  - La extracción debe cortar estrictamente antes de los encabezados de metadatos (`CONTEXTO CURRICULAR RECUPERADO DE RAG`, `FORMATO SOLICITADO`, etc.) para evitar desbordes en la interfaz del alumno.

---

## 4. Estabilidad y Autosuficiencia de la Vista del Estudiante
- La vista de estudiante (`ui/estudiante.html`, `ui/estudiante.js`) debe ser completamente autónoma e independiente de los scripts de administración docente.
- Todas las funciones utilitarias (sanitización, escaping, formateo) deben estar definidas localmente.
- El bloque de consigna específica (`lblScenarioDeliverablePrompt` o `problemGuidingTasksList`) debe visualizarse de forma clara y accesible por encima de la caja de redacción del alumno.

---

## 5. Protocolo de Vaciado y Reinicio a Cero
- Cuando se solicite restablecer la plataforma a cero para pruebas limpias:
  - Ejecutar borrado en cascada consistente en SQLite: tablas `student_attempts`, `activities` y `curriculum_materials`.
  - Purgar la colección vectorial persistente en `ChromaDB`.

