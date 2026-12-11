# Montessori · Tutor IA (Universidad Nacional de Moreno - UNM)

Prototipo de aplicación educativa *stand-alone*, optimizada para ejecutarse en una notebook estándar (CPU, sin GPU dedicada) y diseñada arquitectónicamente para desacoplar su motor analítico y convertirse a futuro en un plugin nativo para **Moodle 5.x** (en un campus con 800 docentes y 14.000 estudiantes).

---

## 1. Flujo de Trabajo y Arquitectura Docente-Primero (Teacher-First)

El sistema opera bajo un flujo pedagógico donde **el docente es el punto de partida**:

1. **Panel Docente & RAG (Inicio):**
   - El docente ingresa contenidos, syllabus o criterios pedagógicos que se indexan en el motor **RAG local (CPU ChromaDB)**.
   - Diseña de forma polimórfica la **Herramienta de Evaluación de Adquisición de Conocimientos** eligiendo entre:
     - **Cuestionario Conceptual:** Preguntas estructuradas de diagnóstico y fundamentación.
     - **Simulación Interactiva:** Laboratorio visual Canvas (ej. trigonometría, sombras, física) con variables paramétricas.
     - **Problema Situado:** Caso de la vida real con justificación escrita y desarrollo paso a paso.
   - **Rúbrica Analítica de Evaluación:** Genera automáticamente la matriz de evaluación (compatible con `gradingform_rubric` de Moodle 5.x) con criterios, ponderaciones y 4 niveles de desempeño (Insuficiente, En Proceso, Competente, Sobresaliente).

2. **Despacho al Estudiante y Carga de Resolución:**
   - La plataforma genera un token único y un enlace directo de acceso para enviar al estudiante.
   - El estudiante resuelve el cuestionario, interactúa con la simulación o redacta su solución.
   - Al presionar **"Cargar Resolución en la Plataforma"**, el trabajo se almacena en `StudentAttempt` y se contrasta automáticamente contra la rúbrica docente, devolviendo el desglose por criterios y feedback formativo.

---

## 2. Puesta en Marcha en Notebook Estándar (CPU-Only)

### Paso A: Crear entorno virtual aislado
```bash
python -m venv .venv
# En Windows:
.venv\Scripts\activate
# En Linux/macOS:
source .venv/bin/activate
```

### Paso B: Instalar dependencias
```bash
pip install -r requirements.txt
```

### Paso C: Iniciar el servidor
```bash
python main.py
```
Abrir en el navegador: **`http://127.0.0.1:8000`**
