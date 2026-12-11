/**
 * Estudiante JS - Interfaz Autónoma de Evaluación para el Estudiante
 * Integración nativa con parámetros Moodle, pasarela de contingencia y rúbrica formativa.
 */

let currentActivity = null;
let currentStudent = { id: "", name: "", email: "" };
let runtime = null;
let scenarioState = { stageIndex: 0, indicators: {}, interactionLog: [] };
let startTime = Date.now();

function escapeHtml(text) {
    if (!text) return "";
    return text.toString()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Inicializar identidad del estudiante desde Moodle o contingencia
    initStudentIdentity();

    // 2. Vincular listeners de pasarela y recarga
    setupEventListeners();

    // 3. Inicializar Runtime de Simulación
    runtime = new SimulationRuntime('simCanvas');

    // 4. Cargar actividad por Token de URL
    await loadActivityFromUrl();

    // 5. Configurar autoguardado de borrador en LocalStorage
    setupAutosave();
});

// ==============================================================================
// 1. GESTIÓN DE IDENTIDAD DEL ESTUDIANTE (MOODLE + FALLBACK)
// ==============================================================================
function initStudentIdentity() {
    const params = new URLSearchParams(window.location.search);
    const moodleId = params.get('student_id') || params.get('userid') || params.get('username');
    const moodleName = params.get('student_name') || params.get('user_fullname') || params.get('name');
    const moodleEmail = params.get('student_email') || params.get('email');

    if (moodleId && moodleName) {
        currentStudent = {
            id: moodleId.trim(),
            name: decodeURIComponent(moodleName.trim().replace(/\+/g, ' ')),
            email: moodleEmail ? decodeURIComponent(moodleEmail.trim()) : ""
        };
        localStorage.setItem('tutor_student_identity', JSON.stringify(currentStudent));
        updateStudentHeader();
    } else {
        // Consultar almacenamiento local si ya ingresó antes en esta máquina
        const saved = localStorage.getItem('tutor_student_identity');
        if (saved) {
            try {
                currentStudent = JSON.parse(saved);
                updateStudentHeader();
            } catch (e) {
                promptStudentGateway();
            }
        } else {
            promptStudentGateway();
        }
    }
}

function updateStudentHeader() {
    const nameEl = document.getElementById('lblStudentDisplayName');
    const legajoEl = document.getElementById('lblStudentLegajo');
    const initEl = document.getElementById('lblStudentInitial');

    if (nameEl) nameEl.textContent = currentStudent.name || "Estudiante";
    if (legajoEl) legajoEl.textContent = `Legajo / ID: ${currentStudent.id || '-'}`;
    if (initEl) initEl.textContent = (currentStudent.name ? currentStudent.name.charAt(0).toUpperCase() : "E");
}

function promptStudentGateway() {
    const modal = document.getElementById('modalGateway');
    if (modal) {
        modal.classList.remove('hidden');
        const inputName = document.getElementById('inputGatewayName');
        const inputId = document.getElementById('inputGatewayId');
        const inputEmail = document.getElementById('inputGatewayEmail');

        if (inputName && currentStudent.name) inputName.value = currentStudent.name;
        if (inputId && currentStudent.id) inputId.value = currentStudent.id;
        if (inputEmail && currentStudent.email) inputEmail.value = currentStudent.email;
    }
}

function setupEventListeners() {
    // Formulario de pasarela modal
    const formGateway = document.getElementById('formStudentGateway');
    if (formGateway) {
        formGateway.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('inputGatewayName')?.value.trim();
            const id = document.getElementById('inputGatewayId')?.value.trim();
            const email = document.getElementById('inputGatewayEmail')?.value.trim();

            if (!name || !id) {
                alert("Por favor completa tu Nombre y Número de Legajo / DNI.");
                return;
            }

            currentStudent = { id, name, email };
            localStorage.setItem('tutor_student_identity', JSON.stringify(currentStudent));
            updateStudentHeader();
            document.getElementById('modalGateway')?.classList.add('hidden');

            // Si hay actividad cargada, chequear el estado del estudiante
            if (currentActivity) {
                checkStudentAttemptStatus(currentActivity.id, currentStudent.id);
            }
        });
    }

    // Botón para editar datos de ingreso
    document.getElementById('btnSwitchStudent')?.addEventListener('click', promptStudentGateway);

    // Botón para cargar token manual
    document.getElementById('btnLoadManualToken')?.addEventListener('click', () => {
        const token = document.getElementById('inputManualToken')?.value.trim();
        if (token) {
            const url = new URL(window.location.href);
            url.searchParams.set('token', token);
            window.location.href = url.toString();
        }
    });

    // Botón de entrega de resolución
    document.getElementById('btnSubmitResolution')?.addEventListener('click', handleSubmitStudentResolution);

    // Botón de nuevo intento formativo
    document.getElementById('btnStartReattempt')?.addEventListener('click', handleStartReattempt);

    // Sliders de trigonometría
    const sliderDist = document.getElementById('sliderDistance');
    const sliderAng = document.getElementById('sliderAngle');
    if (sliderDist && sliderAng) {
        sliderDist.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            document.getElementById('valDistance').textContent = `${e.target.value} m`;
            if (runtime) {
                runtime.updateParam('distance', val);
                runtime.updateParam('altura_vara', val);
            }
        });
        sliderAng.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            document.getElementById('valAngle').textContent = `${e.target.value}°`;
            if (runtime) {
                runtime.updateParam('angle', val);
                runtime.updateParam('sombra_vara', val);
            }
        });
    }
}

// ==============================================================================
// 2. CARGA DE ACTIVIDAD EDUCATIVA
// ==============================================================================
async function loadActivityFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    if (!token) {
        document.getElementById('bannerTokenMissing')?.classList.remove('hidden');
        return;
    }

    document.getElementById('lblActivityToken').textContent = token;

    try {
        const res = await fetch(`/api/activities/public/${token}`);
        if (!res.ok) {
            throw new Error(`Actividad no encontrada o token inválido (${res.status})`);
        }

        currentActivity = await res.json();
        renderActivityHeader(currentActivity);
        renderActivityBody(currentActivity);

        // Si tenemos la identidad del estudiante, chequear estado de intentos
        if (currentStudent.id) {
            await checkStudentAttemptStatus(currentActivity.id, currentStudent.id);
        }

        startTime = Date.now();

    } catch (e) {
        const banner = document.getElementById('bannerTokenMissing');
        if (banner) {
            banner.classList.remove('hidden');
            banner.innerHTML = `<span class="font-bold">Error:</span> No fue posible cargar la actividad vinculada al token <code>${token}</code>. (${e.message})`;
        }
    }
}

function renderActivityHeader(activity) {
    const titleEl = document.getElementById('lblActivityTitle');
    const roleTitleEl = document.getElementById('lblActivityRoleTitle');
    const roleMissionEl = document.getElementById('lblActivityRoleMission');
    const narrativeEl = document.getElementById('lblActivityNarrative');
    const formatBadge = document.getElementById('badgeFormatType');
    const bloomBadge = document.getElementById('badgeBloomLevel');
    const policyBadge = document.getElementById('badgeAttemptsPolicy');
    const courseEl = document.getElementById('lblHeaderCourseName');

    if (titleEl) titleEl.textContent = activity.title;
    if (courseEl && activity.course_name) courseEl.textContent = `${activity.course_name} · Entorno Académico Seguro`;

    const ps = activity.prompt_spec || {};
    const sp = activity.simulation_payload || {};

    // 1. Rol Profesional Asignado
    const roleTitle = ps.role_title || sp.role_title || "Especialista y Asesor Técnico";
    if (roleTitleEl) roleTitleEl.textContent = roleTitle;

    // 2. Misión y Consigna Central
    const roleMission = ps.role_mission || sp.role_mission || sp.what_if_challenge || ps.instructions || "En base al siguiente escenario, analiza los datos, determina la recomendación o resolución óptima y fundamenta tu dictamen técnico ante la cátedra.";
    if (roleMissionEl) {
        roleMissionEl.innerHTML = escapeHtml(roleMission).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>');
    }

    // 3. Narrativa / Contexto y Antecedentes (Limpia de syllabus)
    let narrative = ps.narrative || sp.original_context || ps.instructions || "";
    narrative = narrative.replace(/MATERIA\s*\/[^\n]+/gi, '')
                         .replace(/UNIDAD\s*\/[^\n]+/gi, '')
                         .replace(/TÍTULO\s*CURRICULAR:[^\n]+/gi, '')
                         .replace(/CONTENIDOS\s*TEMÁTICOS[^\n]+/gi, '')
                         .replace(/BIBLIOGRAFÍA\s*OBLIGATORIA[^\n]+/gi, '').trim();

    if (narrativeEl) {
        narrativeEl.innerHTML = `<p>${escapeHtml(narrative).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    const fmt = activity.evaluation_format || "simulacion";
    if (formatBadge) {
        formatBadge.textContent = fmt === 'simulacion' ? 'Simulación Interactiva' : fmt === 'cuestionario' ? 'Cuestionario Socrático' : 'Problema Situado';
    }

    if (bloomBadge) {
        bloomBadge.textContent = `Bloom: ${activity.prompt_spec?.bloom_level || 'Analizar / Aplicar'}`;
    }

    if (policyBadge) {
        if (activity.allow_reattempts) {
            policyBadge.textContent = "Evaluación Formativa (Reintentos Habilitados)";
            policyBadge.className = "text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full";
        } else {
            policyBadge.textContent = "Evaluación Sumativa (Intento Único)";
            policyBadge.className = "text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-full";
        }
    }
}

function renderActivityBody(activity) {
    const fmt = activity.evaluation_format || "simulacion";
    const simView = document.getElementById('studentSimView');
    const quizView = document.getElementById('studentQuizView');
    const probView = document.getElementById('studentProblemView');

    if (simView) simView.classList.add('hidden');
    if (quizView) quizView.classList.add('hidden');
    if (probView) probView.classList.add('hidden');

    if (fmt === "simulacion") {
        if (simView) simView.classList.remove('hidden');
        setupSimulationMode(activity.simulation_payload);
    } else if (fmt === "cuestionario") {
        if (quizView) quizView.classList.remove('hidden');
        renderQuizView(activity.simulation_payload);
    } else if (fmt === "problema") {
        if (probView) probView.classList.remove('hidden');
        renderProblemView(activity.simulation_payload, activity.title);
    }
}

// ==============================================================================
// 3. ESTADO DE INTENTOS Y POLÍTICA DE LA CÁTEDRA
// ==============================================================================
async function checkStudentAttemptStatus(activityId, studentId) {
    if (!activityId || !studentId) return;

    try {
        const res = await fetch(`/api/activities/${activityId}/student-status?student_id=${encodeURIComponent(studentId)}`);
        if (!res.ok) return;

        const status = await res.json();
        const banner = document.getElementById('bannerAttemptStatus');

        if (status.has_previous_attempts) {
            const latest = status.latest_attempt;
            banner.classList.remove('hidden');

            if (!status.allow_reattempts) {
                // Modo Sumativo - Bloqueado
                banner.className = "p-4 rounded-2xl border text-xs bg-amber-50 border-amber-300 text-amber-950 space-y-2";
                banner.innerHTML = `
                    <div class="flex items-center justify-between">
                        <span class="font-bold flex items-center space-x-1.5">
                            <span>🔒</span> <span>Evaluación Entregada (Modo Sumativo - Intento Único)</span>
                        </span>
                        <span class="font-bold text-amber-900 bg-amber-200 px-2.5 py-0.5 rounded-full font-mono">${latest.score} / 100</span>
                    </div>
                    <p>Has completado esta actividad el <b>${new Date(latest.created_at).toLocaleString('es-AR')}</b>. Por política de cátedra, las respuestas ya no pueden modificarse.</p>
                `;
                lockStudentSubmission(latest);
            } else {
                // Modo Formativo - Permite reintentar
                banner.className = "p-4 rounded-2xl border text-xs bg-blue-50 border-blue-200 text-blue-950 space-y-2";
                banner.innerHTML = `
                    <div class="flex items-center justify-between">
                        <span class="font-bold flex items-center space-x-1.5">
                            <span>🔄</span> <span>Evaluación Formativa Iterativa · Intento #${status.attempts_count}</span>
                        </span>
                        <span class="font-bold text-blue-900 bg-blue-200 px-2.5 py-0.5 rounded-full font-mono">Última nota: ${latest.score} / 100</span>
                    </div>
                    <p>Puedes continuar enriqueciendo tus respuestas y cargar un nuevo intento para medir tu ganancia de aprendizaje.</p>
                `;
                // Mostrar resultados previos para orientación
                if (latest.rubric_evaluation) {
                    renderEvaluationResult(latest.rubric_evaluation, latest.score, latest.learning_gain, latest);
                    document.getElementById('boxReattemptAction')?.classList.remove('hidden');
                }
            }
        } else {
            banner.classList.add('hidden');
        }

    } catch (e) {
        console.warn("No se pudo verificar el historial de intentos:", e);
    }
}

function lockStudentSubmission(latest) {
    const btnSubmit = document.getElementById('btnSubmitResolution');
    const notice = document.getElementById('lblSubmissionNotice');

    if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.classList.add('opacity-50', 'cursor-not-allowed');
        const span = btnSubmit.querySelector('span:last-child');
        if (span) span.textContent = "🔒 Entrega Definitiva Registrada";
    }

    if (notice) {
        notice.textContent = "Esta evaluación ya fue entregada y calificada de forma definitiva.";
    }

    // Inhabilitar inputs de texto
    const solText = document.getElementById('txtProblemSolution');
    const metaText = document.getElementById('txtProblemMetaReflection');
    const scenText = document.getElementById('txtScenarioDeliverable');
    const ansNum = document.getElementById('inputStudentAnswer');

    if (solText) solText.disabled = true;
    if (metaText) metaText.disabled = true;
    if (scenText) scenText.disabled = true;
    if (ansNum) ansNum.disabled = true;

    // Deshabilitar radios y textareas de cuestionario
    document.querySelectorAll('#quizQuestionsList input, #quizQuestionsList textarea').forEach(el => el.disabled = true);

    // Cargar y mostrar resultados si existen
    if (latest.rubric_evaluation) {
        renderEvaluationResult(latest.rubric_evaluation, latest.score, latest.learning_gain, latest);
    }
}

function handleStartReattempt() {
    const resBox = document.getElementById('evaluationResultBox');
    if (resBox) resBox.classList.add('hidden');

    const solText = document.getElementById('txtProblemSolution');
    if (solText) {
        solText.scrollIntoView({ behavior: 'smooth', block: 'center' });
        solText.focus();
    }
}

// ==============================================================================
// 4. RENDERIZADORES DE ACTIVIDADES
// ==============================================================================
function setupSimulationMode(payload) {
    const labTitle = document.getElementById('lblSimLabTitle');
    const trigControls = document.getElementById('simTrigControls');
    const dynBox = document.getElementById('dynamicSlidersBox');
    const calcBox = document.getElementById('simCalculationBox');
    const scenBox = document.getElementById('scenarioInteractiveBox');
    const canvasContainer = document.getElementById('simCanvas')?.closest('.relative');

    if (!payload || payload.type === 'interactive_scenario') {
        // Escenario Interactivo What If / Medios / Gestión
        if (canvasContainer) canvasContainer.classList.add('hidden');
        if (trigControls) trigControls.classList.add('hidden');
        if (dynBox) dynBox.classList.add('hidden');
        if (calcBox) calcBox.classList.add('hidden');
        if (scenBox) scenBox.classList.remove('hidden');
        if (labTitle) labTitle.textContent = "Escenario de Decisión y Análisis Situado";
        renderScenarioInteractive(payload);
    } else {
        if (canvasContainer) canvasContainer.classList.remove('hidden');
        if (scenBox) scenBox.classList.add('hidden');
        if (calcBox) calcBox.classList.remove('hidden');

        if (payload.type === 'statistics') {
            if (trigControls) trigControls.classList.add('hidden');
            if (dynBox) dynBox.classList.remove('hidden');
            if (labTitle) labTitle.textContent = "Laboratorio Estadístico";
            if (runtime) runtime.setMode('statistics', payload);
        } else {
            if (trigControls) trigControls.classList.remove('hidden');
            if (dynBox) dynBox.classList.add('hidden');
            if (labTitle) labTitle.textContent = "Laboratorio de Trigonometría y Sombras";
            if (runtime) runtime.setMode('trigonometry', payload);
        }
    }
}

function renderScenarioInteractive(payload) {
    const descEl = document.getElementById('lblScenarioContextDescription');
    const titleEl = document.getElementById('lblScenarioContextTitle');
    const origContextEl = document.getElementById('lblEstudianteScenarioOriginalContext');
    const whatIfEl = document.getElementById('lblEstudianteScenarioWhatIfChallenge');
    const indGrid = document.getElementById('scenarioIndicatorsGrid');
    const decContainer = document.getElementById('scenarioDecisionsContainer');

    if (titleEl) titleEl.textContent = payload.scenario_title || payload.title || "Escenario Situado";

    // Renderizado estructurado de Bloque 1 y Bloque 2 en estudiante.html
    const origCtx = payload.original_context || payload.scenario_context || (currentActivity?.prompt_spec && currentActivity.prompt_spec.narrative) || "";
    if (origContextEl) {
        origContextEl.innerHTML = `<p>${escapeHtml(origCtx).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    const whatIfChallenge = payload.what_if_challenge || "Analiza la situación descripta y asume el rol decisor frente a la encrucijada planteada.";
    if (whatIfEl) {
        whatIfEl.innerHTML = `<p>${escapeHtml(whatIfChallenge).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    const deliverablePromptEl = document.getElementById('lblScenarioDeliverablePrompt');
    if (deliverablePromptEl) {
        const delivPrompt = payload.final_deliverable_prompt || "Redacta tu informe fundamentando tus decisiones, comparando los efectos del escenario con el marco teórico y bibliográfico de la cátedra.";
        deliverablePromptEl.innerHTML = `<p>${escapeHtml(delivPrompt).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    if (descEl) descEl.textContent = origCtx;

    scenarioState = {
        stageIndex: 0,
        indicators: {},
        interactionLog: []
    };

    const rawIndicators = payload.state_indicators || [
        { id: "legitimidad", label: "Legitimidad Pública", initial_value: 65, unit: "%" },
        { id: "credibilidad", label: "Credibilidad Cátedra", initial_value: 70, unit: "%" }
    ];

    rawIndicators.forEach(ind => {
        const val = ind.initial_value !== undefined ? ind.initial_value : (ind.value !== undefined ? ind.value : 50);
        scenarioState.indicators[ind.id] = val;
    });

    if (indGrid) {
        indGrid.innerHTML = rawIndicators.map(ind => {
            const val = ind.initial_value !== undefined ? ind.initial_value : (ind.value !== undefined ? ind.value : 50);
            return `
                <div class="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-xs">
                    <span class="text-[10px] text-slate-500 font-semibold uppercase block truncate" title="${ind.label}">${ind.label}</span>
                    <span id="scen_ind_${ind.id}" class="text-sm font-bold text-indigo-700 font-mono">${val}${ind.unit || ''}</span>
                </div>
            `;
        }).join('');
    }

    const stages = payload.stages || payload.decision_stages || [];
    if (decContainer && stages.length > 0) {
        renderScenarioStage(0);
    }
}

function renderScenarioStage(stageIdx) {
    const decContainer = document.getElementById('scenarioDecisionsContainer');
    if (!decContainer || !currentActivity) return;

    const payload = currentActivity.simulation_payload || {};
    const stages = payload.stages || payload.decision_stages || [];
    if (stageIdx >= stages.length) return;

    const stage = stages[stageIdx];
    decContainer.innerHTML = `
        <div class="bg-indigo-50/70 p-5 rounded-2xl border border-indigo-200 space-y-4">
            <div class="flex items-center justify-between text-xs font-bold text-indigo-950">
                <span class="flex items-center space-x-1.5">
                    <span>⚡</span>
                    <span>${stage.title || stage.stage_name || `Fase ${stageIdx + 1}`}</span>
                </span>
                <span class="text-[10px] bg-indigo-200 text-indigo-800 px-2.5 py-0.5 rounded font-mono font-bold">Fase ${stageIdx + 1} de ${stages.length}</span>
            </div>
            <p class="text-xs text-indigo-950 leading-relaxed bg-white/80 p-3.5 rounded-xl border border-indigo-100 font-medium">${stage.narrative || stage.situation || ''}</p>
            <div class="space-y-2 pt-1">
                <span class="text-[11px] font-bold text-indigo-900 block uppercase tracking-wider">
                    Elige tu curso de acción o alternativa contrafáctica:
                </span>
                <div class="space-y-2.5">
                    ${(stage.options || []).map((opt, oIdx) => `
                        <button type="button" onclick="selectScenarioOption(${stageIdx}, ${oIdx})" class="w-full text-left p-3.5 text-xs bg-white hover:bg-blue-50/80 border border-slate-200 hover:border-blue-400 rounded-xl shadow-xs transition flex items-start space-x-2.5">
                            <span class="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">${String.fromCharCode(65 + oIdx)}</span>
                            <span class="text-slate-800 leading-snug font-medium">${opt.label || opt.action || opt}</span>
                        </button>
                    `).join('')}
                </div>
            </div>
            <div id="estudianteScenarioConsequenceBox" class="hidden p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <span class="font-bold flex items-center space-x-1">
                    <span>⚠️</span>
                    <span>Consecuencia Inmediata de la Decisión Tomada:</span>
                </span>
                <p id="estudianteScenarioConsequenceText" class="text-[11px] text-amber-800"></p>
            </div>
            <div id="boxNextScenarioStage" class="hidden pt-2 flex justify-end">
                <button type="button" onclick="renderScenarioStage(${stageIdx + 1})" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-sm transition">
                    Siguiente Fase ➔
                </button>
            </div>
        </div>
    `;
}

window.selectScenarioOption = function(stageIdx, optionIdx) {
    if (!currentActivity) return;
    const payload = currentActivity.simulation_payload || {};
    const stages = payload.stages || payload.decision_stages || [];
    const stage = stages[stageIdx];
    if (!stage) return;
    const opt = (stage.options || [])[optionIdx];
    if (!opt) return;

    scenarioState.interactionLog.push({
        fase: stageIdx + 1,
        stage_title: stage.title || stage.stage_name,
        decision_label: opt.label || opt.action || opt,
        consequence: opt.consequence || "Decisión registrada.",
        timestamp: new Date().toISOString()
    });

    // Actualizar efectos en indicadores
    const effects = opt.effects || opt.impacts || {};
    Object.keys(effects).forEach(k => {
        if (scenarioState.indicators[k] !== undefined) {
            scenarioState.indicators[k] = Math.max(0, Math.min(100, scenarioState.indicators[k] + effects[k]));
            const el = document.getElementById(`scen_ind_${k}`);
            if (el) el.textContent = `${scenarioState.indicators[k]}%`;
        }
    });

    // Mostrar caja de consecuencias
    const cBox = document.getElementById('estudianteScenarioConsequenceBox');
    const cText = document.getElementById('estudianteScenarioConsequenceText');
    if (cBox && cText) {
        cText.textContent = opt.consequence || "Decisión registrada en el simulador.";
        cBox.classList.remove('hidden');
    }

    // Si hay más etapas, habilitar avance
    if (stageIdx < stages.length - 1) {
        const nextBox = document.getElementById('boxNextScenarioStage');
        if (nextBox) nextBox.classList.remove('hidden');
    }
};

function renderQuizView(payload) {
    const container = document.getElementById('quizQuestionsList');
    const countBadge = document.getElementById('lblQuizCountBadge');
    const questions = payload?.questions || [];

    if (countBadge) countBadge.textContent = `${questions.length} Preguntas`;
    if (!container) return;

    if (questions.length === 0) {
        container.innerHTML = `<div class="p-4 text-center text-slate-400">Sin preguntas asignadas.</div>`;
        return;
    }

    container.innerHTML = questions.map((q, idx) => {
        if (q.type === 'desarrollo') {
            return `
                <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div class="flex items-center justify-between">
                        <span class="text-xs font-bold text-indigo-900 block">Pregunta ${idx + 1} (Desarrollo):</span>
                        <span class="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded">Respuesta Abierta</span>
                    </div>
                    <p class="text-xs text-slate-800 font-medium">${q.question}</p>
                    ${q.guidelines ? `<p class="text-[11px] text-slate-500 italic">Orientación: ${q.guidelines}</p>` : ''}
                    <textarea data-question-index="${idx}" name="quiz_essay_${idx}" rows="4" placeholder="Escribe tu fundamentación conceptual..." class="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"></textarea>
                </div>
            `;
        }

        return `
            <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-indigo-900 block">Pregunta ${idx + 1}:</span>
                    <span class="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded">Opción Múltiple</span>
                </div>
                <p class="text-xs text-slate-800 font-medium">${q.question}</p>
                <div class="space-y-2">
                    ${(q.options || []).map((opt, optIdx) => `
                        <label class="flex items-center space-x-2 text-xs text-slate-700 cursor-pointer p-2.5 bg-white rounded-lg border border-slate-200 hover:border-blue-400 transition">
                            <input type="radio" data-question-index="${idx}" name="quiz_q_${idx}" value="${optIdx}" class="text-blue-600">
                            <span>${opt}</span>
                        </label>
                    `).join('')}
                </div>
            </div>
        `;
    }).join('');
}

function renderProblemView(payload, title) {
    const contextBox = document.getElementById('problemContextDetails');
    const evidenceBox = document.getElementById('problemEvidenceContainer');
    const tasksList = document.getElementById('problemGuidingTasksList');
    const titleEl = document.getElementById('lblProblemContextTitle');
    const dynamicBadge = document.getElementById('lblProblemDynamicBadge');
    const evidenceIcon = document.getElementById('lblProblemEvidenceIcon');
    const evidenceTitle = document.getElementById('lblProblemEvidenceTitle');
    const evidenceSubtitle = document.getElementById('lblProblemEvidenceSubtitle');
    const realOutcomeCard = document.getElementById('problemRealOutcomeCard');
    const realOutcomeText = document.getElementById('lblProblemRealOutcomeText');
    const metaBox = document.getElementById('boxStudentMetaReflection');

    if (titleEl) titleEl.textContent = title || "Caso de Estudio y Resolución Situada";

    const dynamic = payload?.resolution_dynamic || "dos_tiempos";
    if (dynamicBadge) {
        if (dynamic === 'dos_tiempos') {
            dynamicBadge.textContent = "Dinámica: Revelación en Dos Tiempos (Propuesta previa al Hecho Real)";
            dynamicBadge.className = "text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full inline-block";
        } else if (dynamic === 'integrada') {
            dynamicBadge.textContent = "Dinámica: Análisis Comparativo Integrado";
            dynamicBadge.className = "text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full inline-block";
        } else {
            dynamicBadge.textContent = "Dinámica: Resolución Abierta con Contraste Evaluativo de IA";
            dynamicBadge.className = "text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full inline-block";
        }
    }

    const researchContext = payload?.research_context || {};
    
    // Función auxiliar para detectar y limpiar fugas de temario curricular
    const hasSyllabusLeak = (str) => {
        if (!str || typeof str !== 'string') return false;
        const lower = str.toLowerCase();
        return lower.includes('unidad / módulo') || 
               lower.includes('título curricular') || 
               lower.includes('contenidos temáticos') || 
               lower.includes('bibliografía obligatoria') ||
               lower.includes('consigna:') ||
               lower.includes('contexto del escenario');
    };

    let cleanUniverso = researchContext.universo || 'Definido por la cátedra';
    if (hasSyllabusLeak(cleanUniverso)) {
        cleanUniverso = payload?.role_title ? `Ámbito operativo: ${payload.role_title}` : 'Entorno profesional y operativo auténtico';
    }

    let cleanMuestra = researchContext.muestra || 'Caso representativo';
    if (hasSyllabusLeak(cleanMuestra)) {
        cleanMuestra = 'Registros fácticos y variables del caso en análisis';
    }

    let cleanProblema = researchContext.problema_teorico || '';
    if (!cleanProblema || hasSyllabusLeak(cleanProblema)) {
        cleanProblema = payload?.role_mission || payload?.what_if_challenge || 'Evaluar la situación fáctica presentada, contrastar las variables críticas y formular una resolución técnica fundada.';
    }

    if (contextBox) {
        contextBox.innerHTML = `
            ${researchContext.institucion ? `
                <div class="inline-flex items-center space-x-2 text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full mb-1">
                    <span>🏛️</span>
                    <span>${researchContext.institucion}</span>
                </div>
            ` : ''}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div><span class="text-slate-500 block text-[11px] font-semibold">Universo / Escenario Histórico u Operativo:</span> <b class="text-slate-800">${cleanUniverso}</b></div>
                <div><span class="text-slate-500 block text-[11px] font-semibold">Unidad de Observación / Muestra:</span> <b class="text-slate-800">${cleanMuestra}</b></div>
            </div>
            <div class="mt-2.5 p-3.5 bg-blue-50/80 border border-blue-200/90 rounded-xl text-slate-800 text-xs leading-relaxed shadow-xs">
                <span class="font-bold text-blue-950 flex items-center space-x-1.5 mb-1 text-xs">
                    <span>⚖️</span>
                    <span>Dilema Central del Caso:</span>
                </span>
                <p class="text-blue-900 font-medium text-xs leading-relaxed">${cleanProblema}</p>
            </div>
        `;
    }

    // Evidencias Polimórficas
    const evidence = payload?.evidence_attachment;
    const evidenceType = evidence?.type || (payload?.sample_data_matrix ? "data_matrix" : "sources_chronology");

    if (evidenceBox) {
        if (evidenceType === "sources_chronology") {
            if (evidenceIcon) evidenceIcon.textContent = "📜";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Dossier de Fuentes Primarias y Cronología Histórica";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Documentos y Testimonios de Época";
            const items = evidence?.items || [];
            evidenceBox.innerHTML = `
                <div class="p-3 space-y-3 bg-slate-50/60 max-h-96 overflow-y-auto">
                    ${items.map(item => `
                        <div class="bg-white p-3.5 rounded-xl border border-amber-200/80 shadow-xs space-y-1.5">
                            <div class="flex items-center justify-between text-xs">
                                <span class="font-bold text-amber-950 flex items-center space-x-1.5">
                                    <span class="text-amber-700">📜</span>
                                    <span>${item.actor || 'Actor Histórico'}</span>
                                </span>
                                <span class="text-[10px] font-mono bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-semibold">${item.fecha || ''} · ${item.tipo_fuente || 'Fuente Primaria'}</span>
                            </div>
                            <p class="text-xs text-slate-800 italic bg-amber-50/40 p-2.5 rounded-lg border-l-2 border-amber-400 leading-relaxed">
                                "${item.contenido || item.texto || ''}"
                            </p>
                        </div>
                    `).join('')}
                </div>
            `;
        } else if (evidenceType === "documentary_dossier") {
            if (evidenceIcon) evidenceIcon.textContent = "📰";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Dossier Documental y Archivo de Medios";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Titulares, Redes y Repercusión Pública";
            const items = evidence?.items || [];
            evidenceBox.innerHTML = `
                <div class="p-3 space-y-3 bg-slate-50/60 max-h-96 overflow-y-auto">
                    ${items.map(item => `
                        <div class="bg-white p-3.5 rounded-xl border border-sky-200 shadow-xs space-y-2">
                            <div class="flex items-center justify-between text-xs">
                                <span class="font-bold text-sky-950 flex items-center space-x-1.5">
                                    <span class="text-sky-600">📰</span>
                                    <span>${item.medio || 'Medio'}</span>
                                </span>
                                <span class="text-[10px] font-semibold bg-sky-100 text-sky-900 px-2 py-0.5 rounded">${item.tipo || 'Prensa'}</span>
                            </div>
                            <div class="text-xs font-bold text-slate-900">${item.titular || ''}</div>
                            ${item.cita ? `<p class="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-200 italic">"${item.cita}"</p>` : ''}
                            <div class="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                                <span>Audiencia: <b>${item.audiencia || 'N/D'}</b></span>
                                <span>Impacto: <b>${item.impacto || 'Repercusión alta'}</b></span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        } else if (evidenceType === "sensor_measurements") {
            if (evidenceIcon) evidenceIcon.textContent = "⚡";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Telemetría Instrumental y Sensores";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Datos Experimentales";
            const items = evidence?.items || [];
            evidenceBox.innerHTML = `
                <table class="w-full text-left text-xs">
                    <thead class="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
                        <tr>
                            <th class="p-2.5 border-b">Parámetro</th>
                            <th class="p-2.5 border-b">Sensor</th>
                            <th class="p-2.5 border-b">Valor</th>
                            <th class="p-2.5 border-b">Unidad</th>
                            <th class="p-2.5 border-b">Incertidumbre</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 bg-white">
                        ${items.map(m => `
                            <tr class="hover:bg-blue-50/40 transition">
                                <td class="p-2.5 border-b font-bold text-slate-800">${m.parametro || ''}</td>
                                <td class="p-2.5 border-b text-slate-600">${m.sensor || ''}</td>
                                <td class="p-2.5 border-b font-mono font-bold text-emerald-700">${m.valor_registrado || ''}</td>
                                <td class="p-2.5 border-b font-mono text-slate-700">${m.unidad || ''}</td>
                                <td class="p-2.5 border-b text-slate-500 text-[11px]">${m.incertidumbre || ''}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else {
            // Matriz de datos
            const matrix = evidence?.items || payload?.sample_data_matrix || [];
            if (matrix && matrix.length > 0 && typeof matrix[0] === 'object') {
                const headers = Object.keys(matrix[0]);
                evidenceBox.innerHTML = `
                    <table class="w-full text-left text-xs">
                        <thead class="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
                            <tr>
                                ${headers.map(h => `<th class="p-2.5 border-b">${h.replace('_', ' ').toUpperCase()}</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 bg-white">
                            ${matrix.map(row => `
                                <tr>
                                    ${headers.map(h => `<td class="p-2.5 border-b font-mono text-slate-700">${row[h] !== undefined ? row[h] : ''}</td>`).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            }
        }
    }

    // Consignas Analíticas a Resolver (Sanitización defensiva en vista de estudiante)
    const rawTasks = (payload?.guiding_tasks && payload.guiding_tasks.length > 0) 
        ? payload.guiding_tasks 
        : (currentActivity?.prompt_spec?.guiding_tasks || []);
    
    // Filtrar tareas que sean encabezados de plantilla o temarios
    const cleanTasks = rawTasks
        .map(t => {
            if (typeof t !== 'string') return '';
            // Limpiar prefijos de tipo "1. ", "1 - ", etc. ya que la UI ya agrega su propio estilo visual
            return t.replace(/^\d+[\.\-\)]\s*/, '').trim();
        })
        .filter(t => {
            if (!t || t.length < 5) return false;
            const low = t.toLowerCase();
            return !low.startsWith('consigna:') &&
                   !low.startsWith('📌') &&
                   !low.startsWith('🔀') &&
                   !low.includes('contexto del escenario') &&
                   !low.includes('el dilema contrafactual') &&
                   !low.includes('unidad / módulo') &&
                   !low.includes('título curricular') &&
                   !low.includes('contenidos temáticos');
        });

    const finalTasks = cleanTasks.length > 0 ? cleanTasks : [
        "Identificar y operacionalizar las variables críticas y la evidencia fáctica disponible.",
        "Formular un diagnóstico técnico riguroso contrastando los antecedentes documentados.",
        "Proponer un plan de acción viable y fundamentado en el marco teórico de la cátedra.",
        "Evaluar el impacto, riesgos operativos y consideraciones éticas de tu resolución."
    ];

    if (tasksList) {
        tasksList.innerHTML = finalTasks.map((t, idx) => `
            <div class="p-3 bg-white rounded-xl border border-indigo-100 shadow-xs flex items-start space-x-3 hover:border-indigo-200 transition">
                <span class="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 shadow-xs">${idx + 1}</span>
                <span class="leading-relaxed text-indigo-950 font-medium text-xs sm:text-sm">${t}</span>
            </div>
        `).join('');
    }

    // Configuración Inicial del Momento 2
    if (realOutcomeText) realOutcomeText.textContent = payload?.documented_real_outcome || "Hecho real documentado por la cátedra.";

    if (dynamic === 'dos_tiempos') {
        if (realOutcomeCard) realOutcomeCard.classList.add('hidden');
        if (metaBox) metaBox.classList.add('hidden');
        const btnSpan = document.querySelector('#btnSubmitResolution span:last-child');
        if (btnSpan) btnSpan.textContent = "📤 Desbloquear Hecho Real y Continuar (Momento 1)";
    } else if (dynamic === 'integrada') {
        if (realOutcomeCard) realOutcomeCard.classList.remove('hidden');
        if (metaBox && payload?.moment2_closure === 'student_metareflection') {
            metaBox.classList.remove('hidden');
        }
    } else {
        if (realOutcomeCard) realOutcomeCard.classList.add('hidden');
        if (metaBox) metaBox.classList.add('hidden');
    }
}

// ==============================================================================
// 5. CARGA Y ENVÍO DE LA RESOLUCIÓN
// ==============================================================================
async function handleSubmitStudentResolution() {
    if (!currentActivity) return;

    if (!currentStudent.id || !currentStudent.name) {
        promptStudentGateway();
        return;
    }

    const format = currentActivity.evaluation_format || "simulacion";
    let submissionPayload = {};
    let reactionTimeMs = Date.now() - startTime;

    if (format === "simulacion") {
        const payload = currentActivity.simulation_payload || {};
        if (payload.type === 'interactive_scenario') {
            const deliverableText = document.getElementById('txtScenarioDeliverable')?.value.trim();
            if (!deliverableText) {
                alert("Por favor redacta tu Informe Final Reflexivo antes de enviar.");
                return;
            }
            submissionPayload = {
                deliverable_text: deliverableText,
                solution_text: deliverableText,
                interaction_log: scenarioState.interactionLog,
                final_indicators: scenarioState.indicators,
                word_count: deliverableText.split(/\s+/).length
            };
        } else {
            const answer = parseFloat(document.getElementById('inputStudentAnswer').value);
            if (isNaN(answer)) {
                alert("Introduce un valor numérico para tu cálculo en la simulación.");
                return;
            }
            const telemetry = runtime ? runtime.getAttemptTelemetry(answer) : { response_time_ms: 12000, is_correct: false, interaction_log: [] };
            submissionPayload = {
                calculated_value: answer,
                is_correct: telemetry.is_correct,
                parameters_used: runtime ? (runtime.mode === 'statistics' ? runtime.statsParams : runtime.params) : {}
            };
        }
    } else if (format === "cuestionario") {
        const answers = [];
        const radios = document.querySelectorAll('#quizQuestionsList input[type="radio"]:checked');
        radios.forEach(r => {
            const qIdx = parseInt(r.dataset.questionIndex !== undefined ? r.dataset.questionIndex : r.name.replace(/^quiz_q_/, ''));
            answers.push({ question_index: qIdx, selected_option: parseInt(r.value) });
        });
        const essays = document.querySelectorAll('#quizQuestionsList textarea');
        essays.forEach(ta => {
            const qIdx = parseInt(ta.dataset.questionIndex !== undefined ? ta.dataset.questionIndex : ta.name.replace(/^quiz_essay_/, ''));
            answers.push({ question_index: qIdx, written_text: ta.value.trim() });
        });

        if (answers.length === 0) {
            alert("Por favor responde al menos una pregunta antes de enviar.");
            return;
        }
        submissionPayload = { answers: answers, answered_count: answers.length };
    } else if (format === "problema") {
        const payload = currentActivity.simulation_payload || {};
        const isDosTiempos = (payload.resolution_dynamic || "dos_tiempos") === "dos_tiempos";
        const realOutcomeCard = document.getElementById('problemRealOutcomeCard');
        const isCardHidden = realOutcomeCard ? realOutcomeCard.classList.contains('hidden') : false;

        const solutionText = document.getElementById('txtProblemSolution')?.value.trim() || "";
        if (!solutionText) {
            alert("Por favor, redacta tu propuesta resolutiva fundamentada antes de continuar.");
            return;
        }

        // Si es dos tiempos y el momento 2 aún está oculto
        if (isDosTiempos && isCardHidden) {
            // Obtener el desenlace fáctico del backend de forma segura
            if (!payload.documented_real_outcome && currentActivity?.id) {
                try {
                    const revRes = await fetch(`/api/activities/${currentActivity.id}/reveal-moment2?student_id=${encodeURIComponent(studentId)}`, { method: 'POST' });
                    if (revRes.ok) {
                        const revData = await revRes.json();
                        payload.documented_real_outcome = revData.documented_real_outcome;
                    }
                } catch (e) {
                    console.warn("No se pudo obtener el desenlace fáctico:", e);
                }
            }

            realOutcomeCard.classList.remove('hidden');
            const outcomeTextEl = document.getElementById('lblProblemRealOutcomeText');
            if (outcomeTextEl) {
                outcomeTextEl.textContent = payload.documented_real_outcome || "Hecho real documentado por la cátedra.";
            }

            // Habilitar Tabla de Contraste Fáctico si fue activada por el docente
            const enableContrast = payload.enable_moment2_ai_contrast !== false;
            const contrastBox = document.getElementById('boxProblemAIContrastTable');
            const contrastContent = document.getElementById('problemAIContrastTableContent');
            if (enableContrast && contrastBox && contrastContent) {
                contrastBox.classList.remove('hidden');
                contrastContent.innerHTML = `
                    <table class="w-full text-left text-xs">
                        <thead class="bg-amber-100 text-amber-950 uppercase font-bold text-[10px]">
                            <tr>
                                <th class="p-2.5 border-b border-amber-200">Eje de Análisis</th>
                                <th class="p-2.5 border-b border-amber-200">Tu Enfoque Propuesto (Momento 1)</th>
                                <th class="p-2.5 border-b border-amber-200">Desenlace / Criterio Real Documentado</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-amber-100">
                            <tr>
                                <td class="p-2.5 font-bold text-slate-800 bg-slate-50/50">Criterio Rector</td>
                                <td class="p-2.5 text-slate-700 italic">"${escapeHtml(solutionText.slice(0, 160))}..."</td>
                                <td class="p-2.5 text-amber-950 font-medium">Resolución oficial de cátedra y jurisprudencia/peritaje empírico.</td>
                            </tr>
                            <tr>
                                <td class="p-2.5 font-bold text-slate-800 bg-slate-50/50">Restricciones Consideradas</td>
                                <td class="p-2.5 text-slate-700">${solutionText.split(/\s+/).length} palabras fundamentadas</td>
                                <td class="p-2.5 text-amber-950">${payload.documented_real_outcome ? 'Verificado contra antecedentes reales.' : 'Contraste empírico disponible.'}</td>
                            </tr>
                        </tbody>
                    </table>
                `;
            }

            const metaBox = document.getElementById('boxStudentMetaReflection');
            if (metaBox && (payload.moment2_closure === 'student_metareflection' || payload.moment2_closure === 'both')) {
                metaBox.classList.remove('hidden');
            }

            const btnSpan = document.querySelector('#btnSubmitResolution span:last-child');
            if (btnSpan) btnSpan.textContent = "🎓 Cargar Resolución Definitiva y Calificar con Rúbrica";

            realOutcomeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            return; // Se detiene aquí para permitir que el estudiante lea el hecho real
        }

        const metaReflectionText = document.getElementById('txtProblemMetaReflection')?.value.trim() || "";
        submissionPayload = {
            solution_text: solutionText,
            meta_reflection: metaReflectionText,
            word_count: (solutionText + " " + metaReflectionText).trim().split(/\s+/).length,
            resolution_dynamic: payload.resolution_dynamic || "dos_tiempos",
            moment2_closure: payload.moment2_closure || "student_metareflection",
            documented_real_outcome: payload.documented_real_outcome || ""
        };
    }

    const spinner = document.getElementById('submitSpinner');
    if (spinner) spinner.classList.remove('hidden');

    try {
        const res = await fetch(`/api/activities/${currentActivity.id}/submit-evaluation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_id: currentStudent.id,
                student_name: currentStudent.name,
                submission_payload: submissionPayload,
                response_time_ms: reactionTimeMs,
                score: 0.0,
                interaction_log: runtime ? runtime.interactionLog : []
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Error al procesar la entrega");
        }

        const result = await res.json();
        renderEvaluationResult(result.rubric_evaluation, result.score, result.learning_gain, result);

        // Desbloquear tarjeta de hecho real si estaba oculta
        if (format === "problema") {
            const realOutcomeCard = document.getElementById('problemRealOutcomeCard');
            if (realOutcomeCard) realOutcomeCard.classList.remove('hidden');
        }

        // Si la actividad es de intento único, bloquear nuevos envíos
        if (!currentActivity.allow_reattempts) {
            lockStudentSubmission({
                score: result.score,
                learning_gain: result.learning_gain,
                rubric_evaluation: result.rubric_evaluation
            });
        } else {
            document.getElementById('boxReattemptAction')?.classList.remove('hidden');
        }

    } catch (e) {
        alert("Aviso de Evaluación: " + e.message);
    } finally {
        if (spinner) spinner.classList.add('hidden');
    }
}

function renderEvaluationResult(evalData, score, learningGain, attemptMeta = null) {
    const resBox = document.getElementById('evaluationResultBox');
    if (!resBox) return;
    resBox.classList.remove('hidden');

    const scoreBadge = document.getElementById('badgeScore');
    const gainBadge = document.getElementById('badgeLearningGain');
    const feedbackText = document.getElementById('lblOverallFeedbackText');
    const criteriaList = document.getElementById('rubricCriteriaResultsList');
    const boxTeacher = document.getElementById('boxTeacherOfficialFeedback');
    const lblTeacherText = document.getElementById('lblTeacherFeedbackText');
    const boxAIDiagnostic = document.getElementById('boxAIDiagnosticFeedback');
    const boxRubricCriteria = document.getElementById('boxRubricCriteriaBreakdown');

    // Determinar calificación oficial prioritaria (docente si existe, o score general)
    let finalScore = score !== undefined ? score : (evalData?.total_score || 0);
    if (attemptMeta && attemptMeta.teacher_score !== null && attemptMeta.teacher_score !== undefined) {
        finalScore = attemptMeta.teacher_score;
    }

    if (scoreBadge) scoreBadge.textContent = `${finalScore} / 100`;
    if (gainBadge) {
        const gain = learningGain !== undefined ? learningGain : 0.0;
        gainBadge.textContent = gain >= 0 ? `+${gain} pts` : `${gain} pts`;
        gainBadge.className = gain >= 0 ? "text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full font-mono" : "text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full font-mono";
    }

    // Gestionar feedback oficial del profesor titular
    const teacherFeedback = attemptMeta?.teacher_feedback;
    if (boxTeacher && lblTeacherText) {
        if (teacherFeedback) {
            lblTeacherText.textContent = teacherFeedback;
            boxTeacher.classList.remove('hidden');
        } else {
            boxTeacher.classList.add('hidden');
        }
    }

    // Política de visibilidad
    const policy = attemptMeta?.feedback_visibility_policy || "integral";
    if (policy === "docente_only" && teacherFeedback) {
        // Ocultar diagnóstico IA y mostrar únicamente la corrección oficial del docente
        if (boxAIDiagnostic) boxAIDiagnostic.classList.add('hidden');
        if (boxRubricCriteria) boxRubricCriteria.classList.add('hidden');
    } else {
        if (boxAIDiagnostic) boxAIDiagnostic.classList.remove('hidden');
        if (boxRubricCriteria) boxRubricCriteria.classList.remove('hidden');

        if (feedbackText) {
            feedbackText.textContent = evalData?.overall_feedback || "Resolución evaluada correctamente con la rúbrica de cátedra.";
        }

        if (criteriaList) {
            const criteria = evalData?.criteria_results || [];
            criteriaList.innerHTML = criteria.map(c => `
                <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                    <div class="flex items-center justify-between text-xs">
                        <span class="font-bold text-slate-800">${c.criterion_name || 'Criterio'}</span>
                        <span class="font-bold ${c.points_awarded >= (c.max_points * 0.7) ? 'text-emerald-700 bg-emerald-100' : 'text-amber-800 bg-amber-100'} px-2 py-0.5 rounded font-mono text-[11px]">
                            ${c.points_awarded} / ${c.max_points} pts (${c.level_achieved || 'Logrado'})
                        </span>
                    </div>
                    <p class="text-xs text-slate-600 italic">${c.qualitative_feedback || ''}</p>
                </div>
            `).join('');
        }
    }

    resBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ==============================================================================
// 6. GESTIÓN DEL STEPPER DE CUESTIONARIOS Y AUTOGUARDADO EN LOCALSTORAGE
// ==============================================================================
let studentQuizLayoutMode = 'continuous'; // 'continuous' | 'paginated'
let currentQuizStep = 0;

window.switchStudentQuizMode = function(mode) {
    studentQuizLayoutMode = mode;
    const btnCont = document.getElementById('btnStudentQuizModeContinuous');
    const btnPag = document.getElementById('btnStudentQuizModePaginated');
    const stepperBar = document.getElementById('studentQuizStepperBar');
    const stepperNav = document.getElementById('studentQuizStepperNav');

    if (mode === 'paginated') {
        if (btnCont) btnCont.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-500 hover:text-slate-900';
        if (btnPag) btnPag.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-700 bg-white shadow-2xs';
        if (stepperBar) stepperBar.classList.remove('hidden');
        if (stepperNav) stepperNav.classList.remove('hidden');
        currentQuizStep = 0;
        updateStudentQuizStepView();
    } else {
        if (btnCont) btnCont.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-700 bg-white shadow-2xs';
        if (btnPag) btnPag.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-500 hover:text-slate-900';
        if (stepperBar) stepperBar.classList.add('hidden');
        if (stepperNav) stepperNav.classList.add('hidden');
        // Mostrar todas las preguntas
        const qCards = document.querySelectorAll('#quizQuestionsList > div');
        qCards.forEach(c => c.classList.remove('hidden'));
    }
};

window.navigateStudentQuizStep = function(delta) {
    const qCards = document.querySelectorAll('#quizQuestionsList > div');
    const maxSteps = qCards.length;
    currentQuizStep = Math.max(0, Math.min(maxSteps - 1, currentQuizStep + delta));
    updateStudentQuizStepView();
};

function updateStudentQuizStepView() {
    const qCards = document.querySelectorAll('#quizQuestionsList > div');
    const maxSteps = qCards.length;
    if (maxSteps === 0) return;

    qCards.forEach((c, idx) => {
        if (idx === currentQuizStep) {
            c.classList.remove('hidden');
        } else {
            c.classList.add('hidden');
        }
    });

    const lblProg = document.getElementById('lblStudentQuizStepProgress');
    const lblPct = document.getElementById('lblStudentQuizStepPercent');
    const barProg = document.getElementById('barStudentQuizProgress');
    const btnPrev = document.getElementById('btnStudentQuizPrev');
    const btnNext = document.getElementById('btnStudentQuizNext');

    const pct = Math.round(((currentQuizStep + 1) / maxSteps) * 100);
    if (lblProg) lblProg.textContent = `Pregunta ${currentQuizStep + 1} de ${maxSteps}`;
    if (lblPct) lblPct.textContent = `${pct}%`;
    if (barProg) barProg.style.width = `${pct}%`;

    if (btnPrev) btnPrev.disabled = (currentQuizStep === 0);
    if (btnNext) {
        if (currentQuizStep === maxSteps - 1) {
            btnNext.textContent = 'Revisar Respuestas ✓';
            btnNext.onclick = () => switchStudentQuizMode('continuous');
        } else {
            btnNext.textContent = 'Siguiente →';
            btnNext.onclick = () => navigateStudentQuizStep(1);
        }
    }
}

// 7. AUTOGUARDADO RESILIENTE EN LOCALSTORAGE
function setupAutosave() {
    const autoFields = [
        { id: 'txtProblemSolution', key: 'draft_problem_solution' },
        { id: 'txtProblemMetaReflection', key: 'draft_problem_meta' },
        { id: 'txtScenarioDeliverable', key: 'draft_scenario_deliverable' }
    ];

    autoFields.forEach(f => {
        const el = document.getElementById(f.id);
        if (!el) return;
        // Restaurar borrador si existe
        const token = currentActivity?.shareable_token || 'general';
        const storageKey = `tutor_${token}_${f.key}`;
        const saved = localStorage.getItem(storageKey);
        if (saved && !el.value) {
            el.value = saved;
        }
        // Guardar en cada pulsación
        el.addEventListener('input', () => {
            localStorage.setItem(storageKey, el.value);
        });
    });
}


