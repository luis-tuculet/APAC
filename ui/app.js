/**
 * app.js
 * Orquestador de la interfaz de usuario: Flujo centrado en el Docente,
 * Generación Polimórfica (Cuestionario / Simulación / Problema) y Rúbricas MoodleTech.
 */

let runtime = null;
let currentActivity = null;
let allCurriculumMaterials = [];
let selectedCurriculumMaterialId = null;
const studentId = "EST-84920";
const studentName = "Lucía Gómez";

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Vincular eventos de pestañas y botones del Panel Docente (Inicio)
    document.getElementById('btnToggleNewMaterialForm')?.addEventListener('click', () => toggleNewMaterialForm());
    document.getElementById('btnSaveCurriculumMaterial')?.addEventListener('click', handleSaveCurriculumMaterial);
    document.getElementById('btnCancelCurriculumEdit')?.addEventListener('click', () => toggleNewMaterialForm(false, true));
    document.getElementById('filterCurriculumSubject')?.addEventListener('change', handleFilterCurriculumChange);
    document.getElementById('selectCurriculumMaterial')?.addEventListener('change', handleSelectCurriculumDropdownChange);
    document.getElementById('btnLoadSelectedMaterial')?.addEventListener('click', handleLoadSelectedMaterial);
    document.getElementById('btnClearSelectedMaterial')?.addEventListener('click', handleClearSelectedMaterial);
    document.getElementById('btnOpenImportSyllabusModal')?.addEventListener('click', () => toggleImportSyllabusModal(true));
    document.getElementById('btnSubmitImportSyllabus')?.addEventListener('click', handleImportSyllabus);
    document.getElementById('btnSuggestScenarioIA')?.addEventListener('click', handleOpenSuggestScenario);
    document.getElementById('btnFetchSuggestions')?.addEventListener('click', handleFetchScenarioSuggestions);
    document.getElementById('selectSuggestPerspective')?.addEventListener('change', handleFetchScenarioSuggestions);

    // Asistente Conversacional de Cátedra
    document.getElementById('btnOpenConversationalWizard')?.addEventListener('click', openConversationalWizard);
    document.getElementById('btnCloseConversationalWizard')?.addEventListener('click', closeConversationalWizard);

    document.getElementById('btnGenerateActivity')?.addEventListener('click', handleGenerateActivity);
    document.getElementById('btnCopyShareLink')?.addEventListener('click', handleCopyShareLink);
    document.getElementById('btnCalibrate')?.addEventListener('click', handleCalibrateActivity);
    document.getElementById('btnDualAnalytics')?.addEventListener('click', handleDualAnalytics);

    // Eventos de configuración de formato de evaluación
    document.querySelectorAll('input[name="evalFormat"]').forEach(radio => {
        radio.addEventListener('change', () => {
            handleFormatChange();
            updateGenerateButtonLabel();
        });
    });

    document.getElementById('selectNumQuestions')?.addEventListener('change', updateGenerateButtonLabel);
    document.getElementById('selectQuestionType')?.addEventListener('change', updateGenerateButtonLabel);
    document.getElementById('selectSimulationFocus')?.addEventListener('change', updateGenerateButtonLabel);
    document.getElementById('selectProblemDynamic')?.addEventListener('change', () => {
        const dyn = document.getElementById('selectProblemDynamic')?.value;
        const boxM2 = document.getElementById('boxMoment2Closure');
        if (boxM2) {
            if (dyn === 'dos_tiempos') boxM2.classList.remove('hidden');
            else boxM2.classList.add('hidden');
        }
        updateGenerateButtonLabel();
    });
    document.getElementById('selectEvidenceType')?.addEventListener('change', updateGenerateButtonLabel);
    document.getElementById('selectCaseNature')?.addEventListener('change', updateGenerateButtonLabel);

    // 2. Vincular eventos del Estudiante (Resolución y Envío)
    document.getElementById('btnSubmitResolution')?.addEventListener('click', handleSubmitStudentResolution);
    document.getElementById('btnAskHint')?.addEventListener('click', handleAskHint);

    // 2.1 Distribución y Seguimiento de Cohorte Moodle
    document.getElementById('btnCopyMoodleLink')?.addEventListener('click', () => {
        const input = document.getElementById('shareableMoodleLinkInput');
        if (input) {
            input.select();
            navigator.clipboard.writeText(input.value).then(() => {
                const btn = document.getElementById('btnCopyMoodleLink');
                if (btn) {
                    const prev = btn.innerHTML;
                    btn.innerHTML = "<span>✅ Copiado</span>";
                    setTimeout(() => { btn.innerHTML = prev; }, 2000);
                }
            });
        }
    });

    document.getElementById('btnRefreshCohort')?.addEventListener('click', () => {
        if (currentActivity && currentActivity.id) {
            loadCohortTracking(currentActivity.id);
        }
    });

    // 3. Vincular Bóveda BYOK
    document.getElementById('btnSaveKeys')?.addEventListener('click', handleSaveKeys);
    document.getElementById('btnResetAllPlatform')?.addEventListener('click', handleResetAllPlatform);

    // 4. Vincular Pestaña 3: Evaluación Asistida por IA y Calificación Oficial (Docente)
    document.getElementById('selectFilterAssistedActivity')?.addEventListener('change', () => loadAssistedSubmissions());
    document.getElementById('selectFilterAssistedStatus')?.addEventListener('change', () => loadAssistedSubmissions());
    let debounceSearchTimeout = null;
    document.getElementById('inputSearchAssisted')?.addEventListener('input', () => {
        clearTimeout(debounceSearchTimeout);
        debounceSearchTimeout = setTimeout(() => loadAssistedSubmissions(), 300);
    });
    document.getElementById('btnRefreshAssistedSubmissions')?.addEventListener('click', () => loadAssistedSubmissions());
    document.getElementById('btnExportAssistedCsv')?.addEventListener('click', handleExportAssistedCsv);
    document.getElementById('btnTriggerWorkspaceAIEval')?.addEventListener('click', handleTriggerWorkspaceAIEval);
    document.getElementById('btnSaveWorkspaceTeacherApproval')?.addEventListener('click', handleSaveWorkspaceTeacherApproval);

    // Inicializar Canvas de simulación
    runtime = new SimulationRuntime('simCanvas');
    setupSliders();

    // Sincronizar interfaz de formatos y botón de generación
    handleFormatChange();
    updateGenerateButtonLabel();

    // Cargar credenciales, carreras globales, base curricular y la actividad activa inicial
    loadVaultStatus();
    await initStructureMatrixTab();
    await loadCurriculumMaterials();
    await loadInitialActivity();
    await loadV2AvailableProfiles();
    switchTab('teacherTab');
});

window.handleFormatChange = function() {
    const formatEl = document.querySelector('input[name="evalFormat"]:checked');
    const format = formatEl ? formatEl.value : "simulacion";

    const simBox = document.getElementById('configSimBox');
    const quizBox = document.getElementById('configQuizBox');
    const probBox = document.getElementById('configProblemBox');
    const btnSuggestIA = document.getElementById('btnSuggestScenarioIA');

    if (simBox) {
        simBox.classList.add('hidden');
        simBox.style.display = 'none';
    }
    if (quizBox) {
        quizBox.classList.add('hidden');
        quizBox.style.display = 'none';
    }
    if (probBox) {
        probBox.classList.add('hidden');
        probBox.style.display = 'none';
    }

    if (format === 'simulacion' && simBox) {
        simBox.classList.remove('hidden');
        simBox.style.display = 'block';
    } else if (format === 'cuestionario' && quizBox) {
        quizBox.classList.remove('hidden');
        quizBox.style.display = 'block';
    } else if (format === 'problema' && probBox) {
        probBox.classList.remove('hidden');
        probBox.style.display = 'block';
    }

    // El botón "Sugerir escenario con IA" sólo debe ser visible en Simulación o Problema Situado
    if (btnSuggestIA) {
        if (format === 'simulacion' || format === 'problema') {
            btnSuggestIA.classList.remove('hidden');
            btnSuggestIA.style.display = 'inline-flex';
        } else {
            btnSuggestIA.classList.add('hidden');
            btnSuggestIA.style.display = 'none';
        }
    }
};

function updateGenerateButtonLabel() {
    const formatEl = document.querySelector('input[name="evalFormat"]:checked');
    const format = formatEl ? formatEl.value : "simulacion";
    const btnText = document.getElementById('lblGenerateBtnText');
    if (!btnText) return;

    if (format === 'cuestionario') {
        const num = document.getElementById('selectNumQuestions')?.value || "5";
        const typeEl = document.getElementById('selectQuestionType');
        const typeName = typeEl ? typeEl.options[typeEl.selectedIndex].text.split('(')[0].trim() : "Opción Múltiple";
        btnText.textContent = `🚀 Diseñar Cuestionario (${num} preguntas · ${typeName})`;
    } else if (format === 'problema') {
        const dyn = document.getElementById('selectProblemDynamic')?.value || "dos_tiempos";
        if (dyn === "dos_tiempos") {
            btnText.textContent = "🚀 Diseñar Problema Situado Real (Revelación en Dos Tiempos + Hecho Documentado)";
        } else if (dyn === "integrada") {
            btnText.textContent = "🚀 Diseñar Problema Situado Real (Comparación Integrada Propuesta vs Hecho Real)";
        } else {
            btnText.textContent = "🚀 Diseñar Problema Situado Real (Resolución Libre con Contraste IA)";
        }
    } else {
        const focus = document.getElementById('selectSimulationFocus')?.value || "auto";
        if (focus === "what_if") {
            btnText.textContent = "🚀 Diseñar Escenario 'What If' / Toma de Decisiones (Historia / Sociales)";
        } else if (focus === "media_crisis") {
            btnText.textContent = "🚀 Diseñar Simulador de Crisis y Gestión de Medios (Comunicación)";
        } else if (focus === "canvas_exact") {
            btnText.textContent = "🚀 Diseñar Laboratorio en Canvas con Sliders (Física / Exactas)";
        } else {
            btnText.textContent = "🚀 Diseñar Simulación Multidisciplinar (Auto + Búsqueda Web)";
        }
    }
}

function handleTransferRagToTopic() {
    const ragText = document.getElementById('ragDocText')?.value.trim();
    if (!ragText) {
        alert("Escribe o pega primero el programa en el campo de Base Curricular Cátedra (RAG).");
        return;
    }
    const topicInput = document.getElementById('inputEvalTopic');
    if (topicInput) {
        topicInput.value = ragText;
        topicInput.focus();
    }
}

function setupSliders() {
    // Sliders de Trigonometría
    const trigSliders = [
        { id: 'sliderAlturaVara', valId: 'valAlturaVara', key: 'altura_vara', unit: 'm' },
        { id: 'sliderSombraVara', valId: 'valSombraVara', key: 'sombra_vara', unit: 'm' },
        { id: 'sliderSombraTorre', valId: 'valSombraTorre', key: 'sombra_torre', unit: 'm' }
    ];

    trigSliders.forEach(s => {
        const input = document.getElementById(s.id);
        const span = document.getElementById(s.valId);
        if (!input || !span) return;

        input.addEventListener('input', (e) => {
            const val = e.target.value;
            span.textContent = `${val} ${s.unit}`;
            if (runtime) runtime.updateParam(s.key, val);
        });
    });

    // Sliders de Estadística
    const statSampleSize = document.getElementById('sliderSampleSize');
    const statValSampleSize = document.getElementById('valSampleSize');
    if (statSampleSize && statValSampleSize) {
        statSampleSize.addEventListener('input', (e) => {
            statValSampleSize.textContent = `${e.target.value} casos`;
            if (runtime) runtime.updateParam('sample_size', e.target.value);
        });
    }

    const statIntervals = document.getElementById('sliderClassIntervals');
    const statValIntervals = document.getElementById('valClassIntervals');
    if (statIntervals && statValIntervals) {
        statIntervals.addEventListener('input', (e) => {
            statValIntervals.textContent = `${e.target.value} intervalos`;
            if (runtime) runtime.updateParam('class_intervals', e.target.value);
        });
    }

    const statVarType = document.getElementById('selectStatsVarType');
    if (statVarType) {
        statVarType.addEventListener('change', (e) => {
            if (runtime) runtime.updateParam('is_continuous', e.target.value);
        });
    }
}

// ==============================================================================
// FLUJO DOCENTE: INGESTIÓN RAG Y GENERACIÓN POLIMÓRFICA
// ==============================================================================
// ==============================================================================
// GESTIÓN DE LA BASE CURRICULAR (ARTICULADA CON LA CARRERA ACTIVA)
// ==============================================================================

let activeCareerSubjects = []; // Materias oficiales de la carrera activa
let activeCareerData = null;    // Metadatos de la carrera activa
window.selectedStudioSubjectIds = new Set(); // IDs de materias seleccionadas para articular en el Estudio
window.selectedStudioSubjects = [];          // Objetos de materias seleccionadas

/**
 * Selecciona una materia y autocompleta inmediatamente el tema curricular en el Estudio.
 */
window.autoPopulateSubjectToStudio = function(subjId) {
    const id = parseInt(subjId);
    if (isNaN(id)) return;

    // 1. Marcar como seleccionada en el set
    window.selectedStudioSubjectIds.clear();
    window.selectedStudioSubjectIds.add(id);
    window.selectedStudioSubjects = activeCareerSubjects.filter(s => s.id === id);
    window.updateStudioModeUI();

    const subj = activeCareerSubjects.find(s => s.id === id);
    if (!subj) return;

    // 2. Buscar si tiene materiales/unidades asociadas
    const sNorm = subj.name.trim().toLowerCase();
    const sCodeNorm = (subj.code || '').trim().toLowerCase();
    const mats = allCurriculumMaterials.filter(m => {
        if (!m.subject) return false;
        const mNorm = m.subject.trim().toLowerCase();
        return mNorm === sNorm || (sCodeNorm && mNorm.includes(sCodeNorm)) || mNorm.includes(sNorm) || sNorm.includes(mNorm);
    });

    const topicEl = document.getElementById('inputEvalTopic');
    const badgeLinked = document.getElementById('badgeMaterialLinked');
    const lblLinkedText = document.getElementById('lblLinkedMaterialText');

    if (mats.length > 0) {
        // Si tiene unidades, seleccionar la primera y poblar
        const firstMat = mats[0];
        selectedCurriculumMaterialId = firstMat.id;
        const selMaterial = document.getElementById('selectCurriculumMaterial');
        if (selMaterial) selMaterial.value = String(firstMat.id);

        if (topicEl) {
            const them = firstMat.thematic_content || firstMat.content || '';
            topicEl.value = `[${firstMat.subject} - ${firstMat.unit}] ${firstMat.topic_title}\n${them}`.trim();
        }
        if (badgeLinked && lblLinkedText) {
            badgeLinked.classList.remove('hidden');
            lblLinkedText.textContent = `${firstMat.subject} · ${firstMat.unit}: ${firstMat.topic_title}`;
        }
    } else {
        // Materia sin unidades previas: poblar con nombre y año oficial
        selectedCurriculumMaterialId = null;
        if (topicEl) {
            topicEl.value = `Asignatura: ${subj.name} (${subj.year_level}° Año · Plan oficial UNM)\nContenidos nucleares y competencias formativas de la cátedra.`;
        }
        if (badgeLinked && lblLinkedText) {
            badgeLinked.classList.remove('hidden');
            lblLinkedText.textContent = `${subj.name} (${subj.year_level}° Año)`;
        }
    }

    renderCurriculumList();

    // Feedback suave en textarea
    if (topicEl) {
        topicEl.classList.add('ring-2', 'ring-purple-400');
        setTimeout(() => topicEl.classList.remove('ring-2', 'ring-purple-400'), 1200);
    }
};

/**
 * Selecciona / deselecciona una materia oficial para el Estudio Pedagógico.
 * Si hay 1 seleccionada: Modo Disciplinar.
 * Si hay 2 o más seleccionadas: Modo Multicátedra Interdisciplinar.
 */
window.toggleStudioSubjectSelection = function(subjId, forceState = null) {
    const id = parseInt(subjId);
    if (isNaN(id)) return;

    if (forceState !== null) {
        if (forceState) window.selectedStudioSubjectIds.add(id);
        else window.selectedStudioSubjectIds.delete(id);
    } else {
        if (window.selectedStudioSubjectIds.has(id)) {
            window.selectedStudioSubjectIds.delete(id);
        } else {
            window.selectedStudioSubjectIds.add(id);
        }
    }

    // Actualizar lista de objetos
    window.selectedStudioSubjects = activeCareerSubjects.filter(s => window.selectedStudioSubjectIds.has(s.id));

    // Refrescar UI del Estudio y los checkboxes
    window.updateStudioModeUI();
    renderCurriculumList();
};

/**
 * Actualiza la UI del Estudio según la cantidad de materias seleccionadas.
 */
window.updateStudioModeUI = function() {
    const count = window.selectedStudioSubjects.length;
    const badgeMode = document.getElementById('badgeStudioMode');
    const boxMulti = document.getElementById('boxMultiSubjectArticulation');
    const badgeCount = document.getElementById('lblMultiSubjectCountBadge');
    const chipsContainer = document.getElementById('studioConnectedSubjectsChips');
    const selAnchor = document.getElementById('selectStudioAnchorSubject');
    const boxAnchor = document.getElementById('boxStudioAnchorSelect');
    const lblBtn = document.getElementById('lblGenerateBtnText');

    if (!badgeMode || !boxMulti) return;

    if (count <= 1) {
        // MODO DISCIPLINAR
        badgeMode.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800';
        badgeMode.textContent = count === 1 
            ? `Modo Disciplinar: ${window.selectedStudioSubjects[0].name}`
            : 'Modo Disciplinar (1 Cátedra)';
        boxMulti.classList.add('hidden');
        if (lblBtn) lblBtn.textContent = '🚀 Diseñar y Publicar Herramienta de Evaluación';
    } else {
        // MODO MULTICÁTEDRA INTERDISCIPLINAR
        badgeMode.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 animate-pulse';
        badgeMode.textContent = `🌐 Modo Multicátedra (${count} Asignaturas Conectadas)`;
        boxMulti.classList.remove('hidden');
        if (badgeCount) badgeCount.textContent = `${count} Cátedras Convocadas`;
        if (lblBtn) lblBtn.textContent = `✨ Articular y Diseñar Desafío Multicátedra (${count} Materias)`;

        // Renderizar chips de materias conectadas
        if (chipsContainer) {
            chipsContainer.innerHTML = window.selectedStudioSubjects.map(s => `
                <span class="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-purple-200 text-purple-900 shadow-2xs">
                    <span>${s.year_level}° Año · ${escapeHtml(s.name)}</span>
                    <button type="button" onclick="toggleStudioSubjectSelection(${s.id}, false)" class="text-purple-400 hover:text-rose-600 transition font-bold" title="Quitar materia">✕</button>
                </span>
            `).join('');
        }

        // Poblar selector de materia ancla
        if (selAnchor) {
            const currentAnchor = selAnchor.value;
            selAnchor.innerHTML = window.selectedStudioSubjects.map(s => `
                <option value="${s.id}" ${String(s.id) === String(currentAnchor) ? 'selected' : ''}>
                    ${s.year_level}° Año · ${escapeHtml(s.name)}
                </option>
            `).join('');
        }
    }
};

/**
 * Conmuta entre estrategia de articulación Paritaria y Ancla + Satélites.
 */
window.handleStudioInterModeChange = function(mode) {
    const boxAnchor = document.getElementById('boxStudioAnchorSelect');
    if (boxAnchor) {
        if (mode === 'anchor') {
            boxAnchor.classList.remove('hidden');
        } else {
            boxAnchor.classList.add('hidden');
        }
    }
};

/**
 * Sale del modo previsualización de estudiante y regresa a rol docente.
 */
window.exitStudentPreviewMode = function() {
    const sel = document.getElementById('selImpersonateProfile');
    if (sel && v2Profiles && v2Profiles.length > 0) {
        // Seleccionar el primer rol docente/titular
        const teacherProfile = v2Profiles.find(p => p.role === 'profesor_titular' || p.role === 'coordinador' || p.role_id <= 3) || v2Profiles[0];
        sel.value = teacherProfile.profile_key;
        if (typeof window.onProfileChange === 'function') {
            window.onProfileChange(teacherProfile.profile_key);
        }
    }
    if (typeof window.switchTab === 'function') {
        window.switchTab('teacherTab');
    }
};

/**
 * Carga las materias oficiales de la carrera activa para articular la Base Curricular RAG.
 */
window.loadActiveCareerSubjects = async function(careerId = null) {
    if (!careerId) {
        careerId = document.getElementById('headerCareerSelect')?.value || document.getElementById('matrixCareerSelect')?.value;
    }
    if (!careerId) return;

    try {
        const res = await fetch(`/api/v2/curriculum/structure-matrix?career_id=${careerId}`);
        if (!res.ok) return;
        const data = await res.json();
        activeCareerData = data;

        // Extraer nómina plana de materias por año de cursada
        const subjects = [];
        if (data.years && Array.isArray(data.years)) {
            data.years.forEach(y => {
                const yLevel = y.year_level || 1;
                if (y.subjects && Array.isArray(y.subjects)) {
                    y.subjects.forEach(s => {
                        subjects.push({
                            id: s.subject_id,
                            subject_id: s.subject_id,
                            career_subject_id: s.career_subject_id,
                            name: s.name,
                            code: s.code || '',
                            year_level: s.year_level || yLevel,
                            semester: s.semester || 1,
                            areas_map: s.areas_map || {}
                        });
                    });
                }
            });
        }
        activeCareerSubjects = subjects;

        // Actualizar indicador de Carrera Activa en el panel
        const lblCareerContext = document.getElementById('lblCurriculumCareerContext');
        if (lblCareerContext && data.career) {
            lblCareerContext.textContent = `🎓 ${data.career.name}`;
            lblCareerContext.title = `Carrera Activa: ${data.career.name} (${data.career.code || ''})`;
        }

        // Sincronizar selectores de año y materia
        populateCurriculumYearAndSubjectFilters();

        // Sincronizar autocompletado en formularios
        populateSubjectDatalists();

        // Renderizar lista articulada de materias y programas RAG
        renderCurriculumList();
    } catch (err) {
        console.error('Error al sincronizar materias de la carrera activa:', err);
    }
};

/**
 * Puebla el selector de año y de materia según la carrera activa.
 */
function populateCurriculumYearAndSubjectFilters() {
    const selYear = document.getElementById('filterCurriculumYear');
    const selSubject = document.getElementById('filterCurriculumSubject');
    if (!selSubject) return;

    const currentYear = selYear ? selYear.value : '';
    const currentSubject = selSubject.value;

    // Filtrar materias por año si está seleccionado
    let availableSubjects = activeCareerSubjects;
    if (currentYear) {
        availableSubjects = activeCareerSubjects.filter(s => String(s.year_level) === String(currentYear));
    }

    let optionsHtml = '';
    if (currentYear) {
        optionsHtml = `<option value="">📂 Todas las Materias de ${currentYear}° Año (${availableSubjects.length})</option>`;
    } else {
        optionsHtml = `<option value="">📂 Todas las Materias de la Carrera (${activeCareerSubjects.length})</option>`;
    }

    if (!currentYear) {
        // Agrupar por año del plan de estudios
        const byYear = {};
        availableSubjects.forEach(s => {
            const y = s.year_level || 1;
            if (!byYear[y]) byYear[y] = [];
            byYear[y].push(s);
        });

        Object.keys(byYear).sort((a,b) => Number(a)-Number(b)).forEach(y => {
            optionsHtml += `<optgroup label="📅 ${y}° Año del Plan de Estudios">`;
            byYear[y].sort((a,b) => a.name.localeCompare(b.name)).forEach(s => {
                const isSelected = currentSubject === s.name ? 'selected' : '';
                optionsHtml += `<option value="${escapeHtml(s.name)}" ${isSelected}>${escapeHtml(s.name)}${s.code ? ' (' + s.code + ')' : ''}</option>`;
            });
            optionsHtml += `</optgroup>`;
        });
    } else {
        availableSubjects.sort((a,b) => a.name.localeCompare(b.name)).forEach(s => {
            const isSelected = currentSubject === s.name ? 'selected' : '';
            optionsHtml += `<option value="${escapeHtml(s.name)}" ${isSelected}>${escapeHtml(s.name)}${s.code ? ' (' + s.code + ')' : ''}</option>`;
        });
    }

    selSubject.innerHTML = optionsHtml;
}

/**
 * Autocompletado de materias en formulario manual y modal de importación
 */
function populateSubjectDatalists() {
    const dl1 = document.getElementById('dlExistingSubjects');
    const dl2 = document.getElementById('dlSyllabusSubjects');
    const html = activeCareerSubjects.map(s => 
        `<option value="${escapeHtml(s.name)}">[${s.year_level}° Año] ${escapeHtml(s.name)}${s.code ? ' (' + s.code + ')' : ''}</option>`
    ).join('');
    if (dl1) dl1.innerHTML = html;
    if (dl2) dl2.innerHTML = html;
}

window.handleFilterCurriculumYear = function(yearVal) {
    populateCurriculumYearAndSubjectFilters();
    renderCurriculumList();
};

window.handleFilterCurriculumSubject = function(subjVal) {
    renderCurriculumList();
};

async function loadCurriculumMaterials(filterSubject = "") {
    try {
        const url = filterSubject 
            ? `/api/curriculum?subject=${encodeURIComponent(filterSubject)}`
            : '/api/curriculum';
        const res = await fetch(url);
        if (!res.ok) throw new Error("Error al obtener materiales");
        const data = await res.json();
        allCurriculumMaterials = data;

        // Si no hemos cargado las materias de la carrera activa aún, cargarlas
        if (!activeCareerSubjects || activeCareerSubjects.length === 0) {
            await loadActiveCareerSubjects();
        }

        populateCurriculumSelectors();
        renderCurriculumList();
    } catch (e) {
        console.error("Error al cargar base curricular:", e);
        const container = document.getElementById('curriculumMaterialsList');
        if (container) {
            container.innerHTML = `<div class="p-3 text-xs text-rose-600 bg-rose-50 rounded-xl">Error al cargar materiales: ${e.message}</div>`;
        }
    }
}

function populateCurriculumSelectors() {
    populateCurriculumYearAndSubjectFilters();
    populateSubjectDatalists();

    // Select en el panel de evaluación ("Tema, Caso o Programa a Evaluar")
    const topicSelect = document.getElementById('selectCurriculumMaterial');
    if (topicSelect) {
        let html = '<option value="">-- 📚 Seleccionar Materia, Unidad y Tema desde Base Curricular --</option>';
        
        // Agrupar por materia
        const grouped = {};
        allCurriculumMaterials.forEach(m => {
            if (!grouped[m.subject]) grouped[m.subject] = [];
            grouped[m.subject].push(m);
        });

        for (const [subj, mats] of Object.entries(grouped)) {
            html += `<optgroup label="📖 ${escapeHtml(subj)}">`;
            mats.forEach(m => {
                const label = `[${m.unit}] ${m.topic_title}`;
                const isSelected = selectedCurriculumMaterialId === m.id ? 'selected' : '';
                html += `<option value="${m.id}" ${isSelected}>${escapeHtml(label)}</option>`;
            });
            html += `</optgroup>`;
        }

        topicSelect.innerHTML = html;
    }
}

function renderCurriculumList() {
    const container = document.getElementById('curriculumMaterialsList');
    const countBadge = document.getElementById('lblCurriculumCount');
    if (!container) return;

    const selYear = document.getElementById('filterCurriculumYear')?.value || '';
    const selSubject = document.getElementById('filterCurriculumSubject')?.value || '';

    // Si tenemos materias de la carrera activa, operamos sobre la estructura oficial
    if (activeCareerSubjects && activeCareerSubjects.length > 0) {
        let filteredSubjects = activeCareerSubjects;
        if (selYear) {
            filteredSubjects = filteredSubjects.filter(s => String(s.year_level) === String(selYear));
        }
        if (selSubject) {
            filteredSubjects = filteredSubjects.filter(s => s.name.trim().toLowerCase() === selSubject.trim().toLowerCase());
        }

        // Contar cuántas materias tienen programa cargado
        let subjectsWithProgram = 0;
        const subjectCardsHtml = filteredSubjects.map(s => {
            const sNorm = s.name.trim().toLowerCase();
            const sCodeNorm = (s.code || '').trim().toLowerCase();

            // Buscar materiales asociados a esta materia en allCurriculumMaterials
            const mats = allCurriculumMaterials.filter(m => {
                if (!m.subject) return false;
                const mNorm = m.subject.trim().toLowerCase();
                return mNorm === sNorm || (sCodeNorm && mNorm.includes(sCodeNorm)) || mNorm.includes(sNorm) || sNorm.includes(mNorm);
            });

            const isSubjectSelected = window.selectedStudioSubjectIds.has(s.id);
            const cardSelectedBorder = isSubjectSelected ? 'border-purple-500 ring-2 ring-purple-400 bg-purple-50/20' : '';

            if (mats.length > 0) {
                subjectsWithProgram++;
                // Materia CON programa indexado en RAG
                return `
                    <div class="p-3 bg-white rounded-xl border border-slate-200 hover:border-purple-300 transition shadow-2xs space-y-2.5 ${cardSelectedBorder}">
                        <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                            <div class="flex items-start space-x-2">
                                <input type="checkbox" ${isSubjectSelected ? 'checked' : ''} onchange="toggleStudioSubjectSelection(${s.id}, this.checked)" class="mt-1 w-4 h-4 text-purple-600 rounded border-slate-300 focus:ring-purple-500 cursor-pointer" title="Seleccionar para el Estudio de Evaluación">
                                <div>
                                    <div class="flex flex-wrap items-center gap-1.5 mb-1">
                                        <span class="text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
                                            ${s.year_level}° Año · Cuat. ${s.semester}
                                        </span>
                                        ${s.code ? `<span class="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">${escapeHtml(s.code)}</span>` : ''}
                                        <span class="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded flex items-center space-x-1">
                                            <span>✅</span> <span>${mats.length} unidad${mats.length === 1 ? '' : 'es'} RAG</span>
                                        </span>
                                    </div>
                                    <h4 class="text-xs font-bold text-slate-900 leading-snug cursor-pointer hover:text-purple-700" onclick="autoPopulateSubjectToStudio(${s.id})">${escapeHtml(s.name)}</h4>
                                </div>
                            </div>
                            <div class="flex items-center space-x-1 shrink-0">
                                <button onclick="toggleImportSyllabusModal(true, '${escapeHtml(s.name)}')" class="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-semibold rounded-lg transition cursor-pointer" title="Importar nuevo programa o actualizar unidades">
                                    📄 Importar
                                </button>
                                <button onclick="toggleNewMaterialForm(true, true, '${escapeHtml(s.name)}')" class="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-semibold rounded-lg transition cursor-pointer" title="Agregar unidad manual">
                                    ➕ Unidad
                                </button>
                            </div>
                        </div>

                        <!-- Lista de Unidades Indexadas -->
                        <div class="space-y-2 pl-2 border-l-2 border-blue-400">
                            ${mats.map(m => {
                                const isSelected = selectedCurriculumMaterialId === m.id;
                                const selectedBg = isSelected ? 'bg-blue-50/70 border-blue-400 ring-1 ring-blue-300' : 'bg-slate-50/70 border-slate-200 hover:border-slate-300';
                                const hasBiblio = Boolean(m.bibliography && m.bibliography.trim());
                                return `
                                    <div class="p-2.5 rounded-lg border ${selectedBg} transition space-y-1.5 cursor-pointer" onclick="selectMaterialForEvaluation(${m.id})">
                                        <div class="flex items-start justify-between gap-2">
                                            <div class="flex items-center space-x-1.5">
                                                <span class="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded">
                                                    ${escapeHtml(m.unit || 'U')}
                                                </span>
                                                <span class="text-xs font-bold text-slate-800">${escapeHtml(m.topic_title)}</span>
                                            </div>
                                            <div class="flex items-center space-x-1 shrink-0" onclick="event.stopPropagation()">
                                                <button onclick="openEditCurriculumModal(${m.id})" class="text-slate-400 hover:text-blue-600 p-0.5 text-xs rounded transition" title="Modificar">✏️</button>
                                                <button onclick="deleteCurriculumMaterial(${m.id})" class="text-slate-400 hover:text-rose-600 p-0.5 text-xs rounded transition" title="Eliminar">🗑️</button>
                                            </div>
                                        </div>

                                        <p class="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                                            ${escapeHtml(m.thematic_content || m.content || '')}
                                        </p>
                                        ${hasBiblio ? `<p class="text-[10px] text-indigo-900/80 italic line-clamp-1 bg-indigo-50/50 p-1 rounded">Fuentes: ${escapeHtml(m.bibliography)}</p>` : ''}

                                        <div class="flex items-center justify-between pt-1 border-t border-slate-200/60" onclick="event.stopPropagation()">
                                            <button onclick="selectMaterialForEvaluation(${m.id})" class="text-[10px] font-semibold ${isSelected ? 'text-emerald-700 bg-emerald-100/70' : 'text-blue-600 hover:text-blue-800 hover:bg-blue-50'} px-2 py-0.5 rounded transition flex items-center space-x-1 cursor-pointer">
                                                <span>${isSelected ? '✓ Seleccionado en Evaluación' : '⚡ Usar en Evaluación'}</span>
                                            </button>
                                            <span class="text-[9px] text-slate-400 font-mono">ID #${m.id}</span>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
            } else {
                // Materia SIN programa cargado aún en RAG
                return `
                    <div class="p-3 bg-slate-50/80 rounded-xl border border-dashed border-slate-300 hover:border-purple-300 transition space-y-2 ${cardSelectedBorder}">
                        <div class="flex items-start justify-between gap-2">
                            <div class="flex items-start space-x-2">
                                <input type="checkbox" ${isSubjectSelected ? 'checked' : ''} onchange="toggleStudioSubjectSelection(${s.id}, this.checked)" class="mt-1 w-4 h-4 text-purple-600 rounded border-slate-300 focus:ring-purple-500 cursor-pointer" title="Seleccionar para el Estudio de Evaluación">
                                <div>
                                    <div class="flex items-center space-x-1.5 mb-0.5">
                                        <span class="text-[10px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                                            ${s.year_level}° Año · Cuat. ${s.semester}
                                        </span>
                                        ${s.code ? `<span class="text-[10px] font-mono bg-white text-slate-500 border border-slate-200 px-1.5 py-0.2 rounded">${escapeHtml(s.code)}</span>` : ''}
                                        <span class="text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.2 rounded">
                                            ⚠️ Sin programa en RAG
                                        </span>
                                    </div>
                                    <h4 class="text-xs font-semibold text-slate-700 cursor-pointer hover:text-purple-700" onclick="autoPopulateSubjectToStudio(${s.id})">${escapeHtml(s.name)}</h4>
                                </div>
                            </div>
                        </div>
                        <div class="flex items-center justify-between pt-1 border-t border-slate-200">
                            <span class="text-[10px] text-slate-400">Plan de estudios oficial</span>
                            <div class="flex items-center space-x-1.5">
                                <button onclick="toggleImportSyllabusModal(true, '${escapeHtml(s.name)}')" class="px-2 py-1 text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition shadow-2xs cursor-pointer flex items-center space-x-1">
                                    <span>📄</span> <span>Importar Programa</span>
                                </button>
                                <button onclick="toggleNewMaterialForm(true, true, '${escapeHtml(s.name)}')" class="px-2 py-1 text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg transition cursor-pointer">
                                    ➕ Carga Manual
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }
        }).join('');

        if (countBadge) {
            countBadge.textContent = `${subjectsWithProgram} de ${filteredSubjects.length} con programa`;
        }

        container.innerHTML = subjectCardsHtml || `
            <div class="text-center py-6 text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                No hay materias que coincidan con los filtros seleccionados.
            </div>
        `;
        return;
    }

    // Fallback: renderizar materiales estándar si no hay materias de carrera activa
    if (allCurriculumMaterials.length === 0) {
        container.innerHTML = `
            <div class="text-center py-8 px-4 bg-slate-50 border border-dashed border-slate-200 rounded-xl space-y-2">
                <span class="text-2xl block">📂</span>
                <p class="text-xs font-semibold text-slate-700">Sin materiales curriculares</p>
                <p class="text-[11px] text-slate-500 leading-normal">
                    Selecciona una carrera activa arriba o presiona <b>"Nuevo"</b> para agregar programas y apuntes organizados por materia y unidad.
                </p>
            </div>
        `;
        return;
    }

    container.innerHTML = allCurriculumMaterials.map(m => {
        const isSelected = selectedCurriculumMaterialId === m.id;
        const selectedBorder = isSelected ? 'border-blue-500 bg-blue-50/30 ring-1 ring-blue-400' : 'border-slate-200 bg-white hover:border-slate-300';
        const hasBiblio = Boolean(m.bibliography && m.bibliography.trim());
        return `
            <div class="p-3 rounded-xl border ${selectedBorder} transition shadow-xs space-y-2">
                <div class="flex items-start justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
                            ${escapeHtml(m.subject)}
                        </span>
                        <span class="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                            ${escapeHtml(m.unit)}
                        </span>
                        ${hasBiblio ? '<span class="text-[9px] font-semibold bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">📚 Bibliografía</span>' : ''}
                    </div>
                    <div class="flex items-center space-x-1 shrink-0">
                        <button onclick="openEditCurriculumModal(${m.id})" class="text-slate-400 hover:text-blue-600 p-1 text-xs rounded transition" title="Modificar este material">✏️</button>
                        <button onclick="deleteCurriculumMaterial(${m.id})" class="text-slate-400 hover:text-rose-600 p-1 text-xs rounded transition" title="Eliminar este material">🗑️</button>
                    </div>
                </div>
                <div>
                    <h4 class="text-xs font-bold text-slate-900 leading-snug">${escapeHtml(m.topic_title)}</h4>
                    <p class="text-[11px] text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                        ${escapeHtml(m.thematic_content || m.content)}
                    </p>
                </div>
                <div class="flex items-center justify-between pt-1 border-t border-slate-100">
                    <button onclick="selectMaterialForEvaluation(${m.id})" class="text-[11px] font-semibold ${isSelected ? 'text-emerald-700 bg-emerald-100/70' : 'text-blue-600 hover:text-blue-800 hover:bg-blue-50'} px-2 py-1 rounded-md transition flex items-center space-x-1 cursor-pointer">
                        <span>${isSelected ? '✓ Seleccionado en Evaluación' : '⚡ Usar en Evaluación'}</span>
                    </button>
                    <span class="text-[9px] text-slate-400 font-mono">ID #${m.id}</span>
                </div>
            </div>
        `;
    }).join('');
}

function toggleNewMaterialForm(show = null, clear = false, prefilledSubject = '') {
    const formBox = document.getElementById('boxCurriculumMaterialForm');
    const toggleIcon = document.getElementById('lblToggleMaterialIcon');
    const toggleText = document.getElementById('lblToggleMaterialText');
    const formTitle = document.getElementById('lblCurriculumFormTitle');
    if (!formBox) return;

    const isHidden = formBox.classList.contains('hidden');
    const shouldShow = show !== null ? show : isHidden;

    if (shouldShow) {
        formBox.classList.remove('hidden');
        if (toggleIcon) toggleIcon.textContent = '✕';
        if (toggleText) toggleText.textContent = 'Cerrar';
        if (clear) {
            const mId = document.getElementById('currMaterialId'); if (mId) mId.value = '';
            const mSub = document.getElementById('currSubject'); if (mSub) mSub.value = prefilledSubject || '';
            const mUnit = document.getElementById('currUnit'); if (mUnit) mUnit.value = '';
            const mTitle = document.getElementById('currTitle'); if (mTitle) mTitle.value = '';
            const mThematic = document.getElementById('currThematicContent'); if (mThematic) mThematic.value = '';
            const mBiblio = document.getElementById('currBibliography'); if (mBiblio) mBiblio.value = '';
            const mContent = document.getElementById('currContent'); if (mContent) mContent.value = '';
            if (formTitle) formTitle.textContent = prefilledSubject ? `➕ Cargar Material para ${prefilledSubject}` : '➕ Agregar Material Curricular';
        } else if (prefilledSubject) {
            const mSub = document.getElementById('currSubject'); if (mSub) mSub.value = prefilledSubject;
        }
        if (prefilledSubject) {
            document.getElementById('currUnit')?.focus();
        } else {
            document.getElementById('currSubject')?.focus();
        }
    } else {
        formBox.classList.add('hidden');
        if (toggleIcon) toggleIcon.textContent = '➕';
        if (toggleText) toggleText.textContent = 'Nuevo';
        if (clear) {
            const mId = document.getElementById('currMaterialId'); if (mId) mId.value = '';
        }
    }
}

async function handleSaveCurriculumMaterial() {
    const id = document.getElementById('currMaterialId')?.value.trim();
    const subject = document.getElementById('currSubject')?.value.trim();
    const unit = document.getElementById('currUnit')?.value.trim();
    const title = document.getElementById('currTitle')?.value.trim();
    const thematic = document.getElementById('currThematicContent')?.value.trim();
    const biblio = document.getElementById('currBibliography')?.value.trim();
    const contentLegacy = document.getElementById('currContent')?.value.trim();

    const mainContent = thematic || contentLegacy;
    if (!subject || !unit || !title || !mainContent) {
        alert("Por favor completa los campos obligatorios: Materia, Unidad, Título y Contenidos Temáticos.");
        return;
    }

    try {
        const isEdit = Boolean(id);
        const url = isEdit ? `/api/curriculum/${id}` : '/api/curriculum';
        const method = isEdit ? 'PUT' : 'POST';

        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                subject,
                unit,
                topic_title: title,
                thematic_content: thematic || mainContent,
                bibliography: biblio || "",
                content: `CONTENIDOS TEMÁTICOS:\n${thematic || mainContent}\n\nBIBLIOGRAFÍA DE CÁTEDRA:\n${biblio || ''}`.trim(),
                teacher_id: "docente_demo"
            })
        });

        if (!res.ok) {
            let errorMsg = `Error del servidor (${res.status})`;
            try {
                const err = await res.json();
                errorMsg = err.detail || err.message || errorMsg;
            } catch (_) {
                try {
                    const text = await res.text();
                    if (text) errorMsg = text;
                } catch (_) {}
            }
            throw new Error(errorMsg);
        }

        const saved = await res.json();
        toggleNewMaterialForm(false, true);

        // Recargar materiales
        const currentFilter = document.getElementById('filterCurriculumSubject')?.value || "";
        await loadCurriculumMaterials(currentFilter);

        // Si se acaba de crear o editar el seleccionado, actualizar vínculo
        if (!isEdit || selectedCurriculumMaterialId === parseInt(id)) {
            selectMaterialForEvaluation(saved.id);
        }

        alert(`✅ Material "${title}" guardado e indexado en ChromaDB exitosamente.`);
    } catch (e) {
        alert("Error al guardar material curricular: " + e.message);
    }
}

window.toggleNewMaterialForm = toggleNewMaterialForm;

window.openEditCurriculumModal = function(materialId) {
    const mat = allCurriculumMaterials.find(m => m.id === materialId);
    if (!mat) return;

    toggleNewMaterialForm(true, false);
    const mId = document.getElementById('currMaterialId'); if (mId) mId.value = mat.id;
    const mSub = document.getElementById('currSubject'); if (mSub) mSub.value = mat.subject;
    const mUnit = document.getElementById('currUnit'); if (mUnit) mUnit.value = mat.unit;
    const mTitle = document.getElementById('currTitle'); if (mTitle) mTitle.value = mat.topic_title;
    const mThematic = document.getElementById('currThematicContent'); if (mThematic) mThematic.value = mat.thematic_content || mat.content;
    const mBiblio = document.getElementById('currBibliography'); if (mBiblio) mBiblio.value = mat.bibliography || "";

    const formTitle = document.getElementById('lblCurriculumFormTitle');
    if (formTitle) formTitle.textContent = `✏️ Modificar Material #${mat.id}`;

    document.getElementById('currTitle')?.focus();
};

window.deleteCurriculumMaterial = async function(materialId) {
    const mat = allCurriculumMaterials.find(m => m.id === materialId);
    const title = mat ? mat.topic_title : `#${materialId}`;
    if (!confirm(`¿Estás seguro de eliminar el material curricular "${title}"?\nSe desindexará también de ChromaDB.`)) {
        return;
    }

    try {
        const res = await fetch(`/api/curriculum/${materialId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error("Error al eliminar");

        if (selectedCurriculumMaterialId === materialId) {
            handleClearSelectedMaterial();
        }

        const currentFilter = document.getElementById('filterCurriculumSubject')?.value || "";
        await loadCurriculumMaterials(currentFilter);
    } catch (e) {
        alert("Error al eliminar material: " + e.message);
    }
};

function handleFilterCurriculumChange() {
    const subj = document.getElementById('filterCurriculumSubject')?.value || "";
    loadCurriculumMaterials(subj);
}

function handleSelectCurriculumDropdownChange() {
    const select = document.getElementById('selectCurriculumMaterial');
    const val = select ? select.value : "";
    if (val) {
        selectMaterialForEvaluation(parseInt(val));
    } else {
        handleClearSelectedMaterial();
    }
}

function handleLoadSelectedMaterial() {
    const select = document.getElementById('selectCurriculumMaterial');
    const val = select ? select.value : "";
    if (!val) {
        alert("Por favor selecciona primero un material curricular del menú desplegable.");
        return;
    }
    selectMaterialForEvaluation(parseInt(val));
}

function handleClearSelectedMaterial() {
    selectedCurriculumMaterialId = null;
    const select = document.getElementById('selectCurriculumMaterial');
    if (select) select.value = "";

    const badge = document.getElementById('badgeMaterialLinked');
    if (badge) badge.classList.add('hidden');

    const topicInput = document.getElementById('inputEvalTopic');
    if (topicInput) topicInput.value = "";

    renderCurriculumList();
}

window.selectMaterialForEvaluation = function(materialId) {
    const mat = allCurriculumMaterials.find(m => m.id === materialId);
    if (!mat) return;

    selectedCurriculumMaterialId = mat.id;

    // Sincronizar select
    const select = document.getElementById('selectCurriculumMaterial');
    if (select) select.value = mat.id;

    // Sincronizar badge
    const badge = document.getElementById('badgeMaterialLinked');
    const badgeText = document.getElementById('lblLinkedMaterialText');
    if (badge && badgeText) {
        badgeText.textContent = `${mat.subject} • ${mat.unit}: ${mat.topic_title}`;
        badge.classList.remove('hidden');
    }

    // Poblar tema y contenido en el textarea de evaluación
    const topicInput = document.getElementById('inputEvalTopic');
    if (topicInput) {
        topicInput.value = `[${mat.subject} - ${mat.unit}] ${mat.topic_title}\n${mat.content}`;
    }

    renderCurriculumList();
};

// ==============================================================================
// GESTIÓN DE IMPORTACIÓN DE PROGRAMA ANALÍTICO COMPLETO (SYLLABUS CON IA)
// ==============================================================================
window.toggleImportSyllabusModal = function(show = true, prefilledSubject = '') {
    const modal = document.getElementById('modalImportSyllabus');
    if (!modal) return;
    if (show) {
        modal.classList.remove('hidden');
        const inputSubj = document.getElementById('inputSyllabusSubject');
        if (inputSubj && prefilledSubject) {
            inputSubj.value = prefilledSubject;
        }
        document.getElementById('txtSyllabusFullText')?.focus();
    } else {
        modal.classList.add('hidden');
    }
};

async function handleImportSyllabus() {
    const subject = document.getElementById('inputSyllabusSubject')?.value.trim();
    const text = document.getElementById('txtSyllabusFullText')?.value.trim();
    if (!text || text.length < 20) {
        alert("Por favor pega el texto del programa analítico completo de la materia.");
        return;
    }

    const spinner = document.getElementById('spinnerImportSyllabus');
    const btn = document.getElementById('btnSubmitImportSyllabus');
    if (spinner) spinner.classList.remove('hidden');
    if (btn) btn.disabled = true;

    try {
        const res = await fetch('/api/curriculum/import-syllabus', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                subject: subject || null,
                syllabus_text: text,
                teacher_id: "docente_demo"
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Error al procesar programa");
        }

        const data = await res.json();
        toggleImportSyllabusModal(false);
        const txtFull = document.getElementById('txtSyllabusFullText');
        if (txtFull) txtFull.value = "";

        await loadCurriculumMaterials();
        alert(`🎉 ¡Programa de "${data.subject}" procesado con éxito!\nSe extrajeron e indexaron ${data.total_units} unidades con sus contenidos y bibliografía en ChromaDB.`);
    } catch (e) {
        alert("Aviso: " + e.message);
    } finally {
        if (spinner) spinner.classList.add('hidden');
        if (btn) btn.disabled = false;
    }
}

// ==============================================================================
// ASISTENTE DE CALIBRACIÓN: SUGERIR ESCENARIO CON IA A PARTIR DE BIBLIOGRAFÍA
// ==============================================================================
let currentSuggestedScenariosData = null;

window.toggleSuggestScenarioModal = function(show = true) {
    const modal = document.getElementById('modalSuggestScenario');
    if (!modal) return;
    if (show) {
        modal.classList.remove('hidden');
    } else {
        modal.classList.add('hidden');
    }
};

async function handleOpenSuggestScenario() {
    if (!selectedCurriculumMaterialId) {
        alert("Por favor selecciona primero una Materia y Unidad desde el desplegable de la Base Curricular para sugerir escenarios a partir de su bibliografía.");
        return;
    }

    const mat = allCurriculumMaterials.find(m => m.id === selectedCurriculumMaterialId);
    if (!mat) return;

    const lbl = document.getElementById('lblSuggestUnitHeader');
    if (lbl) {
        lbl.textContent = `${mat.subject} • ${mat.unit}: ${mat.topic_title}`;
    }

    toggleSuggestScenarioModal(true);
    await handleFetchScenarioSuggestions();
}

async function handleFetchScenarioSuggestions() {
    if (!selectedCurriculumMaterialId) return;

    const formatEl = document.querySelector('input[name="evalFormat"]:checked');
    const format = formatEl ? formatEl.value : "simulacion";
    const rolePref = document.getElementById('inputSuggestRole')?.value.trim() || null;
    const diff = document.getElementById('selectSuggestDifficulty')?.value || "intermedio";
    const bibStyle = document.getElementById('selectSuggestBiblioStyle')?.value || "conceptual";
    const perspective = document.getElementById('selectSuggestPerspective')?.value || "rol_primera_persona";

    const spinner = document.getElementById('spinnerSuggestScenario');
    const container = document.getElementById('boxSuggestedScenariosCards');
    if (spinner) spinner.classList.remove('hidden');
    if (container) {
        container.innerHTML = `
            <div class="text-center py-8 text-slate-500 text-xs flex flex-col items-center justify-center space-y-2">
                <span class="animate-spin text-xl">⏳</span>
                <span>Analizando núcleos temáticos y bibliografía de cátedra para proponer escenarios...</span>
            </div>
        `;
    }

    try {
        const res = await fetch('/api/activities/suggest-scenario', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                material_id: selectedCurriculumMaterialId,
                format_type: format,
                role_preference: rolePref,
                difficulty_level: diff,
                biblio_style: bibStyle,
                scenario_perspective: perspective,
                teacher_id: "docente_demo"
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Error al obtener sugerencias");
        }

        const data = await res.json();
        currentSuggestedScenariosData = data;
        renderSuggestedScenarios(data);
    } catch (e) {
        if (container) {
            container.innerHTML = `<div class="p-4 bg-rose-50 border border-rose-200 text-xs text-rose-700 rounded-xl">Error al generar sugerencias: ${escapeHtml(e.message)}</div>`;
        }
    } finally {
        if (spinner) spinner.classList.add('hidden');
    }
}

function renderSuggestedScenarios(data) {
    const container = document.getElementById('boxSuggestedScenariosCards');
    if (!container) return;

    const scenarios = data.scenarios || [];
    const chips = data.bibliography_chips || [];

    let chipsHtml = "";
    if (chips.length > 0) {
        chipsHtml = `
            <div class="p-2.5 bg-indigo-50/70 border border-indigo-100 rounded-xl space-y-1">
                <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-900 block">Autores y Fuentes Detectadas en la Bibliografía:</span>
                <div class="flex flex-wrap gap-1">
                    ${chips.map(c => `<span class="text-[10px] bg-white border border-indigo-200 text-indigo-900 px-2 py-0.5 rounded-md font-medium">📚 ${escapeHtml(c)}</span>`).join('')}
                </div>
            </div>
        `;
    }

    container.innerHTML = `
        ${chipsHtml}
        <div class="space-y-3 pt-1">
            ${scenarios.map((scen, idx) => `
                <div class="p-4 bg-white border border-slate-200 hover:border-amber-400 rounded-2xl shadow-xs transition space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center space-x-2">
                            <span class="w-6 h-6 rounded-full bg-amber-500 text-white font-bold text-xs flex items-center justify-center shrink-0">${idx + 1}</span>
                            <h4 class="text-xs font-bold text-slate-900">${escapeHtml(scen.title)}</h4>
                        </div>
                        <span class="text-[10px] font-bold bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full shrink-0">
                            Rol: ${escapeHtml(scen.role || 'Profesional')}
                        </span>
                    </div>

                    <p class="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                        ${escapeHtml(scen.brief_dilemma)}
                    </p>

                    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span class="text-[11px] text-indigo-800 font-semibold italic flex items-center space-x-1">
                            <span>📖</span>
                            <span>${escapeHtml(scen.key_author_connection || 'Sustento bibliográfico de cátedra')}</span>
                        </span>
                        <button onclick="handleApplySuggestedScenario(${idx})" type="button" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm transition flex items-center space-x-1">
                            <span>🪄 Aplicar al Formulario</span>
                        </button>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

window.handleApplySuggestedScenario = function(index) {
    if (!currentSuggestedScenariosData || !currentSuggestedScenariosData.scenarios) return;
    const scen = currentSuggestedScenariosData.scenarios[index];

    const mat = allCurriculumMaterials.find(m => m.id === selectedCurriculumMaterialId);
    const subject = mat ? mat.subject : "Materia";
    const unit = mat ? mat.unit : "Unidad";
    const topic = mat ? mat.topic_title : "Tema";

    const promptText = `Desafío Situado: ${scen.title}
Rol Asignado: ${scen.role}
Misión Central: ${scen.brief_dilemma}
Contexto: Situación profesional en ${subject} (${topic}) donde se deben aplicar los conceptos bajo condiciones de restricción operativa.

Preguntas Guía:
1. Relevamiento inicial de las variables y actores en tensión.
2. Justificación técnica/metodológica fundada en la bibliografía de cátedra.
3. Dictamen resolutivo sobre el curso de acción óptimo.
4. Evaluación de impacto en los indicadores de desempeño.`;

    const topicEl = document.getElementById('inputEvalTopic');
    if (topicEl) {
        topicEl.value = promptText;
    }

    toggleSuggestScenarioModal(false);
    alert(`🎯 ¡Escenario "${scen.title}" autocompletado en el formulario!\n\nPuedes revisar la consigna en la caja de texto y presionar "Diseñar, Calibrar y Publicar Herramienta de Evaluación" cuando desees generarla.`);
};

async function handleResetAllPlatform() {
    if (!confirm("⚠️ ¿Estás seguro de que deseas reiniciar toda la plataforma a cero?\n\nEsta acción eliminará:\n- Todas las actividades y herramientas generadas\n- Todas las entregas e intentos de estudiantes\n- Todas las entradas de la base curricular\n- Todo el índice vectorial de ChromaDB\n\nEsta acción no se puede deshacer.")) {
        return;
    }

    try {
        const res = await fetch('/api/activities/reset-all', { method: 'POST' });
        if (!res.ok) throw new Error("Error en el servidor al reiniciar");
        const data = await res.json();
        alert(`✅ Plataforma reiniciada a cero exitosamente:\n- Actividades eliminadas: ${data.deleted_activities}\n- Intentos eliminados: ${data.deleted_attempts}\n- Materiales curriculares eliminados: ${data.deleted_curriculum_materials}\n- Base vectorial RAG: limpia`);
        window.location.reload();
    } catch (err) {
        alert("Error al reiniciar plataforma: " + err.message);
    }
}

function escapeHtml(text) {
    if (!text) return "";
    return text.toString()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// ==============================================================================
// FLUJO DOCENTE: GENERACIÓN POLIMÓRFICA (DISCIPLINAR O MULTICÁTEDRA)
// ==============================================================================
async function handleGenerateActivity() {
    const isMultiSubject = window.selectedStudioSubjects && window.selectedStudioSubjects.length >= 2;

    const formatEl = document.querySelector('input[name="evalFormat"]:checked');
    const format = formatEl ? formatEl.value : "simulacion";
    let topic = document.getElementById('inputEvalTopic')?.value.trim();
    const withRubric = document.getElementById('chkGenerateRubric')?.checked;

    // Manejo de cantidad de preguntas (select o input personalizado)
    let numQuestions = 5;
    const selQVal = document.getElementById('selectNumQuestions')?.value || "5";
    if (selQVal === 'custom') {
        const customQ = parseInt(document.getElementById('inputCustomNumQuestions')?.value);
        numQuestions = (!isNaN(customQ) && customQ >= 1 && customQ <= 25) ? customQ : 5;
    } else {
        numQuestions = parseInt(selQVal);
    }

    const questionType = document.getElementById('selectQuestionType')?.value || "opcion_multiple";
    const searchWebSim = document.getElementById('chkSearchWebSimulation')?.checked ?? true;
    const searchWebProb = document.getElementById('chkSearchWebProblem')?.checked ?? true;
    const searchWeb = format === 'problema' ? searchWebProb : searchWebSim;
    const simFocus = document.getElementById('selectSimulationFocus')?.value || "auto";
    const scenDepth = document.getElementById('selectScenarioDepth')?.value || "estandar";
    const problemDynamic = document.getElementById('selectProblemDynamic')?.value || "dos_tiempos";
    const evidenceType = document.getElementById('selectEvidenceType')?.value || "auto";
    const caseNature = document.getElementById('selectCaseNature')?.value || "documented";
    const moment2Closure = document.getElementById('selectMoment2Closure')?.value || "ai_contrast";
    const enableMoment2AIContrast = document.getElementById('chkEnableMoment2AIContrast')?.checked ?? true;
    const attemptsPolicy = document.getElementById('selectAttemptsPolicy')?.value || "iterative";
    const allowReattempts = (attemptsPolicy === "iterative");
    const biblioStyle = document.getElementById('selectBiblioStyle')?.value || "conceptual";

    if (!topic) {
        if (selectedCurriculumMaterialId) {
            const mat = allCurriculumMaterials.find(m => m.id === selectedCurriculumMaterialId);
            if (mat) {
                topic = `[${mat.subject} - ${mat.unit}] ${mat.topic_title}\n${mat.content}`;
                const topicEl = document.getElementById('inputEvalTopic');
                if (topicEl) topicEl.value = topic;
            }
        }
        
        if (!topic) {
            alert("Por favor ingresa el tema de la evaluación o selecciona un material de la Base Curricular.");
            return;
        }
    }

    const spinner = document.getElementById('spinnerGen');
    if (spinner) spinner.classList.remove('hidden');

    try {
        let newActivity = null;

        if (isMultiSubject) {
            // GENERACIÓN MULTICÁTEDRA INTERDISCIPLINAR
            const modeRadio = document.querySelector('input[name="multiInterModeRadio"]:checked');
            const mode = modeRadio ? modeRadio.value : 'pure';
            const selAnchor = document.getElementById('selectStudioAnchorSubject');
            const primarySubjId = (mode === 'anchor' && selAnchor) ? parseInt(selAnchor.value) : null;
            const checkedSubjIds = window.selectedStudioSubjects.map(s => s.id);

            const res = await fetch('/api/v2/activities/generate-interdisciplinary', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    format_type: format,
                    topic_prompt: topic,
                    subject_ids: checkedSubjIds,
                    interdisciplinary_mode: mode,
                    primary_subject_id: primarySubjId,
                    with_rubric: withRubric !== false,
                    teacher_id: v2CurrentProfile ? v2CurrentProfile.email : "docente_demo"
                })
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || "Error en el servidor al generar actividad interdisciplinar");
            }
            newActivity = await res.json();
        } else {
            // GENERACIÓN DISCIPLINAR
            const res = await fetch('/api/activities/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    format_type: format,
                    topic_prompt: topic,
                    with_rubric: withRubric !== false,
                    question_count: numQuestions,
                    question_type: questionType,
                    search_web: searchWeb,
                    simulation_focus: simFocus,
                    scenario_depth: scenDepth,
                    problem_dynamic: problemDynamic,
                    evidence_type: evidenceType,
                    case_nature: caseNature,
                    moment2_closure: moment2Closure,
                    enable_moment2_ai_contrast: enableMoment2AIContrast,
                    allow_reattempts: allowReattempts,
                    biblio_style: biblioStyle,
                    course_id: 1,
                    teacher_id: v2CurrentProfile ? v2CurrentProfile.email : "docente_demo",
                    material_id: selectedCurriculumMaterialId || null
                })
            });

            if (!res.ok) throw new Error("Fallo en la llamada API");
            newActivity = await res.json();
        }

        renderActivityDetails(newActivity);
        renderStudentView(newActivity);

        const modeLabel = isMultiSubject ? `MULTICÁTEDRA (${window.selectedStudioSubjects.length} materias)` : 'DISCIPLINAR';
        alert(`🎉 Herramienta de evaluación [${modeLabel} - ${format.toUpperCase()}] diseñada y publicada con éxito.`);
    } catch (e) {
        console.error("Error al generar herramienta:", e);
        alert("Error al generar herramienta: " + (e.message || e));
    } finally {
        if (spinner) spinner.classList.add('hidden');
    }
}

let currentCohortAttempts = [];

function renderActivityDetails(activity) {
    currentActivity = activity;

    const fmtBadge = document.getElementById('lblActivityFormatBadge');
    if (fmtBadge) fmtBadge.textContent = (activity.evaluation_format || "simulacion").toUpperCase();
    const tokenEl = document.getElementById('lblActivityToken');
    if (tokenEl) tokenEl.textContent = `TOKEN: ${activity.shareable_token || "CANONICAL"}`;
    const titleEl = document.getElementById('lblActivityTitle');
    if (titleEl) titleEl.textContent = activity.title;
    const narrEl = document.getElementById('lblActivityNarrative');
    if (narrEl) narrEl.textContent = (activity.prompt_spec && activity.prompt_spec.narrative) || "Sin consigna.";

    // Enlace de Moodle con parámetros de sustitución y enlace autónomo
    const token = activity.shareable_token || "CANONICAL";
    const moodleShareUrl = `${window.location.origin}/estudiante.html?token=${token}&student_id={user_id}&student_name={user_fullname}&student_email={user_email}`;
    const moodleInput = document.getElementById('shareableMoodleLinkInput');
    if (moodleInput) moodleInput.value = moodleShareUrl;

    const directLink = document.getElementById('linkOpenStudentDirect');
    if (directLink) directLink.href = `/estudiante.html?token=${token}`;

    renderRubricTable(activity.rubric_spec);

    // Cargar seguimiento en tiempo real de la cohorte para esta actividad
    if (activity.id) {
        loadCohortTracking(activity.id);
    }
}

async function loadCohortTracking(activityId) {
    if (!activityId) return;

    const tbody = document.getElementById('cohortTrackingTableBody');
    const totalEl = document.getElementById('lblCohortTotalAttempts');
    const avgEl = document.getElementById('lblCohortAverageScore');

    try {
        const res = await fetch(`/api/activities/${activityId}/cohort-tracking`);
        if (!res.ok) return;

        const data = await res.json();
        currentCohortAttempts = data.attempts || [];

        if (totalEl) totalEl.textContent = `${data.total_attempts} entregas (${data.unique_students} alumnos)`;
        if (avgEl) avgEl.textContent = `Promedio: ${data.average_score} / 100`;

        if (!tbody) return;

        if (currentCohortAttempts.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="p-5 text-center text-slate-400 italic">No hay entregas registradas aún para esta actividad. Comparte el enlace de Moodle con tus estudiantes.</td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = currentCohortAttempts.map(att => {
            const dateStr = att.created_at ? new Date(att.created_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '-';
            const gain = att.learning_gain !== undefined ? att.learning_gain : 0.0;
            const gainBadge = gain >= 0 
                ? `<span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-mono">+${gain} pts</span>`
                : `<span class="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-mono">${gain} pts</span>`;
            
            const scoreClass = att.score >= 70 ? 'text-emerald-700 font-bold' : att.score >= 40 ? 'text-amber-700 font-bold' : 'text-red-700 font-bold';

            return `
                <tr class="hover:bg-slate-50 transition">
                    <td class="p-3">
                        <div class="font-bold text-slate-800 text-xs">${att.student_name || 'Estudiante'}</div>
                        <div class="text-[10px] text-slate-500 font-mono">ID / Legajo: ${att.student_id || '-'}</div>
                    </td>
                    <td class="p-3 text-slate-600 font-mono text-[11px]">${dateStr}</td>
                    <td class="p-3 font-mono ${scoreClass}">${att.score} / 100</td>
                    <td class="p-3">${gainBadge}</td>
                    <td class="p-3 text-right">
                        <button type="button" onclick="openStudentAuditModal(${att.id})" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-[11px] rounded-lg border border-indigo-200 transition">
                            🔍 Auditar
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (e) {
        console.warn("Error al cargar seguimiento de cohorte:", e);
    }
}

window.openStudentAuditModal = function(attemptId) {
    const att = currentCohortAttempts.find(a => a.id === attemptId);
    if (!att) return;

    const modal = document.getElementById('modalStudentAudit');
    if (!modal) return;

    document.getElementById('lblAuditStudentName').textContent = att.student_name || "Estudiante";
    document.getElementById('lblAuditStudentMeta').textContent = `Legajo / ID: ${att.student_id} · Fecha: ${att.created_at ? new Date(att.created_at).toLocaleString('es-AR') : '-'}`;
    document.getElementById('lblAuditScore').textContent = `${att.score} / 100`;

    const gainEl = document.getElementById('lblAuditGain');
    if (gainEl) {
        const gain = att.learning_gain || 0.0;
        gainEl.textContent = gain >= 0 ? `+${gain} pts` : `${gain} pts`;
    }

    const sub = att.submission_payload || {};
    let resolutionText = "";
    if (sub.solution_text) {
        resolutionText = sub.solution_text;
        if (sub.meta_reflection) {
            resolutionText += `\n\n--- [Meta-Reflexión Crítica del Estudiante (Momento 2)] ---\n${sub.meta_reflection}`;
        }
    } else if (sub.deliverable_text) {
        resolutionText = sub.deliverable_text;
    } else if (sub.answers && Array.isArray(sub.answers)) {
        resolutionText = sub.answers.map((a, i) => `Pregunta #${(a.question_index ?? i) + 1}: ${a.written_text ? `"${a.written_text}"` : `Opción seleccionada [${a.selected_option}]`}`).join('\n\n');
    } else if (sub.calculated_value !== undefined) {
        resolutionText = `Valor calculado por el estudiante: ${sub.calculated_value} (Parámetros: ${JSON.stringify(sub.parameters_used || {})})`;
    } else {
        resolutionText = JSON.stringify(sub, null, 2);
    }

    const textEl = document.getElementById('lblAuditSubmissionText');
    if (textEl) textEl.textContent = resolutionText || "Sin contenido textual registrado.";

    const criteriaList = document.getElementById('auditRubricCriteriaList');
    const evalData = att.rubric_evaluation || {};
    const criteria = evalData.criteria_results || [];

    if (criteriaList) {
        if (criteria.length > 0) {
            criteriaList.innerHTML = criteria.map(c => `
                <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                    <div class="flex items-center justify-between text-xs font-semibold">
                        <span class="text-slate-800">${c.criterion_name}</span>
                        <span class="font-mono text-[11px] ${c.points_awarded >= (c.max_points * 0.7) ? 'text-emerald-700 bg-emerald-100' : 'text-amber-800 bg-amber-100'} px-2 py-0.5 rounded font-bold">
                            ${c.points_awarded} / ${c.max_points} pts (${c.level_achieved})
                        </span>
                    </div>
                    <p class="text-xs text-slate-600 italic">${c.qualitative_feedback || ''}</p>
                </div>
            `).join('');
        } else {
            criteriaList.innerHTML = `<div class="p-3 text-slate-400 text-center text-xs italic">Sin desglose granular de rúbrica.</div>`;
        }
    }

    modal.classList.remove('hidden');
};

function renderRubricTable(rubric) {
    const tbody = document.getElementById('rubricTableBody');
    const titleEl = document.getElementById('lblRubricTitle');

    if (!rubric || !rubric.criteria || rubric.criteria.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-400">Esta actividad no posee rúbrica analítica asociada.</td></tr>`;
        titleEl.textContent = "Sin Rúbrica Asociada";
        return;
    }

    titleEl.textContent = rubric.rubric_title || "Rúbrica Analítica de Calificación (MoodleTech)";

    tbody.innerHTML = rubric.criteria.map(crit => {
        const levels = crit.levels || [];
        const lvl1 = levels[0] || { descriptor: "No cumple los criterios mínimos.", points: 0 };
        const lvl2 = levels[1] || { descriptor: "Aplica de forma parcial o con dudas.", points: 0 };
        const lvl3 = levels[2] || { descriptor: "Aplica de forma correcta y sólida.", points: 0 };
        const lvl4 = levels[3] || { descriptor: "Demuestra dominio y pensamiento crítico.", points: 0 };

        return `
            <tr class="hover:bg-slate-50 transition">
                <td class="p-3 border-b font-medium text-slate-800">
                    <span class="font-bold block">${crit.name}</span>
                    <span class="text-[11px] text-slate-500">${crit.description || ''}</span>
                    <span class="text-[10px] font-bold text-blue-600 block mt-1">${crit.max_points} pts</span>
                </td>
                <td class="p-3 border-b text-slate-600 bg-red-50/20">${lvl1.descriptor} <span class="block text-[10px] font-bold text-slate-400 mt-1">(${lvl1.points} pts)</span></td>
                <td class="p-3 border-b text-slate-600 bg-amber-50/20">${lvl2.descriptor} <span class="block text-[10px] font-bold text-slate-400 mt-1">(${lvl2.points} pts)</span></td>
                <td class="p-3 border-b text-slate-600 bg-blue-50/20">${lvl3.descriptor} <span class="block text-[10px] font-bold text-slate-400 mt-1">(${lvl3.points} pts)</span></td>
                <td class="p-3 border-b text-slate-600 bg-emerald-50/20">${lvl4.descriptor} <span class="block text-[10px] font-bold text-slate-400 mt-1">(${lvl4.points} pts)</span></td>
            </tr>
        `;
    }).join('');
}

function handleCopyShareLink() {
    const input = document.getElementById('shareableLinkInput');
    input.select();
    navigator.clipboard.writeText(input.value);
    alert("🔗 Enlace copiado al portapapeles. Compártelo con los estudiantes o cárgalo en Moodle.");
}

// ==============================================================================
// VISTA DEL ESTUDIANTE: RENDERIZADOR POLIMÓRFICO
// ==============================================================================
function renderStudentView(activity) {
    if (!activity) return;

    document.getElementById('studentActivityTypeBadge').textContent = (activity.evaluation_format || "simulacion").toUpperCase();
    document.getElementById('studentBloomBadge').textContent = (activity.pedagogical_calibration && activity.pedagogical_calibration.bloom_level) || "Nivel Bloom 3";
    document.getElementById('studentActivityTitle').textContent = activity.title;
    document.getElementById('studentActivityNarrative').textContent = (activity.prompt_spec && activity.prompt_spec.narrative) || "";

    const simView = document.getElementById('simRendererView');
    const scenarioView = document.getElementById('scenarioRendererView');
    const quizView = document.getElementById('quizRendererView');
    const probView = document.getElementById('problemRendererView');

    if (simView) simView.classList.add('hidden');
    if (scenarioView) scenarioView.classList.add('hidden');
    if (quizView) quizView.classList.add('hidden');
    if (probView) probView.classList.add('hidden');

    const format = activity.evaluation_format || "simulacion";

    if (format === "simulacion") {
        const payload = activity.simulation_payload || {};
        const pType = payload.type || '';

        if (pType === 'interactive_scenario') {
            if (scenarioView) scenarioView.classList.remove('hidden');
            renderScenarioView(payload, activity);
        } else {
            if (simView) simView.classList.remove('hidden');
            const statsBox = document.getElementById('statsSlidersBox');
            const trigBox = document.getElementById('trigSlidersBox');
            const dynBox = document.getElementById('dynamicSlidersBox');
            const simBadge = document.getElementById('lblSimTypeBadge');
            const targetQ = document.getElementById('lblSimTargetQuestion');

            if (targetQ) {
                targetQ.textContent = payload.target_question || "Resultado del Cálculo / Respuesta:";
            }

            if (pType === 'canvas_physics_kinematics') {
                if (statsBox) statsBox.classList.add('hidden');
                if (trigBox) trigBox.classList.add('hidden');
                if (dynBox) dynBox.classList.remove('hidden');
                if (simBadge) simBadge.textContent = "Laboratorio de Cinemática y Movimiento";
                renderDynamicSliders(payload.parameters_definition || [
                    { id: "velocidad", label: "Velocidad Constante (v)", min: 2, max: 40, default: 15, step: 1, unit: "m/s" },
                    { id: "tiempo", label: "Tiempo Transcurrido (t)", min: 1, max: 20, default: 8, step: 0.5, unit: "s" },
                    { id: "posicion_inicial", label: "Posición Inicial (x₀)", min: 0, max: 50, default: 0, step: 5, unit: "m" }
                ]);
                if (runtime) runtime.setMode('physics', payload);
            } else if (pType === 'canvas_parametric_dynamic') {
                if (statsBox) statsBox.classList.add('hidden');
                if (trigBox) trigBox.classList.add('hidden');
                if (dynBox) dynBox.classList.remove('hidden');
                if (simBadge) simBadge.textContent = "Laboratorio de Simulación Paramétrica";
                renderDynamicSliders(payload.parameters_definition || []);
                if (runtime) runtime.setMode('parametric', payload);
            } else if (pType === 'canvas_statistics_frequencies') {
                if (statsBox) statsBox.classList.remove('hidden');
                if (trigBox) trigBox.classList.add('hidden');
                if (dynBox) dynBox.classList.add('hidden');
                if (simBadge) simBadge.textContent = "Laboratorio de Frecuencias y Gráficos Estadísticos";
                if (runtime) runtime.setMode('statistics', payload);
            } else {
                if (statsBox) statsBox.classList.add('hidden');
                if (trigBox) trigBox.classList.remove('hidden');
                if (dynBox) dynBox.classList.add('hidden');
                if (simBadge) simBadge.textContent = "Laboratorio de Trigonometría y Sombras";
                if (runtime) runtime.setMode('trigonometry', payload);
            }
        }
    } else if (format === "cuestionario") {
        quizView.classList.remove('hidden');
        renderQuizQuestions(activity.simulation_payload);
    } else if (format === "problema") {
        probView.classList.remove('hidden');
        renderProblemView(activity.simulation_payload, activity.title, activity);
    }

    // Resetear completamente las calificaciones previas para la nueva resolución
    document.getElementById('badgeScore').textContent = "- / 100";
    document.getElementById('badgeResponseTime').textContent = "0.0s";
    document.getElementById('evaluationResultBox').classList.add('hidden');
    const inputSim = document.getElementById('inputStudentAnswer');
    if (inputSim) inputSim.value = "";
    const solutionText = document.getElementById('txtProblemSolution');
    if (solutionText) solutionText.value = "";
    const scenarioText = document.getElementById('txtScenarioDeliverable');
    if (scenarioText) scenarioText.value = "";
}

function renderDynamicSliders(defs) {
    const box = document.getElementById('dynamicSlidersBox');
    if (!box) return;
    box.innerHTML = '';
    if (!defs || !Array.isArray(defs) || defs.length === 0) return;

    defs.forEach(param => {
        if (!param.id || param.min === undefined) return;
        const row = document.createElement('div');
        row.className = 'space-y-1';
        row.innerHTML = `
            <div class="flex justify-between text-xs font-semibold mb-1">
                <label for="dyn_slider_${param.id}" class="text-slate-700">${param.label}</label>
                <span id="dyn_val_${param.id}" class="text-blue-600 font-mono">${param.default} ${param.unit || ''}</span>
            </div>
            <input type="range" id="dyn_slider_${param.id}" min="${param.min}" max="${param.max}" step="${param.step || 1}" value="${param.default}" class="w-full h-2 bg-slate-200 rounded-lg accent-blue-600">
        `;
        box.appendChild(row);

        const sliderEl = row.querySelector(`#dyn_slider_${param.id}`);
        const valEl = row.querySelector(`#dyn_val_${param.id}`);
        sliderEl.addEventListener('input', (e) => {
            valEl.textContent = `${e.target.value} ${param.unit || ''}`;
            if (runtime) runtime.updateParam(param.id, e.target.value);
        });
    });
}

function renderProblemView(payload, title, activity) {
    const contextBox = document.getElementById('problemContextDetails');
    const evidenceBox = document.getElementById('problemEvidenceContainer') || document.getElementById('problemDataMatrixContainer');
    const tasksList = document.getElementById('problemGuidingTasksList');
    const titleEl = document.getElementById('lblProblemContextTitle');
    const dynamicBadge = document.getElementById('lblProblemDynamicBadge');
    const webBadge = document.getElementById('problemWebInspirationBadge');
    const evidenceIcon = document.getElementById('lblProblemEvidenceIcon');
    const evidenceTitle = document.getElementById('lblProblemEvidenceTitle');
    const evidenceSubtitle = document.getElementById('lblProblemEvidenceSubtitle');
    const solutionText = document.getElementById('txtProblemSolution');
    const realOutcomeCard = document.getElementById('problemRealOutcomeCard');
    const realOutcomeText = document.getElementById('lblProblemRealOutcomeText');
    const metaBox = document.getElementById('boxStudentMetaReflection');
    const metaText = document.getElementById('txtProblemMetaReflection');
    const submitBtn = document.getElementById('btnSubmitResolution');

    if (titleEl) titleEl.textContent = title || "Caso de Estudio y Resolución Situada";

    // 1. Dinámica Pedagógica Badge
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

    // 2. Web References Badge
    const webRefs = activity?.pedagogical_calibration?.web_references || payload?.web_references;
    if (webBadge) {
        if (webRefs && Array.isArray(webRefs) && webRefs.length > 0) {
            webBadge.classList.remove('hidden');
            webBadge.classList.add('inline-flex');
            const firstRef = webRefs[0];
            webBadge.title = `Inspirado en caso web real: ${firstRef.title || firstRef.url || ''}`;
            webBadge.innerHTML = `<span>🌐</span> <span>Caso Real Fáctico: ${firstRef.domain || 'Búsqueda Web'}</span>`;
        } else {
            webBadge.classList.add('hidden');
            webBadge.classList.remove('inline-flex');
        }
    }

    // 3. Contexto de Investigación y Dilema
    const researchContext = payload?.research_context || {
        institucion: "Cátedra Universitaria · Departamento Académico",
        universo: "Universo empírico y conceptual delimitado por la unidad.",
        muestra: "Muestra de datos de casos reales y observaciones experimentales.",
        problema_teorico: "¿De qué forma se articulan los principios fundamentales con la resolución del problema planteado?"
    };

    if (contextBox) {
        contextBox.innerHTML = `
            ${researchContext.institucion ? `
                <div class="inline-flex items-center space-x-2 text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full mb-1">
                    <span>🏛️</span>
                    <span>${researchContext.institucion}</span>
                </div>
            ` : ''}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div><span class="text-slate-500 block text-[11px] font-semibold">Universo / Escenario Histórico u Operativo:</span> <b class="text-slate-800">${researchContext.universo || 'Definido por la cátedra'}</b></div>
                <div><span class="text-slate-500 block text-[11px] font-semibold">Unidad de Observación / Muestra:</span> <b class="text-slate-800">${researchContext.muestra || 'Caso real representativo'}</b></div>
            </div>
            <div class="mt-2.5 p-3 bg-blue-50/70 border border-blue-200 rounded-xl text-slate-800 text-xs leading-relaxed">
                <span class="font-bold text-blue-950 block mb-0.5">Dilema Teórico y Pregunta Central:</span>
                <i class="text-blue-900">${researchContext.problema_teorico || ''}</i>
            </div>
        `;
    }

    // 4. Anexo de Evidencias Empíricas Polimórfico
    const evidence = payload?.evidence_attachment;
    const evidenceType = evidence?.type || (payload?.sample_data_matrix ? "data_matrix" : "sources_chronology");

    if (evidenceBox) {
        if (evidenceType === "sources_chronology") {
            if (evidenceIcon) evidenceIcon.textContent = "📜";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Dossier de Fuentes Primarias y Cronología Histórica";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Documentos y Testimonios de Época";
            const items = evidence?.items || [];
            if (items.length > 0) {
                evidenceBox.innerHTML = `
                    <div class="p-3 space-y-3 bg-slate-50/60 max-h-96 overflow-y-auto">
                        ${items.map(item => `
                            <div class="bg-white p-3.5 rounded-xl border border-amber-200/80 shadow-xs space-y-1.5">
                                <div class="flex items-center justify-between text-xs">
                                    <span class="font-bold text-amber-950 flex items-center space-x-1.5">
                                        <span class="text-amber-700">📜</span>
                                        <span>${item.actor || 'Actor / Testigo Histórico'}</span>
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
            } else {
                evidenceBox.innerHTML = `<div class="p-4 text-slate-400 text-center text-xs">Sin registros cronológicos detallados.</div>`;
            }
        } else if (evidenceType === "documentary_dossier") {
            if (evidenceIcon) evidenceIcon.textContent = "📰";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Dossier Documental y Archivo de Medios";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Titulares, Redes y Repercusión Pública";
            const items = evidence?.items || [];
            if (items.length > 0) {
                evidenceBox.innerHTML = `
                    <div class="p-3 space-y-3 bg-slate-50/60 max-h-96 overflow-y-auto">
                        ${items.map(item => `
                            <div class="bg-white p-3.5 rounded-xl border border-sky-200 shadow-xs space-y-2">
                                <div class="flex items-center justify-between text-xs">
                                    <span class="font-bold text-sky-950 flex items-center space-x-1.5">
                                        <span class="text-sky-600">📰</span>
                                        <span>${item.medio || 'Medio de Comunicación'}</span>
                                    </span>
                                    <span class="text-[10px] font-semibold bg-sky-100 text-sky-900 px-2 py-0.5 rounded">${item.tipo || 'Prensa'}</span>
                                </div>
                                <div class="text-xs font-bold text-slate-900 leading-snug">${item.titular || ''}</div>
                                ${item.cita ? `<p class="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-200 italic">"${item.cita}"</p>` : ''}
                                <div class="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                                    <span>Audiencia: <b class="text-slate-700">${item.audiencia || 'N/D'}</b></span>
                                    <span>Impacto: <b class="text-indigo-700">${item.impacto || 'Repercusión alta'}</b></span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                `;
            } else {
                evidenceBox.innerHTML = `<div class="p-4 text-slate-400 text-center text-xs">Sin recortes de medios registrados.</div>`;
            }
        } else if (evidenceType === "sensor_measurements") {
            if (evidenceIcon) evidenceIcon.textContent = "⚡";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Telemetría Instrumental y Registro de Sensores";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Datos Experimentales de Laboratorio";
            const items = evidence?.items || [];
            if (items.length > 0) {
                evidenceBox.innerHTML = `
                    <table class="w-full text-left text-xs">
                        <thead class="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
                            <tr>
                                <th class="p-2.5 border-b">Parámetro Físico</th>
                                <th class="p-2.5 border-b">Sensor / Dispositivo</th>
                                <th class="p-2.5 border-b">Valor Registrado</th>
                                <th class="p-2.5 border-b">Unidad</th>
                                <th class="p-2.5 border-b">Incertidumbre / Margen</th>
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
                evidenceBox.innerHTML = `<div class="p-4 text-slate-400 text-center text-xs">Sin registros telemétricos disponibles.</div>`;
            }
        } else {
            // Matriz de Datos por defecto
            if (evidenceIcon) evidenceIcon.textContent = "📊";
            if (evidenceTitle) evidenceTitle.textContent = evidence?.title || "Matriz de Datos Empíricos";
            if (evidenceSubtitle) evidenceSubtitle.textContent = "Registro Muestral Estructurado";
            const matrix = evidence?.items || payload?.sample_data_matrix || [];
            if (matrix && matrix.length > 0 && typeof matrix[0] === 'object') {
                const headers = Object.keys(matrix[0]);
                evidenceBox.innerHTML = `
                    <table class="w-full text-left text-xs">
                        <thead class="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
                            <tr>
                                ${headers.map(h => `<th class="p-2.5 border-b font-semibold tracking-wider">${h.replace('_', ' ').toUpperCase()}</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 bg-white">
                            ${matrix.map(row => `
                                <tr class="hover:bg-blue-50/40 transition">
                                    ${headers.map(h => {
                                        const val = row[h];
                                        const isNumeric = typeof val === 'number';
                                        const isId = h.toLowerCase().includes('caso') || h.toLowerCase().includes('id');
                                        return `<td class="p-2.5 border-b ${isId ? 'font-bold text-indigo-700' : isNumeric ? 'font-mono text-emerald-700' : 'text-slate-700'}">${isNumeric && h.includes('ingreso') ? '$' + val.toLocaleString('es-AR') : (val !== undefined ? val : '')}</td>`;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            } else {
                evidenceBox.innerHTML = `<div class="p-3 text-slate-400 text-center text-xs">Matriz empírica estructurada por la cátedra.</div>`;
            }
        }
    }

    // 5. Consignas Analíticas
    const tasks = payload?.guiding_tasks || [
        "1. Identifica los elementos teóricos y empíricos fundamentales del caso presentado.",
        "2. Clasifica y analiza las variables o parámetros observados según su escala o naturaleza.",
        "3. Fundamenta el procedimiento analítico o cuantitativo para resolver la problemática planteada.",
        "4. Sintetiza las conclusiones metodológicas y justificaciones conceptuales de la resolución."
    ];

    if (tasksList) {
        tasksList.innerHTML = tasks.map(t => `
            <div class="p-3 bg-white rounded-xl border border-indigo-100 shadow-xs flex items-start space-x-3">
                <span class="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">✓</span>
                <span class="leading-relaxed text-indigo-950 font-medium">${t}</span>
            </div>
        `).join('');
    }

    // 6. Resetear Campos de Entrada del Estudiante
    if (solutionText) solutionText.value = "";
    if (metaText) metaText.value = "";

    // 7. Configuración Inicial del Momento 2 y Botón de Envío
    const realOutcome = payload?.documented_real_outcome || "Hecho real y desenlace fáctico documentado en la bibliografía de cátedra.";
    if (realOutcomeText) realOutcomeText.textContent = realOutcome;

    if (dynamic === 'dos_tiempos') {
        if (realOutcomeCard) realOutcomeCard.classList.add('hidden');
        if (metaBox) metaBox.classList.add('hidden');
        if (submitBtn) {
            const btnSpan = submitBtn.querySelector('span:last-child');
            if (btnSpan) btnSpan.textContent = "📤 Desbloquear Hecho Real y Continuar (Momento 1)";
        }
    } else if (dynamic === 'integrada') {
        if (realOutcomeCard) realOutcomeCard.classList.remove('hidden');
        if (metaBox) {
            if (payload?.moment2_closure === 'student_metareflection') {
                metaBox.classList.remove('hidden');
            } else {
                metaBox.classList.add('hidden');
            }
        }
        if (submitBtn) {
            const btnSpan = submitBtn.querySelector('span:last-child');
            if (btnSpan) btnSpan.textContent = "📤 Cargar Resolución y Calificar con Rúbrica";
        }
    } else {
        // contraste_ia
        if (realOutcomeCard) realOutcomeCard.classList.add('hidden');
        if (metaBox) metaBox.classList.add('hidden');
        if (submitBtn) {
            const btnSpan = submitBtn.querySelector('span:last-child');
            if (btnSpan) btnSpan.textContent = "📤 Cargar Resolución y Calificar con Rúbrica";
        }
    }
}

let teacherQuizLayoutMode = 'continuous'; // 'continuous' | 'paginated'
let teacherCurrentQuizStep = 0;

window.handleNumQuestionsSelectChange = function(val) {
    const inputCustom = document.getElementById('inputCustomNumQuestions');
    if (!inputCustom) return;
    if (val === 'custom') {
        inputCustom.classList.remove('hidden');
        inputCustom.focus();
    } else {
        inputCustom.classList.add('hidden');
    }
};

window.switchQuizLayoutMode = function(mode) {
    teacherQuizLayoutMode = mode;
    const btnCont = document.getElementById('btnQuizModeContinuous');
    const btnPag = document.getElementById('btnQuizModePaginated');
    const stepperBar = document.getElementById('quizStepperBar');
    const stepperNav = document.getElementById('quizStepperNav');

    if (mode === 'paginated') {
        if (btnCont) btnCont.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-500 hover:text-slate-900';
        if (btnPag) btnPag.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-700 bg-white shadow-2xs';
        if (stepperBar) stepperBar.classList.remove('hidden');
        if (stepperNav) stepperNav.classList.remove('hidden');
        teacherCurrentQuizStep = 0;
        updateTeacherQuizStepView();
    } else {
        if (btnCont) btnCont.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-700 bg-white shadow-2xs';
        if (btnPag) btnPag.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-500 hover:text-slate-900';
        if (stepperBar) stepperBar.classList.add('hidden');
        if (stepperNav) stepperNav.classList.add('hidden');
        const qCards = document.querySelectorAll('#quizQuestionsList > div');
        qCards.forEach(c => c.classList.remove('hidden'));
    }
};

window.navigateQuizStep = function(delta) {
    const qCards = document.querySelectorAll('#quizQuestionsList > div');
    const maxSteps = qCards.length;
    teacherCurrentQuizStep = Math.max(0, Math.min(maxSteps - 1, teacherCurrentQuizStep + delta));
    updateTeacherQuizStepView();
};

function updateTeacherQuizStepView() {
    const qCards = document.querySelectorAll('#quizQuestionsList > div');
    const maxSteps = qCards.length;
    if (maxSteps === 0) return;

    qCards.forEach((c, idx) => {
        if (idx === teacherCurrentQuizStep) {
            c.classList.remove('hidden');
        } else {
            c.classList.add('hidden');
        }
    });

    const lblProg = document.getElementById('lblQuizStepProgress');
    const lblPct = document.getElementById('lblQuizStepPercent');
    const barProg = document.getElementById('barQuizProgress');
    const btnPrev = document.getElementById('btnQuizPrevStep');
    const btnNext = document.getElementById('btnQuizNextStep');

    const pct = Math.round(((teacherCurrentQuizStep + 1) / maxSteps) * 100);
    if (lblProg) lblProg.textContent = `Pregunta ${teacherCurrentQuizStep + 1} de ${maxSteps}`;
    if (lblPct) lblPct.textContent = `${pct}%`;
    if (barProg) barProg.style.width = `${pct}%`;

    if (btnPrev) btnPrev.disabled = (teacherCurrentQuizStep === 0);
    if (btnNext) {
        if (teacherCurrentQuizStep === maxSteps - 1) {
            btnNext.textContent = 'Ver Todo el Cuestionario ✓';
            btnNext.onclick = () => switchQuizLayoutMode('continuous');
        } else {
            btnNext.textContent = 'Siguiente Pregunta →';
            btnNext.onclick = () => navigateQuizStep(1);
        }
    }
}

function renderQuizQuestions(payload) {
    const container = document.getElementById('quizQuestionsList');
    const countBadge = document.getElementById('lblQuizCountBadge');
    const questions = payload?.questions || [];

    if (countBadge) countBadge.textContent = `${questions.length} Preguntas`;

    if (questions.length === 0) {
        container.innerHTML = `<div class="p-4 text-center text-slate-400">Sin preguntas cargadas.</div>`;
        return;
    }

    container.innerHTML = questions.map((q, idx) => {
        if (q.type === 'desarrollo') {
            return `
                <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div class="flex items-center justify-between">
                        <span class="text-xs font-bold text-indigo-900 block">Pregunta ${idx + 1} (Desarrollo y Fundamentación):</span>
                        <span class="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded">Respuesta Abierta</span>
                    </div>
                    <p class="text-xs text-slate-800 font-medium">${q.question}</p>
                    ${q.guidelines ? `<p class="text-[11px] text-slate-500 italic">Pauta orientadora: ${q.guidelines}</p>` : ''}
                    <textarea data-question-index="${idx}" name="quiz_essay_${idx}" rows="4" placeholder="Escribe tu fundamentación conceptual..." class="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"></textarea>
                </div>
            `;
        }

        // Opción múltiple por defecto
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

// ==============================================================================
// RENDERIZADO DE ESCENARIOS INTERACTIVOS MULTIDISCIPLINARES ('WHAT IF' / MEDIOS)
// ==============================================================================
let currentScenarioState = {
    stageIndex: 0,
    indicators: {},
    interactionLog: [],
    stages: [],
    payload: null
};

function renderScenarioView(payload, activity) {
    const titleEl = document.getElementById('lblScenarioTitle');
    const subtypeEl = document.getElementById('lblScenarioSubtype');
    const iconBadge = document.getElementById('scenarioIconBadge');
    const contextEl = document.getElementById('lblScenarioContextText');
    const origContextEl = document.getElementById('lblScenarioOriginalContext');
    const whatIfEl = document.getElementById('lblScenarioWhatIfChallenge');
    const promptEl = document.getElementById('lblScenarioDeliverablePrompt');
    const webBadge = document.getElementById('scenarioWebInspirationBadge');

    const sType = payload.scenario_type || 'interactive_scenario';
    if (sType === 'what_if_history') {
        if (iconBadge) iconBadge.textContent = '📜';
        if (subtypeEl) subtypeEl.textContent = 'Simulación Histórica Contrafáctica ("What If")';
    } else if (sType === 'media_crisis') {
        if (iconBadge) iconBadge.textContent = '📡';
        if (subtypeEl) subtypeEl.textContent = 'Simulador de Crisis y Gestión de Medios (Comunicación)';
    } else if (sType === 'legal_case') {
        if (iconBadge) iconBadge.textContent = '⚖️';
        if (subtypeEl) subtypeEl.textContent = 'Caso de Litigación y Estrategia Procesal (Derecho)';
    } else if (sType === 'finance_audit') {
        if (iconBadge) iconBadge.textContent = '💼';
        if (subtypeEl) subtypeEl.textContent = 'Stress Test Financiero, Riesgo y Auditoría (Economía)';
    } else if (sType === 'urban_planning') {
        if (iconBadge) iconBadge.textContent = '🏛️';
        if (subtypeEl) subtypeEl.textContent = 'Planificación Urbana y Gestión del Hábitat (Arquitectura)';
    } else if (sType === 'audiovisual_prod') {
        if (iconBadge) iconBadge.textContent = '🎬';
        if (subtypeEl) subtypeEl.textContent = 'Dirección de Producción y Rodaje (Audiovisual)';
    } else {
        if (iconBadge) iconBadge.textContent = '🎭';
        if (subtypeEl) subtypeEl.textContent = 'Escenario de Toma de Decisiones y Dilema Profesional / Social';
    }

    if (titleEl) titleEl.textContent = payload.scenario_title || activity.title;

    // Renderizar Bloque 1: Contexto Original / Fáctico
    const originalContext = payload.original_context || payload.scenario_context || (activity.prompt_spec && activity.prompt_spec.narrative) || 'Contexto de la simulación.';
    if (origContextEl) {
        origContextEl.innerHTML = `<p>${escapeHtml(originalContext).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    // Renderizar Bloque 2: Desafío Contrafactual / Rol del Estudiante ("What If")
    const whatIfChallenge = payload.what_if_challenge || 'Analiza la situación descripta y asume el rol decisor para determinar el curso de acción ante la encrucijada.';
    if (whatIfEl) {
        whatIfEl.innerHTML = `<p>${escapeHtml(whatIfChallenge).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    // Fallback general
    if (contextEl) contextEl.textContent = originalContext;

    if (promptEl) {
        const finalPrompt = payload.final_deliverable_prompt || 'Redacta tu informe fundamentando tus decisiones, comparando los efectos del escenario con el marco teórico y bibliográfico de la cátedra:';
        promptEl.innerHTML = `<p>${escapeHtml(finalPrompt).replace(/\n\n/g, '</p><p class="mt-2">').replace(/\n/g, '<br>')}</p>`;
    }

    // Inspiración Web si la hubo
    const webRefs = (activity.pedagogical_calibration && activity.pedagogical_calibration.web_references) || [];
    if (webBadge) {
        if (webRefs.length > 0) {
            webBadge.classList.remove('hidden');
            webBadge.classList.add('flex');
            webBadge.title = webRefs.map(w => w.title).join(' | ');
        } else {
            webBadge.classList.add('hidden');
            webBadge.classList.remove('flex');
        }
    }

    // Inicializar estado del escenario
    currentScenarioState.stageIndex = 0;
    currentScenarioState.stages = payload.stages || [];
    currentScenarioState.payload = payload;
    currentScenarioState.interactionLog = [];
    currentScenarioState.indicators = {};

    (payload.state_indicators || []).forEach(ind => {
        currentScenarioState.indicators[ind.id] = ind.initial_value !== undefined ? ind.initial_value : 50;
    });

    renderScenarioIndicators(payload.state_indicators || []);
    renderScenarioStage(0);
    updateScenarioLogDisplay();

    // Conectar botón de reiniciar escenario
    const btnRestart = document.getElementById('btnRestartScenario');
    if (btnRestart) {
        btnRestart.onclick = () => {
            currentScenarioState.stageIndex = 0;
            currentScenarioState.interactionLog = [];
            (payload.state_indicators || []).forEach(ind => {
                currentScenarioState.indicators[ind.id] = ind.initial_value !== undefined ? ind.initial_value : 50;
            });
            renderScenarioIndicators(payload.state_indicators || []);
            renderScenarioStage(0);
            updateScenarioLogDisplay();
            const consequenceBox = document.getElementById('scenarioConsequenceBox');
            if (consequenceBox) consequenceBox.classList.add('hidden');
            const nextBtn = document.getElementById('btnNextScenarioStage');
            if (nextBtn) nextBtn.classList.add('hidden');
        };
    }

    // Conectar botón de siguiente fase
    const btnNext = document.getElementById('btnNextScenarioStage');
    if (btnNext) {
        btnNext.onclick = () => {
            if (currentScenarioState.stageIndex < currentScenarioState.stages.length - 1) {
                currentScenarioState.stageIndex++;
                renderScenarioStage(currentScenarioState.stageIndex);
                btnNext.classList.add('hidden');
                const consequenceBox = document.getElementById('scenarioConsequenceBox');
                if (consequenceBox) consequenceBox.classList.add('hidden');
            }
        };
    }
}

function renderScenarioIndicators(indicatorsDef) {
    const box = document.getElementById('scenarioIndicatorsContainer');
    if (!box) return;
    box.innerHTML = '';

    indicatorsDef.forEach(ind => {
        const val = currentScenarioState.indicators[ind.id] !== undefined ? currentScenarioState.indicators[ind.id] : 50;
        const colorClass = ind.color === 'emerald' ? 'bg-emerald-500' :
                           ind.color === 'amber' ? 'bg-amber-500' :
                           ind.color === 'purple' ? 'bg-purple-500' : 'bg-blue-500';

        const card = document.createElement('div');
        card.className = 'p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5';
        card.innerHTML = `
            <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold text-slate-700 truncate" title="${ind.label}">${ind.label}</span>
                <span id="ind_val_${ind.id}" class="text-xs font-mono font-bold text-slate-900">${val}${ind.unit || '%'}</span>
            </div>
            <div class="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div id="ind_bar_${ind.id}" class="${colorClass} h-full transition-all duration-500" style="width: ${Math.min(100, Math.max(0, val))}%"></div>
            </div>
        `;
        box.appendChild(card);
    });
}

function renderScenarioStage(stageIdx) {
    const stage = currentScenarioState.stages[stageIdx];
    const total = currentScenarioState.stages.length;

    const progressEl = document.getElementById('lblScenarioStageProgress');
    const stageTitleEl = document.getElementById('lblScenarioStageTitle');
    const narrativeEl = document.getElementById('scenarioStageNarrative');
    const optionsBox = document.getElementById('scenarioOptionsList');
    const nextBtn = document.getElementById('btnNextScenarioStage');

    if (progressEl) progressEl.textContent = `Fase ${stageIdx + 1} de ${total}`;
    if (stageTitleEl) stageTitleEl.textContent = stage?.title || `Fase ${stageIdx + 1}`;
    if (narrativeEl) narrativeEl.textContent = stage?.narrative || 'Elige tu curso de acción:';

    if (!optionsBox) return;
    optionsBox.innerHTML = '';

    if (!stage || !stage.options) return;

    stage.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full text-left p-3.5 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-xl transition text-xs text-slate-800 font-medium shadow-sm flex items-start space-x-2.5';
        btn.innerHTML = `
            <span class="inline-flex items-center justify-center w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[10px] shrink-0 mt-0.5">${String.fromCharCode(65 + idx)}</span>
            <span class="flex-1">${opt.label}</span>
        `;

        btn.onclick = () => {
            // Deshabilitar botones de opciones en esta fase
            optionsBox.querySelectorAll('button').forEach(b => {
                b.disabled = true;
                b.classList.add('opacity-60', 'cursor-not-allowed');
            });
            btn.classList.remove('opacity-60');
            btn.classList.add('border-indigo-600', 'bg-indigo-50/80', 'ring-2', 'ring-indigo-500/20');

            // Aplicar efectos a los indicadores
            if (opt.effects) {
                Object.entries(opt.effects).forEach(([indId, delta]) => {
                    if (currentScenarioState.indicators[indId] !== undefined) {
                        const prev = currentScenarioState.indicators[indId];
                        const next = Math.min(100, Math.max(0, prev + delta));
                        currentScenarioState.indicators[indId] = next;

                        const valEl = document.getElementById(`ind_val_${indId}`);
                        const barEl = document.getElementById(`ind_bar_${indId}`);
                        if (valEl) valEl.textContent = `${next}%`;
                        if (barEl) barEl.style.width = `${next}%`;
                    }
                });
            }

            // Mostrar consecuencia inmediata
            const consequenceBox = document.getElementById('scenarioConsequenceBox');
            const consequenceText = document.getElementById('lblScenarioConsequenceText');
            if (consequenceBox && consequenceText) {
                consequenceText.textContent = opt.consequence || 'Efecto inmediato registrado en los indicadores.';
                consequenceBox.classList.remove('hidden');
            }

            // Registrar en la bitácora
            currentScenarioState.interactionLog.push({
                fase: stageIdx + 1,
                decision_id: opt.id,
                decision_label: opt.label,
                consequence: opt.consequence,
                effects: opt.effects
            });
            updateScenarioLogDisplay();

            // Si hay siguiente fase, mostrar botón para avanzar
            if (stageIdx < total - 1 && nextBtn) {
                nextBtn.classList.remove('hidden');
            }
        };

        optionsBox.appendChild(btn);
    });
}

function updateScenarioLogDisplay() {
    const card = document.getElementById('scenarioLogCard');
    const container = document.getElementById('scenarioLogContainer');
    if (!card || !container) return;

    if (currentScenarioState.interactionLog.length === 0) {
        card.classList.add('hidden');
        return;
    }

    card.classList.remove('hidden');
    container.innerHTML = currentScenarioState.interactionLog.map(item => `
        <div class="p-2 bg-slate-50 rounded-lg border border-slate-200">
            <span class="font-bold text-indigo-700">Fase ${item.fase}:</span> ${item.decision_label}
            <div class="text-[10px] text-slate-500 mt-0.5">➜ ${item.consequence}</div>
        </div>
    `).join('');
}

// ==============================================================================
// CARGA Y ENVÍO DE LA RESOLUCIÓN DEL ESTUDIANTE A LA PLATAFORMA
// ==============================================================================
async function handleSubmitStudentResolution() {
    if (!currentActivity) return;

    const format = currentActivity.evaluation_format || "simulacion";
    let submissionPayload = {};
    let reactionTimeMs = 8000;

    if (format === "simulacion") {
        const payload = currentActivity.simulation_payload || {};
        if (payload.type === 'interactive_scenario') {
            const deliverableText = document.getElementById('txtScenarioDeliverable')?.value.trim();
            if (!deliverableText) {
                alert("Por favor redacta tu Informe Final Reflexivo en la caja correspondiente antes de enviar la resolución.");
                return;
            }
            reactionTimeMs = 15000;
            submissionPayload = {
                deliverable_text: deliverableText,
                solution_text: deliverableText,
                interaction_log: currentScenarioState.interactionLog,
                final_indicators: currentScenarioState.indicators,
                word_count: deliverableText.split(/\s+/).length
            };
        } else {
            const answer = parseFloat(document.getElementById('inputStudentAnswer').value);
            if (isNaN(answer)) {
                alert("Introduce un valor numérico para tu cálculo en la simulación.");
                return;
            }
            const telemetry = runtime ? runtime.getAttemptTelemetry(answer) : { response_time_ms: 12000, is_correct: false, interaction_log: [] };
            reactionTimeMs = telemetry.response_time_ms || 8000;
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
            const qIdx = r.dataset.questionIndex !== undefined ? parseInt(r.dataset.questionIndex) : parseInt(r.name.replace(/^quiz_q_/, ''));
            answers.push({ question_index: qIdx, selected_option: parseInt(r.value) });
        });
        const essays = document.querySelectorAll('#quizQuestionsList textarea');
        essays.forEach(ta => {
            const qIdx = ta.dataset.questionIndex !== undefined ? parseInt(ta.dataset.questionIndex) : parseInt(ta.name.replace(/^quiz_essay_/, ''));
            answers.push({ question_index: qIdx, written_text: ta.value.trim() });
        });

        submissionPayload = { answers: answers, answered_count: answers.length };
        reactionTimeMs = 12000;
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

        // Si es dinámica de Dos Tiempos y el Momento 2 aún no fue desbloqueado:
        if (isDosTiempos && isCardHidden) {
            // Revelar el Momento 2 con el Hecho Real Fáctico
            realOutcomeCard.classList.remove('hidden');
            const outcomeTextEl = document.getElementById('lblProblemRealOutcomeText');
            if (outcomeTextEl) {
                outcomeTextEl.textContent = payload.documented_real_outcome || "Hecho real y desenlace fáctico documentado en la bibliografía de cátedra.";
            }

            // Si el docente configuró meta-reflexión del estudiante:
            const metaBox = document.getElementById('boxStudentMetaReflection');
            if (metaBox && payload.moment2_closure === 'student_metareflection') {
                metaBox.classList.remove('hidden');
            }

            // Actualizar etiqueta del botón para la entrega definitiva
            const btnSpan = document.querySelector('#btnSubmitResolution span:last-child');
            if (btnSpan) {
                btnSpan.textContent = "🎓 Cargar Resolución Definitiva y Calificar con Rúbrica";
            }

            // Desplazar suavemente a la tarjeta desbloqueada
            realOutcomeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            return; // Se detiene aquí para permitir contrastar y reflexionar
        }

        // Momento de entrega definitiva
        const metaReflectionText = document.getElementById('txtProblemMetaReflection')?.value.trim() || "";
        
        submissionPayload = {
            solution_text: solutionText,
            meta_reflection: metaReflectionText,
            word_count: (solutionText + " " + metaReflectionText).trim().split(/\s+/).length,
            resolution_dynamic: payload.resolution_dynamic || "dos_tiempos",
            moment2_closure: payload.moment2_closure || "student_metareflection",
            documented_real_outcome: payload.documented_real_outcome || "",
            sections_completed: ["propuesta_resolutiva", "contraste_empirico", "meta_reflexion"]
        };
        reactionTimeMs = 15000;
    }

    const spinner = document.getElementById('submitSpinner');
    if (spinner) spinner.classList.remove('hidden');

    try {
        const res = await fetch(`/api/activities/${currentActivity.id}/submit-evaluation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_id: studentId,
                student_name: studentName,
                submission_payload: submissionPayload,
                response_time_ms: reactionTimeMs,
                score: 0.0,
                interaction_log: runtime ? runtime.interactionLog : []
            })
        });

        const result = await res.json();
        renderEvaluationResult(result);

        // Si el formato es problema y la tarjeta del hecho real estaba oculta (p.ej. contraste_ia), revelarla ahora junto a la devolución
        if (format === "problema") {
            const realOutcomeCard = document.getElementById('problemRealOutcomeCard');
            if (realOutcomeCard && realOutcomeCard.classList.contains('hidden')) {
                const payload = currentActivity.simulation_payload || {};
                const outcomeTextEl = document.getElementById('lblProblemRealOutcomeText');
                if (outcomeTextEl) {
                    outcomeTextEl.textContent = payload.documented_real_outcome || "Hecho real documentado por la cátedra.";
                }
                realOutcomeCard.classList.remove('hidden');
            }
        }

        const authoritativeScore = result.score !== undefined ? result.score : 0;
        document.getElementById('badgeScore').textContent = `${authoritativeScore} / 100`;
        document.getElementById('badgeResponseTime').textContent = `${(reactionTimeMs / 1000).toFixed(1)}s`;

    } catch (e) {
        alert("Error al cargar la resolución: " + e);
    } finally {
        if (spinner) spinner.classList.add('hidden');
    }
}

function renderEvaluationResult(result) {
    const box = document.getElementById('evaluationResultBox');
    box.classList.remove('hidden');

    const score = result.score !== undefined ? result.score : 0;
    document.getElementById('lblEvalScoreFinal').textContent = `${score} pts`;
    document.getElementById('lblOverallFeedback').textContent = result.socratic_feedback || "Tu resolución ha sido evaluada de acuerdo a las pautas metodológicas de cátedra.";

    const rubricResultsContainer = document.getElementById('rubricCriteriaResults');
    const rubricData = result.rubric_evaluation;

    let html = '';

    // Desglose de preguntas individuales (Cuestionario ítem por ítem)
    if (rubricData && rubricData.item_results && rubricData.item_results.length > 0) {
        const correctCount = rubricData.correct_count !== undefined ? rubricData.correct_count : rubricData.item_results.filter(it => it.is_correct).length;
        const totalCount = rubricData.total_count !== undefined ? rubricData.total_count : rubricData.item_results.length;

        html += `
            <div class="mb-5 pb-4 border-b border-indigo-100">
                <div class="flex items-center justify-between mb-3">
                    <span class="text-xs font-bold uppercase tracking-wider text-slate-800">Desglose Ítem por Ítem (${correctCount} de ${totalCount} correctas):</span>
                    <span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded ${correctCount > 0 ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}">${score} / 100 pts</span>
                </div>
                <div class="space-y-2 max-h-96 overflow-y-auto pr-1">
                    ${rubricData.item_results.map(item => {
                        const isCorrect = item.is_correct;
                        const isGibberish = item.status === 'insuficiente';
                        let badgeBg = 'bg-rose-100 text-rose-800 border-rose-300';
                        let badgeLabel = 'Incorrecta';
                        let borderCls = 'border-rose-200 bg-rose-50/40';

                        if (isCorrect) {
                            badgeBg = 'bg-emerald-100 text-emerald-800 border-emerald-300';
                            badgeLabel = 'Correcta';
                            borderCls = 'border-emerald-200 bg-emerald-50/40';
                        } else if (isGibberish) {
                            badgeBg = 'bg-amber-100 text-amber-900 border-amber-300';
                            badgeLabel = 'Inconexo / Sin Sentido';
                            borderCls = 'border-amber-200 bg-amber-50/50';
                        }

                        return `
                            <div class="p-3 border rounded-xl ${borderCls} text-xs space-y-1">
                                <div class="flex items-start justify-between gap-2">
                                    <span class="font-bold text-slate-900 leading-snug">
                                        P${item.question_index} (${item.type === 'desarrollo' ? 'Desarrollo' : 'Opción Múltiple'}): ${item.question_text || ''}
                                    </span>
                                    <div class="flex items-center space-x-2 shrink-0">
                                        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeBg}">${badgeLabel}</span>
                                        <span class="font-mono font-bold ${isCorrect ? 'text-emerald-700' : 'text-slate-600'}">${item.points_awarded} / ${item.max_points} pts</span>
                                    </div>
                                </div>
                                <p class="text-[11px] text-slate-700 mt-1 leading-relaxed">${item.feedback}</p>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    // Desglose de la Rúbrica Analítica de Cátedra
    if (rubricData && rubricData.criteria_results && rubricData.criteria_results.length > 0) {
        html += `
            <span class="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">Desglose por Rúbrica Analítica Docente:</span>
            <div class="space-y-2">
                ${rubricData.criteria_results.map(c => `
                    <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                        <div>
                            <span class="font-bold text-xs text-slate-800">${c.criterion_name}</span>
                            <span class="text-[11px] text-slate-500 block">${c.qualitative_feedback || c.level_achieved}</span>
                        </div>
                        <div class="text-right">
                            <span class="text-xs font-bold text-emerald-600">${c.points_awarded} / ${c.max_points} pts</span>
                            <span class="text-[10px] bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full block mt-1 font-semibold">${c.level_achieved}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    if (!html) {
        html = `<span class="text-xs text-slate-500 italic">Evaluación completada con éxito.</span>`;
    }

    rubricResultsContainer.innerHTML = html;
}

async function handleAskHint() {
    const inputEl = document.getElementById('inputStudentAnswer');
    const answer = parseFloat(inputEl?.value) || 0.0;
    const telemetry = runtime ? runtime.getAttemptTelemetry(answer) : { expected_value: 30.0, attempt_number: 1, current_params: {} };

    try {
        const response = await fetch('/api/tutor/socratic-hint', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                student_input: answer,
                expected_value: telemetry.expected_value,
                tolerance: 0.6,
                current_parameters: telemetry.current_params,
                attempt_number: telemetry.attempt_number,
                student_name: studentName,
                teacher_id: "docente_demo"
            })
        });
        const data = await response.json();
        const box = document.getElementById('socraticFeedbackBox');
        box.classList.remove('hidden');
        document.getElementById('socraticMessage').textContent = data.socratic_message || "Reflexiona sobre la proporcionalidad de las variables.";
        document.getElementById('socraticAction').textContent = data.suggested_action ? `💡 Acción: ${data.suggested_action}` : "";
    } catch (e) {
        console.warn("Fallo socrático:", e);
    }
}

async function loadInitialActivity() {
    try {
        const res = await fetch('/api/activities');
        const list = await res.json();
        const badgeCount = document.getElementById('badgeActiveActivitiesCount');
        if (badgeCount) badgeCount.textContent = list ? list.length : 0;

        if (list && list.length > 0) {
            const fullRes = await fetch(`/api/activities/${list[0].id}`);
            const act = await fullRes.json();
            renderActivityDetails(act);
            renderStudentView(act);
        } else {
            renderEmptyState();
        }
    } catch (e) {
        console.warn("No se pudo cargar actividad inicial:", e);
    }
}

function renderEmptyState() {
    currentActivity = null;
    document.getElementById('lblActivityFormatBadge').textContent = "SIN ACTIVIDADES";
    document.getElementById('lblActivityToken').textContent = "TOKEN: ---";
    document.getElementById('lblActivityTitle').textContent = "Panel Docente Listo: Aún no has diseñado herramientas de evaluación";
    document.getElementById('lblActivityNarrative').textContent = "Configura el formato (Cuestionario, Simulación o Problema Situado), ingresa tu tema o programa y presiona 'Diseñar, Calibrar y Publicar Herramienta de Evaluación' para generar una evaluación única.";
    const shareInput = document.getElementById('shareableLinkInput');
    if (shareInput) shareInput.value = `${window.location.origin}/`;
    const moodleInput = document.getElementById('shareableMoodleLinkInput');
    if (moodleInput) moodleInput.value = `${window.location.origin}/estudiante.html`;

    const cohortBody = document.getElementById('cohortTrackingTableBody');
    if (cohortBody) {
        cohortBody.innerHTML = `<tr><td colspan="5" class="p-5 text-center text-slate-400 italic">No hay herramientas de evaluación activas.</td></tr>`;
    }

    const tbody = document.getElementById('rubricTableBody');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-400 text-xs italic">Crea una herramienta evaluativa para visualizar su matriz de rúbrica analítica MoodleTech.</td></tr>`;
    }

    document.getElementById('studentActivityTypeBadge').textContent = "SIN EVALUACIÓN ACTIVA";
    document.getElementById('studentBloomBadge').textContent = "Nivel Bloom 0";
    document.getElementById('studentActivityTitle').textContent = "Esperando Despacho Docente";
    document.getElementById('studentActivityNarrative').textContent = "El docente aún no ha publicado ninguna actividad evaluativa. Genera una desde la pestaña '1. Panel Docente' para habilitar la resolución del estudiante.";

    document.getElementById('simRendererView').classList.add('hidden');
    document.getElementById('quizRendererView').classList.add('hidden');
    document.getElementById('problemRendererView').classList.add('hidden');
    document.getElementById('evaluationResultBox').classList.add('hidden');

    document.getElementById('badgeScore').textContent = "- / 100";
    document.getElementById('badgeResponseTime').textContent = "0.0s";
}

async function handleCalibrateActivity() {
    if (!currentActivity) return;
    const out = document.getElementById('diagnosticOutputPanel');
    out.classList.remove('hidden');
    out.textContent = "Ejecutando calibración psicométrica y análisis Bloom...";
    try {
        const res = await fetch(`/api/activities/${currentActivity.id}/calibrate?teacher_id=docente_demo`, { method: 'POST' });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
    } catch (e) {
        out.textContent = "Error: " + e;
    }
}

async function handleDualAnalytics() {
    if (!currentActivity) return;
    const out = document.getElementById('diagnosticOutputPanel');
    out.classList.remove('hidden');
    out.textContent = "Sintetizando analítica dual de la cohorte...";
    try {
        const res = await fetch(`/api/activities/${currentActivity.id}/dual-analytics?teacher_id=docente_demo`);
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
    } catch (e) {
        out.textContent = "Error: " + e;
    }
}

async function handleSaveKeys() {
    const geminiKey = document.getElementById('vaultGeminiKey')?.value.trim();
    const groqKey = document.getElementById('vaultGroqKey')?.value.trim();

    if (!geminiKey && !groqKey) {
        alert("Por favor ingresa al menos una clave API (Google Gemini o Groq).");
        return;
    }

    try {
        const res = await fetch('/api/vault/keys', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                teacher_id: "docente_demo",
                gemini_key: geminiKey || null,
                groq_key: groqKey || null
            })
        });

        if (!res.ok) throw new Error("Error en la respuesta del servidor al guardar claves.");
        await res.json();

        const vg = document.getElementById('vaultGeminiKey'); if (vg) vg.value = '';
        const vgr = document.getElementById('vaultGroqKey'); if (vgr) vgr.value = '';

        alert("🔒 ¡Claves encriptadas y guardadas en la Bóveda Local con Fernet (AES-128)!\nEl motor de inferencia utilizará tus claves personales de forma segura.");
        await loadVaultStatus();
    } catch (e) {
        alert("Error al guardar claves: " + e.message);
    }
}

async function loadVaultStatus() {
    try {
        const res = await fetch('/api/vault/status?teacher_id=docente_demo');
        const data = await res.json();

        const hasGemini = Boolean(data.gemini_fingerprint);
        const hasGroq = Boolean(data.groq_fingerprint);
        const hasKeys = hasGemini || hasGroq;

        const info = document.getElementById('vaultStatusInfo');
        if (info) {
            if (hasKeys) {
                info.className = "p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs text-emerald-900 space-y-2";
                info.innerHTML = `
                    <div class="flex items-center space-x-2 font-bold text-emerald-800">
                        <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                        <span>Motor de IA Activo con Clave Personal (Claves API)</span>
                    </div>
                    <div class="space-y-1 font-mono text-[11px] text-emerald-700">
                        <div><b>Google Gemini:</b> ${data.gemini_fingerprint || 'No configurada'}</div>
                        <div><b>Groq Llama-3:</b> ${data.groq_fingerprint || 'No configurada'}</div>
                    </div>
                    <p class="text-[11px] text-emerald-800 mt-1 font-sans">
                        La extracción curricular profunda, detección de falacias y generación de escenarios contextualizados operan con inferencia semántica directa.
                    </p>
                `;
            } else {
                info.className = "p-4 rounded-xl border border-amber-200 bg-amber-50/70 text-xs text-amber-900 space-y-2";
                info.innerHTML = `
                    <div class="flex items-center space-x-2 font-bold text-amber-800">
                        <span class="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                        <span>Modo Local Heurístico Activo (Sin Clave IA)</span>
                    </div>
                    <p class="text-[11px] text-amber-700 font-sans">
                        El sistema opera utilizando el motor heurístico de cátedra y extracción por reglas locales. Para activar inferencia semántica con Google Gemini Flash (gratis), ingresa tu clave en el campo superior.
                    </p>
                `;
            }
        }
    } catch (e) {
        console.warn("No se pudo cargar el estado de la bóveda:", e);
    }
}

window.switchTab = function(tabName) {
    ['matrixTab', 'teacherTab', 'interdisciplinaryTab', 'heatmapTab', 'usersTab', 'studentTab', 'assistedTab', 'vaultTab', 'promptGovernanceTab'].forEach(t => {
        const el = document.getElementById(t);
        if (el) el.classList.add('hidden');
    });

    const active = document.getElementById(tabName);
    if (active) active.classList.remove('hidden');

    if (tabName === 'teacherTab') {
        if (!activeCareerSubjects || activeCareerSubjects.length === 0) {
            if (typeof window.loadActiveCareerSubjects === 'function') {
                window.loadActiveCareerSubjects();
            }
        }
    } else if (tabName === 'promptGovernanceTab') {
        if (typeof window.initPromptGovernanceView === 'function') {
            window.initPromptGovernanceView();
        }
    }

    const tabsMap = {
        matrixTab: 'btnTabStructureMatrix',
        teacherTab: 'btnTabTeacher',
        interdisciplinaryTab: 'btnTabInterdisciplinary',
        heatmapTab: 'btnTabAnalyticsHeatmap',
        usersTab: 'btnTabUsers',
        studentTab: 'btnTabStudent',
        assistedTab: 'btnTabAssisted',
        vaultTab: 'btnTabVault',
        promptGovernanceTab: 'btnTabPromptGovernance'
    };

    // Sidebar navigation tabs highlight (Opción 2: Barra Lateral Colapsable)
    const subdeckTabIds = ['btnTabStructureMatrix', 'btnTabTeacher', 'btnTabAnalyticsHeatmap', 'btnTabAssisted', 'btnTabUsers', 'btnTabPromptGovernance'];
    subdeckTabIds.forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            btn.className = 'nav-sidebar-tab flex items-center gap-2.5 px-3 py-2 rounded-xl text-left w-full transition text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer';
            const icon = btn.querySelector('.nav-tab-icon');
            if (icon) {
                const inactiveColor = id === 'btnTabPromptGovernance' ? 'text-amber-500' : 'text-slate-400';
                icon.setAttribute('class', `w-4 h-4 ${inactiveColor} nav-tab-icon shrink-0`);
            }
        }
    });

    const activeSubBtn = document.getElementById(tabsMap[tabName]);
    if (activeSubBtn && subdeckTabIds.includes(tabsMap[tabName])) {
        activeSubBtn.className = 'nav-sidebar-tab active flex items-center gap-2.5 px-3 py-2 rounded-xl text-left w-full transition text-xs font-bold text-white bg-[#0d5f4e] shadow-xs cursor-pointer';
        const icon = activeSubBtn.querySelector('.nav-tab-icon');
        if (icon) {
            icon.setAttribute('class', 'w-4 h-4 text-white nav-tab-icon shrink-0');
        }
    }

    // Actualizar título en el breadcrumb superior
    const tabTitlesMap = {
        matrixTab: 'Estructura Curricular',
        teacherTab: 'Laboratorio Curricular & Multicátedra',
        promptGovernanceTab: 'Políticas de IA & Gobernanza',
        assistedTab: 'Evaluación Asistida por IA',
        heatmapTab: 'Matriz de Competencias & Cohortes',
        usersTab: 'Usuarios & Roles',
        vaultTab: 'Bóveda de Claves API',
        studentTab: 'Vista de Estudiante'
    };
    const breadcrumbTitle = document.getElementById('headerCurrentTabTitle');
    if (breadcrumbTitle && tabTitlesMap[tabName]) {
        breadcrumbTitle.textContent = tabTitlesMap[tabName];
    }

    // Direct buttons
    const btnStudent = document.getElementById('btnTabStudent');
    if (btnStudent) {
        if (tabName === 'studentTab') {
            btnStudent.className = 'flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-blue-600 bg-blue-600 text-white transition shadow-sm';
        } else {
            btnStudent.className = 'flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 transition shadow-2xs';
        }
    }

    const btnVault = document.getElementById('btnTabVault');
    if (btnVault) {
        if (tabName === 'vaultTab') {
            btnVault.className = 'p-2 rounded-xl text-blue-600 bg-blue-100 font-bold border border-blue-300 shadow-xs transition flex items-center justify-center cursor-pointer';
        } else {
            btnVault.className = 'p-2 rounded-xl text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 shadow-2xs transition flex items-center justify-center cursor-pointer';
        }
    }

    // Sincronizar selector de Rol si se cambia de pestaña (p.ej. hacia o desde studentTab)
    const selProfile = document.getElementById('selImpersonateProfile');
    if (selProfile) {
        if (tabName === 'studentTab') {
            selProfile.value = 'role_student_view';
            const badge = document.getElementById('badgeActiveRoleScope');
            if (badge) {
                badge.classList.remove('hidden');
                badge.textContent = 'ESTUDIANTE';
            }
            if (typeof window.renderUserFlyout === 'function') {
                window.renderUserFlyout('role_student_view');
            }
        } else if (selProfile.value === 'role_student_view') {
            if (typeof v2Profiles !== 'undefined' && v2Profiles.length > 0) {
                selProfile.value = v2Profiles[0].profile_key;
                const badge = document.getElementById('badgeActiveRoleScope');
                if (badge) badge.textContent = v2Profiles[0].detail || v2Profiles[0].role.toUpperCase();
                if (typeof window.renderUserFlyout === 'function') {
                    window.renderUserFlyout(v2Profiles[0].profile_key);
                }
            }
        }
    }

    // Group buttons highlight
    ['btnGroupAcademica', 'btnGroupCurriculum', 'btnGroupEvaluacion'].forEach(id => {
        const gBtn = document.getElementById(id);
        if (gBtn) {
            gBtn.classList.remove('text-blue-700', 'bg-blue-50/80', 'font-bold');
            gBtn.classList.add('text-slate-600');
        }
    });

    if (tabName === 'matrixTab' || tabName === 'usersTab') {
        const g = document.getElementById('btnGroupAcademica');
        if (g) {
            g.classList.add('text-blue-700', 'bg-blue-50/80', 'font-bold');
            g.classList.remove('text-slate-600');
        }
    } else if (tabName === 'teacherTab' || tabName === 'interdisciplinaryTab') {
        const g = document.getElementById('btnGroupCurriculum');
        if (g) {
            g.classList.add('text-blue-700', 'bg-blue-50/80', 'font-bold');
            g.classList.remove('text-slate-600');
        }
    } else if (tabName === 'heatmapTab' || tabName === 'assistedTab') {
        const g = document.getElementById('btnGroupEvaluacion');
        if (g) {
            g.classList.add('text-blue-700', 'bg-blue-50/80', 'font-bold');
            g.classList.remove('text-slate-600');
        }
    }

    if (tabName === 'assistedTab') {
        loadAssistedSubmissions();
    } else if (tabName === 'matrixTab') {
        initStructureMatrixTab();
    } else if (tabName === 'interdisciplinaryTab') {
        initInterdisciplinaryTab();
    } else if (tabName === 'heatmapTab') {
        initHeatmapTab();
    } else if (tabName === 'usersTab') {
        initUsersTab();
    }
};

window.toggleSidebarCollapse = function() {
    const sb = document.getElementById('mainAppSidebar');
    if (!sb) return;
    const isCollapsed = sb.classList.toggle('is-collapsed');
    try {
        localStorage.setItem('unm_sidebar_collapsed', isCollapsed ? '1' : '0');
    } catch (e) {}
};

try {
    if (localStorage.getItem('unm_sidebar_collapsed') === '1') {
        const sb = document.getElementById('mainAppSidebar');
        if (sb) sb.classList.add('is-collapsed');
    }
} catch (e) {}

window.toggleDropdownMenu = function(menuId, event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const targetMenu = document.getElementById(menuId);
    if (!targetMenu) return;

    const isCurrentlyOpen = !targetMenu.classList.contains('hidden');
    window.closeAllDropdowns();

    if (!isCurrentlyOpen) {
        targetMenu.classList.remove('hidden');
        const trigger = targetMenu.previousElementSibling;
        const chevron = trigger ? trigger.querySelector('.dropdown-chevron') : null;
        if (chevron) chevron.classList.add('rotate-180');
    }
};

window.closeAllDropdowns = function() {
    document.querySelectorAll('.dropdown-panel').forEach(menu => {
        menu.classList.add('hidden');
    });
    document.querySelectorAll('.dropdown-chevron').forEach(chevron => {
        chevron.classList.remove('rotate-180');
    });
};

window.toggleMobileNavMenu = function() {
    const m = document.getElementById('mobileNavMenu');
    if (m) m.classList.toggle('hidden');
};

document.addEventListener('click', function(e) {
    if (!e.target.closest('.dropdown-group')) {
        window.closeAllDropdowns();
    }
});

// =========================================================================
// MÓDULO DE EVALUACIÓN ASISTIDA POR IA Y APROBACIÓN DOCENTE (PESTAÑA 3)
// =========================================================================

let activeWorkspaceAttemptId = null;

/**
 * Carga y renderiza la bandeja global de entregas con filtros de actividad, estado y búsqueda.
 */
async function loadAssistedSubmissions() {
    const tableBody = document.getElementById('assistedSubmissionsTableBody');
    if (!tableBody) return;

    const activityFilter = document.getElementById('selectFilterAssistedActivity')?.value || '';
    const statusFilter = document.getElementById('selectFilterAssistedStatus')?.value || 'all';
    const searchQuery = document.getElementById('inputSearchAssisted')?.value?.trim() || '';

    try {
        const params = new URLSearchParams();
        if (activityFilter) params.append('activity_id', activityFilter);
        if (statusFilter && statusFilter !== 'all') params.append('status', statusFilter);
        if (searchQuery) params.append('search', searchQuery);

        const res = await fetch(`/api/assisted-evaluation/submissions?${params.toString()}`);
        if (!res.ok) throw new Error("Error en servidor al consultar entregas");
        const data = await res.json();

        // 1. Actualizar métricas del resumen
        const lblCount = document.getElementById('lblAssistedCountSummary');
        const lblAvg = document.getElementById('lblAssistedAvgScore');
        if (lblCount) lblCount.textContent = `Mostrando ${data.total} ${data.total === 1 ? 'entrega' : 'entregas'}`;
        if (lblAvg) {
            lblAvg.textContent = `Promedio general: ${data.average_score !== null && data.average_score !== undefined ? data.average_score.toFixed(1) : '--'} / 100`;
        }

        // 2. Poblar opciones del filtro de actividades (preservando selección previa)
        const selectActivity = document.getElementById('selectFilterAssistedActivity');
        if (selectActivity && data.activities) {
            const currentSelected = selectActivity.value;
            const options = ['<option value="">📂 Todas las Actividades de Cátedra</option>'];
            data.activities.forEach(act => {
                const isSel = String(act.id) === String(currentSelected) ? 'selected' : '';
                options.push(`<option value="${act.id}" ${isSel}>${act.title}</option>`);
            });
            selectActivity.innerHTML = options.join('');
        }

        // 3. Renderizar filas de la tabla
        if (!data.submissions || data.submissions.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="p-8 text-center text-slate-400 italic">
                        No se encontraron entregas que coincidan con los filtros seleccionados.
                    </td>
                </tr>
            `;
            return;
        }

        tableBody.innerHTML = data.submissions.map(sub => {
            const dateStr = sub.submission_date ? new Date(sub.submission_date).toLocaleString('es-AR', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            }) : 'S/D';

            // Nota IA Badge
            let aiBadge = `<span class="text-slate-400 italic text-[11px]">Pendiente IA</span>`;
            if (sub.ai_score !== null && sub.ai_score !== undefined) {
                aiBadge = `
                    <div class="flex items-center space-x-1.5">
                        <span class="font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded text-xs">
                            ${sub.ai_score} / 100
                        </span>
                        <span class="text-[9px] bg-slate-100 text-slate-500 font-mono px-1 py-0.5 rounded uppercase" title="Motor utilizado">
                            ${sub.ai_provider_used || 'ai'}
                        </span>
                    </div>
                `;
            }

            // Nota Docente Badge
            let teacherBadge = `<span class="text-slate-400 italic text-[11px]">Sin calificar</span>`;
            if (sub.teacher_score !== null && sub.teacher_score !== undefined) {
                teacherBadge = `
                    <span class="font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded text-xs">
                        ${sub.teacher_score} / 100
                    </span>
                `;
            }

            // Estado Badge
            let statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">⏳ Recién Entregado</span>`;
            if (sub.evaluation_status === 'reviewed_teacher') {
                statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">✅ Aprobado Docente</span>`;
            } else if (sub.evaluation_status === 'evaluated_ai') {
                statusBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">🤖 Evaluado por IA</span>`;
            }

            return `
                <tr class="hover:bg-slate-50/80 transition">
                    <td class="p-3">
                        <div class="font-bold text-slate-900">${sub.student_name}</div>
                        <div class="text-[10px] text-slate-400 font-mono">Legajo: ${sub.student_id}</div>
                    </td>
                    <td class="p-3">
                        <div class="font-semibold text-slate-800 truncate max-w-xs" title="${sub.activity_title}">${sub.activity_title}</div>
                        <span class="text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono uppercase font-bold">
                            ${sub.activity_format}
                        </span>
                    </td>
                    <td class="p-3 text-slate-600 font-mono text-[11px]">
                        ${dateStr}
                    </td>
                    <td class="p-3">
                        ${aiBadge}
                    </td>
                    <td class="p-3">
                        ${teacherBadge}
                    </td>
                    <td class="p-3">
                        ${statusBadge}
                    </td>
                    <td class="p-3 text-right">
                        <button onclick="openAssistedEvaluationModal(${sub.attempt_id})" class="inline-flex items-center space-x-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs shadow-xs transition">
                            <span>🔍</span>
                            <span>Evaluar / Auditar</span>
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (e) {
        console.error("Error al cargar entregas asistidas:", e);
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="p-6 text-center text-rose-500 font-semibold">
                    Error al cargar las entregas: ${e.message}
                </td>
            </tr>
        `;
    }
}

/**
 * Abre el modal del expediente de entrega del alumno y puebla sus datos de evaluación.
 */
async function openAssistedEvaluationModal(attemptId) {
    activeWorkspaceAttemptId = attemptId;
    const modal = document.getElementById('modalAssistedWorkspace');
    if (!modal) return;

    try {
        const res = await fetch(`/api/assisted-evaluation/submission/${attemptId}`);
        if (!res.ok) throw new Error("No se pudo obtener el expediente de la entrega");
        const data = await res.json();

        const att = data.attempt;
        const act = data.activity;

        // 1. Encabezado del Alumno
        const lblName = document.getElementById('lblWorkspaceStudentName');
        const lblId = document.getElementById('lblWorkspaceStudentId');
        const lblAct = document.getElementById('lblWorkspaceActivityTitle');
        if (lblName) lblName.textContent = att.student_name || "Estudiante";
        if (lblId) lblId.textContent = `Legajo: ${att.student_id}`;
        if (lblAct) lblAct.textContent = `Actividad: ${act.title}`;

        // 2. Columna Izquierda: Producción del Alumno
        const lblFormat = document.getElementById('lblWorkspaceFormatBadge');
        const lblNarrative = document.getElementById('lblWorkspaceConsignaNarrative');
        const lblSubmission = document.getElementById('lblWorkspaceStudentSubmission');

        if (lblFormat) lblFormat.textContent = act.format || "EVALUACIÓN";
        if (lblNarrative) {
            lblNarrative.innerHTML = `<b>Consigna / Contexto de Cátedra:</b><br>${act.narrative || 'Sin consigna narrativa específica.'}`;
        }

        if (lblSubmission) {
            let fullText = att.submission_text || "El estudiante no adjuntó texto descriptivo.";
            if (att.meta_reflection) {
                fullText += `\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n🔍 METARREFLEXIÓN Y JUSTIFICACIÓN DEL ESTUDIANTE:\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n${att.meta_reflection}`;
            }
            lblSubmission.textContent = fullText;
        }

        // 3. Columna Derecha: Diagnóstico IA y Rúbrica Preservada
        renderWorkspaceAIDiagnosis(att);

        // 4. Formulario de Validación Docente Humana Oficial
        const inputTeacherScore = document.getElementById('inputWorkspaceTeacherScore');
        const txtTeacherFeedback = document.getElementById('txtWorkspaceTeacherFeedback');
        const selectPolicy = document.getElementById('selectWorkspaceVisibilityPolicy');

        if (inputTeacherScore) {
            if (att.teacher_score !== null && att.teacher_score !== undefined) {
                inputTeacherScore.value = att.teacher_score;
            } else if (att.ai_score !== null && att.ai_score !== undefined) {
                inputTeacherScore.value = att.ai_score; // Sugerencia inicial basada en IA
            } else {
                inputTeacherScore.value = "";
            }
        }

        if (txtTeacherFeedback) {
            txtTeacherFeedback.value = att.teacher_feedback || "";
        }

        if (selectPolicy) {
            selectPolicy.value = att.feedback_visibility_policy || "integral";
        }

        // Reset de campos de instrucción opcional
        const customInst = document.getElementById('txtAssistedAICustomInstructions');
        if (customInst) customInst.value = "";

        // Mostrar modal
        modal.classList.remove('hidden');

    } catch (e) {
        alert("Error al abrir expediente: " + e.message);
    }
}

/**
 * Renderiza la propuesta diagnóstica de la IA dentro del modal.
 */
function renderWorkspaceAIDiagnosis(att) {
    const lblProvider = document.getElementById('lblWorkspaceCurrentAIProvider');
    const lblAIScore = document.getElementById('lblWorkspaceAIScoreBadge');
    const lblAIFeedback = document.getElementById('lblWorkspaceAIFeedback');
    const criteriaList = document.getElementById('workspaceRubricCriteriaList');

    if (lblProvider) {
        lblProvider.textContent = `Motor: ${att.ai_provider_used ? att.ai_provider_used.toUpperCase() : 'PENDIENTE'}`;
    }

    if (lblAIScore) {
        lblAIScore.textContent = att.ai_score !== null && att.ai_score !== undefined
            ? `Nota IA: ${att.ai_score} / 100`
            : `Nota IA: -- / 100`;
    }

    const rubricEval = att.rubric_evaluation;
    if (lblAIFeedback) {
        if (rubricEval && rubricEval.overall_feedback) {
            lblAIFeedback.textContent = rubricEval.overall_feedback;
        } else if (att.ai_score !== null) {
            lblAIFeedback.textContent = "Evaluación generada con rúbrica analítica.";
        } else {
            lblAIFeedback.textContent = "Aún no se ha ejecutado el copiloto de IA para esta entrega. Haz clic en 'Generar / Recalcular Diagnóstico con IA' para emitir la propuesta asistida.";
        }
    }

    if (criteriaList) {
        const criteria = rubricEval?.criteria_results || [];
        if (criteria.length === 0) {
            criteriaList.innerHTML = `<p class="text-[11px] text-slate-400 italic">Desglose de criterios analíticos no disponible aún.</p>`;
        } else {
            criteriaList.innerHTML = criteria.map(c => `
                <div class="p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                    <div class="flex items-center justify-between">
                        <span class="font-bold text-slate-800">${c.criterion_name || 'Criterio'}</span>
                        <span class="font-mono font-bold ${c.points_awarded >= (c.max_points * 0.7) ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'} border px-1.5 py-0.5 rounded text-[11px]">
                            ${c.points_awarded} / ${c.max_points} pts
                        </span>
                    </div>
                    <p class="text-slate-600 italic text-[11px] leading-tight">${c.qualitative_feedback || ''}</p>
                </div>
            `).join('');
        }
    }
}

/**
 * Dispara la evaluación asistida por IA (Gemini, Groq o Heurístico Local) sobre el intento activo.
 */
async function handleTriggerWorkspaceAIEval() {
    if (!activeWorkspaceAttemptId) return;

    const spinner = document.getElementById('spinnerWorkspaceAI');
    const btn = document.getElementById('btnTriggerWorkspaceAIEval');
    const provider = document.getElementById('selectAssistedAIProvider')?.value || 'heuristic';
    const customInstructions = document.getElementById('txtAssistedAICustomInstructions')?.value || '';

    try {
        if (spinner) spinner.classList.remove('hidden');
        if (btn) btn.disabled = true;

        const res = await fetch(`/api/assisted-evaluation/generate-ai/${activeWorkspaceAttemptId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                provider: provider,
                custom_instructions: customInstructions
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Error al invocar copiloto de IA");
        }

        const data = await res.json();

        // Actualizar diagnóstico en la interfaz del modal
        renderWorkspaceAIDiagnosis({
            ai_score: data.ai_score,
            ai_provider_used: data.ai_provider_used,
            rubric_evaluation: data.rubric_evaluation
        });

        // Pre-cargar la nota de la IA en la casilla de nota docente si estaba vacía
        const inputTeacherScore = document.getElementById('inputWorkspaceTeacherScore');
        if (inputTeacherScore && (!inputTeacherScore.value || inputTeacherScore.value === "")) {
            inputTeacherScore.value = data.ai_score;
        }

        // Refrescar tabla en segundo plano
        loadAssistedSubmissions();

    } catch (e) {
        alert("Aviso de Evaluación Asistida: " + e.message);
    } finally {
        if (spinner) spinner.classList.add('hidden');
        if (btn) btn.disabled = false;
    }
}

/**
 * Guarda la aprobación y calificación oficial del profesor humano (Doble Registro).
 */
async function handleSaveWorkspaceTeacherApproval() {
    if (!activeWorkspaceAttemptId) return;

    const inputScore = document.getElementById('inputWorkspaceTeacherScore');
    const txtFeedback = document.getElementById('txtWorkspaceTeacherFeedback');
    const selectPolicy = document.getElementById('selectWorkspaceVisibilityPolicy');

    const scoreVal = parseFloat(inputScore?.value);
    if (isNaN(scoreVal) || scoreVal < 0 || scoreVal > 100) {
        alert("Por favor ingrese una calificación oficial válida entre 0 y 100 puntos.");
        inputScore?.focus();
        return;
    }

    const teacherFeedback = txtFeedback?.value?.trim() || "";
    const visibilityPolicy = selectPolicy?.value || "integral";

    try {
        const res = await fetch(`/api/assisted-evaluation/approve-teacher/${activeWorkspaceAttemptId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                teacher_score: scoreVal,
                teacher_feedback: teacherFeedback,
                feedback_visibility_policy: visibilityPolicy
            })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || "Error al guardar calificación docente");
        }

        const data = await res.json();

        // Cerrar modal
        document.getElementById('modalAssistedWorkspace')?.classList.add('hidden');

        // Refrescar la bandeja de entregas
        await loadAssistedSubmissions();

        alert(`✅ Calificación oficial aprobada y guardada con éxito (${data.teacher_score} / 100 pts).`);

    } catch (e) {
        alert("Error al aprobar calificación: " + e.message);
    }
}

/**
 * Exporta las calificaciones de la cátedra a una planilla CSV compatible con el libro de calificaciones de Moodle.
 */
function handleExportAssistedCsv() {
    const actFilter = document.getElementById('selectFilterAssistedActivity')?.value || '';
    const params = new URLSearchParams();
    if (actFilter) params.append('activity_id', actFilter);

    const exportUrl = `/api/assisted-evaluation/export-csv?${params.toString()}`;
    window.open(exportUrl, '_blank');
}

// ==============================================================================
// ASISTENTE CONVERSACIONAL DE CÁTEDRA (MODO ENTREVISTA GUIADA)
// ==============================================================================

window.wizardState = {
    step: 1,
    material_id: null,
    subject: '',
    unit: '1',
    topic_title: '',
    thematic_content: '',
    bibliography: '',
    format_type: 'simulacion',
    scenario_perspective: 'rol_primera_persona',
    difficulty_level: 'intermedio',
    biblio_style: 'conceptual',
    question_count: 5,
    generatedActivity: null
};
let wizardState = window.wizardState;

window.openConversationalWizard = function() {
    const modal = document.getElementById('modalConversationalWizard');
    if (!modal) return;
    modal.classList.remove('hidden');

    window.wizardState = wizardState = {
        step: 1,
        material_id: null,
        subject: '',
        unit: '1',
        topic_title: '',
        thematic_content: '',
        bibliography: '',
        format_type: 'simulacion',
        scenario_perspective: 'rol_primera_persona',
        difficulty_level: 'intermedio',
        biblio_style: 'conceptual',
        question_count: 5,
        generatedActivity: null
    };

    const chatStream = document.getElementById('wizardChatStream');
    if (chatStream) chatStream.innerHTML = '';
    const quickActions = document.getElementById('wizardQuickActionsContainer');
    if (quickActions) quickActions.innerHTML = '';
    const input = document.getElementById('inputWizardUserText');
    if (input) input.value = '';

    setWizardStepIndicator(1);

    // Saludo inicial de Montessori
    appendWizardMessage('assistant', `
        Soy <b>Montessori</b>, tu Asistente Pedagógico de Cátedra. Vamos a estructurar juntos una experiencia de evaluación para tus estudiantes.<br><br>
        Para comenzar: <b>¿sobre qué asignatura o temática trabajaremos hoy?</b>
    `);

    // Ofrecer materias existentes si las hay, o importar
    renderWizardStep1Options();
};

window.closeConversationalWizard = function() {
    const modal = document.getElementById('modalConversationalWizard');
    if (modal) modal.classList.add('hidden');
};

function setWizardStepIndicator(stepNum) {
    wizardState.step = stepNum;
    for (let i = 1; i <= 4; i++) {
        const ind = document.getElementById(`wizardStepIndicator${i}`);
        if (!ind) continue;
        if (i === stepNum) {
            ind.className = "px-2.5 py-1 rounded-lg bg-indigo-500 text-white font-bold shadow-xs";
        } else if (i < stepNum) {
            ind.className = "px-2.5 py-1 rounded-lg bg-emerald-600/30 text-emerald-300 font-semibold";
        } else {
            ind.className = "px-2.5 py-1 rounded-lg bg-slate-800 text-slate-400";
        }
    }
}

function appendWizardMessage(role, htmlContent) {
    const chatStream = document.getElementById('wizardChatStream');
    if (!chatStream) return;

    const row = document.createElement('div');
    row.className = `flex items-start space-x-2.5 ${role === 'user' ? 'justify-end' : 'justify-start'}`;

    if (role === 'assistant') {
        row.innerHTML = `
            <div class="w-8 h-8 rounded-xl bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center text-sm shadow-xs shrink-0 mt-0.5">
                🎓
            </div>
            <div class="max-w-[85%] sm:max-w-[75%] bg-white border border-slate-200 rounded-2xl rounded-tl-sm p-4 shadow-sm text-xs text-slate-800 leading-relaxed">
                ${htmlContent}
            </div>
        `;
    } else {
        row.innerHTML = `
            <div class="max-w-[85%] sm:max-w-[75%] bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-2xl rounded-tr-sm p-3.5 shadow-md text-xs leading-relaxed">
                ${htmlContent}
            </div>
            <div class="w-8 h-8 rounded-xl bg-indigo-100 border border-indigo-200 flex items-center justify-center text-xs font-bold text-indigo-700 shrink-0 mt-0.5">
                Doc
            </div>
        `;
    }

    chatStream.appendChild(row);
    chatStream.scrollTop = chatStream.scrollHeight;
}

function setWizardQuickActions(buttons) {
    const container = document.getElementById('wizardQuickActionsContainer');
    if (!container) return;
    container.innerHTML = '';

    buttons.forEach(btn => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = btn.primary
            ? "px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center space-x-1.5 cursor-pointer"
            : "px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition flex items-center space-x-1.5 cursor-pointer";
        b.innerHTML = `${btn.icon ? `<span>${btn.icon}</span>` : ''}<span>${btn.label}</span>`;
        b.onclick = btn.onClick;
        container.appendChild(b);
    });
}

// ------------------------------------------------------------------------------
// PASO 1: MATERIA Y TEMARIO / BIBLIOGRAFÍA
// ------------------------------------------------------------------------------
function renderWizardStep1Options() {
    const actions = [];

    if (Array.isArray(allCurriculumMaterials) && allCurriculumMaterials.length > 0) {
        allCurriculumMaterials.forEach(m => {
            actions.push({
                label: `${m.subject}: ${m.topic_title}`,
                icon: '📚',
                onClick: () => selectWizardMaterial(m)
            });
        });
    }

    actions.push({
        label: 'Pegar Programa / Syllabus Completo',
        icon: '📋',
        onClick: () => promptImportSyllabusInWizard()
    });

    actions.push({
        label: 'Ingresar Materia y Temas Manualmente',
        icon: '✍️',
        onClick: () => {
            const input = document.getElementById('inputWizardUserText');
            if (input) {
                input.placeholder = "Ej: Comunicación Social - Verificación Periodística y Noticias Apócrifas...";
                input.focus();
            }
        }
    });

    setWizardQuickActions(actions);
}

function cleanShortTitle(str) {
    if (!str) return "Contenidos de Cátedra";
    let firstLine = str.split(/[\n\r]|🎯|📑|📖|Bibliografía|Objetivos|Temario|Contenidos/i)[0].trim();
    firstLine = firstLine.replace(/^[0-9\.\-\s\(\)]+/, '').trim();
    firstLine = firstLine.replace(/^(?:Unidad|Módulo)\s*\d+\s*[\-–—\.]*\s*/i, '').trim();
    if (firstLine.length > 55) {
        firstLine = firstLine.substring(0, 55).trim();
    }
    return firstLine || "Contenidos de Cátedra";
}

function selectWizardMaterial(mat) {
    wizardState.material_id = mat.id;
    wizardState.subject = mat.subject;
    wizardState.unit = mat.unit || '1';
    wizardState.topic_title = cleanShortTitle(mat.topic_title);
    wizardState.thematic_content = mat.thematic_content || mat.content || '';
    wizardState.bibliography = mat.bibliography || '';

    appendWizardMessage('user', `Trabajaremos con: <b>${mat.subject}</b> - ${wizardState.topic_title}`);
    advanceToStep2();
}

function promptImportSyllabusInWizard() {
    const syllabusText = prompt("Pega aquí el programa analítico o temario con bibliografía:");
    if (!syllabusText || !syllabusText.trim()) return;

    appendWizardMessage('user', `Pegué un programa analítico de ${syllabusText.length} caracteres para procesar con IA.`);
    appendWizardMessage('assistant', `⏳ Procesando y extrayendo unidades temáticas y bibliografía...`);

    fetch('/api/curriculum/import-syllabus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ syllabus_text: syllabusText, teacher_id: "docente_demo" })
    })
    .then(r => r.json())
    .then(data => {
        loadCurriculumMaterials(); // Recargar en background
        const items = data.created_materials || [];
        if (items.length > 0) {
            const first = items[0];
            wizardState.material_id = first.id;
            wizardState.subject = first.subject;
            wizardState.topic_title = cleanShortTitle(first.topic_title);
            wizardState.thematic_content = first.thematic_content;
            wizardState.bibliography = first.bibliography;
            appendWizardMessage('assistant', `✅ Se importó con éxito: <b>${first.subject}</b> (${items.length} unidad/es analizadas).`);
            advanceToStep2();
        } else {
            advanceToStep2();
        }
    })
    .catch(e => {
        appendWizardMessage('assistant', `Error al importar: ${e.message}. Continuemos con el tema actual.`);
        advanceToStep2();
    });
}

// ------------------------------------------------------------------------------
// PASO 2: SELECCIÓN DE INSTRUMENTO EVALUATIVO
// ------------------------------------------------------------------------------
function advanceToStep2() {
    setWizardStepIndicator(2);

    appendWizardMessage('assistant', `
        Excelente. Para los contenidos de <b>${wizardState.subject} - ${wizardState.topic_title}</b>, disponemos de tres modalidades de evaluación auténtica estandarizadas en la UNM.<br><br>
        ¿Qué tipo de instrumento deseas diseñar hoy?
    `);

    setWizardQuickActions([
        {
            label: 'Simulación Interactiva ("What If")',
            icon: '⚡',
            primary: true,
            onClick: () => selectWizardFormat('simulacion', 'Simulación Interactiva ("What If")')
        },
        {
            label: 'Problema Situado Auténtico',
            icon: '⚖️',
            primary: true,
            onClick: () => selectWizardFormat('problema', 'Problema Situado Auténtico')
        },
        {
            label: 'Cuestionario Formativo',
            icon: '📝',
            primary: true,
            onClick: () => selectWizardFormat('cuestionario', 'Cuestionario Formativo')
        }
    ]);
}

function selectWizardFormat(formatVal, formatLabel) {
    wizardState.format_type = formatVal;
    appendWizardMessage('user', `Deseo implementar: <b>${formatLabel}</b>`);
    advanceToStep3();
}

// ------------------------------------------------------------------------------
// PASO 3: CALIBRACIÓN PEDAGÓGICA Y ENFOQUE
// ------------------------------------------------------------------------------
function advanceToStep3() {
    setWizardStepIndicator(3);

    if (wizardState.format_type === 'cuestionario') {
        promptQuizStep3_1_QuestionType();
    } else {
        promptScenarioStep3_Perspective();
    }
}

// SUB-PASOS PARA CUESTIONARIOS
function promptQuizStep3_1_QuestionType() {
    wizardState.substep = 'quiz_type';
    appendWizardMessage('assistant', `
        Para el <b>Cuestionario</b> en <b>${wizardState.subject}</b>, ¿qué formato o tipo de preguntas deseas implementar?
    `);

    setWizardQuickActions([
        {
            label: 'Opción Múltiple (4 alternativas con fundamentación)',
            icon: '🔘',
            primary: true,
            onClick: () => {
                wizardState.question_type = 'opcion_multiple';
                appendWizardMessage('user', 'Formato: Opción Múltiple (4 alternativas con fundamentación).');
                promptQuizStep3_2_QuestionCount();
            }
        },
        {
            label: 'Preguntas de Desarrollo / Justificación Conceptual',
            icon: '✍️',
            primary: true,
            onClick: () => {
                wizardState.question_type = 'desarrollo';
                appendWizardMessage('user', 'Formato: Preguntas de Desarrollo y Justificación Conceptual.');
                promptQuizStep3_2_QuestionCount();
            }
        },
        {
            label: 'Verdadero / Falso con Justificación',
            icon: '⚖️',
            primary: true,
            onClick: () => {
                wizardState.question_type = 'verdadero_falso';
                appendWizardMessage('user', 'Formato: Verdadero / Falso con Justificación.');
                promptQuizStep3_2_QuestionCount();
            }
        },
        {
            label: 'Formato Mixto (Conceptuales y Aplicadas)',
            icon: '🔀',
            onClick: () => {
                wizardState.question_type = 'mixto';
                appendWizardMessage('user', 'Formato: Mixto (Conceptuales y Aplicadas).');
                promptQuizStep3_2_QuestionCount();
            }
        }
    ]);
}

function promptQuizStep3_2_QuestionCount() {
    wizardState.substep = 'quiz_count';
    const typeNames = {
        opcion_multiple: 'Opción Múltiple',
        desarrollo: 'Desarrollo',
        verdadero_falso: 'Verdadero / Falso',
        mixto: 'Mixto'
    };
    const tLabel = typeNames[wizardState.question_type] || 'Preguntas';

    appendWizardMessage('assistant', `
        Has seleccionado formato <b>${tLabel}</b>.<br><br>
        ¿Cuántas preguntas deseas incluir? Puedes pulsar una opción o <b>escribir cualquier número (ej. 4, 6, 7) en el chat</b>:
    `);

    setWizardQuickActions([
        {
            label: '3 preguntas (Evaluación Rápida)',
            icon: '⚡',
            primary: true,
            onClick: () => selectQuizCount(3)
        },
        {
            label: '5 preguntas (Evaluación Estándar)',
            icon: '📋',
            primary: true,
            onClick: () => selectQuizCount(5)
        },
        {
            label: '8 preguntas (Evaluación Completa)',
            icon: '📚',
            onClick: () => selectQuizCount(8)
        },
        {
            label: '10 preguntas (Diagnóstico Exhaustivo)',
            icon: '🎯',
            onClick: () => selectQuizCount(10)
        }
    ]);
}

function selectQuizCount(count) {
    wizardState.question_count = count;
    appendWizardMessage('user', `Cantidad elegida: ${count} preguntas.`);
    promptQuizStep3_3_BiblioStyle();
}

function promptQuizStep3_3_BiblioStyle() {
    wizardState.substep = 'quiz_biblio';
    appendWizardMessage('assistant', `
        Por último: ¿cómo deseas articular la bibliografía de cátedra en las preguntas?
    `);

    setWizardQuickActions([
        {
            label: 'Enfoque Conceptual Puro (Sustento en fundamentación / rationale)',
            icon: '🎯',
            primary: true,
            onClick: () => {
                wizardState.biblio_style = 'conceptual';
                appendWizardMessage('user', 'Enfoque Conceptual Puro (preguntas conceptuales neutrales).');
                wizardStep4_Synthesize();
            }
        },
        {
            label: 'Enfoque Autoral / Doctrinal (Mencionar autores y textos en los enunciados)',
            icon: '📖',
            onClick: () => {
                wizardState.biblio_style = 'autoral';
                appendWizardMessage('user', 'Enfoque Autoral / Doctrinal (mencionar expresamente autores).');
                wizardStep4_Synthesize();
            }
        }
    ]);
}

// SUB-PASOS PARA SIMULACIÓN Y PROBLEMA SITUADO
function promptScenarioStep3_Perspective() {
    wizardState.substep = 'scenario_perspective';
    appendWizardMessage('assistant', `
        Para este escenario en <b>${wizardState.subject}</b>, ¿desde qué perspectiva prefieres que intervenga el estudiante?
    `);

    setWizardQuickActions([
        {
            label: 'Rol en Primera Persona (Protagonista ante una encrucijada)',
            icon: '🧑‍💼',
            primary: true,
            onClick: () => {
                wizardState.scenario_perspective = 'rol_primera_persona';
                appendWizardMessage('user', 'Perspectiva: Rol en primera persona.');
                promptSubCalibration();
            }
        },
        {
            label: 'Auditoría / Peritaje Externo (Análisis crítico de un caso documentado)',
            icon: '🔍',
            primary: true,
            onClick: () => {
                wizardState.scenario_perspective = 'auditoria_caso';
                appendWizardMessage('user', 'Perspectiva: Auditoría externa de caso documentado.');
                promptSubCalibration();
            }
        }
    ]);
}

function promptSubCalibration() {
    wizardState.substep = 'scenario_level';
    appendWizardMessage('assistant', `
        ¿Qué nivel de exigencia y enfoque bibliográfico deseas aplicar a la resolución?
    `);

    setWizardQuickActions([
        {
            label: 'Nivel Intermedio · Sustento Conceptual Puro (Sustento Rationale)',
            icon: '🎯',
            primary: true,
            onClick: () => {
                wizardState.difficulty_level = 'intermedio';
                wizardState.biblio_style = 'conceptual';
                appendWizardMessage('user', 'Nivel Intermedio · Sustento conceptual.');
                wizardStep4_Synthesize();
            }
        },
        {
            label: 'Nivel Avanzado · Exigencia de Cita Autoral (Doctrina de cátedra)',
            icon: '📖',
            onClick: () => {
                wizardState.difficulty_level = 'avanzado';
                wizardState.biblio_style = 'autoral';
                appendWizardMessage('user', 'Nivel Avanzado · Exigencia de cita autoral.');
                wizardStep4_Synthesize();
            }
        }
    ]);
}

// ------------------------------------------------------------------------------
// PASO 4: SÍNTESIS Y GENERACIÓN ASISTIDA
// ------------------------------------------------------------------------------
async function wizardStep4_Synthesize() {
    setWizardStepIndicator(4);

    appendWizardMessage('assistant', `
        ¡Excelente! Tengo todos los parámetros pedagógicos y el contexto curricular.<br><br>
        Estoy sintetizando tu instrumento de evaluación (<b>${wizardState.format_type.toUpperCase()}</b>) con el motor de cátedra...
        <div id="wizardGeneratingSpinner" class="mt-3 p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center space-x-3 text-indigo-900 text-xs font-semibold">
            <span class="animate-spin text-base">⚙️</span>
            <span>Generando narrativa contextualizada, indicadores dinámicos y rúbrica analítica Moodle...</span>
        </div>
    `);

    setWizardQuickActions([]);

    try {
        const topicPrompt = `[${wizardState.subject || 'Cátedra'} - ${wizardState.unit || '1'}] ${wizardState.topic_title}\n${wizardState.thematic_content || ''}`.trim();

        const res = await fetch('/api/activities/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                format_type: wizardState.format_type,
                topic_prompt: topicPrompt,
                course_id: 1,
                with_rubric: true,
                question_count: wizardState.question_count || 5,
                question_type: wizardState.question_type || "opcion_multiple",
                search_web: false,
                simulation_focus: "auto",
                scenario_depth: wizardState.difficulty_level || "intermedio",
                problem_dynamic: "dos_tiempos",
                evidence_type: "auto",
                case_nature: wizardState.scenario_perspective || "rol_primera_persona",
                moment2_closure: "ai_contrast",
                allow_reattempts: true,
                biblio_style: wizardState.biblio_style || "conceptual",
                teacher_id: "docente_demo",
                material_id: wizardState.material_id || null
            })
        });

        if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.detail || "Fallo en la llamada al generador");
        }

        const newActivity = await res.json();
        wizardState.generatedActivity = newActivity;

        // Ocultar spinner
        const sp = document.getElementById('wizardGeneratingSpinner');
        if (sp) sp.remove();

        const narrativeSnippet = (newActivity.prompt_spec && newActivity.prompt_spec.narrative)
            ? (newActivity.prompt_spec.narrative.substring(0, 180) + '...')
            : 'Instrumento generado exitosamente.';

        appendWizardMessage('assistant', `
            🎉 <b>¡Instrumento Diseñado y Guardado con Éxito!</b><br><br>
            <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 mt-2">
                <div class="flex items-center justify-between">
                    <span class="font-bold text-slate-900">${newActivity.title}</span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-100 text-indigo-700 uppercase">${newActivity.evaluation_format}</span>
                </div>
                <p class="text-[11px] text-slate-600 italic">"${narrativeSnippet}"</p>
                <div class="text-[11px] text-emerald-700 font-semibold flex items-center space-x-1.5">
                    <span>✓ Rúbrica oficial de cátedra incluida</span>
                    <span>•</span>
                    <span>Token: <span class="font-mono">${newActivity.shareable_token}</span></span>
                </div>
            </div>
            <br>
            La actividad ya está guardada en tu base de datos. Haz clic abajo para <b>pasar a tu Panel Docente</b>, donde podrás verla en detalle, realizar cualquier ajuste fino o compartir el enlace de Moodle con tus estudiantes.
        `);

        setWizardQuickActions([
            {
                label: '🚀 Abrir en mi Panel Docente y Ajustar',
                icon: '👉',
                primary: true,
                onClick: () => handleWizardFinishAndTransition()
            },
            {
                label: '🎯 Probar Directamente como Estudiante',
                icon: '👁️',
                onClick: () => {
                    handleWizardFinishAndTransition();
                    switchTab('studentTab');
                }
            }
        ]);

    } catch (e) {
        const sp = document.getElementById('wizardGeneratingSpinner');
        if (sp) sp.remove();

        appendWizardMessage('assistant', `
            ⚠️ Ocurrió un error al generar la herramienta: ${e.message}<br>
            Puedes intentar nuevamente o pasar directamente al Panel Docente para generarla desde el formulario.
        `);

        setWizardQuickActions([
            {
                label: '🔄 Reintentar Generación',
                icon: '🔄',
                primary: true,
                onClick: () => wizardStep4_Synthesize()
            },
            {
                label: 'Ir al Panel Docente',
                icon: '⚙️',
                onClick: () => {
                    closeConversationalWizard();
                    switchTab('teacherTab');
                }
            }
        ]);
    }
}

// ------------------------------------------------------------------------------
// PASO 5: TRANSICIÓN Y DERIVACIÓN AL DASHBOARD
// ------------------------------------------------------------------------------
function handleWizardFinishAndTransition() {
    closeConversationalWizard();
    switchTab('teacherTab');

    if (wizardState.generatedActivity) {
        renderActivityDetails(wizardState.generatedActivity);
        renderStudentView(wizardState.generatedActivity);

        // Preseleccionar en el formulario docente
        if (wizardState.material_id) {
            const selectMat = document.getElementById('selectCurriculumMaterial');
            if (selectMat) selectMat.value = wizardState.material_id;
        }

        // Seleccionar radio de formato
        const r = document.querySelector(`input[name="evalFormat"][value="${wizardState.format_type}"]`);
        if (r) {
            r.checked = true;
            handleFormatChange();
        }

        // Sincronizar selectores avanzados si fue Cuestionario
        if (wizardState.format_type === 'cuestionario') {
            const selCount = document.getElementById('selectNumQuestions');
            if (selCount) {
                const countVal = String(wizardState.question_count || 5);
                let opt = selCount.querySelector(`option[value="${countVal}"]`);
                if (!opt) {
                    opt = document.createElement('option');
                    opt.value = countVal;
                    opt.textContent = `${countVal} preguntas (Personalizado por Asistente)`;
                    selCount.appendChild(opt);
                }
                selCount.value = countVal;
            }
            const selType = document.getElementById('selectQuestionType');
            if (selType) selType.value = wizardState.question_type || 'opcion_multiple';
            const selBib = document.getElementById('selectBiblioStyle');
            if (selBib) selBib.value = wizardState.biblio_style || 'conceptual';
        }

        // Rellenar prompt de tema
        const tIn = document.getElementById('inputEvalTopic');
        if (tIn) tIn.value = `[${wizardState.subject}] ${wizardState.topic_title}`;

        // Scroll suave a la tarjeta de la actividad generada
        setTimeout(() => {
            document.getElementById('lblActivityTitle')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 150);
    }
}

// ------------------------------------------------------------------------------
// ENTRADA LIBRE DE TEXTO EN EL CHAT
// ------------------------------------------------------------------------------
window.handleSendWizardMessage = function() {
    const input = document.getElementById('inputWizardUserText');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    appendWizardMessage('user', text);

    if (wizardState.step === 1) {
        // Docente escribió un tema o materia libremente
        wizardState.subject = "Asignatura de Cátedra";
        wizardState.topic_title = cleanShortTitle(text);
        wizardState.thematic_content = text;
        advanceToStep2();
    } else if (wizardState.step === 2) {
        const lower = text.toLowerCase();
        if (lower.includes('simul')) {
            selectWizardFormat('simulacion', 'Simulación Interactiva');
        } else if (lower.includes('prob') || lower.includes('caso')) {
            selectWizardFormat('problema', 'Problema Situado Auténtico');
        } else if (lower.includes('cuest') || lower.includes('test') || lower.includes('preg')) {
            selectWizardFormat('cuestionario', 'Cuestionario Formativo');
        } else {
            appendWizardMessage('assistant', `Entendido: "${text}". Por favor selecciona una de las 3 modalidades oficiales:`);
            advanceToStep2();
        }
    } else if (wizardState.step === 3) {
        if (wizardState.format_type === 'cuestionario') {
            if (wizardState.substep === 'quiz_type') {
                const lower = text.toLowerCase();
                if (lower.includes('desarr') || lower.includes('justif')) {
                    wizardState.question_type = 'desarrollo';
                } else if (lower.includes('verd') || lower.includes('fals')) {
                    wizardState.question_type = 'verdadero_falso';
                } else if (lower.includes('mixt')) {
                    wizardState.question_type = 'mixto';
                } else {
                    wizardState.question_type = 'opcion_multiple';
                }
                appendWizardMessage('assistant', `Configurado formato: <b>${wizardState.question_type}</b>.`);
                promptQuizStep3_2_QuestionCount();
            } else if (wizardState.substep === 'quiz_count') {
                const matchNum = text.match(/\d+/);
                if (matchNum) {
                    const parsedNum = parseInt(matchNum[0]);
                    if (parsedNum > 0 && parsedNum <= 50) {
                        selectQuizCount(parsedNum);
                        return;
                    }
                }
                appendWizardMessage('assistant', `Por favor indica un número de preguntas válido o selecciona una de las opciones:`);
                promptQuizStep3_2_QuestionCount();
            } else if (wizardState.substep === 'quiz_biblio') {
                const lower = text.toLowerCase();
                if (lower.includes('autor') || lower.includes('doctrin')) {
                    wizardState.biblio_style = 'autoral';
                } else {
                    wizardState.biblio_style = 'conceptual';
                }
                wizardStep4_Synthesize();
            } else {
                wizardStep4_Synthesize();
            }
        } else {
            wizardStep4_Synthesize();
        }
    }
};

// =========================================================================
// MÓDULO TUTOR V2: ROLES JERÁRQUICOS, INTERDISCIPLINAR Y MATRIZ DE CALOR
// =========================================================================

let v2Profiles = [];
let v2CurrentProfile = null;
let v2Careers = [];
let v2EpistemicAreas = [];

/**
 * Mapea un perfil institucional a una de las etiquetas concisas en orden jerárquico:
 * Académica, Decano, Coord. Epistémico, Coordinador, Docente.
 */
window.getSimplifiedRole = function(p) {
    if (!p) return { label: 'Docente', icon: '👨‍🏫', detail: 'Laboratorio Curricular' };
    const scope = (p.scope_role || '').toLowerCase();
    const rawRole = (p.role || '').toLowerCase();
    const label = (p.role_label || '').toLowerCase();
    const title = (p.custom_title || '').toLowerCase();

    // 1. Decano / Director de Departamento (revisar ANTES de rector para evitar colisión de 'director' con 'rector')
    if (scope === 'dean' || rawRole === 'department' || rawRole === 'departamento' || rawRole === 'faculty' || title.includes('director') || title.includes('decano')) {
        let cleanDetail = p.detail ? p.detail.replace(/^departamento:\s*/i, '').trim() : '';
        if (!cleanDetail || cleanDetail.length > 30) cleanDetail = 'Dirección Departamental';
        return { label: 'Decano', icon: '🏢', detail: cleanDetail };
    }

    // 2. Coordinador Epistémico (Transversal sobre su Área Epistémica — revisar ANTES de Coordinador de Carrera)
    if (scope === 'epistemic_coordinator' || rawRole === 'epistemic_coordinator' || rawRole === 'coordinador_epistemico' || title.includes('epistémic') || title.includes('epistemic')) {
        let cleanDetail = p.epistemic_area_name || (p.detail ? p.detail.replace(/^área epistémica:\s*/i, '').trim() : '');
        if (!cleanDetail) cleanDetail = 'Área Epistémica';
        if (cleanDetail.length > 28) cleanDetail = cleanDetail.slice(0, 26) + '…';
        return { label: 'Coord. Epistémico', icon: '🧭', detail: cleanDetail };
    }

    // 3. Coordinador de Carrera
    if (scope === 'coordinator' || rawRole === 'career' || rawRole === 'carrera' || title.includes('coordinador')) {
        let cleanDetail = p.detail ? p.detail.replace(/^carrera:\s*/i, '').trim() : '';
        if (!cleanDetail || cleanDetail.length > 28) cleanDetail = 'Coordinación de Carrera';
        return { label: 'Coordinador', icon: '🎓', detail: cleanDetail };
    }

    // 4. Docente de Cátedra / Laboratorio Curricular
    if (scope === 'teacher' || rawRole === 'teacher' || rawRole === 'docente' || rawRole === 'profesor_titular' || title.includes('docente') || title.includes('profesor')) {
        return { label: 'Docente', icon: '👨‍🏫', detail: 'Laboratorio Curricular' };
    }

    // 5. Académica / Rectorado
    if (scope === 'admin' || rawRole === 'rectorate' || rawRole === 'rectorado' || /\brector\b/i.test(title) || /\brector\b/i.test(label) || label.includes('académica')) {
        return { label: 'Académica', icon: '🏛️', detail: 'Rectorado - Admin Central' };
    }

    return { label: p.custom_title || 'Docente', icon: '👤', detail: p.detail || 'Cátedra' };
};

/**
 * Renderiza el menú flotante de usuario (Flyout) con sus iniciales, nombre y lista de roles asignados.
 */
window.renderUserFlyout = function(activeKey = null) {
    if (!v2Profiles || v2Profiles.length === 0) return;

    const currentKey = activeKey || (v2Profiles[0] ? v2Profiles[0].profile_key : null);
    const activeProfile = v2Profiles.find(p => p.profile_key === String(currentKey)) || v2Profiles[0];

    // Obtener iniciales para el avatar
    const rawName = (activeProfile.full_name || 'UNM').replace(/^(lic\.|ing\.|dr\.|dra\.|prof\.|abog\.)\s+/i, '').trim();
    const nameParts = rawName.split(' ').filter(Boolean);
    const initials = (nameParts[0] ? nameParts[0][0] : 'U') + (nameParts[1] ? nameParts[1][0] : '');
    const cleanInitials = initials.toUpperCase() || 'UN';

    // Actualizar avatares e iniciales
    const avatarInitialsEl = document.getElementById('userAvatarInitials');
    if (avatarInitialsEl) avatarInitialsEl.textContent = cleanInitials;
    const flyoutInitialsEl = document.getElementById('flyoutAvatarInitials');
    if (flyoutInitialsEl) flyoutInitialsEl.textContent = cleanInitials;

    // Actualizar nombre y email en el flyout
    const nameEl = document.getElementById('userFlyoutName');
    if (nameEl) nameEl.textContent = activeProfile.full_name || 'Lic. Juan Perez';
    const emailEl = document.getElementById('userFlyoutEmail');
    if (emailEl) emailEl.textContent = activeProfile.email || 'admin@unm.edu.ar';

    const isStudentMode = (currentKey === 'role_student_view');
    const simpleRole = isStudentMode ? { label: 'Estudiante', icon: '🎒', detail: 'Simulación Socrática' } : window.getSimplifiedRole(activeProfile);

    // Actualizar etiqueta del rol activo en la cabecera
    const activeRoleLabel = document.getElementById('lblUserActiveRole');
    if (activeRoleLabel) activeRoleLabel.textContent = simpleRole.label;
    const flyoutBadge = document.getElementById('userFlyoutCurrentBadge');
    if (flyoutBadge) flyoutBadge.textContent = simpleRole.label;

    // Ocultar estrictamente cualquier badge flotante exterior
    const extBadge = document.getElementById('badgeActiveRoleScope');
    if (extBadge) {
        extBadge.style.display = 'none';
        extBadge.classList.add('hidden');
    }

    // Sincronizar select oculto para preservar retrocompatibilidad
    const sel = document.getElementById('selImpersonateProfile');
    if (sel) {
        sel.innerHTML = '';
        v2Profiles.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.profile_key;
            opt.textContent = p.role_label;
            if (p.profile_key === currentKey) opt.selected = true;
            sel.appendChild(opt);
        });
        const optStudent = document.createElement('option');
        optStudent.value = 'role_student_view';
        optStudent.textContent = '🎓 Vista de Estudiante';
        if (isStudentMode) optStudent.selected = true;
        sel.appendChild(optStudent);
        sel.value = currentKey;
    }

    // Renderizar la lista interactiva de roles en el flyout con diseño idéntico al mockup
    const listContainer = document.getElementById('userFlyoutRolesList');
    if (listContainer) {
        listContainer.innerHTML = '';

        // Definición canónica jerárquica: Académica → Decano → Coord. Epistémico → Coordinador → Docente
        const orderPriority = { 'Académica': 1, 'Decano': 2, 'Coord. Epistémico': 3, 'Coordinador': 4, 'Docente': 5 };

        // Deduplicar por (rol, área epistémica) para que si hay varios Coordinadores Epistémicos se distingan por área
        const processedRoles = new Set();
        const displayProfiles = [];

        v2Profiles.forEach(p => {
            const rInfo = window.getSimplifiedRole(p);
            const dedupKey = rInfo.label === 'Coord. Epistémico' ? `${rInfo.label}_${p.epistemic_area_id || p.profile_key}` : rInfo.label;
            if (!processedRoles.has(dedupKey)) {
                processedRoles.add(dedupKey);
                displayProfiles.push({ profile: p, info: rInfo });
            }
        });

        // Ordenar según jerarquía institucional
        displayProfiles.sort((a, b) => (orderPriority[a.info.label] || 99) - (orderPriority[b.info.label] || 99));

        displayProfiles.forEach(item => {
            const p = item.profile;
            const rInfo = item.info;
            const isCurrent = (!isStudentMode && p.profile_key === currentKey);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.onclick = () => window.selectRoleFromFlyout(p.profile_key);
            btn.className = `w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                isCurrent 
                ? 'bg-emerald-50/90 text-emerald-950 font-bold border border-emerald-300 shadow-2xs' 
                : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
            }`;

            btn.innerHTML = `
                <div class="flex items-center gap-2.5 overflow-hidden">
                    <span class="text-emerald-700 font-bold text-sm w-3.5 text-center shrink-0">${isCurrent ? '✓' : ''}</span>
                    <span class="text-base shrink-0">${rInfo.icon}</span>
                    <div class="truncate leading-tight">
                        <span class="text-xs ${isCurrent ? 'font-bold text-emerald-950' : 'font-semibold text-slate-800'}">${rInfo.label}</span>
                        <span class="text-[11px] text-slate-400 font-normal ml-1">(${rInfo.detail})</span>
                    </div>
                </div>
            `;
            listContainer.appendChild(btn);
        });
    }
};

window.toggleUserFlyout = function(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const flyout = document.getElementById('userProfileFlyout');
    if (flyout) {
        flyout.classList.toggle('hidden');
    }
};

window.closeUserFlyout = function() {
    const flyout = document.getElementById('userProfileFlyout');
    if (flyout && !flyout.classList.contains('hidden')) {
        flyout.classList.add('hidden');
    }
};

window.selectRoleFromFlyout = function(profileKey) {
    window.closeUserFlyout();
    if (typeof window.onProfileChange === 'function') {
        window.onProfileChange(profileKey);
    }
};

// Cerrar el flyout al hacer clic en cualquier parte fuera de él
document.addEventListener('click', (e) => {
    const container = document.getElementById('userMenuDropdownContainer');
    if (container && !container.contains(e.target)) {
        window.closeUserFlyout();
    }
});

/**
 * Carga los perfiles disponibles para el Switcher de Roles en la barra superior.
 */
async function loadV2AvailableProfiles() {
    try {
        const res = await fetch('/api/v2/auth/available-profiles');
        if (!res.ok) return;
        const data = await res.json();
        v2Profiles = data.profiles || [];

        // Renderizar el nuevo flyout moderno de roles simplificados
        window.renderUserFlyout();

        // Seleccionar por defecto el primer perfil (Rectorado) o el guardado
        if (v2Profiles.length > 0) {
            onProfileChange(v2Profiles[0].profile_key);
        }
    } catch (err) {
        console.warn('Aviso: No se pudieron cargar los perfiles V2:', err);
    }
}

/**
 * Maneja el cambio de perfil simulado en la barra superior ("Ver como...").
 */
window.onProfileChange = async function(profileKey) {
    if (!profileKey) return;

    // Actualizar visualmente el menú flyout y el avatar
    window.renderUserFlyout(profileKey);

    // 1. Manejo específico de la opción Vista de Estudiante
    if (profileKey === 'role_student_view') {
        if (typeof switchTab === 'function') switchTab('studentTab');
        const badge = document.getElementById('badgeActiveRoleScope');
        if (badge) {
            badge.style.display = 'none';
            badge.textContent = 'ESTUDIANTE';
        }
        return;
    }

    // Si se venía de la vista de estudiante y se elige un rol docente/gestor, regresar a la vista docente
    const studentTabEl = document.getElementById('studentTab');
    if (studentTabEl && !studentTabEl.classList.contains('hidden')) {
        if (typeof switchTab === 'function') switchTab('teacherTab');
    }

    const found = v2Profiles.find(p => p.profile_key === String(profileKey) || String(p.user_id) === String(profileKey));
    if (!found) return;

    try {
        const res = await fetch('/api/v2/auth/impersonate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: found.user_id, role_id: found.role_id })
        });
        if (!res.ok) return;
        const data = await res.json();

        localStorage.setItem('tutor_v2_token', data.access_token);
        v2CurrentProfile = data.user;

        // Ocultar estrictamente badge suelto para no contaminar la barra superior
        const badge = document.getElementById('badgeActiveRoleScope');
        if (badge) {
            badge.style.display = 'none';
            badge.textContent = found.detail || found.role.toUpperCase();
        }

        // Adaptación visual según rol
        const role = data.user.scope_role || data.user.role;
        if (role === 'dean' || role === 'department' || role === 'faculty' || role === 'epistemic_coordinator' || role === 'coordinator') {
            const btnHeatmap = document.getElementById('btnTabAnalyticsHeatmap');
            if (btnHeatmap) {
                btnHeatmap.classList.add('animate-pulse');
                setTimeout(() => btnHeatmap.classList.remove('animate-pulse'), 1500);
            }
        }

        // Actualizar badge de alcance analítico si existe
        const scopeBadge = document.getElementById('badgeAnalyticsCurrentScope');
        if (scopeBadge) {
            scopeBadge.textContent = found.detail || found.role_label;
        }

        // Si la pestaña analítica está abierta, refrescar la subvista activa
        const hTab = document.getElementById('heatmapTab');
        if (hTab && !hTab.classList.contains('hidden')) {
            if (typeof currentAnalyticsSubView !== 'undefined') {
                if (currentAnalyticsSubView === 'cohorts') window.fetchCohortComparison();
                else if (currentAnalyticsSubView === 'roster') window.fetchStudentsRoster();
                else window.fetchHeatmapData();
            }
        }

        // Si la pestaña de usuarios está abierta, refrescar
        const uTab = document.getElementById('usersTab');
        if (uTab && !uTab.classList.contains('hidden')) {
            window.fetchUsersList();
        }
    } catch (err) {
        console.error('Error al cambiar de perfil simulado:', err);
    }
};

/**
 * Inicializa la pestaña de Diseño Interdisciplinar.
 */
async function initInterdisciplinaryTab() {
    try {
        const res = await fetch('/api/v2/careers');
        if (!res.ok) return;
        v2Careers = await res.json();

        const selCareer = document.getElementById('interCareerSelect');
        if (selCareer) {
            selCareer.innerHTML = '';
            v2Careers.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.id;
                opt.textContent = `${c.name} (${c.degree_type} · ${c.duration_years} años)`;
                selCareer.appendChild(opt);
            });
        }

        await loadInterdisciplinarySubjects();
    } catch (err) {
        console.error('Error al inicializar pestaña interdisciplinar:', err);
    }
}

/**
 * Carga las asignaturas de la carrera seleccionada con sus áreas epistémicas para el diseñador interdisciplinar.
 */
window.loadInterdisciplinarySubjects = async function() {
    const selCareer = document.getElementById('interCareerSelect');
    if (!selCareer || !selCareer.value) return;

    const careerId = selCareer.value;
    const container = document.getElementById('interSubjectsList');
    const selAnchor = document.getElementById('interAnchorSubjectSelect');
    if (!container) return;

    container.innerHTML = '<span class="text-xs text-slate-400">Cargando materias...</span>';

    try {
        const res = await fetch(`/api/v2/subjects?career_id=${careerId}`);
        if (!res.ok) return;
        const subjects = await res.json();

        container.innerHTML = '';
        if (selAnchor) selAnchor.innerHTML = '';

        if (subjects.length === 0) {
            container.innerHTML = '<span class="text-xs text-slate-400">No hay materias registradas para esta carrera.</span>';
            return;
        }

        subjects.forEach((s, idx) => {
            // Checkbox item
            const div = document.createElement('div');
            div.className = 'flex items-start space-x-2 p-1.5 hover:bg-slate-100 rounded-lg text-xs';

            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.value = s.id;
            chk.id = `chkInterSubj_${s.id}`;
            chk.className = 'mt-0.5 text-indigo-600 rounded';
            // Marcar las 3 primeras por defecto para agilizar demo
            if (idx < 3) chk.checked = true;

            const lbl = document.createElement('label');
            lbl.htmlFor = `chkInterSubj_${s.id}`;
            lbl.className = 'cursor-pointer flex-1';

            const nameSpan = document.createElement('span');
            nameSpan.className = 'font-bold text-slate-800 block';
            nameSpan.textContent = `${s.name} (${s.default_year_level}° Año)`;
            lbl.appendChild(nameSpan);

            // Badges de áreas epistémicas
            if (s.epistemic_areas && s.epistemic_areas.length > 0) {
                const badgesDiv = document.createElement('div');
                badgesDiv.className = 'flex flex-wrap gap-1 mt-0.5';
                s.epistemic_areas.forEach(ea => {
                    const b = document.createElement('span');
                    b.className = 'text-[9px] font-semibold px-1.5 py-0.2 rounded';
                    b.style.backgroundColor = `${ea.color_hex}20`;
                    b.style.color = ea.color_hex;
                    b.textContent = ea.name;
                    badgesDiv.appendChild(b);
                });
                lbl.appendChild(badgesDiv);
            }

            div.appendChild(chk);
            div.appendChild(lbl);
            container.appendChild(div);

            // Opción en el select de materia ancla
            if (selAnchor) {
                const opt = document.createElement('option');
                opt.value = s.id;
                opt.textContent = `${s.name} (${s.default_year_level}° Año)`;
                selAnchor.appendChild(opt);
            }
        });
    } catch (err) {
        container.innerHTML = '<span class="text-xs text-rose-500">Error al cargar materias.</span>';
    }
};

/**
 * Alterna entre Modo Paritario y Ancla + Satélites.
 */
window.toggleInterMode = function(mode) {
    const boxAnchor = document.getElementById('boxAnchorSubjectSelect');
    const badge = document.getElementById('badgeInterCurrentMode');
    if (boxAnchor) {
        if (mode === 'anchor') {
            boxAnchor.classList.remove('hidden');
            if (badge) badge.textContent = 'Ancla + Satélites';
        } else {
            boxAnchor.classList.add('hidden');
            if (badge) badge.textContent = 'Paritario';
        }
    }
};

/**
 * Envía la petición de generación interdisciplinar al backend.
 */
window.handleGenerateInterdisciplinary = async function() {
    const promptInput = document.getElementById('interTopicPrompt');
    const formatSelect = document.getElementById('interFormatSelect');
    const modeRadio = document.querySelector('input[name="interModeRadio"]:checked');
    const selAnchor = document.getElementById('interAnchorSubjectSelect');
    const btn = document.getElementById('btnGenerateInterdisciplinary');

    const promptText = promptInput?.value?.trim() || '';
    if (promptText.length < 5) {
        alert('Por favor redacta un enunciado o consigna base para el desafío interdisciplinar (mínimo 5 caracteres).');
        return;
    }

    const checkedSubjs = Array.from(document.querySelectorAll('#interSubjectsList input[type="checkbox"]:checked'))
        .map(chk => parseInt(chk.value));

    if (checkedSubjs.length < 2) {
        alert('Para generar una actividad interdisciplinar auténtica, debes seleccionar al menos 2 materias.');
        return;
    }

    const mode = modeRadio ? modeRadio.value : 'pure';
    const primarySubjId = (mode === 'anchor' && selAnchor) ? parseInt(selAnchor.value) : null;

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳ Generando desafío y articulando RAG...</span>';
    }

    try {
        const payload = {
            format_type: formatSelect ? formatSelect.value : 'problema',
            topic_prompt: promptText,
            subject_ids: checkedSubjs,
            interdisciplinary_mode: mode,
            primary_subject_id: primarySubjId,
            with_rubric: true,
            teacher_id: v2CurrentProfile ? v2CurrentProfile.email : 'docente_demo'
        };

        const res = await fetch('/api/v2/activities/generate-interdisciplinary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Error en el servidor al generar actividad interdisciplinar');
        }

        const data = await res.json();
        renderInterdisciplinaryResult(data);

    } catch (err) {
        alert(`Error al generar el desafío: ${err.message}`);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>✨ Generar Desafío Interdisciplinar con IA</span>';
        }
    }
};

/**
 * Renderiza el resultado de la actividad interdisciplinar generada.
 */
function renderInterdisciplinaryResult(activity) {
    const emptyBox = document.getElementById('interResultEmpty');
    const contentBox = document.getElementById('interResultContent');

    if (emptyBox) emptyBox.classList.add('hidden');
    if (contentBox) contentBox.classList.remove('hidden');

    document.getElementById('lblInterTitle').textContent = activity.title;
    document.getElementById('badgeInterFormat').textContent = activity.evaluation_format.toUpperCase();

    // Chips de materias
    const chipsBox = document.getElementById('interParticipatingChips');
    if (chipsBox) {
        chipsBox.innerHTML = '';
        const disciplines = activity.prompt_spec.participating_disciplines || activity.competencies_tags || [];
        disciplines.forEach(d => {
            const span = document.createElement('span');
            span.className = 'text-xs font-semibold bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg border border-indigo-200';
            span.textContent = d;
            chipsBox.appendChild(span);
        });
    }

    // Narrativa
    document.getElementById('lblInterNarrative').textContent = activity.prompt_spec.narrative || '';

    // Consignas guía
    const tasksBox = document.getElementById('interGuidingTasksList');
    if (tasksBox) {
        tasksBox.innerHTML = '';
        const tasks = activity.prompt_spec.guiding_tasks || [];
        tasks.forEach((t, i) => {
            const div = document.createElement('div');
            div.className = 'flex items-start space-x-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200';
            div.innerHTML = `<span class="font-bold text-indigo-600">${i + 1}.</span><span class="text-slate-800">${t}</span>`;
            tasksBox.appendChild(div);
        });
    }

    // Entregable
    document.getElementById('lblInterDeliverable').textContent = activity.prompt_spec.deliverable_prompt || 'Justifica analíticamente cómo articulaste los conceptos de las materias para llegar a tu resolución final.';

    // Rúbrica
    const rubricBox = document.getElementById('interRubricCriteriaList');
    if (rubricBox && activity.rubric_spec && activity.rubric_spec.criteria) {
        rubricBox.innerHTML = '';
        activity.rubric_spec.criteria.forEach(c => {
            const cDiv = document.createElement('div');
            cDiv.className = 'bg-slate-50 p-2.5 rounded-lg border border-slate-200 text-xs';
            cDiv.innerHTML = `
                <div class="flex items-center justify-between mb-1">
                    <span class="font-bold text-slate-800">${c.name}</span>
                    <span class="font-mono text-[11px] text-slate-500">${c.max_points || 25} pts</span>
                </div>
                <p class="text-[11px] text-slate-600 mb-1.5">${c.description || ''}</p>
                <div class="grid grid-cols-4 gap-1 text-[10px]">
                    ${(c.levels || []).map(l => `
                        <div class="p-1 rounded bg-white border border-slate-200">
                            <span class="font-bold block text-slate-700">${l.name} (${l.points}p)</span>
                            <span class="text-slate-500">${l.descriptor || ''}</span>
                        </div>
                    `).join('')}
                </div>
            `;
            rubricBox.appendChild(cDiv);
        });
    }

    // Token
    const tokenSpan = document.getElementById('lblInterShareToken');
    if (tokenSpan) tokenSpan.textContent = activity.shareable_token;

    // Botón copiar enlace
    const btnCopy = document.getElementById('btnCopyInterShareLink');
    if (btnCopy) {
        btnCopy.onclick = () => {
            const url = `${window.location.origin}/estudiante?token=${activity.shareable_token}`;
            navigator.clipboard.writeText(url).then(() => {
                const prev = btnCopy.innerHTML;
                btnCopy.innerHTML = '<span>✅ Enlace Copiado</span>';
                setTimeout(() => btnCopy.innerHTML = prev, 2000);
            });
        };
    }
}

/**
 * Inicializa la pestaña del Heatmap Analítico de Áreas Epistémicas.
 */
async function initHeatmapTab() {
    try {
        const res = await fetch('/api/v2/careers');
        if (!res.ok) return;
        const careers = await res.json();

        const selCareer = document.getElementById('heatmapFilterCareer');
        if (selCareer) {
            selCareer.innerHTML = '';
            careers.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.id;
                opt.textContent = `${c.name} (${c.code})`;
                selCareer.appendChild(opt);
            });
        }

        await fetchHeatmapData();
    } catch (err) {
        console.error('Error al inicializar Heatmap:', err);
    }
}

/**
 * Consulta la matriz de calor analítica al backend y la renderiza.
 */
window.fetchHeatmapData = async function() {
    const selCareer = document.getElementById('heatmapFilterCareer');
    const selCohort = document.getElementById('heatmapFilterCohort');
    const container = document.getElementById('heatmapTableContainer');
    if (!selCareer || !selCareer.value || !container) return;

    const careerId = selCareer.value;
    const cohortYear = selCohort ? selCohort.value : '';

    container.innerHTML = '<span class="text-xs text-slate-400 block p-8 text-center">Cargando métricas de la matriz...</span>';

    try {
        let url = `/api/v2/analytics/heatmap?career_id=${careerId}`;
        if (cohortYear) url += `&cohort_year=${cohortYear}`;

        const token = localStorage.getItem('tutor_v2_token') || '';
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
        const res = await fetch(url, { headers });
        if (!res.ok) throw new Error('Error al consultar matriz de calor');
        const data = await res.json();

        // Actualizar badge de carrera
        const badgeName = document.getElementById('badgeHeatmapCareerName');
        if (badgeName) badgeName.textContent = data.career_name;

        renderHeatmapTable(data);
    } catch (err) {
        container.innerHTML = `<span class="text-xs text-rose-500 block p-8 text-center">${err.message}</span>`;
    }
};

/**
 * Dibuja la tabla dinámica HTML con el gradiente térmico por área epistémica.
 */
function renderHeatmapTable(data) {
    const container = document.getElementById('heatmapTableContainer');
    if (!container) return;

    const areas = data.epistemic_areas || [];
    const rows = data.matrix || [];

    let html = `
        <table class="w-full text-xs border-collapse">
            <thead>
                <tr class="border-b border-slate-200">
                    <th class="p-3 text-left font-bold text-slate-700 bg-slate-50 w-44">Nivel / Trayecto</th>
                    ${areas.map(a => `
                        <th class="p-3 text-center font-bold text-slate-700 bg-slate-50 border-l border-slate-200">
                            <span class="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style="background-color: ${a.color_hex}"></span>
                            <span>${a.name}</span>
                        </th>
                    `).join('')}
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
    `;

    rows.forEach(r => {
        const isTotal = r.row_type === 'total';
        const rowClass = isTotal ? 'bg-slate-50 font-bold border-t-2 border-slate-300' : 'hover:bg-slate-50/50';

        html += `<tr class="${rowClass}">`;
        html += `<td class="p-3 font-semibold text-slate-800">${r.label}</td>`;

        (r.cells || []).forEach(c => {
            let cellStyle = 'bg-slate-100 text-slate-400 border-slate-200';
            let labelScore = '--';

            if (c.status === 'insufficient') {
                cellStyle = 'bg-slate-100 text-slate-400 border-slate-200';
                labelScore = c.score ? `${c.score}% (N<2)` : 'Sin datos';
            } else if (c.status === 'critical') {
                cellStyle = 'bg-rose-100 text-rose-800 border-rose-300';
                labelScore = `${c.score}%`;
            } else if (c.status === 'in_progress') {
                cellStyle = 'bg-amber-100 text-amber-800 border-amber-300';
                labelScore = `${c.score}%`;
            } else if (c.status === 'consolidated') {
                cellStyle = 'bg-emerald-100 text-emerald-800 border-emerald-300';
                labelScore = `${c.score}%`;
            }

            const breakdownData = encodeURIComponent(JSON.stringify(c.subjects_breakdown || []));

            html += `
                <td class="p-2.5 text-center border-l border-slate-200">
                    <button type="button" 
                            onclick="openHeatmapDrillDown('${r.label}', '${c.epistemic_area_name}', '${breakdownData}')"
                            class="w-full py-2 px-1 rounded-xl border font-mono font-bold transition transform hover:scale-105 cursor-pointer shadow-sm ${cellStyle}">
                        <span class="text-sm block">${labelScore}</span>
                        <span class="text-[10px] font-normal block opacity-80">${c.sample_count} entregas</span>
                    </button>
                </td>
            `;
        });

        html += `</tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
}

/**
 * Abre el panel de Drill-Down con el desglose por asignaturas de la celda pulsada.
 */
window.openHeatmapDrillDown = function(levelLabel, areaName, breakdownEncoded) {
    const panel = document.getElementById('heatmapDrillDownPanel');
    const title = document.getElementById('lblDrillDownTitle');
    const subtitle = document.getElementById('lblDrillDownSubtitle');
    const body = document.getElementById('heatmapDrillDownBody');
    if (!panel || !body) return;

    panel.classList.remove('hidden');
    title.textContent = `${areaName} · ${levelLabel}`;
    subtitle.textContent = `Desglose de asignaturas que contribuyen a esta área en este nivel curricular`;

    let breakdown = [];
    try {
        breakdown = JSON.parse(decodeURIComponent(breakdownEncoded));
    } catch (e) {
        breakdown = [];
    }

    if (breakdown.length === 0) {
        body.innerHTML = `
            <div class="p-4 bg-slate-50 text-slate-500 text-xs rounded-xl border border-slate-200 text-center">
                No hay asignaturas asociadas explícitamente a esta área en este nivel académico.
            </div>
        `;
        panel.scrollIntoView({ behavior: 'smooth' });
        return;
    }

    body.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${breakdown.map(b => `
                <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
                    <div>
                        <span class="font-bold text-slate-800 block">${b.subject_name}</span>
                        <span class="text-[10px] text-slate-500">Ponderación de Aporte: ${(b.contribution_weight * 100).toFixed(0)}%</span>
                    </div>
                    <span class="px-2 py-1 text-[11px] font-semibold bg-blue-100 text-blue-800 rounded-md">Asignatura Clave</span>
                </div>
            `).join('')}
        </div>
    `;

    panel.scrollIntoView({ behavior: 'smooth' });
};

/**
 * Cierra el panel de Drill-Down.
 */
window.closeHeatmapDrillDown = function() {
    const panel = document.getElementById('heatmapDrillDownPanel');
    if (panel) panel.classList.add('hidden');
};

// =========================================================================
// MÓDULO TUTOR V2: GESTIÓN DE ESTRUCTURA ACADÉMICA Y MATRIZ DE DOBLE ENTRADA
// =========================================================================

let matrixCurrentData = null;
let activeEditCell = null;
let _matrixLoadSeq = 0;

function getActiveMatrixCareerId() {
    const selHeader = document.getElementById('headerCareerSelect');
    const selCareer = document.getElementById('matrixCareerSelect');
    const saved = (() => { try { return localStorage.getItem('unm_active_career_id'); } catch (e) { return null; } })();
    return selHeader?.value || selCareer?.value || (matrixCurrentData?.career?.id ? String(matrixCurrentData.career.id) : null) || saved || null;
}

/**
 * Inicializa la pestaña de Estructura y Matriz de Doble Entrada.
 * Preserva la carrera seleccionada (evitando resetear a la primera carrera vacía al cambiar de pestaña)
 * y, si es la primera carga, selecciona automáticamente una carrera con articulaciones epistémicas cargadas.
 */
async function initStructureMatrixTab() {
    try {
        const selCareer = document.getElementById('matrixCareerSelect');
        const selHeaderCareer = document.getElementById('headerCareerSelect');
        const selInterCareer = document.getElementById('interCareerSelect');
        const selHeatmapCareer = document.getElementById('heatmapFilterCareer');

        // Capturar la carrera actualmente seleccionada ANTES de reconstruir los <select>
        const previouslySelected = getActiveMatrixCareerId();

        const res = await fetch('/api/v2/careers');
        if (!res.ok) return;
        const careers = await res.json();

        if (selCareer) selCareer.innerHTML = '';
        if (selHeaderCareer) selHeaderCareer.innerHTML = '';
        if (selInterCareer) selInterCareer.innerHTML = '';
        if (selHeatmapCareer) selHeatmapCareer.innerHTML = '<option value="">Todas las Carreras</option>';

        careers.forEach(c => {
            const opt = document.createElement('option');
            opt.value = String(c.id);
            opt.textContent = `${c.name} (${c.code})`;
            if (selCareer) selCareer.appendChild(opt);
            if (selHeaderCareer) selHeaderCareer.appendChild(opt.cloneNode(true));
            if (selInterCareer) selInterCareer.appendChild(opt.cloneNode(true));
            if (selHeatmapCareer) selHeatmapCareer.appendChild(opt.cloneNode(true));
        });

        // Resolver la carrera inicial: conservar la seleccionada si existe; si no, elegir la primera con matriz articulada
        let targetCareerId = null;
        if (previouslySelected && careers.some(c => String(c.id) === String(previouslySelected))) {
            targetCareerId = String(previouslySelected);
        } else {
            const articulated = careers.find(c => (c.epistemic_links_count || 0) > 0 && (c.subjects_count || 0) >= 10)
                || careers.find(c => (c.epistemic_links_count || 0) > 0)
                || careers[0];
            if (articulated) targetCareerId = String(articulated.id);
        }

        if (targetCareerId) {
            if (selHeaderCareer) selHeaderCareer.value = targetCareerId;
            if (selCareer) selCareer.value = targetCareerId;
            if (selInterCareer) selInterCareer.value = targetCareerId;
            try { localStorage.setItem('unm_active_career_id', targetCareerId); } catch (e) {}
        }

        await loadStructureMatrixData(targetCareerId);
        if (targetCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(targetCareerId);
        }
    } catch (err) {
        console.error('Error al inicializar Matriz de Estructura:', err);
    }
}
window.initStructureMatrixTab = initStructureMatrixTab;

window.onHeaderCareerChange = async function(careerId) {
    if (!careerId) return;
    const strId = String(careerId);
    try { localStorage.setItem('unm_active_career_id', strId); } catch (e) {}

    const selectors = ['headerCareerSelect', 'matrixCareerSelect', 'interCareerSelect', 'heatmapFilterCareer'];
    selectors.forEach(id => {
        const el = document.getElementById(id);
        if (el && String(el.value) !== strId) {
            el.value = strId;
        }
    });

    await loadStructureMatrixData(strId);
    if (typeof window.loadActiveCareerSubjects === 'function') {
        await window.loadActiveCareerSubjects(strId);
    }
};

/**
 * Carga los datos de la matriz para la carrera seleccionada (con protección contra race conditions).
 */
window.loadStructureMatrixData = async function(explicitCareerId = null) {
    const selCareer = document.getElementById('matrixCareerSelect');
    const selHeaderCareer = document.getElementById('headerCareerSelect');
    const container = document.getElementById('structureMatrixContainer');
    const breadcrumb = document.getElementById('lblMatrixBreadcrumb');
    const careerId = explicitCareerId ? String(explicitCareerId) : (selCareer?.value || selHeaderCareer?.value);
    if (!careerId || !container) return;

    const selectors = ['headerCareerSelect', 'matrixCareerSelect', 'interCareerSelect'];
    selectors.forEach(id => {
        const el = document.getElementById(id);
        if (el && String(el.value) !== String(careerId)) {
            el.value = String(careerId);
        }
    });
    if (selHeaderCareer && selHeaderCareer.value !== careerId) {
        selHeaderCareer.value = careerId;
    }
    if (typeof window.loadActiveCareerSubjects === 'function') {
        window.loadActiveCareerSubjects(careerId);
    }

    const reqSeq = ++_matrixLoadSeq;
    container.innerHTML = '<span class="text-xs text-slate-400 block p-8 text-center">Cargando matriz de doble entrada...</span>';

    try {
        const res = await fetch(`/api/v2/curriculum/structure-matrix?career_id=${careerId}`);
        if (!res.ok) throw new Error('Error al cargar matriz');
        const data = await res.json();

        // Descartar respuestas atrasadas si el usuario ya cambió a otra carrera
        if (reqSeq !== _matrixLoadSeq) return;

        matrixCurrentData = data;

        if (breadcrumb) {
            breadcrumb.textContent = `🏛️ ${data.institution.name} → 🏢 ${data.department.name} → 🎓 ${data.career.name} (${data.career.duration_years} años)`;
        }

        renderCurrentCurriculumView(data);
    } catch (err) {
        if (reqSeq !== _matrixLoadSeq) return;
        container.innerHTML = `<span class="text-xs text-rose-500 block p-8 text-center">${err.message}</span>`;
    }
};

// =========================================================================
// MÓDULO DE VISUALIZACIÓN CURRICULAR POLIMÓRFICA (6 MODOS)
// =========================================================================

window.currentCurriculumViewMode = 'matrix';
window.inspectorSelectedSubjectId = null;
window.matrixOnlyActive = true;
window.matrixCustomColumns = {}; // { careerId: Set of areaIds }
window.candidateAreasForAttach = [];

window.setCurriculumViewMode = function(mode) {
    window.currentCurriculumViewMode = mode;

    const modes = ['matrix', 'inspector', 'by_area', 'kanban', 'graph', 'sankey'];
    modes.forEach(m => {
        const btn = document.getElementById(`btnCurriculumMode_${m}`);
        if (!btn) return;
        if (m === mode) {
            btn.className = "px-3 py-1.5 rounded-lg flex items-center space-x-1.5 transition bg-white text-blue-700 shadow-xs font-bold";
        } else {
            btn.className = "px-3 py-1.5 rounded-lg flex items-center space-x-1.5 transition text-slate-600 hover:text-slate-900";
        }
    });

    const filterBar = document.getElementById('matrixFilterBar');
    if (filterBar) {
        if (mode === 'matrix') {
            filterBar.classList.remove('hidden');
        } else {
            filterBar.classList.add('hidden');
        }
    }

    const lblMode = document.getElementById('lblActiveViewModeName');
    if (lblMode) {
        const names = {
            matrix: 'Matriz Filtrada',
            inspector: 'Inspector Lateral (Master-Detail)',
            by_area: 'Ejes Epistémicos (Perspectiva Longitudinal)',
            kanban: 'Tablero Modular Kanban por Año',
            graph: 'Grafo de Red Interdisciplinaria',
            sankey: 'Diagrama de Flujo Aluvial (Sankey)'
        };
        lblMode.textContent = names[mode] || mode;
    }

    const activeSelId = document.getElementById('matrixCareerSelect')?.value || document.getElementById('headerCareerSelect')?.value;
    if (activeSelId && (!matrixCurrentData || String(matrixCurrentData.career?.id) !== String(activeSelId))) {
        loadStructureMatrixData(activeSelId);
    } else if (matrixCurrentData) {
        renderCurrentCurriculumView(matrixCurrentData);
    }
};

window.renderCurrentCurriculumView = function(data) {
    if (!data) return;
    switch (window.currentCurriculumViewMode) {
        case 'inspector':
            renderInspectorView(data);
            break;
        case 'by_area':
            renderByAreaView(data);
            break;
        case 'kanban':
            renderKanbanView(data);
            break;
        case 'graph':
            renderKnowledgeGraphView(data);
            break;
        case 'sankey':
            renderSankeyAlluvialView(data);
            break;
        case 'matrix':
        default:
            renderStructureMatrix(data);
            break;
    }
};

/**
 * Renderiza la tabla de doble entrada con filas (materias por año) y columnas (áreas epistémicas).
 * Soporta filtrado de columnas sin contenido para evitar tablas dispersas con 100+ columnas vacías.
 */
function renderStructureMatrix(data) {
    const container = document.getElementById('structureMatrixContainer');
    if (!container) return;

    const allAreas = data.epistemic_areas || [];
    const years = data.years || [];
    const selCareer = document.getElementById('matrixCareerSelect');
    const careerId = selCareer?.value ? String(selCareer.value) : 'default';

    if (!window.matrixCustomColumns[careerId]) {
        window.matrixCustomColumns[careerId] = new Set();
    }
    const customIds = window.matrixCustomColumns[careerId];

    // Identificar qué áreas tienen al menos una materia activa en esta carrera
    const activeAreaIds = new Set();
    years.forEach(y => {
        (y.subjects || []).forEach(s => {
            Object.keys(s.areas_map || {}).forEach(aid => {
                if (s.areas_map[aid] && s.areas_map[aid].active) {
                    activeAreaIds.add(Number(aid));
                }
            });
        });
    });

    // Columnas a mostrar: si matrixOnlyActive es true, solo activas + agregadas manualmente
    const visibleAreas = window.matrixOnlyActive
        ? allAreas.filter(a => activeAreaIds.has(a.id) || customIds.has(a.id))
        : allAreas;

    // Actualizar indicador y checkbox en la barra de control
    const lblCount = document.getElementById('lblMatrixAreaCount');
    if (lblCount) {
        lblCount.innerHTML = `<span>⚡</span><span>${activeAreaIds.size} áreas activas</span><span class="text-emerald-600 font-normal">(${visibleAreas.length} columnas visibles de ${allAreas.length})</span>`;
    }
    const chkActive = document.getElementById('chkMatrixOnlyActive');
    if (chkActive) {
        chkActive.checked = window.matrixOnlyActive;
    }

    // Caso: Sin áreas visibles (ej. carrera nueva sin articulación aún)
    if (visibleAreas.length === 0) {
        container.innerHTML = `
            <div class="p-12 text-center max-w-md mx-auto">
                <div class="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl mx-auto mb-3 shadow-xs">
                    🌐
                </div>
                <h4 class="text-sm font-bold text-slate-800 mb-1">Sin áreas epistémicas activas en esta carrera</h4>
                <p class="text-xs text-slate-500 mb-4 leading-relaxed">
                    Las asignaturas de este plan aún no están articuladas con ninguna de las ${allAreas.length} áreas del catálogo general.
                </p>
                <div class="flex items-center justify-center gap-2">
                    <button type="button" onclick="openModalAttachAreaColumn()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-sm transition">
                        ➕ Agregar Columna de Área
                    </button>
                    <button type="button" onclick="toggleMatrixOnlyActive(false)" class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition">
                        Ver todas (${allAreas.length})
                    </button>
                </div>
            </div>
        `;
        return;
    }

    let html = `
        <table class="w-full text-xs border-collapse">
            <thead>
                <tr class="border-b border-slate-200">
                    <th class="p-3 text-left font-bold text-slate-700 bg-slate-50 w-72 min-w-[240px]">Asignatura / Cátedra</th>
                    ${visibleAreas.map(a => {
                        const hasSubjectsInCareer = activeAreaIds.has(a.id);
                        return `
                        <th class="p-2.5 text-center font-bold text-slate-700 bg-slate-50 border-l border-slate-200 min-w-[130px] max-w-[200px]" title="${a.description || ''}">
                            <div class="flex items-center justify-center space-x-1.5 mb-1">
                                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${a.color_hex}"></span>
                                <span class="font-bold text-slate-800 text-[11px] truncate max-w-[140px]" title="${a.name}">${a.name}</span>
                                ${!hasSubjectsInCareer ? `
                                    <button type="button" onclick="removeMatrixCustomColumn(${a.id})" class="text-slate-400 hover:text-rose-500 text-[11px] ml-1 p-0.5 rounded hover:bg-rose-50" title="Quitar columna sin materias">✕</button>
                                ` : ''}
                            </div>
                        </th>
                        `;
                    }).join('')}
                </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
    `;

    years.forEach(y => {
        // Encabezado de nivel de año
        html += `
            <tr class="bg-slate-100/80 font-bold border-t border-slate-300">
                <td colspan="${visibleAreas.length + 1}" class="p-2 text-slate-800 text-xs">
                    📅 ${y.year_level}° Año del Plan de Estudios (${y.subjects.length} materias)
                </td>
            </tr>
        `;

        if (y.subjects.length === 0) {
            html += `
                <tr>
                    <td colspan="${visibleAreas.length + 1}" class="p-3 text-slate-400 italic text-center">
                        Sin materias asignadas aún en ${y.year_level}° año. Utiliza "➕ Nueva Materia" para agregar.
                    </td>
                </tr>
            `;
        }

        y.subjects.forEach(s => {
            html += `<tr class="hover:bg-slate-50/60 transition">`;
            html += `
                <td class="p-2.5">
                    <div class="font-bold text-slate-900">${s.name}</div>
                    <div class="text-[10px] text-slate-500 font-mono">${s.code} · Semestre ${s.semester}</div>
                </td>
            `;

            visibleAreas.forEach(a => {
                const cell = s.areas_map[a.id] || { active: false, weight: 1.0, is_primary: true };
                const isActive = cell.active;
                const isPrimary = cell.is_primary;
                const weightPct = Math.round((cell.weight || 1.0) * 100);

                let cellContent = '';
                if (isActive) {
                    const tagBadge = isPrimary ? 'P' : 'S';
                    const tagClass = isPrimary ? 'bg-blue-600 text-white' : 'bg-slate-600 text-white';

                    cellContent = `
                        <div class="inline-flex items-center space-x-1.5 bg-blue-50 border border-blue-200 rounded-lg p-1.5 shadow-xs">
                            <button type="button" 
                                    onclick="toggleMatrixCell(${s.subject_id}, ${a.id}, true, ${cell.weight}, ${isPrimary})"
                                    class="text-[11px] font-bold text-blue-800 hover:text-blue-900 flex items-center space-x-1 cursor-pointer"
                                    title="Clic para desactivar vinculación">
                                <span>✓</span>
                                <span>${weightPct}%</span>
                            </button>
                            <span class="text-[9px] font-extrabold px-1 rounded ${tagClass}" title="${isPrimary ? 'Área Principal' : 'Área Secundaria'}">${tagBadge}</span>
                            <button type="button" 
                                    onclick="openModalEditCellWeight(${s.subject_id}, '${s.name.replace(/'/g, "\\'")}', ${a.id}, '${a.name.replace(/'/g, "\\'")}', ${isPrimary}, ${weightPct})"
                                    class="text-slate-400 hover:text-slate-700 text-xs px-0.5" 
                                    title="Editar ponderación y jerarquía">
                                ⚙️
                            </button>
                        </div>
                    `;
                } else {
                    cellContent = `
                        <button type="button" 
                                onclick="toggleMatrixCell(${s.subject_id}, ${a.id}, false, 1.0, true)"
                                class="w-full py-1.5 px-2 rounded-lg border border-dashed border-slate-200 text-slate-300 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/50 text-[11px] transition cursor-pointer font-bold"
                                title="Clic para articular con esta área">
                            +
                        </button>
                    `;
                }

                html += `<td class="p-2 text-center border-l border-slate-200 align-middle">${cellContent}</td>`;
            });

            html += `</tr>`;
        });
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
}

window.toggleMatrixOnlyActive = function(checked) {
    window.matrixOnlyActive = checked;
    if (matrixCurrentData) renderCurrentCurriculumView(matrixCurrentData);
};

window.removeMatrixCustomColumn = function(areaId) {
    const selCareer = document.getElementById('matrixCareerSelect');
    const careerId = selCareer?.value ? String(selCareer.value) : 'default';
    if (window.matrixCustomColumns[careerId]) {
        window.matrixCustomColumns[careerId].delete(Number(areaId));
    }
    if (matrixCurrentData) renderCurrentCurriculumView(matrixCurrentData);
};

window.openModalAttachAreaColumn = function() {
    if (!matrixCurrentData) return;
    const allAreas = matrixCurrentData.epistemic_areas || [];
    const selCareer = document.getElementById('matrixCareerSelect');
    const careerId = selCareer?.value ? String(selCareer.value) : 'default';
    const customIds = window.matrixCustomColumns[careerId] || new Set();

    const activeAreaIds = new Set();
    (matrixCurrentData.years || []).forEach(y => {
        (y.subjects || []).forEach(s => {
            Object.keys(s.areas_map || {}).forEach(aid => {
                if (s.areas_map[aid] && s.areas_map[aid].active) {
                    activeAreaIds.add(Number(aid));
                }
            });
        });
    });

    const visibleIds = window.matrixOnlyActive
        ? new Set([...activeAreaIds, ...customIds])
        : new Set(allAreas.map(a => a.id));

    const candidateAreas = allAreas.filter(a => !visibleIds.has(a.id));
    window.candidateAreasForAttach = candidateAreas;

    renderAttachAreaCandidates(candidateAreas);

    const input = document.getElementById('inputSearchAttachArea');
    if (input) input.value = '';

    const modal = document.getElementById('modalAttachAreaColumn');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalAttachAreaColumn = function() {
    const modal = document.getElementById('modalAttachAreaColumn');
    if (modal) modal.classList.add('hidden');
};

function renderAttachAreaCandidates(areas) {
    const list = document.getElementById('listAttachAvailableAreas');
    if (!list) return;

    if (!areas || areas.length === 0) {
        list.innerHTML = `<span class="text-xs text-slate-400 block p-6 text-center italic">Todas las áreas del catálogo ya están visibles como columnas en esta carrera.</span>`;
        return;
    }

    list.innerHTML = areas.map(a => `
        <div class="flex items-center justify-between p-2.5 hover:bg-indigo-50/60 rounded-lg transition cursor-pointer group" onclick="addMatrixAreaColumn(${a.id})">
            <div class="flex items-center space-x-2.5">
                <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${a.color_hex}"></span>
                <div>
                    <span class="text-xs font-bold text-slate-800 group-hover:text-indigo-900">${a.name}</span>
                    ${a.description ? `<p class="text-[10px] text-slate-400 line-clamp-1">${a.description}</p>` : ''}
                </div>
            </div>
            <button type="button" class="px-2.5 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-100 group-hover:bg-indigo-600 group-hover:text-white rounded-lg transition">
                + Agregar Columna
            </button>
        </div>
    `).join('');
}

window.filterAttachAreaList = function(query) {
    const q = (query || '').toLowerCase().trim();
    const all = window.candidateAreasForAttach || [];
    const filtered = q ? all.filter(a => a.name.toLowerCase().includes(q)) : all;
    renderAttachAreaCandidates(filtered);
};

window.addMatrixAreaColumn = function(areaId) {
    const selCareer = document.getElementById('matrixCareerSelect');
    const careerId = selCareer?.value ? String(selCareer.value) : 'default';
    if (!window.matrixCustomColumns[careerId]) {
        window.matrixCustomColumns[careerId] = new Set();
    }
    window.matrixCustomColumns[careerId].add(Number(areaId));
    closeModalAttachAreaColumn();
    if (matrixCurrentData) renderCurrentCurriculumView(matrixCurrentData);
};

// =========================================================================
// 1. VISTA INSPECTOR LATERAL ("MASTER-DETAIL" / DRAWER)
// =========================================================================

function renderInspectorView(data) {
    const container = document.getElementById('structureMatrixContainer');
    if (!container) return;

    const allAreas = data.epistemic_areas || [];
    const years = data.years || [];

    const allSubjects = [];
    years.forEach(y => {
        (y.subjects || []).forEach(s => allSubjects.push({ ...s, year_level: y.year_level }));
    });

    if (allSubjects.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400">Sin asignaturas registradas en este plan.</div>`;
        return;
    }

    if (!window.inspectorSelectedSubjectId || !allSubjects.some(s => s.subject_id === window.inspectorSelectedSubjectId)) {
        window.inspectorSelectedSubjectId = allSubjects[0].subject_id;
    }

    const currentSub = allSubjects.find(s => s.subject_id === window.inspectorSelectedSubjectId) || allSubjects[0];

    const subAreas = [];
    Object.keys(currentSub.areas_map || {}).forEach(aid => {
        const cell = currentSub.areas_map[aid];
        if (cell && cell.active) {
            const areaObj = allAreas.find(a => a.id === Number(aid)) || { id: Number(aid), name: `Área ${aid}`, color_hex: '#3B82F6' };
            subAreas.push({
                ...areaObj,
                weight: cell.weight || 1.0,
                weightPct: Math.round((cell.weight || 1.0) * 100),
                is_primary: !!cell.is_primary
            });
        }
    });

    const primaryArea = subAreas.find(a => a.is_primary);
    const secondaryAreas = subAreas.filter(a => !a.is_primary);
    const linkedAreaIds = new Set(subAreas.map(a => a.id));
    const availableToAdd = allAreas.filter(a => !linkedAreaIds.has(a.id));

    let html = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 p-2">
            <!-- Columna Izquierda: Lista Maestra de Asignaturas agrupadas por año (7 cols) -->
            <div class="lg:col-span-7 space-y-4 max-h-[720px] overflow-y-auto pr-2">
    `;

    years.forEach(y => {
        html += `
            <div class="space-y-2">
                <div class="flex items-center justify-between text-xs font-bold text-slate-700 bg-slate-100/90 px-3 py-1.5 rounded-lg border border-slate-200">
                    <span>📅 ${y.year_level}° Año del Plan</span>
                    <span class="text-slate-500 font-normal">${y.subjects.length} materias</span>
                </div>
                <div class="space-y-1.5">
        `;

        y.subjects.forEach(s => {
            const isSel = s.subject_id === currentSub.subject_id;
            const activeTags = [];
            Object.keys(s.areas_map || {}).forEach(aid => {
                const c = s.areas_map[aid];
                if (c && c.active) {
                    const a = allAreas.find(ar => ar.id === Number(aid));
                    if (a) activeTags.push(a);
                }
            });

            html += `
                <div onclick="selectInspectorSubject(${s.subject_id})" 
                     class="p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                         isSel 
                         ? 'bg-blue-50/90 border-blue-400 shadow-xs ring-2 ring-blue-200' 
                         : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                     }">
                    <div class="min-w-0">
                        <div class="flex items-center space-x-2">
                            <span class="font-bold text-xs ${isSel ? 'text-blue-900' : 'text-slate-900'} truncate">${s.name}</span>
                            <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">${s.code}</span>
                        </div>
                        <div class="flex items-center flex-wrap gap-1 mt-1.5">
                            ${activeTags.length > 0 ? activeTags.map(t => `
                                <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-slate-200 text-slate-700 shadow-2xs">
                                    <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${t.color_hex}"></span>
                                    <span>${t.name}</span>
                                </span>
                            `).join('') : '<span class="text-[10px] text-slate-400 italic">Sin áreas articuladas</span>'}
                        </div>
                    </div>
                    <div class="text-right shrink-0">
                        <span class="text-[11px] font-semibold ${isSel ? 'text-blue-600 font-bold' : 'text-slate-400'}">
                            ${isSel ? '● Editando' : 'Ver ficha →'}
                        </span>
                    </div>
                </div>
            `;
        });

        html += `</div></div>`;
    });

    html += `
            </div>

            <!-- Columna Derecha: Inspector / Ficha Técnica (5 cols) -->
            <div class="lg:col-span-5">
                <div class="sticky top-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-5">
                    <div class="border-b border-slate-100 pb-3">
                        <div class="flex items-center justify-between">
                            <span class="text-[11px] font-bold text-blue-600 uppercase tracking-wider">Ficha Curricular</span>
                            <span class="text-xs text-slate-400 font-mono">${currentSub.code} · Semestre ${currentSub.semester}</span>
                        </div>
                        <h3 class="text-base font-extrabold text-slate-900 mt-1">${currentSub.name}</h3>
                        <p class="text-xs text-slate-500">Plan de Estudios · ${currentSub.year_level}° Año</p>
                    </div>

                    <!-- Área Principal -->
                    <div>
                        <label class="block text-xs font-bold text-slate-800 mb-1 flex items-center justify-between">
                            <span>Área Epistémica Principal</span>
                            <span class="text-[10px] text-blue-600 font-semibold bg-blue-50 px-1.5 py-0.5 rounded">100% Carga</span>
                        </label>
                        <select onchange="changeInspectorPrimaryArea(${currentSub.subject_id}, this.value)" 
                                class="w-full text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500">
                            <option value="">-- Sin Área Principal --</option>
                            ${allAreas.map(a => `
                                <option value="${a.id}" ${primaryArea && primaryArea.id === a.id ? 'selected' : ''}>
                                    ${a.name}
                                </option>
                            `).join('')}
                        </select>
                    </div>

                    <!-- Áreas Secundarias con Sliders -->
                    <div class="space-y-3">
                        <label class="block text-xs font-bold text-slate-800">
                            Áreas Secundarias Transversales (${secondaryAreas.length})
                        </label>
                        ${secondaryAreas.length > 0 ? `
                            <div class="space-y-2.5">
                                ${secondaryAreas.map(sec => `
                                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                                        <div class="flex items-center justify-between">
                                            <div class="flex items-center space-x-1.5">
                                                <span class="w-2.5 h-2.5 rounded-full" style="background-color: ${sec.color_hex}"></span>
                                                <span class="text-xs font-bold text-slate-800">${sec.name}</span>
                                            </div>
                                            <div class="flex items-center space-x-2">
                                                <span id="lblWeight_${currentSub.subject_id}_${sec.id}" class="text-xs font-mono font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded">
                                                    ${sec.weightPct}%
                                                </span>
                                                <button type="button" 
                                                        onclick="unlinkInspectorArea(${currentSub.subject_id}, ${sec.id})" 
                                                        class="text-slate-400 hover:text-rose-600 text-xs px-1" 
                                                        title="Desvincular área secundaria">✕</button>
                                            </div>
                                        </div>
                                        <div class="flex items-center space-x-2">
                                            <input type="range" min="10" max="100" step="5" value="${sec.weightPct}" 
                                                   oninput="document.getElementById('lblWeight_${currentSub.subject_id}_${sec.id}').textContent = this.value + '%'"
                                                   onchange="updateInspectorSecondaryWeight(${currentSub.subject_id}, ${sec.id}, this.value)"
                                                   class="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600">
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        ` : `
                            <p class="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-dashed border-slate-200 text-center">
                                Sin áreas secundarias asignadas.
                            </p>
                        `}
                    </div>

                    <!-- Vincular Nueva Área -->
                    <div class="pt-3 border-t border-slate-100">
                        <label class="block text-xs font-semibold text-slate-700 mb-1.5">+ Vincular Área Adicional:</label>
                        <div class="flex items-center gap-2">
                            <select id="selAddInspectorArea_${currentSub.subject_id}" class="text-xs bg-slate-50 border border-slate-300 rounded-xl p-2 flex-1 focus:ring-2 focus:ring-indigo-500">
                                <option value="">Selecciona del catálogo...</option>
                                ${availableToAdd.map(a => `
                                    <option value="${a.id}">${a.name}</option>
                                `).join('')}
                            </select>
                            <button type="button" 
                                    onclick="addInspectorSecondaryArea(${currentSub.subject_id})" 
                                    class="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition shadow-xs shrink-0">
                                + Vincular
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    container.innerHTML = html;
}

window.selectInspectorSubject = function(subjectId) {
    window.inspectorSelectedSubjectId = subjectId;
    if (matrixCurrentData) renderInspectorView(matrixCurrentData);
};

window.changeInspectorPrimaryArea = async function(subjectId, newAreaId) {
    if (!matrixCurrentData) return;
    if (newAreaId) {
        await toggleMatrixCell(subjectId, Number(newAreaId), false, 1.0, true);
    }
};

window.updateInspectorSecondaryWeight = async function(subjectId, areaId, weightVal) {
    const w = parseFloat(weightVal) / 100.0;
    try {
        const res = await fetch('/api/v2/curriculum/structure-matrix/cell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                subject_id: subjectId,
                epistemic_area_id: areaId,
                active: true,
                weight: w,
                is_primary: false
            })
        });
        if (!res.ok) throw new Error('Error al actualizar ponderación');
        await loadStructureMatrixData();
        const initialCareerId = getActiveMatrixCareerId();
        if (initialCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(initialCareerId);
        }
    } catch (err) {
        console.error(err);
    }
};

window.unlinkInspectorArea = async function(subjectId, areaId) {
    await toggleMatrixCell(subjectId, areaId, true, 1.0, false);
};

window.addInspectorSecondaryArea = async function(subjectId) {
    const sel = document.getElementById(`selAddInspectorArea_${subjectId}`);
    if (!sel || !sel.value) return;
    const areaId = Number(sel.value);
    await toggleMatrixCell(subjectId, areaId, false, 0.5, false);
};

// =========================================================================
// 2. VISTA INVERSA POR EJE EPISTÉMICO ("PERSPECTIVA DE COMPETENCIAS")
// =========================================================================

function renderByAreaView(data) {
    const container = document.getElementById('structureMatrixContainer');
    if (!container) return;

    const allAreas = data.epistemic_areas || [];
    const years = data.years || [];

    const allSubjects = [];
    years.forEach(y => {
        (y.subjects || []).forEach(s => allSubjects.push({ ...s, year_level: y.year_level }));
    });

    const areaProfiles = [];
    allAreas.forEach(a => {
        const linked = [];
        years.forEach(y => {
            (y.subjects || []).forEach(s => {
                const cell = s.areas_map ? s.areas_map[a.id] : null;
                if (cell && cell.active) {
                    linked.push({
                        ...s,
                        year_level: y.year_level,
                        is_primary: !!cell.is_primary,
                        weightPct: Math.round((cell.weight || 1.0) * 100)
                    });
                }
            });
        });
        if (linked.length > 0 || !window.matrixOnlyActive) {
            areaProfiles.push({
                ...a,
                linked
            });
        }
    });

    if (areaProfiles.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400">Sin áreas con materias asignadas en esta carrera.</div>`;
        return;
    }

    let html = `
        <div class="space-y-4 p-3">
            <div class="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2">
                <span>Ejes Epistémicos presentes en el plan: <strong>${areaProfiles.filter(ap => ap.linked.length > 0).length}</strong> de ${allAreas.length}</span>
                <span class="text-[11px] text-slate-400">Permite auditar la continuidad formativa longitudinal de cada competencia.</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
    `;

    areaProfiles.forEach(ap => {
        const yearsPresent = [...new Set(ap.linked.map(s => s.year_level))].sort((a,b) => a-b);
        const hasGap = yearsPresent.length >= 2 && yearsPresent.some((y, i) => i > 0 && y - yearsPresent[i-1] > 1);

        html += `
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 hover:border-slate-300 transition">
                <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div class="flex items-center space-x-2">
                        <span class="w-3.5 h-3.5 rounded-full shrink-0" style="background-color: ${ap.color_hex}"></span>
                        <div>
                            <h4 class="text-xs font-extrabold text-slate-900">${ap.name}</h4>
                            ${ap.description ? `<p class="text-[10px] text-slate-400 line-clamp-1">${ap.description}</p>` : ''}
                        </div>
                    </div>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        ap.linked.length > 0 ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-slate-100 text-slate-400'
                    }">
                        ${ap.linked.length} materias
                    </span>
                </div>

                ${hasGap ? `
                    <div class="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium flex items-center space-x-1.5">
                        <span>⚠️</span>
                        <span>Discontinuidad curricular detectada entre años de cursada.</span>
                    </div>
                ` : ''}

                <!-- Lista de Materias en el Eje -->
                <div class="space-y-1.5">
                    ${ap.linked.length > 0 ? ap.linked.map(s => `
                        <div class="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs hover:bg-slate-100 transition">
                            <div class="flex items-center space-x-2 min-w-0">
                                <span class="px-1.5 py-0.5 rounded bg-white text-slate-700 font-bold text-[10px] border border-slate-200 shrink-0">
                                    ${s.year_level}° Año
                                </span>
                                <span class="font-semibold text-slate-800 truncate text-[11px]">${s.name}</span>
                            </div>
                            <div class="flex items-center space-x-2 shrink-0">
                                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    s.is_primary ? 'bg-blue-600 text-white' : 'bg-slate-600 text-white'
                                }">
                                    ${s.is_primary ? 'Principal' : 'Secundaria'} · ${s.weightPct}%
                                </span>
                                <button type="button" 
                                        onclick="toggleMatrixCell(${s.subject_id}, ${ap.id}, true, 1.0, ${s.is_primary})" 
                                        class="text-slate-400 hover:text-rose-600 text-xs px-1" 
                                        title="Desvincular materia de este eje">✕</button>
                            </div>
                        </div>
                    `).join('') : `
                        <p class="text-xs text-slate-400 italic p-3 text-center bg-slate-50 rounded-xl">
                            Sin materias articuladas en esta carrera.
                        </p>
                    `}
                </div>

                <!-- Footer rápido: Vincular otra materia -->
                <div class="pt-2 border-t border-slate-100 flex items-center gap-1.5">
                    <select id="selLinkSub_${ap.id}" class="text-[11px] bg-slate-50 border border-slate-300 rounded-lg p-1.5 flex-1 focus:ring-1 focus:ring-blue-500">
                        <option value="">+ Vincular otra materia a este eje...</option>
                        ${allSubjects.filter(s => !ap.linked.some(ls => ls.subject_id === s.subject_id)).map(s => `
                            <option value="${s.subject_id}">${s.year_level}° Año - ${s.name} (${s.code})</option>
                        `).join('')}
                    </select>
                    <button type="button" 
                            onclick="linkSubjectToArea(${ap.id})" 
                            class="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-lg border border-blue-200 transition">
                        + Unir
                    </button>
                </div>
            </div>
        `;
    });

    html += `</div></div>`;
    container.innerHTML = html;
}

window.linkSubjectToArea = async function(areaId) {
    const sel = document.getElementById(`selLinkSub_${areaId}`);
    if (!sel || !sel.value) return;
    const subjectId = Number(sel.value);
    await toggleMatrixCell(subjectId, areaId, false, 1.0, true);
};

// =========================================================================
// 3. TABLERO MODULAR DE BLOQUES POR AÑO (KANBAN CURRICULAR)
// =========================================================================

function renderKanbanView(data) {
    const container = document.getElementById('structureMatrixContainer');
    if (!container) return;

    const allAreas = data.epistemic_areas || [];
    const years = data.years || [];

    let html = `
        <div class="p-3 overflow-x-auto">
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 min-w-[1100px]">
    `;

    years.forEach(y => {
        html += `
            <div class="bg-slate-50/70 border border-slate-200 rounded-2xl p-3 flex flex-col space-y-3">
                <div class="flex items-center justify-between border-b border-slate-200 pb-2 px-1">
                    <h4 class="text-xs font-extrabold text-slate-800 flex items-center space-x-1.5">
                        <span>📅</span>
                        <span>${y.year_level}° Año</span>
                    </h4>
                    <span class="px-2 py-0.5 rounded-full bg-white text-slate-600 text-[10px] font-bold border border-slate-200">
                        ${y.subjects.length} materias
                    </span>
                </div>

                <div class="space-y-2.5 flex-1">
        `;

        if (y.subjects.length === 0) {
            html += `<p class="text-xs text-slate-400 italic p-4 text-center">Sin asignaturas.</p>`;
        }

        y.subjects.forEach(s => {
            const activeTags = [];
            Object.keys(s.areas_map || {}).forEach(aid => {
                const c = s.areas_map[aid];
                if (c && c.active) {
                    const a = allAreas.find(ar => ar.id === Number(aid));
                    if (a) {
                        activeTags.push({
                            ...a,
                            is_primary: !!c.is_primary,
                            weightPct: Math.round((c.weight || 1.0) * 100)
                        });
                    }
                }
            });

            html += `
                <div class="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs hover:shadow-xs hover:border-blue-400 transition space-y-2">
                    <div class="flex items-start justify-between gap-1">
                        <span class="font-bold text-xs text-slate-900 leading-snug">${s.name}</span>
                        <span class="text-[9px] font-mono px-1 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">${s.code}</span>
                    </div>

                    <div class="flex items-center flex-wrap gap-1">
                        ${activeTags.map(t => `
                            <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold ${
                                t.is_primary ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'bg-slate-50 text-slate-700 border border-slate-200'
                            }">
                                <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${t.color_hex}"></span>
                                <span class="truncate max-w-[90px]">${t.name}</span>
                                <span class="text-[8px] opacity-75">${t.weightPct}%</span>
                            </span>
                        `).join('')}
                    </div>

                    <div class="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px]">
                        <span class="text-slate-400">Sem. ${s.semester}</span>
                        <button type="button" 
                                onclick="selectInspectorSubject(${s.subject_id}); setCurriculumViewMode('inspector');" 
                                class="text-blue-600 hover:text-blue-800 font-bold">
                            Editar Áreas ⚙️
                        </button>
                    </div>
                </div>
            `;
        });

        html += `</div></div>`;
    });

    html += `</div></div>`;
    container.innerHTML = html;
}

// =========================================================================
// 4. GRAFO DE RED INTERDISCIPLINARIA (KNOWLEDGE NETWORK GRAPH)
// =========================================================================

function renderKnowledgeGraphView(data) {
    const container = document.getElementById('structureMatrixContainer');
    if (!container) return;

    const allAreas = data.epistemic_areas || [];
    const years = data.years || [];

    const subjects = [];
    years.forEach(y => {
        (y.subjects || []).forEach(s => subjects.push({ ...s, year_level: y.year_level }));
    });

    const activeAreaMap = new Map();
    subjects.forEach(s => {
        Object.keys(s.areas_map || {}).forEach(aid => {
            const cell = s.areas_map[aid];
            if (cell && cell.active) {
                const numAid = Number(aid);
                const area = allAreas.find(a => a.id === numAid);
                if (area && !activeAreaMap.has(numAid)) {
                    activeAreaMap.set(numAid, area);
                }
            }
        });
    });

    const activeAreas = Array.from(activeAreaMap.values());

    if (activeAreas.length === 0 || subjects.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400">No hay articulaciones activas para graficar en esta carrera.</div>`;
        return;
    }

    const svgW = 1240;
    const svgH = Math.max(680, Math.max(activeAreas.length, subjects.length) * 26 + 100);

    const areaStep = (svgH - 100) / Math.max(1, activeAreas.length - 1 || 1);
    const areaCoords = {};
    activeAreas.forEach((a, i) => {
        areaCoords[a.id] = {
            x: 320,
            y: 50 + i * areaStep,
            name: a.name,
            color: a.color_hex
        };
    });

    const subjStep = (svgH - 100) / Math.max(1, subjects.length - 1 || 1);
    const subjCoords = {};
    subjects.forEach((s, i) => {
        subjCoords[s.subject_id] = {
            x: 880,
            y: 50 + i * subjStep,
            name: s.name,
            code: s.code,
            year: s.year_level
        };
    });

    const links = [];
    subjects.forEach(s => {
        Object.keys(s.areas_map || {}).forEach(aid => {
            const cell = s.areas_map[aid];
            const numAid = Number(aid);
            if (cell && cell.active && areaCoords[numAid]) {
                links.push({
                    areaId: numAid,
                    subjId: s.subject_id,
                    isPrimary: !!cell.is_primary,
                    weight: cell.weight || 1.0,
                    color: areaCoords[numAid].color
                });
            }
        });
    });

    let svg = `
        <div class="p-3 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <div class="flex items-center space-x-3">
                    <span class="font-bold text-slate-700">Red Curricular Interdisciplinaria</span>
                    <span class="text-blue-600 font-semibold">● ${activeAreas.length} Ejes Epistémicos</span>
                    <span class="text-slate-600 font-semibold">● ${subjects.length} Asignaturas</span>
                    <span class="text-indigo-600 font-semibold">● ${links.length} Conexiones</span>
                </div>
                <div class="text-[11px] text-slate-400">Pasa el cursor por cualquier nodo o línea para aislar su red</div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-2xs">
                <svg id="svgCurriculumGraph" viewBox="0 0 ${svgW} ${svgH}" class="w-full min-w-[960px] h-auto select-none font-sans text-xs">
                    <!-- Líneas / Conectores Bezier -->
                    <g id="graphLinksGroup">
                        ${links.map((lnk, idx) => {
                            const p1 = areaCoords[lnk.areaId];
                            const p2 = subjCoords[lnk.subjId];
                            const cx1 = p1.x + (p2.x - p1.x) * 0.45;
                            const cx2 = p1.x + (p2.x - p1.x) * 0.55;
                            const d = `M ${p1.x} ${p1.y} C ${cx1} ${p1.y}, ${cx2} ${p2.y}, ${p2.x} ${p2.y}`;
                            const strokeWidth = lnk.isPrimary ? 2.5 : 1.2;
                            const strokeDash = lnk.isPrimary ? 'none' : '4 3';
                            return `
                                <path id="glink_${idx}"
                                      data-area="${lnk.areaId}" 
                                      data-subj="${lnk.subjId}" 
                                      d="${d}" 
                                      fill="none" 
                                      stroke="${lnk.color}" 
                                      stroke-width="${strokeWidth}" 
                                      stroke-dasharray="${strokeDash}" 
                                      stroke-opacity="0.45" 
                                      class="transition-all duration-200 hover:stroke-opacity-100 hover:stroke-width-[3.5] cursor-pointer"/>
                            `;
                        }).join('')}
                    </g>

                    <!-- Nodos de Áreas Epistémicas (Izquierda con margen amplio para texto completo) -->
                    <g id="graphAreasGroup">
                        ${activeAreas.map(a => {
                            const p = areaCoords[a.id];
                            return `
                                <g class="cursor-pointer group transition-all" 
                                   onmouseenter="highlightGraphNode('area', ${a.id})" 
                                   onmouseleave="resetGraphHighlight()">
                                    <circle cx="${p.x}" cy="${p.y}" r="7" fill="${p.color}" stroke="#fff" stroke-width="2" class="group-hover:r-9 transition-all"/>
                                    <text x="${p.x - 16}" y="${p.y + 4}" text-anchor="end" font-size="11" font-weight="700" fill="#1E293B" class="group-hover:fill-blue-600 transition-colors">
                                        ${p.name}
                                    </text>
                                </g>
                            `;
                        }).join('')}
                    </g>

                    <!-- Nodos de Asignaturas (Derecha) -->
                    <g id="graphSubjectsGroup">
                        ${subjects.map(s => {
                            const p = subjCoords[s.subject_id];
                            return `
                                <g class="cursor-pointer group transition-all" 
                                   onmouseenter="highlightGraphNode('subj', ${s.subject_id})" 
                                   onmouseleave="resetGraphHighlight()">
                                    <circle cx="${p.x}" cy="${p.y}" r="5.5" fill="#3B82F6" stroke="#fff" stroke-width="2" class="group-hover:r-7 transition-all"/>
                                    <text x="${p.x + 16}" y="${p.y + 4}" text-anchor="start" font-size="10.5" font-weight="600" fill="#334155" class="group-hover:fill-blue-600 transition-colors">
                                        <tspan fill="#64748B" font-weight="bold">[${p.year}°A]</tspan> ${p.name}
                                    </text>
                                </g>
                            `;
                        }).join('')}
                    </g>
                </svg>
            </div>
            <div id="lblGraphInspectorStatus" class="text-xs text-slate-500 italic p-2 text-center bg-slate-50 rounded-xl">
                Línea continua: Área Principal (100% de carga) · Línea punteada: Área Secundaria
            </div>
        </div>
    `;

    container.innerHTML = svg;
}

window.highlightGraphNode = function(type, id) {
    const svg = document.getElementById('svgCurriculumGraph');
    if (!svg) return;
    const paths = svg.querySelectorAll('#graphLinksGroup path');
    paths.forEach(p => {
        const aid = Number(p.getAttribute('data-area'));
        const sid = Number(p.getAttribute('data-subj'));
        if ((type === 'area' && aid === id) || (type === 'subj' && sid === id)) {
            p.setAttribute('stroke-opacity', '1');
            p.setAttribute('stroke-width', '3.5');
        } else {
            p.setAttribute('stroke-opacity', '0.08');
        }
    });
};

window.resetGraphHighlight = function() {
    const svg = document.getElementById('svgCurriculumGraph');
    if (!svg) return;
    const paths = svg.querySelectorAll('#graphLinksGroup path');
    paths.forEach(p => {
        p.setAttribute('stroke-opacity', '0.45');
        p.setAttribute('stroke-width', '2');
    });
};

// =========================================================================
// 5. DIAGRAMA DE FLUJO ALUVIAL (SANKEY / ALLUVIAL CURRICULAR)
// =========================================================================

function renderSankeyAlluvialView(data) {
    const container = document.getElementById('structureMatrixContainer');
    if (!container) return;

    const allAreas = data.epistemic_areas || [];
    const years = data.years || [];

    // Detectar años reales del plan de estudios de la carrera
    const distinctYears = Array.from(new Set(years.map(y => y.year_level))).sort((a,b) => a - b);
    const activeYears = distinctYears.length > 0 ? distinctYears : [1, 2, 3, 4, 5];

    // Recolectar materias por cada (areaId, yearLevel) para visualización completa y desplegable
    const areaStats = {};
    const yearTotals = {};
    const streamSubjects = {}; // key: `${areaId}_${yearLevel}` -> array of { name, code }

    years.forEach(y => {
        yearTotals[y.year_level] = (y.subjects || []).length || 1;
        (y.subjects || []).forEach(s => {
            Object.keys(s.areas_map || {}).forEach(aid => {
                const cell = s.areas_map[aid];
                if (cell && cell.active) {
                    const numAid = Number(aid);
                    if (!areaStats[numAid]) {
                        const area = allAreas.find(a => a.id === numAid) || { id: numAid, name: `Área ${numAid}`, color_hex: '#3B82F6' };
                        areaStats[numAid] = {
                            ...area,
                            totalCount: 0,
                            byYear: {},
                            subjectsByYear: {}
                        };
                        activeYears.forEach(yl => {
                            areaStats[numAid].byYear[yl] = 0;
                            areaStats[numAid].subjectsByYear[yl] = [];
                        });
                    }
                    areaStats[numAid].totalCount += 1;
                    areaStats[numAid].byYear[y.year_level] = (areaStats[numAid].byYear[y.year_level] || 0) + 1;
                    if (!areaStats[numAid].subjectsByYear[y.year_level]) {
                        areaStats[numAid].subjectsByYear[y.year_level] = [];
                    }
                    areaStats[numAid].subjectsByYear[y.year_level].push(s);

                    const key = `${numAid}_${y.year_level}`;
                    if (!streamSubjects[key]) streamSubjects[key] = [];
                    streamSubjects[key].push(s.name);
                }
            });
        });
    });

    const activeAreas = Object.values(areaStats).sort((a,b) => b.totalCount - a.totalCount);

    if (activeAreas.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400">Sin datos de articulación para el diagrama aluvial en esta carrera.</div>`;
        return;
    }

    // 1. Posicionamiento vertical exacto de las Áreas a la izquierda (nunca se desborda)
    const svgW = 1420;
    const leftX = 420; // 420px de margen izquierdo: garantiza que etiquetas de 50+ caracteres no se recorten
    let curAreaY = 65;

    activeAreas.forEach(a => {
        // Altura proporcional acotada para cada área
        const aH = Math.max(22, Math.min(60, 20 + a.totalCount * 5));
        a.y1 = curAreaY;
        a.y2 = curAreaY + aH;
        curAreaY += aH + 10; // Espaciado vertical armónico
    });
    const totalLeftSpan = curAreaY - 65;

    // 2. Distribución horizontal y vertical exacta de las Columnas de Años a la derecha
    const yearColsX = {};
    const rightMargin = 100;
    const availableW = svgW - leftX - rightMargin;
    activeYears.forEach((yl, idx) => {
        if (activeYears.length === 1) {
            yearColsX[yl] = leftX + availableW / 2;
        } else {
            yearColsX[yl] = Math.round(leftX + 160 + idx * ((availableW - 160) / (activeYears.length - 1)));
        }
    });

    const yearNodes = {};
    let yearMaxY = 0;
    activeYears.forEach(yl => {
        const totalStreamsInYear = activeAreas.reduce((sum, a) => sum + (a.byYear[yl] || 0), 0);
        // Altura del bloque del año acotada al alto de las áreas
        const blockH = Math.min(totalLeftSpan, Math.max(90, totalStreamsInYear * 22));
        const startY = 65 + (totalLeftSpan - blockH) / 2;
        yearNodes[yl] = {
            x: yearColsX[yl],
            totalStreams: totalStreamsInYear,
            blockH: blockH,
            curY: startY
        };
        if (startY + blockH > yearMaxY) yearMaxY = startY + blockH;
    });

    // 3. Altura de SVG calculada DESPUÉS de ubicar todos los elementos (Garantía Cero Desborde)
    const maxY = Math.max(curAreaY, yearMaxY);
    const svgH = Math.max(700, Math.ceil(maxY + 60));

    // 4. Generación de Cintas de Flujo Bézier suaves
    const ribbons = [];
    activeAreas.forEach(a => {
        let areaSliceY = a.y1;
        const areaH = a.y2 - a.y1;
        activeYears.forEach(yl => {
            const count = a.byYear[yl] || 0;
            if (count > 0) {
                const sliceH = (count / a.totalCount) * areaH;
                const yTarget = yearNodes[yl];
                const targetSliceH = (count / (yTarget.totalStreams || 1)) * yTarget.blockH;
                const ty1 = yTarget.curY;
                const ty2 = ty1 + targetSliceH;
                yTarget.curY += targetSliceH;

                const subNames = (streamSubjects[`${a.id}_${yl}`] || []).join(' · ');

                ribbons.push({
                    areaId: a.id,
                    areaName: a.name,
                    year: yl,
                    count,
                    color: a.color_hex,
                    x1: leftX,
                    sy1: areaSliceY,
                    sy2: areaSliceY + sliceH,
                    x2: yTarget.x,
                    ty1: ty1,
                    ty2: ty2,
                    subjectsText: subNames
                });

                areaSliceY += sliceH;
            }
        });
    });

    let svg = `
        <div class="p-3 space-y-3">
            <!-- Barra de Controles y Zoom del Diagrama Aluvial -->
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 p-3 rounded-2xl border border-slate-200 shadow-2xs">
                <div class="flex items-center space-x-2">
                    <span class="p-1.5 bg-blue-100 text-blue-800 rounded-lg font-bold text-sm">🌊</span>
                    <div>
                        <h4 class="font-extrabold text-slate-800 text-sm">Diagrama Aluvial de Distribución y Flujo Curricular</h4>
                        <p class="text-[11px] text-slate-500">Mapeo del flujo longitudinal de competencias y densidad formativa año a año</p>
                    </div>
                </div>

                <!-- Botonera de visualización y zoom -->
                <div class="flex flex-wrap items-center gap-1.5">
                    <span class="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-xs mr-1">
                        ${activeAreas.length} Ejes Activos
                    </span>

                    <button type="button" 
                            onclick="setAlluvialZoom('fit')" 
                            title="Ajusta todo el gráfico a la ventana sin scroll"
                            class="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-lg border border-slate-300 shadow-2xs transition flex items-center space-x-1 cursor-pointer">
                        <span>⤢</span>
                        <span>Ajustar Todo</span>
                    </button>

                    <button type="button" 
                            onclick="setAlluvialZoom('scroll')" 
                            title="Ver en tamaño original 1:1 con scroll libre"
                            class="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-lg border border-slate-300 shadow-2xs transition flex items-center space-x-1 cursor-pointer">
                        <span>↔</span>
                        <span>Tamaño 1:1</span>
                    </button>

                    <div class="flex items-center bg-white border border-slate-300 rounded-lg shadow-2xs overflow-hidden">
                        <button type="button" onclick="setAlluvialZoom('zoomOut')" title="Reducir tamaño" class="px-2 py-1.5 hover:bg-slate-100 text-slate-600 font-bold text-xs border-r border-slate-200 cursor-pointer">🔍 -</button>
                        <button type="button" onclick="setAlluvialZoom('zoomIn')" title="Aumentar tamaño" class="px-2 py-1.5 hover:bg-slate-100 text-slate-600 font-bold text-xs cursor-pointer">🔍 +</button>
                    </div>

                    <button type="button" 
                            onclick="toggleAlluvialTableDetails()" 
                            id="btnToggleAlluvialDetails"
                            class="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center space-x-1.5 cursor-pointer ml-1">
                        <span id="lblToggleAlluvialIcon">▼</span>
                        <span id="lblToggleAlluvialText">Desplegar Toda la Información</span>
                    </button>
                </div>
            </div>

            <!-- Contenedor del Lienzo con Scroll Inteligente y Cero Recortes -->
            <div id="alluvialScrollWrapper" 
                 class="w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-auto transition-all"
                 style="max-height: 74vh; min-height: 480px;">
                <svg id="alluvialSvgElement" 
                     viewBox="0 0 ${svgW} ${svgH}" 
                     class="w-full h-auto select-none font-sans text-xs block transition-all duration-200" 
                     style="min-width: 1260px;">
                    <!-- Columnas de Años (Encabezados y líneas guía) -->
                    ${activeYears.map(yl => `
                        <g>
                            <rect x="${yearColsX[yl] - 38}" y="15" width="76" height="30" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>
                            <text x="${yearColsX[yl]}" y="35" text-anchor="middle" font-weight="bold" font-size="12" fill="#0F172A">
                                ${yl}° Año
                            </text>
                            <line x1="${yearColsX[yl]}" y1="52" x2="${yearColsX[yl]}" y2="${svgH - 25}" stroke="#F1F5F9" stroke-width="2" stroke-dasharray="4 4"/>
                        </g>
                    `).join('')}

                    <!-- Ribbons / Cintas de Flujo Bézier -->
                    <g id="alluvialRibbonsGroup">
                        ${ribbons.map((r, i) => {
                            const cx1 = r.x1 + (r.x2 - r.x1) * 0.45;
                            const cx2 = r.x1 + (r.x2 - r.x1) * 0.55;
                            const d = `M ${r.x1} ${r.sy1} C ${cx1} ${r.sy1}, ${cx2} ${r.ty1}, ${r.x2} ${r.ty1} L ${r.x2} ${r.ty2} C ${cx2} ${r.ty2}, ${cx1} ${r.sy2}, ${r.x1} ${r.sy2} Z`;
                            return `
                                <path id="ribbon_${i}" 
                                      d="${d}" 
                                      fill="${r.color}" 
                                      fill-opacity="0.45" 
                                      stroke="${r.color}" 
                                      stroke-width="0.8" 
                                      class="transition-all duration-200 hover:fill-opacity-90 cursor-pointer"
                                      onmouseenter="showSankeyTooltip('${r.areaName.replace(/'/g, "\\'")}', ${r.year}, ${r.count}, '${r.subjectsText.replace(/'/g, "\\'")}')"
                                      onmouseleave="hideSankeyTooltip()"
                                      onclick="highlightAlluvialStream(${r.areaId}, ${r.year})">
                                    <title>${r.areaName} → ${r.year}° Año: ${r.count} materias (${r.subjectsText})</title>
                                </path>
                            `;
                        }).join('')}
                    </g>

                    <!-- Bloques de Áreas Epistémicas a la Izquierda (Texto completo garantizado sin recortes) -->
                    <g id="alluvialAreasGroup">
                        ${activeAreas.map(a => {
                            const displayName = a.name.length > 50 ? a.name.substring(0, 48) + '…' : a.name;
                            return `
                                <g class="cursor-pointer group" onclick="highlightAlluvialStream(${a.id})">
                                    <title>${a.name} (${a.totalCount} materias totales)</title>
                                    <rect x="${leftX - 18}" y="${a.y1}" width="18" height="${Math.max(10, a.y2 - a.y1)}" rx="4" fill="${a.color_hex}" stroke="#fff" stroke-width="1.5" class="group-hover:opacity-80"/>
                                    <text x="${leftX - 26}" 
                                          y="${a.y1 + (a.y2 - a.y1)/2 + 4.5}" 
                                          text-anchor="end" 
                                          font-size="11" 
                                          font-weight="700" 
                                          fill="#1E293B" 
                                          class="group-hover:fill-blue-600 transition-colors">
                                        ${displayName}
                                    </text>
                                </g>
                            `;
                        }).join('')}
                    </g>
                </svg>
            </div>

            <!-- Inspector de Flujo Dinámico en Vivo -->
            <div id="lblSankeyTooltip" class="text-xs text-slate-700 font-semibold p-3 text-center bg-indigo-50/80 border border-indigo-200 rounded-xl shadow-2xs transition-all">
                Pasa el cursor o haz clic sobre cualquier cinta o área para ver las materias exactas de ese flujo.
            </div>

            <!-- Desglose Completo y Desplegable de Todas las Materias de la Carrera -->
            <div id="alluvialTableDetailsContainer" class="hidden bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div class="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                        <span class="font-bold text-xs text-slate-800">📋 Desglose Exhaustivo de Asignaturas por Eje y Año</span>
                        <p class="text-[10.5px] text-slate-500">Haz clic en cualquier área del diagrama o de la lista para enfocarla</p>
                    </div>
                    <span class="text-[11px] font-bold text-indigo-700 px-2.5 py-1 bg-indigo-50 rounded-lg border border-indigo-200">
                        ${activeAreas.length} áreas articuladas
                    </span>
                </div>
                <div class="overflow-x-auto p-2">
                    <table class="w-full text-xs border-collapse min-w-[900px]">
                        <thead>
                            <tr class="bg-slate-100/70 text-slate-700 border-b border-slate-200">
                                <th class="p-2.5 text-left font-bold w-64">Área Epistémica</th>
                                <th class="p-2 text-center font-bold w-20">Total</th>
                                ${activeYears.map(yl => `
                                    <th class="p-2 text-left font-bold">${yl}° Año</th>
                                `).join('')}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${activeAreas.map(a => `
                                <tr id="alluvialRowArea_${a.id}" class="hover:bg-slate-50/80 transition">
                                    <td class="p-2.5">
                                        <div class="flex items-center space-x-2">
                                            <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${a.color_hex}"></span>
                                            <span class="font-bold text-slate-900">${a.name}</span>
                                        </div>
                                    </td>
                                    <td class="p-2 text-center font-bold text-blue-700">
                                        ${a.totalCount}
                                    </td>
                                    ${activeYears.map(yl => {
                                        const subs = a.subjectsByYear[yl] || [];
                                        return `
                                            <td class="p-2 align-top">
                                                ${subs.length > 0 ? `
                                                    <div class="space-y-1">
                                                        ${subs.map(s => `
                                                            <div class="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 text-[10.5px] font-medium leading-snug">
                                                                ${s.name} <span class="text-slate-400 font-mono text-[9px]">${s.code}</span>
                                                            </div>
                                                        `).join('')}
                                                    </div>
                                                ` : '<span class="text-slate-300 text-[11px]">-</span>'}
                                            </td>
                                        `;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `;

    container.innerHTML = svg;
}

window.setAlluvialZoom = function(mode) {
    const svg = document.getElementById('alluvialSvgElement');
    const wrap = document.getElementById('alluvialScrollWrapper');
    if (!svg || !wrap) return;

    if (mode === 'fit') {
        svg.style.minWidth = '100%';
        svg.style.width = '100%';
        wrap.style.maxHeight = 'none';
        wrap.style.overflow = 'visible';
    } else if (mode === 'scroll') {
        svg.style.minWidth = '1300px';
        svg.style.width = '100%';
        wrap.style.maxHeight = '74vh';
        wrap.style.overflow = 'auto';
    } else if (mode === 'zoomIn') {
        const curW = parseInt(svg.style.minWidth || '1260', 10);
        const newW = Math.min(2400, curW + 200);
        svg.style.minWidth = newW + 'px';
        wrap.style.maxHeight = '74vh';
        wrap.style.overflow = 'auto';
    } else if (mode === 'zoomOut') {
        const curW = parseInt(svg.style.minWidth || '1260', 10);
        const newW = Math.max(900, curW - 200);
        svg.style.minWidth = newW + 'px';
        wrap.style.maxHeight = '74vh';
        wrap.style.overflow = 'auto';
    }
};

window.showSankeyTooltip = function(areaName, year, count, subjectsText) {
    const tip = document.getElementById('lblSankeyTooltip');
    if (!tip) return;
    if (subjectsText) {
        tip.innerHTML = `🌊 Eje <strong class="text-indigo-900">${areaName}</strong> aporta <strong>${count} materia(s)</strong> en <strong>${year}° Año</strong>: <span class="font-medium text-slate-800">${subjectsText}</span>`;
    } else {
        tip.innerHTML = `🌊 Eje <strong class="text-indigo-900">${areaName}</strong> aporta <strong>${count} materia(s)</strong> en <strong>${year}° Año</strong>.`;
    }
};

window.hideSankeyTooltip = function() {
    const tip = document.getElementById('lblSankeyTooltip');
    if (tip) {
        tip.textContent = 'Pasa el cursor o haz clic sobre cualquier cinta para ver las materias exactas de ese flujo.';
    }
};

window.toggleAlluvialTableDetails = function() {
    const container = document.getElementById('alluvialTableDetailsContainer');
    const icon = document.getElementById('lblToggleAlluvialIcon');
    const text = document.getElementById('lblToggleAlluvialText');
    if (!container) return;

    if (container.classList.contains('hidden')) {
        container.classList.remove('hidden');
        if (icon) icon.textContent = '▲';
        if (text) text.textContent = 'Ocultar Desglose Completo';
    } else {
        container.classList.add('hidden');
        if (icon) icon.textContent = '▼';
        if (text) text.textContent = 'Desplegar Toda la Información';
    }
};

window.highlightAlluvialStream = function(areaId, year) {
    const container = document.getElementById('alluvialTableDetailsContainer');
    if (container && container.classList.contains('hidden')) {
        toggleAlluvialTableDetails();
    }
    const row = document.getElementById(`alluvialRowArea_${areaId}`);
    if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        row.classList.add('bg-blue-100/70');
        setTimeout(() => row.classList.remove('bg-blue-100/70'), 2000);
    }
};

/**
 * Opción A: Clic rápido para alternar (Activar/Desactivar) la celda en la matriz.
 */
window.toggleMatrixCell = async function(subjectId, areaId, currentActive, weight = 1.0, isPrimary = true) {
    try {
        const payload = {
            subject_id: subjectId,
            epistemic_area_id: areaId,
            active: !currentActive,
            weight: weight,
            is_primary: isPrimary
        };

        const res = await fetch('/api/v2/curriculum/structure-matrix/cell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al actualizar celda');
        await loadStructureMatrixData();
        const initialCareerId = getActiveMatrixCareerId();
        if (initialCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(initialCareerId);
        }
    } catch (err) {
        alert(`Error al actualizar la articulación: ${err.message}`);
    }
};

/**
 * Opción B: Abre modal para editar ponderación fina (%) y alternar Área Principal vs Secundaria.
 */
window.openModalEditCellWeight = function(subjectId, subjectName, areaId, areaName, isPrimary, weightPct) {
    activeEditCell = { subjectId, areaId };

    document.getElementById('lblEditCellSubjectName').textContent = subjectName;
    document.getElementById('lblEditCellAreaName').textContent = areaName;
    document.getElementById('rangeEditCellWeight').value = weightPct;
    document.getElementById('lblEditCellWeightDisplay').textContent = `${weightPct}%`;

    const radioPrimary = document.querySelector('input[name="editCellIsPrimary"][value="true"]');
    const radioSec = document.querySelector('input[name="editCellIsPrimary"][value="false"]');
    if (isPrimary && radioPrimary) radioPrimary.checked = true;
    else if (!isPrimary && radioSec) radioSec.checked = true;

    const modal = document.getElementById('modalEditCellWeight');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalEditCellWeight = function() {
    const modal = document.getElementById('modalEditCellWeight');
    if (modal) modal.classList.add('hidden');
    activeEditCell = null;
};

window.submitSaveCellWeight = async function() {
    if (!activeEditCell) return;
    const range = document.getElementById('rangeEditCellWeight');
    const isPrimaryVal = document.querySelector('input[name="editCellIsPrimary"]:checked')?.value === 'true';
    const weightVal = (parseInt(range?.value || 100)) / 100.0;

    try {
        const payload = {
            subject_id: activeEditCell.subjectId,
            epistemic_area_id: activeEditCell.areaId,
            active: true,
            weight: weightVal,
            is_primary: isPrimaryVal
        };

        const res = await fetch('/api/v2/curriculum/structure-matrix/cell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al guardar ponderación');
        closeModalEditCellWeight();
        await loadStructureMatrixData();
        const initialCareerId = getActiveMatrixCareerId();
        if (initialCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(initialCareerId);
        }
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

window.submitRemoveCellLink = async function() {
    if (!activeEditCell) return;
    try {
        const payload = {
            subject_id: activeEditCell.subjectId,
            epistemic_area_id: activeEditCell.areaId,
            active: false,
            weight: 1.0,
            is_primary: true
        };

        const res = await fetch('/api/v2/curriculum/structure-matrix/cell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al desvincular');
        closeModalEditCellWeight();
        await loadStructureMatrixData();
        const initialCareerId = getActiveMatrixCareerId();
        if (initialCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(initialCareerId);
        }
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

// =========================================================================
// MODALES DE ALTAS RÁPIDAS (MATERIAS, ÁREAS Y ESTRUCTURAS)
// =========================================================================

window.openModalAddSubject = function() {
    const selArea = document.getElementById('addSubjectEpistemicArea');
    if (selArea && matrixCurrentData) {
        selArea.innerHTML = '<option value="">-- Sin asignar por ahora --</option>';
        (matrixCurrentData.epistemic_areas || []).forEach(a => {
            const opt = document.createElement('option');
            opt.value = a.id;
            opt.textContent = a.name;
            selArea.appendChild(opt);
        });
    }
    const modal = document.getElementById('modalAddSubject');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalAddSubject = function() {
    const modal = document.getElementById('modalAddSubject');
    if (modal) modal.classList.add('hidden');
};

window.submitAddSubject = async function() {
    const selCareer = document.getElementById('matrixCareerSelect');
    const name = document.getElementById('addSubjectName')?.value?.trim();
    const code = document.getElementById('addSubjectCode')?.value?.trim();
    const yearLevel = parseInt(document.getElementById('addSubjectYearLevel')?.value || 1);
    const areaId = document.getElementById('addSubjectEpistemicArea')?.value;

    if (!selCareer || !name || !code) return;

    try {
        const payload = {
            career_id: parseInt(selCareer.value),
            name: name,
            code: code,
            year_level: yearLevel,
            primary_epistemic_area_id: areaId ? parseInt(areaId) : null
        };

        const res = await fetch('/api/v2/curriculum/quick-add-subject', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al crear asignatura');
        closeModalAddSubject();
        document.getElementById('formAddSubject')?.reset();
        await loadStructureMatrixData();
        const initialCareerId = getActiveMatrixCareerId();
        if (initialCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(initialCareerId);
        }
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

window.openModalAddArea = function() {
    const modal = document.getElementById('modalAddArea');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalAddArea = function() {
    const modal = document.getElementById('modalAddArea');
    if (modal) modal.classList.add('hidden');
};

window.submitAddArea = async function() {
    const name = document.getElementById('addAreaName')?.value?.trim();
    const desc = document.getElementById('addAreaDescription')?.value?.trim();
    const color = document.getElementById('addAreaColorHex')?.value || '#8B5CF6';

    if (!name) return;

    try {
        const payload = {
            name: name,
            description: desc,
            color_hex: color
        };

        const res = await fetch('/api/v2/curriculum/quick-add-area', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al crear área epistémica');
        closeModalAddArea();
        document.getElementById('formAddArea')?.reset();
        await loadStructureMatrixData();
        const initialCareerId = getActiveMatrixCareerId();
        if (initialCareerId && typeof window.loadActiveCareerSubjects === 'function') {
            await window.loadActiveCareerSubjects(initialCareerId);
        }
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

window.openModalAddStructure = async function() {
    try {
        const res = await fetch('/api/v2/departments');
        if (res.ok) {
            const depts = await res.json();
            const selDept = document.getElementById('addCareerDeptSelect');
            if (selDept) {
                selDept.innerHTML = '';
                depts.forEach(d => {
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.textContent = `${d.name} (${d.code})`;
                    selDept.appendChild(opt);
                });
            }
        }
    } catch (e) {}

    const modal = document.getElementById('modalAddStructure');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalAddStructure = function() {
    const modal = document.getElementById('modalAddStructure');
    if (modal) modal.classList.add('hidden');
};

window.switchAddStructureTab = function(type) {
    const fCareer = document.getElementById('formAddCareer');
    const fDept = document.getElementById('formAddDept');
    const tabCareer = document.getElementById('tabAddCareerBtn');
    const tabDept = document.getElementById('tabAddDeptBtn');

    if (type === 'career') {
        fCareer?.classList.remove('hidden');
        fDept?.classList.add('hidden');
        tabCareer?.classList.add('border-b-2', 'border-blue-600', 'text-blue-600');
        tabDept?.classList.remove('border-b-2', 'border-blue-600', 'text-blue-600');
    } else {
        fCareer?.classList.add('hidden');
        fDept?.classList.remove('hidden');
        tabDept?.classList.add('border-b-2', 'border-blue-600', 'text-blue-600');
        tabCareer?.classList.remove('border-b-2', 'border-blue-600', 'text-blue-600');
    }
};

window.submitAddCareer = async function() {
    const deptId = document.getElementById('addCareerDeptSelect')?.value;
    const name = document.getElementById('addCareerName')?.value?.trim();
    const code = document.getElementById('addCareerCode')?.value?.trim();
    const duration = parseInt(document.getElementById('addCareerDuration')?.value || 5);

    if (!deptId || !name || !code) return;

    try {
        const payload = {
            department_id: parseInt(deptId),
            name: name,
            code: code,
            duration_years: duration
        };

        const res = await fetch('/api/v2/curriculum/quick-add-career', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al crear carrera');
        closeModalAddStructure();
        document.getElementById('formAddCareer')?.reset();
        await initStructureMatrixTab();
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

window.submitAddDept = async function() {
    const name = document.getElementById('addDeptName')?.value?.trim();
    const code = document.getElementById('addDeptCode')?.value?.trim();
    const desc = document.getElementById('addDeptDescription')?.value?.trim();

    if (!name || !code) return;

    try {
        const payload = {
            name: name,
            code: code,
            description: desc
        };

        const res = await fetch('/api/v2/curriculum/quick-add-department', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Error al crear departamento');
        closeModalAddStructure();
        document.getElementById('formAddDept')?.reset();
        alert('Departamento creado exitosamente. Ahora puedes crear carreras asociadas.');
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

// =========================================================================
// MODAL IMPORTACIÓN MASIVA POR CSV
// =========================================================================

window.openModalImportMatrixCSV = function() {
    const modal = document.getElementById('modalImportMatrixCSV');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalImportMatrixCSV = function() {
    const modal = document.getElementById('modalImportMatrixCSV');
    if (modal) modal.classList.add('hidden');
};

window.handleMatrixCSVFileSelected = function(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        const content = e.target.result;
        const txt = document.getElementById('txtMatrixCSVInput');
        if (txt) txt.value = content;
    };
    reader.readAsText(file, 'UTF-8');
};

window.submitImportMatrixCSV = async function() {
    const txt = document.getElementById('txtMatrixCSVInput');
    const content = txt?.value?.trim();
    const btn = document.getElementById('btnSubmitImportMatrixCSV');

    if (!content || content.length < 10) {
        alert('Por favor selecciona un archivo CSV o pega el texto estructurado.');
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳ Importando y construyendo matriz...</span>';
    }

    try {
        const res = await fetch('/api/v2/curriculum/import-matrix-csv', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ csv_text: content })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Error al importar CSV');
        }

        const data = await res.json();
        alert(`¡Importación exitosa! Se procesaron y crearon ${data.imported_rows} registros curriculares.`);
        closeModalImportMatrixCSV();
        if (txt) txt.value = '';
        await initStructureMatrixTab();
    } catch (err) {
        alert(`Error en la importación: ${err.message}`);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = 'Importar Estructura';
        }
    }
};

// =========================================================================
// MÓDULO TUTOR V2: ANALÍTICAS MULTINIVEL, COMPARADOR DE COHORTES Y ROSTER
// =========================================================================

let currentAnalyticsSubView = 'heatmap';

/**
 * Conmuta entre las tres sub-vistas del panel analítico:
 * - 'heatmap': Matriz Térmica Epistémica
 * - 'cohorts': Comparador Interanual (Cohortes / Ciclos)
 * - 'roster': Roster de Estudiantes & Expedientes Formativos
 */
window.switchAnalyticsSubView = function(viewName) {
    currentAnalyticsSubView = viewName;

    const views = {
        heatmap: document.getElementById('analyticsViewHeatmap'),
        cohorts: document.getElementById('analyticsViewCohorts'),
        roster: document.getElementById('analyticsViewRoster')
    };

    const buttons = {
        heatmap: document.getElementById('btnSubAnalyticsHeatmap'),
        cohorts: document.getElementById('btnSubAnalyticsCohorts'),
        roster: document.getElementById('btnSubAnalyticsRoster')
    };

    // Ocultar todas y resetear botones
    Object.keys(views).forEach(k => {
        if (views[k]) views[k].classList.add('hidden');
        if (buttons[k]) {
            buttons[k].className = 'px-4 py-2 text-xs font-bold rounded-xl transition bg-slate-100 text-slate-700 hover:bg-slate-200 flex items-center space-x-1.5';
        }
    });

    // Activar seleccionada
    if (views[viewName]) views[viewName].classList.remove('hidden');
    if (buttons[viewName]) {
        buttons[viewName].className = 'px-4 py-2 text-xs font-bold rounded-xl transition bg-blue-600 text-white shadow-sm flex items-center space-x-1.5';
    }

    // Actualizar badge de alcance institucional
    const scopeBadge = document.getElementById('badgeAnalyticsCurrentScope');
    if (scopeBadge) {
        if (typeof v2CurrentProfile !== 'undefined' && v2CurrentProfile) {
            const roleLabels = {
                admin: 'Rectorado UNM (Institución Completa)',
                dean: `Decanato (Depto: ${v2CurrentProfile.department_id || 'Ciencias'})`,
                epistemic_coordinator: `Coord. Epistémico (${v2CurrentProfile.epistemic_area_name || 'Área Epistémica'})`,
                coordinator: `Coordinación (Carrera: ${v2CurrentProfile.career_id || 'Grado'})`,
                teacher: `Docente Cátedra (${v2CurrentProfile.full_name || 'Profesor'})`
            };
            scopeBadge.textContent = roleLabels[v2CurrentProfile.scope_role || v2CurrentProfile.role] || v2CurrentProfile.role.toUpperCase();
        } else {
            scopeBadge.textContent = 'Rectorado UNM (Institución Completa)';
        }
    }

    // Cargar datos correspondientes
    if (viewName === 'heatmap') {
        window.fetchHeatmapData();
    } else if (viewName === 'cohorts') {
        window.fetchCohortComparison();
    } else if (viewName === 'roster') {
        window.fetchStudentsRoster();
    }
};

/**
 * Consulta la comparativa interanual entre período A y período B (Cohortes o Ciclos)
 */
window.fetchCohortComparison = async function() {
    const selDim = document.getElementById('selCohortDimension');
    const selA = document.getElementById('selCohortYearA');
    const selB = document.getElementById('selCohortYearB');

    const dim = selDim ? selDim.value : 'academic_year';
    const yearA = selA ? selA.value : '2024';
    const yearB = selB ? selB.value : '2025';

    // Actualizar badges visuales
    const badgeDim = document.getElementById('lblCohortDimensionBadge');
    if (badgeDim) {
        badgeDim.textContent = dim === 'academic_year' ? 'Ciclo Lectivo de Cursada' : 'Cohorte de Ingreso';
    }

    const token = localStorage.getItem('tutor_v2_token') || '';
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
        const res = await fetch(`/api/v2/analytics/cohort-comparison?dimension=${dim}&period_a=${yearA}&period_b=${yearB}`, {
            headers: headers
        });
        if (!res.ok) throw new Error('Error al consultar comparativa de cohortes');
        const data = await res.json();
        renderCohortComparison(data);
    } catch (err) {
        console.error('Error al cargar comparativa:', err);
    }
};

/**
 * Renderiza los KPIs, el gráfico de barras comparativo y el desglose de subentidades
 */
function renderCohortComparison(data) {
    const pa = data.period_a || {};
    const pb = data.period_b || {};
    const delta = data.delta || {};

    // Indicador de alcance
    const scopeInd = document.getElementById('lblCohortScopeIndicator');
    if (scopeInd) scopeInd.textContent = data.scope_label || 'Institución Completa';

    // KPI 1: Promedio
    const scoreAEl = document.getElementById('kpiCohortScoreA');
    const scoreBEl = document.getElementById('kpiCohortScoreB');
    const scoreBadge = document.getElementById('kpiCohortDeltaScoreBadge');
    if (scoreAEl) scoreAEl.textContent = pa.avg_score !== null && pa.avg_score !== undefined ? pa.avg_score : 'S/D';
    if (scoreBEl) scoreBEl.textContent = pb.avg_score !== null && pb.avg_score !== undefined ? pb.avg_score : 'S/D';
    if (scoreBadge) {
        if (delta.score !== null && delta.score !== undefined) {
            const isPos = delta.score >= 0;
            scoreBadge.className = `mt-2 text-xs font-bold ${isPos ? 'text-emerald-600' : 'text-rose-600'}`;
            scoreBadge.textContent = `${isPos ? '▲ +' : '▼ '}${delta.score} pts vs ${pa.year_label}`;
        } else {
            scoreBadge.className = 'mt-2 text-xs font-bold text-slate-400';
            scoreBadge.textContent = 'Sin datos previos suficientes';
        }
    }

    // KPI 2: Tasa de Aprobación
    const passAEl = document.getElementById('kpiCohortPassRateA');
    const passBEl = document.getElementById('kpiCohortPassRateB');
    const passBadge = document.getElementById('kpiCohortDeltaPassRateBadge');
    if (passAEl) passAEl.textContent = pa.pass_rate !== null && pa.pass_rate !== undefined ? `${pa.pass_rate}%` : 'S/D';
    if (passBEl) passBEl.textContent = pb.pass_rate !== null && pb.pass_rate !== undefined ? `${pb.pass_rate}%` : 'S/D';
    if (passBadge) {
        if (delta.pass_rate !== null && delta.pass_rate !== undefined) {
            const isPos = delta.pass_rate >= 0;
            passBadge.className = `mt-2 text-xs font-bold ${isPos ? 'text-emerald-600' : 'text-rose-600'}`;
            passBadge.textContent = `${isPos ? '▲ +' : '▼ '}${delta.pass_rate}% vs ${pa.year_label}`;
        } else {
            passBadge.className = 'mt-2 text-xs font-bold text-slate-400';
            passBadge.textContent = 'Sin datos previos suficientes';
        }
    }

    // KPI 3: Estudiantes Evaluados
    const studAEl = document.getElementById('kpiCohortStudentsA');
    const studBEl = document.getElementById('kpiCohortStudentsB');
    const studBadge = document.getElementById('kpiCohortDeltaStudentsBadge');
    if (studAEl) studAEl.textContent = pa.total_students || 0;
    if (studBEl) studBEl.textContent = pb.total_students || 0;
    if (studBadge) {
        const diff = delta.students_diff || 0;
        const isPos = diff >= 0;
        studBadge.className = `mt-2 text-xs font-bold ${isPos ? 'text-blue-600' : 'text-slate-600'}`;
        studBadge.textContent = `${isPos ? '+' : ''}${diff} estudiantes netos`;
    }

    // KPI 4: Entregas Totales
    const attAEl = document.getElementById('kpiCohortAttemptsA');
    const attBEl = document.getElementById('kpiCohortAttemptsB');
    const attTotalEl = document.getElementById('kpiCohortTotalAttempts');
    if (attAEl) attAEl.textContent = pa.total_attempts || 0;
    if (attBEl) attBEl.textContent = pb.total_attempts || 0;
    if (attTotalEl) {
        attTotalEl.textContent = `${(pa.total_attempts || 0) + (pb.total_attempts || 0)} entregas acumuladas`;
    }

    // Render de Barras Epistémicas
    const barsContainer = document.getElementById('cohortEpistemicBarsContainer');
    if (barsContainer) {
        const areasA = pa.epistemic_areas || [];
        const areasB = pb.epistemic_areas || [];

        if (areasA.length === 0 && areasB.length === 0) {
            barsContainer.innerHTML = '<span class="text-xs text-slate-400 block text-center py-6">No hay datos de áreas epistémicas en estos períodos.</span>';
        } else {
            let html = '';
            const mapA = {};
            areasA.forEach(a => { mapA[a.id] = a; });

            areasB.forEach(b => {
                const a = mapA[b.id] || { score: null, count: 0 };
                const scoreA = a.score !== null ? a.score : 0;
                const scoreB = b.score !== null ? b.score : 0;
                const hasA = a.score !== null;
                const hasB = b.score !== null;
                const deltaScore = (hasA && hasB) ? (scoreB - scoreA).toFixed(1) : null;

                html += `
                    <div class="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div class="flex items-center justify-between text-xs">
                            <span class="font-bold text-slate-800 flex items-center space-x-1.5">
                                <span class="w-2.5 h-2.5 rounded-full" style="background-color: ${b.color_hex || '#3B82F6'};"></span>
                                <span>${b.name}</span>
                            </span>
                            <div class="flex items-center space-x-2 font-mono">
                                <span class="text-slate-500">${pa.year_label}: <strong class="text-slate-700">${hasA ? scoreA : 'S/D'}</strong></span>
                                <span class="text-slate-300">|</span>
                                <span class="text-indigo-600">${pb.year_label}: <strong class="text-indigo-700">${hasB ? scoreB : 'S/D'}</strong></span>
                                ${deltaScore !== null ? `
                                    <span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${deltaScore >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
                                        ${deltaScore >= 0 ? '+' : ''}${deltaScore}
                                    </span>
                                ` : ''}
                            </div>
                        </div>
                        <div class="space-y-1">
                            <div class="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                                <div class="bg-slate-400 h-1.5 rounded-full transition-all" style="width: ${scoreA}%"></div>
                            </div>
                            <div class="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                                <div class="h-2 rounded-full transition-all" style="width: ${scoreB}%; background-color: ${b.color_hex || '#6366F1'};"></div>
                            </div>
                        </div>
                    </div>
                `;
            });
            barsContainer.innerHTML = html;
        }
    }

    // Render de Subentidades Jerárquicas
    const subContainer = document.getElementById('cohortSubentitiesContainer');
    const subTitle = document.getElementById('lblCohortSubentitiesTitle');
    const rolePill = document.getElementById('lblCohortRolePill');

    if (rolePill) {
        const roleNames = {
            admin: 'Rectorado · Nivel Departamental',
            dean: 'Decanato · Nivel Carreras',
            epistemic_coordinator: 'Coordinación Epistémica · Nivel Transversal (Área)',
            coordinator: 'Coordinación · Nivel Asignaturas',
            teacher: 'Cátedra · Nivel Asignaturas Dictadas'
        };
        rolePill.textContent = roleNames[data.scope_role] || 'Nivel Institucional';
    }

    if (subTitle) {
        if (data.scope_role === 'admin') subTitle.textContent = 'Departamentos Académicos';
        else if (data.scope_role === 'dean') subTitle.textContent = 'Carreras del Departamento';
        else if (data.scope_role === 'epistemic_coordinator') subTitle.textContent = 'Asignaturas Transversales del Área Epistémica';
        else subTitle.textContent = 'Asignaturas y Cátedras en Alcance';
    }

    if (subContainer) {
        const subList = data.subentities_breakdown || [];
        if (subList.length === 0) {
            subContainer.innerHTML = '<span class="text-xs text-slate-400 block text-center py-8">No hay subentidades registradas para este nivel.</span>';
        } else {
            let html = '';
            subList.forEach(s => {
                const icon = s.type === 'department' ? '🏛️' : s.type === 'career' ? '🎓' : '📚';
                html += `
                    <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between hover:bg-slate-100 transition">
                        <div class="flex items-center space-x-2.5">
                            <span class="text-base">${icon}</span>
                            <div>
                                <h5 class="text-xs font-bold text-slate-800">${s.name}</h5>
                                <span class="text-[10px] text-slate-500 font-mono">${s.code || ''} · ${s.detail || ''}</span>
                            </div>
                        </div>
                        <span class="px-2 py-1 text-[10px] font-bold bg-white text-indigo-700 rounded-md border border-slate-200 shadow-2xs">Activo</span>
                    </div>
                `;
            });
            subContainer.innerHTML = html;
        }
    }
}

/**
 * Consulta el Roster de Estudiantes con métricas y alertas de riesgo
 */
window.fetchStudentsRoster = async function() {
    const txtSearch = document.getElementById('txtRosterSearch');
    const selCohort = document.getElementById('selRosterCohort');
    const selYear = document.getElementById('selRosterAcademicYear');
    const tbody = document.getElementById('rosterTableBody');

    const search = txtSearch ? txtSearch.value.trim() : '';
    const cohort = selCohort ? selCohort.value : '';
    const year = selYear ? selYear.value : '';

    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="p-8 text-center text-slate-400">Consultando nómina de estudiantes...</td></tr>';

    let url = '/api/v2/analytics/students-roster?';
    if (search) url += `search=${encodeURIComponent(search)}&`;
    if (cohort) url += `cohort_year=${cohort}&`;
    if (year) url += `academic_year=${year}&`;

    const token = localStorage.getItem('tutor_v2_token') || '';
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
        const res = await fetch(url, { headers: headers });
        if (!res.ok) throw new Error('Error al cargar nómina de estudiantes');
        const data = await res.json();
        renderStudentsRoster(data.students || []);
    } catch (err) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-rose-500">${err.message}</td></tr>`;
    }
};

/**
 * Dibuja la tabla del Roster de estudiantes
 */
function renderStudentsRoster(students) {
    const tbody = document.getElementById('rosterTableBody');
    const countBadge = document.getElementById('badgeRosterTotalCount');
    if (countBadge) countBadge.textContent = students.length;

    if (!tbody) return;

    if (students.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-8 text-center text-slate-400">No se encontraron estudiantes que coincidan con los criterios de búsqueda.</td></tr>';
        return;
    }

    let html = '';
    students.forEach(s => {
        let riskBadge = '';
        if (s.risk_status === 'sobresaliente') {
            riskBadge = '<span class="px-2.5 py-1 text-[11px] font-bold rounded-full bg-emerald-100 text-emerald-800">Sobresaliente</span>';
        } else if (s.risk_status === 'regular') {
            riskBadge = '<span class="px-2.5 py-1 text-[11px] font-bold rounded-full bg-amber-100 text-amber-800">Regular</span>';
        } else if (s.risk_status === 'en_riesgo') {
            riskBadge = '<span class="px-2.5 py-1 text-[11px] font-bold rounded-full bg-rose-100 text-rose-800">En Riesgo (&lt;60)</span>';
        } else {
            riskBadge = '<span class="px-2.5 py-1 text-[11px] font-bold rounded-full bg-slate-100 text-slate-600">Sin entregas</span>';
        }

        const scoreFormatted = s.avg_score !== null ? `${s.avg_score} pts` : '<span class="text-slate-400 font-normal">S/D</span>';

        html += `
            <tr class="border-b border-slate-100 hover:bg-slate-50/80 transition">
                <td class="p-3">
                    <span class="font-bold text-slate-800 block">${s.full_name}</span>
                    <span class="text-[10px] text-slate-400 font-mono">DNI: ${s.dni_legajo} · ${s.email}</span>
                </td>
                <td class="p-3">
                    <span class="font-semibold text-slate-700 block">${s.career_name}</span>
                    <span class="text-[10px] text-slate-500">${s.current_year_level}° Año · ${s.career_code}</span>
                </td>
                <td class="p-3 text-center font-mono font-semibold text-slate-600">${s.cohort_year}</td>
                <td class="p-3 text-center font-mono font-bold text-slate-800">${s.total_attempts}</td>
                <td class="p-3 text-center font-mono font-black text-indigo-600">${scoreFormatted}</td>
                <td class="p-3 text-center">${riskBadge}</td>
                <td class="p-3 text-right">
                    <button type="button" onclick="openStudentDossierModal(${s.student_id})" class="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl transition flex items-center space-x-1 ml-auto shadow-2xs">
                        <span>📁</span>
                        <span>Ver Expediente</span>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

/**
 * Abre el Modal de Expediente Formativo Longitudinal del estudiante
 */
window.openStudentDossierModal = async function(studentId) {
    const modal = document.getElementById('modalStudentDossier');
    if (!modal) return;

    modal.classList.remove('hidden');

    document.getElementById('dossierStudentName').textContent = 'Cargando expediente...';
    document.getElementById('dossierEpistemicAreasContainer').innerHTML = '<span class="text-xs text-slate-400 block p-4">Cargando competencias...</span>';
    document.getElementById('dossierAttemptsTimeline').innerHTML = '<span class="text-xs text-slate-400 block p-4">Cargando entregas...</span>';

    try {
        const token = localStorage.getItem('tutor_v2_token') || '';
        const headers = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch(`/api/v2/analytics/student-dossier/${studentId}`, { headers: headers });
        if (!res.ok) throw new Error('Error al consultar expediente formativo');
        const data = await res.json();
        renderStudentDossierModal(data);
    } catch (err) {
        alert(`Error al abrir expediente: ${err.message}`);
        closeStudentDossierModal();
    }
};

/**
 * Llena el Modal de Expediente Formativo con los datos del backend
 */
function renderStudentDossierModal(data) {
    const st = data.student || {};
    const sum = data.summary || {};
    const areas = data.epistemic_areas || [];
    const attempts = data.attempts || [];

    document.getElementById('dossierStudentName').textContent = st.full_name;
    document.getElementById('dossierStudentCareer').textContent = st.career_name;
    document.getElementById('dossierStudentCohort').textContent = `Cohorte ${st.cohort_year}`;
    document.getElementById('dossierStudentDni').textContent = st.dni_legajo || 'S/D';
    document.getElementById('dossierStudentEmail').textContent = st.email;

    const riskBadge = document.getElementById('dossierRiskBadge');
    if (riskBadge) {
        if (sum.global_avg === null) {
            riskBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-slate-500/20 text-slate-300 border border-slate-500/40';
            riskBadge.textContent = 'Sin entregas';
        } else if (sum.global_avg >= 80) {
            riskBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
            riskBadge.textContent = 'Sobresaliente';
        } else if (sum.global_avg >= 60) {
            riskBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40';
            riskBadge.textContent = 'Regular';
        } else {
            riskBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40';
            riskBadge.textContent = 'En Riesgo (<60%)';
        }
    }

    document.getElementById('dossierGlobalAvg').textContent = sum.global_avg !== null ? `${sum.global_avg} pts` : 'S/D';
    document.getElementById('dossierTotalAttempts').textContent = sum.total_attempts || 0;
    document.getElementById('dossierStatusLevel').textContent = `${st.status === 'regular' ? 'Regular' : 'Inactivo'} · ${st.current_year_level}° Año`;

    // Áreas Epistémicas
    const areasContainer = document.getElementById('dossierEpistemicAreasContainer');
    if (areasContainer) {
        if (areas.length === 0) {
            areasContainer.innerHTML = '<span class="text-xs text-slate-400 block p-3">No hay áreas epistémicas registradas.</span>';
        } else {
            let html = '';
            areas.forEach(a => {
                const score = a.score !== null ? a.score : 0;
                const hasScore = a.score !== null;
                html += `
                    <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                        <div class="flex items-center justify-between text-xs">
                            <span class="font-bold text-slate-800 flex items-center space-x-1.5">
                                <span class="w-2.5 h-2.5 rounded-full" style="background-color: ${a.color_hex || '#3B82F6'};"></span>
                                <span>${a.name}</span>
                            </span>
                            <span class="font-mono font-bold ${hasScore ? 'text-indigo-600' : 'text-slate-400'}">
                                ${hasScore ? score + ' pts' : 'Sin datos'}
                            </span>
                        </div>
                        <div class="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                            <div class="h-2 rounded-full transition-all" style="width: ${score}%; background-color: ${a.color_hex || '#3B82F6'};"></div>
                        </div>
                        <span class="text-[10px] text-slate-400 block">${a.attempts_count} ejercicios ponderados</span>
                    </div>
                `;
            });
            areasContainer.innerHTML = html;
        }
    }

    // Historial Cronológico de Entregas
    const timeline = document.getElementById('dossierAttemptsTimeline');
    if (timeline) {
        if (attempts.length === 0) {
            timeline.innerHTML = '<span class="text-xs text-slate-400 block p-6 text-center">Este estudiante aún no ha realizado entregas o simulaciones en la plataforma.</span>';
        } else {
            let html = '';
            attempts.forEach(att => {
                const formatLabel = att.format === 'simulacion' ? 'Simulación Interactiva' : att.format === 'problema' ? 'Problema Situado' : 'Cuestionario';
                const formatIcon = att.format === 'simulacion' ? '⚡' : att.format === 'problema' ? '🧩' : '📝';

                html += `
                    <div class="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/60 pb-2">
                            <div class="flex items-center space-x-2">
                                <span class="text-lg">${formatIcon}</span>
                                <div>
                                    <h5 class="text-xs font-bold text-slate-900">${att.activity_title}</h5>
                                    <span class="text-[10px] text-slate-500 font-medium">${formatLabel} · ${att.date} · Ciclo ${att.academic_year || 2026}</span>
                                </div>
                            </div>
                            <div class="flex items-center space-x-2">
                                <span class="px-2 py-1 text-xs font-mono font-black rounded-lg ${att.score >= 60 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
                                    Nota: ${att.score} / 100
                                </span>
                            </div>
                        </div>

                        ${att.socratic_feedback ? `
                            <div class="p-3 bg-amber-50/80 rounded-lg border border-amber-200 text-xs text-amber-900 space-y-1">
                                <span class="font-bold flex items-center space-x-1 text-amber-800">
                                    <span>🧠</span>
                                    <span>Devolución del Tutor Socrático:</span>
                                </span>
                                <p class="text-[11px] leading-relaxed italic">"${att.socratic_feedback}"</p>
                            </div>
                        ` : ''}

                        ${att.teacher_feedback ? `
                            <div class="p-2.5 bg-blue-50/70 rounded-lg border border-blue-200 text-xs text-blue-900">
                                <span class="font-bold block text-blue-800">Observaciones del Docente:</span>
                                <span class="text-[11px]">${att.teacher_feedback}</span>
                            </div>
                        ` : ''}
                    </div>
                `;
            });
            timeline.innerHTML = html;
        }
    }
}

/**
 * Cierra el Modal de Expediente Formativo
 */
window.closeStudentDossierModal = function() {
    const modal = document.getElementById('modalStudentDossier');
    if (modal) modal.classList.add('hidden');
};

// =========================================================================
// MÓDULO TUTOR V2: GESTIÓN DE USUARIOS Y ROLES JERÁRQUICOS (RBAC)
// =========================================================================

let cachedUsersList = [];
let activeUserForRoles = null;
let activeUserForAssignments = null;
let cachedDepartmentsList = [];
let cachedCareersList = [];
let cachedSubjectsList = [];
let cachedEpistemicAreasList = [];

/**
 * Inicializa la pestaña de gestión de usuarios y roles
 */
async function initUsersTab() {
    await loadUsersFilterMetadata();
    await fetchUsersList();
}

/**
 * Carga metadata de departamentos, carreras, áreas epistémicas y materias para selects y filtros
 */
async function loadUsersFilterMetadata() {
    try {
        const [resDepts, resCars, resSubs, resAreas] = await Promise.all([
            fetch('/api/v2/departments'),
            fetch('/api/v2/careers'),
            fetch('/api/v2/subjects'),
            fetch('/api/v2/epistemic-areas')
        ]);

        if (resDepts.ok) cachedDepartmentsList = await resDepts.json();
        if (resCars.ok) cachedCareersList = await resCars.json();
        if (resSubs.ok) cachedSubjectsList = await resSubs.json();
        if (resAreas.ok) cachedEpistemicAreasList = await resAreas.json();

        // Llenar selector de departamento en el filtro
        const selDeptFilter = document.getElementById('selUsersFilterDept');
        if (selDeptFilter) {
            selDeptFilter.innerHTML = '<option value="">Todos los Departamentos / Facultades</option>';
            cachedDepartmentsList.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.id;
                const unitLabel = d.unit_type === 'faculty' ? 'Facultad' : 'Departamento';
                opt.textContent = `${unitLabel}: ${d.name}`;
                selDeptFilter.appendChild(opt);
            });
        }
    } catch (err) {
        console.warn('Error cargando metadata para usuarios:', err);
    }
}

/**
 * Consulta la lista de usuarios y la renderiza
 */
window.fetchUsersList = async function() {
    const tbody = document.getElementById('usersTableBody');
    const txtSearch = document.getElementById('txtUsersSearch');
    const selRole = document.getElementById('selUsersFilterRole');
    const selDept = document.getElementById('selUsersFilterDept');

    const search = txtSearch ? txtSearch.value.trim() : '';
    const role = selRole ? selRole.value : '';
    const dept = selDept ? selDept.value : '';

    if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-400">Consultando nómina de usuarios...</td></tr>';

    let url = '/api/v2/users?';
    if (search) url += `search=${encodeURIComponent(search)}&`;
    if (role) url += `role=${encodeURIComponent(role)}&`;
    if (dept) url += `department_id=${encodeURIComponent(dept)}&`;

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('Error al cargar nómina de usuarios');
        const data = await res.json();
        cachedUsersList = data.users || [];
        renderUsersTable(cachedUsersList);
    } catch (err) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-rose-500">${err.message}</td></tr>`;
    }
};

/**
 * Dibuja la tabla de usuarios con sus badges de rol y cátedras
 */
function renderUsersTable(users) {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody) return;

    if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-400">No se encontraron usuarios registrados.</td></tr>';
        return;
    }

    let html = '';
    users.forEach(u => {
        let rolesHtml = '';
        if (u.roles && u.roles.length > 0) {
            rolesHtml = u.roles.map(r => {
                let badgeClass = 'bg-slate-100 text-slate-700';
                let icon = '👤';
                let desc = r.custom_title || r.role;

                if (r.scope_role === 'admin') {
                    badgeClass = 'bg-purple-100 text-purple-800 border border-purple-200';
                    icon = '🏛️';
                    desc = `Rectorado (${r.custom_title || 'Gestión Central'})`;
                } else if (r.scope_role === 'dean') {
                    badgeClass = 'bg-indigo-100 text-indigo-800 border border-indigo-200';
                    icon = '🏢';
                    desc = `${r.unit_label || 'Depto'}: ${r.department_name || ''} (${r.custom_title || 'Decano'})`;
                } else if (r.scope_role === 'epistemic_coordinator') {
                    badgeClass = 'bg-teal-100 text-teal-900 border border-teal-200';
                    icon = '🧭';
                    desc = `Coord. Epistémico: ${r.epistemic_area_name || 'Sin área'}`;
                } else if (r.scope_role === 'coordinator') {
                    badgeClass = 'bg-blue-100 text-blue-800 border border-blue-200';
                    icon = '🎓';
                    desc = `Coord: ${r.career_name || ''} (${r.custom_title || 'Coordinador'})`;
                } else if (r.scope_role === 'teacher') {
                    badgeClass = 'bg-emerald-100 text-emerald-800 border border-emerald-200';
                    icon = '📚';
                    desc = `Docente (${r.custom_title || 'Cátedra'})`;
                } else if (r.scope_role === 'student') {
                    badgeClass = 'bg-amber-100 text-amber-800 border border-amber-200';
                    icon = '🎯';
                    desc = 'Estudiante';
                }

                return `<span class="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[10px] font-bold ${badgeClass}"><span>${icon}</span><span>${desc}</span></span>`;
            }).join(' ');
        } else {
            rolesHtml = '<span class="text-slate-400 italic text-[11px]">Sin rol asignado</span>';
        }

        let assignHtml = '';
        if (u.teacher_assignments && u.teacher_assignments.length > 0) {
            assignHtml = u.teacher_assignments.map(a =>
                `<span class="inline-block bg-slate-100 text-slate-800 px-2 py-0.5 rounded text-[10px] border border-slate-200 mb-0.5 font-medium">${a.subject_name} (${a.commission})</span>`
            ).join(' ');
        } else {
            assignHtml = '<span class="text-slate-400 text-[11px]">-</span>';
        }

        const isAct = u.is_active;
        const statusBadge = isAct
            ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Activo</span>'
            : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">Inactivo</span>';

        html += `
            <tr class="border-b border-slate-100 hover:bg-slate-50/70 transition">
                <td class="p-3">
                    <span class="font-bold text-slate-900 block">${u.full_name}</span>
                    <span class="text-[10px] text-slate-400 font-mono">${u.email}</span>
                </td>
                <td class="p-3 font-mono text-slate-600">${u.dni_legajo || '<span class="text-slate-300">S/D</span>'}</td>
                <td class="p-3"><div class="flex flex-wrap gap-1 max-w-xs">${rolesHtml}</div></td>
                <td class="p-3"><div class="flex flex-wrap gap-1 max-w-xs">${assignHtml}</div></td>
                <td class="p-3 text-center">${statusBadge}</td>
                <td class="p-3 text-right">
                    <div class="flex items-center justify-end space-x-1.5">
                        <button type="button" onclick="openModalEditUser(${u.id})" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition" title="Editar datos básicos">
                            ✏️
                        </button>
                        <button type="button" onclick="openModalManageUserRoles(${u.id})" class="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg transition" title="Gestionar roles">
                            🛡️ Roles
                        </button>
                        <button type="button" onclick="openModalAssignTeacherSubjects(${u.id})" class="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-lg transition" title="Asignar cátedras">
                            📚 Cátedras
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

// -------------------------------------------------------------------------
// MODAL: CREAR / EDITAR USUARIO
// -------------------------------------------------------------------------

window.openModalCreateUser = function() {
    document.getElementById('lblModalUserFormTitle').innerHTML = '<span>👤</span><span>Nuevo Usuario</span>';
    document.getElementById('hiddenEditUserId').value = '';
    document.getElementById('txtUserFullName').value = '';
    document.getElementById('txtUserEmail').value = '';
    document.getElementById('txtUserDni').value = '';
    document.getElementById('txtUserPassword').value = '';
    document.getElementById('chkUserIsActive').checked = true;

    const modal = document.getElementById('modalUserForm');
    if (modal) modal.classList.remove('hidden');
};

window.openModalEditUser = function(userId) {
    const u = cachedUsersList.find(x => x.id === userId);
    if (!u) return;

    document.getElementById('lblModalUserFormTitle').innerHTML = `<span>✏️</span><span>Editar: ${u.full_name}</span>`;
    document.getElementById('hiddenEditUserId').value = u.id;
    document.getElementById('txtUserFullName').value = u.full_name;
    document.getElementById('txtUserEmail').value = u.email;
    document.getElementById('txtUserDni').value = u.dni_legajo || '';
    document.getElementById('txtUserPassword').value = '';
    document.getElementById('chkUserIsActive').checked = u.is_active;

    const modal = document.getElementById('modalUserForm');
    if (modal) modal.classList.remove('hidden');
};

window.closeModalUserForm = function() {
    const modal = document.getElementById('modalUserForm');
    if (modal) modal.classList.add('hidden');
};

window.submitSaveUser = async function() {
    const editId = document.getElementById('hiddenEditUserId').value;
    const fullName = document.getElementById('txtUserFullName').value.trim();
    const email = document.getElementById('txtUserEmail').value.trim();
    const dni = document.getElementById('txtUserDni').value.trim();
    const pass = document.getElementById('txtUserPassword').value.trim();
    const isActive = document.getElementById('chkUserIsActive').checked;

    if (!fullName || !email) {
        alert('Nombre completo y correo son campos obligatorios.');
        return;
    }

    try {
        if (editId) {
            const payload = {
                full_name: fullName,
                email: email,
                dni_legajo: dni,
                is_active: isActive
            };
            if (pass) payload.password = pass;

            const res = await fetch(`/api/v2/users/${editId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || 'Error al actualizar usuario');
            }
        } else {
            const payload = {
                full_name: fullName,
                email: email,
                dni_legajo: dni,
                password: pass || 'password123'
            };
            const res = await fetch('/api/v2/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || 'Error al crear usuario');
            }
        }

        closeModalUserForm();
        await fetchUsersList();
        await loadV2AvailableProfiles();
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};



// -------------------------------------------------------------------------
// MODAL: GESTIONAR ROLES DEL USUARIO
// -------------------------------------------------------------------------

window.openModalManageUserRoles = async function(userId) {
    const u = cachedUsersList.find(x => x.id === userId);
    if (!u) return;

    activeUserForRoles = u;
    document.getElementById('lblManageRolesUserName').textContent = `${u.full_name} (${u.email})`;

    populateRolePickers();
    renderUserActiveRoles(u);
    onRoleTypeChanged();

    const modal = document.getElementById('modalManageUserRoles');
    if (modal) modal.classList.remove('hidden');
};

function populateRolePickers() {
    const selDept = document.getElementById('selAddRoleDept');
    if (selDept) {
        selDept.innerHTML = '';
        cachedDepartmentsList.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d.id;
            const unitLabel = d.unit_type === 'faculty' ? 'Facultad' : 'Departamento';
            opt.textContent = `${unitLabel}: ${d.name}`;
            selDept.appendChild(opt);
        });
    }

    const selEpArea = document.getElementById('selAddRoleEpistemicArea');
    if (selEpArea) {
        selEpArea.innerHTML = '';
        cachedEpistemicAreasList.forEach(a => {
            const opt = document.createElement('option');
            opt.value = a.id;
            opt.textContent = a.name;
            selEpArea.appendChild(opt);
        });
    }

    const selCar = document.getElementById('selAddRoleCareer');
    if (selCar) {
        selCar.innerHTML = '';
        cachedCareersList.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = `${c.name} (${c.code})`;
            selCar.appendChild(opt);
        });
    }

    const divSubCheckboxes = document.getElementById('divAddRoleSubjectsCheckboxes');
    if (divSubCheckboxes) {
        divSubCheckboxes.innerHTML = cachedSubjectsList.map(s => `
            <label class="flex items-center space-x-2 py-0.5 cursor-pointer hover:bg-slate-50">
                <input type="checkbox" name="chkRoleTeacherSubject" value="${s.id}" class="rounded text-indigo-600">
                <span class="text-[11px] text-slate-800 font-medium">${s.name} (${s.code})</span>
            </label>
        `).join('');
    }
}

function renderUserActiveRoles(user) {
    const listContainer = document.getElementById('userActiveRolesList');
    if (!listContainer) return;

    if (!user.roles || user.roles.length === 0) {
        listContainer.innerHTML = '<span class="text-xs text-slate-400 block p-3 text-center bg-slate-50 rounded-xl">El usuario no tiene roles institucionales asignados aún.</span>';
        return;
    }

    let html = '';
    user.roles.forEach(r => {
        let label = r.custom_title || r.role;
        let detail = '';
        if (r.scope_role === 'admin') detail = 'Institución Completa (Rectorado)';
        else if (r.scope_role === 'dean') detail = `${r.unit_label || 'Unidad'}: ${r.department_name || ''}`;
        else if (r.scope_role === 'epistemic_coordinator') detail = `Área Epistémica Transversal: ${r.epistemic_area_name || ''}`;
        else if (r.scope_role === 'coordinator') detail = `Carrera: ${r.career_name || ''}`;
        else if (r.scope_role === 'teacher') detail = 'Cátedra Docente';

        html += `
            <div class="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div>
                    <span class="font-bold text-slate-800 block">${label}</span>
                    <span class="text-[10px] text-slate-500 font-medium">${detail}</span>
                </div>
                <button type="button" onclick="deleteUserRole(${user.id}, ${r.id})" class="px-2 py-1 text-[11px] text-rose-600 hover:text-rose-800 font-bold hover:bg-rose-50 rounded-lg transition" title="Eliminar este rol">
                    ✕ Quitar
                </button>
            </div>
        `;
    });

    listContainer.innerHTML = html;
}

window.onRoleTypeChanged = function() {
    const selRole = document.getElementById('selAddRoleType');
    const role = selRole ? selRole.value : 'rectorate';

    const divDept = document.getElementById('divAddRoleDept');
    const divEpArea = document.getElementById('divAddRoleEpistemicArea');
    const divCareer = document.getElementById('divAddRoleCareer');
    const divTeacher = document.getElementById('divAddRoleTeacher');
    const txtTitle = document.getElementById('txtAddRoleTitle');

    if (divDept) divDept.classList.add('hidden');
    if (divEpArea) divEpArea.classList.add('hidden');
    if (divCareer) divCareer.classList.add('hidden');
    if (divTeacher) divTeacher.classList.add('hidden');

    if (role === 'department' || role === 'faculty') {
        if (divDept) divDept.classList.remove('hidden');
        if (txtTitle) txtTitle.value = role === 'faculty' ? 'Decano/a' : 'Director/a de Departamento';
    } else if (role === 'epistemic_coordinator') {
        if (divEpArea) divEpArea.classList.remove('hidden');
        if (txtTitle) txtTitle.value = 'Coordinador/a Epistémico/a';
    } else if (role === 'coordinator') {
        if (divCareer) divCareer.classList.remove('hidden');
        if (txtTitle) txtTitle.value = 'Coordinador/a de Carrera';
    } else if (role === 'teacher') {
        if (divTeacher) divTeacher.classList.remove('hidden');
        if (txtTitle) txtTitle.value = 'Profesor/a Titular';
    } else if (role === 'rectorate') {
        if (txtTitle) txtTitle.value = 'Rectorado / Gestión';
    }
};

window.closeModalManageUserRoles = function() {
    const modal = document.getElementById('modalManageUserRoles');
    if (modal) modal.classList.add('hidden');
    activeUserForRoles = null;
};

window.submitAddUserRole = async function() {
    if (!activeUserForRoles) return;

    const selRole = document.getElementById('selAddRoleType');
    const roleType = selRole ? selRole.value : 'rectorate';
    const txtTitle = document.getElementById('txtAddRoleTitle')?.value?.trim();

    const payload = {
        role_type: roleType,
        custom_title: txtTitle || null
    };

    if (roleType === 'department' || roleType === 'faculty') {
        const selDept = document.getElementById('selAddRoleDept');
        if (!selDept || !selDept.value) {
            alert('Por favor selecciona el Departamento o Facultad correspondiente.');
            return;
        }
        payload.department_id = parseInt(selDept.value);
    } else if (roleType === 'epistemic_coordinator') {
        const selArea = document.getElementById('selAddRoleEpistemicArea');
        if (!selArea || !selArea.value) {
            alert('Por favor selecciona el Área Epistémica asignada al Coordinador Epistémico.');
            return;
        }
        payload.epistemic_area_id = parseInt(selArea.value);
    } else if (roleType === 'coordinator') {
        const selEpArea = document.getElementById('selAddRoleEpistemicArea');
    if (selEpArea) {
        selEpArea.innerHTML = '';
        cachedEpistemicAreasList.forEach(a => {
            const opt = document.createElement('option');
            opt.value = a.id;
            opt.textContent = a.name;
            selEpArea.appendChild(opt);
        });
    }

    const selCar = document.getElementById('selAddRoleCareer');
        if (!selCar || !selCar.value) {
            alert('Por favor selecciona la Carrera correspondiente.');
            return;
        }
        payload.career_id = parseInt(selCar.value);
    } else if (roleType === 'teacher') {
        const checkedSubs = Array.from(document.querySelectorAll('input[name="chkRoleTeacherSubject"]:checked')).map(c => parseInt(c.value));
        const comm = document.getElementById('txtAddRoleCommission')?.value?.trim() || 'Comisión A';
        if (checkedSubs.length > 0) {
            payload.subject_ids = checkedSubs;
            payload.commission = comm;
        }
    }

    try {
        const res = await fetch(`/api/v2/users/${activeUserForRoles.id}/roles`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Error al asignar rol');
        }

        await fetchUsersList();
        const updated = cachedUsersList.find(x => x.id === activeUserForRoles.id);
        if (updated) {
            activeUserForRoles = updated;
            renderUserActiveRoles(updated);
        }
        await loadV2AvailableProfiles();
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};



window.deleteUserRole = async function(userId, roleId) {
    if (!confirm('¿Confirma la revocación de este rol institucional para el usuario?')) return;

    try {
        const res = await fetch(`/api/v2/users/${userId}/roles/${roleId}`, {
            method: 'DELETE'
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Error al eliminar rol');
        }

        await fetchUsersList();
        const updated = cachedUsersList.find(x => x.id === userId);
        if (updated) {
            activeUserForRoles = updated;
            renderUserActiveRoles(updated);
        }
        await loadV2AvailableProfiles();
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};



// -------------------------------------------------------------------------
// MODAL: ASIGNACIÓN DE CÁTEDRAS A DOCENTE
// -------------------------------------------------------------------------

window.openModalAssignTeacherSubjects = function(userId) {
    const u = cachedUsersList.find(x => x.id === userId);
    if (!u) return;

    activeUserForAssignments = u;
    document.getElementById('lblAssignSubjectsTeacherName').textContent = `${u.full_name} (${u.email})`;

    const selSub = document.getElementById('selAssignSubject');
    if (selSub) {
        selSub.innerHTML = '';
        cachedSubjectsList.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.id;
            opt.textContent = `${s.name} (${s.code})`;
            selSub.appendChild(opt);
        });
    }

    renderTeacherAssignments(u);

    const modal = document.getElementById('modalAssignTeacherSubjects');
    if (modal) modal.classList.remove('hidden');
};

function renderTeacherAssignments(user) {
    const listContainer = document.getElementById('teacherActiveAssignmentsList');
    if (!listContainer) return;

    if (!user.teacher_assignments || user.teacher_assignments.length === 0) {
        listContainer.innerHTML = '<span class="text-xs text-slate-400 block p-3 text-center bg-slate-50 rounded-xl">No posee materias asignadas actualmente.</span>';
        return;
    }

    let html = '';
    user.teacher_assignments.forEach(a => {
        html += `
            <div class="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div>
                    <span class="font-bold text-slate-800 block">${a.subject_name}</span>
                    <span class="text-[10px] text-slate-500 font-mono">${a.subject_code} · ${a.commission} · ${a.role_in_subject}</span>
                </div>
                <button type="button" onclick="deleteTeacherAssignment(${user.id}, ${a.id})" class="px-2 py-1 text-[11px] text-rose-600 hover:text-rose-800 font-bold hover:bg-rose-50 rounded-lg transition" title="Desvincular materia">
                    ✕ Quitar
                </button>
            </div>
        `;
    });

    listContainer.innerHTML = html;
}

window.closeModalAssignTeacherSubjects = function() {
    const modal = document.getElementById('modalAssignTeacherSubjects');
    if (modal) modal.classList.add('hidden');
    activeUserForAssignments = null;
};

window.submitAssignTeacherSubject = async function() {
    if (!activeUserForAssignments) return;

    const selSub = document.getElementById('selAssignSubject');
    const comm = document.getElementById('txtAssignCommission')?.value?.trim() || 'Comisión A';
    const roleInSub = document.getElementById('selAssignRoleInSubject')?.value || 'titular';

    if (!selSub || !selSub.value) {
        alert('Por favor selecciona una materia.');
        return;
    }

    const payload = {
        subject_id: parseInt(selSub.value),
        commission: comm,
        role_in_subject: roleInSub
    };

    try {
        const res = await fetch(`/api/v2/users/${activeUserForAssignments.id}/teacher-assignments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Error al asignar materia');
        }

        await fetchUsersList();
        const updated = cachedUsersList.find(x => x.id === activeUserForAssignments.id);
        if (updated) {
            activeUserForAssignments = updated;
            renderTeacherAssignments(updated);
        }
        await loadV2AvailableProfiles();
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};



window.deleteTeacherAssignment = async function(userId, assignmentId) {
    if (!confirm('¿Confirma la desvinculación de esta materia para el docente?')) return;

    try {
        const res = await fetch(`/api/v2/users/${userId}/teacher-assignments/${assignmentId}`, {
            method: 'DELETE'
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Error al desvincular materia');
        }

        await fetchUsersList();
        const updated = cachedUsersList.find(x => x.id === userId);
        if (updated) {
            activeUserForAssignments = updated;
            renderTeacherAssignments(updated);
        }
        await loadV2AvailableProfiles();
    } catch (err) {
        alert(`Error: ${err.message}`);
    }
};

// =========================================================================
// MÓDULO DE ONBOARDING TOUR & SPOTLIGHT INTERACTIVO (TUTOR IA)
// =========================================================================

window.currentTourStepIndex = 0;
window.tourSteps = [
    {
        id: 'welcome',
        targetId: null,
        title: '👋 ¡Bienvenido a Tutor IA (UNM)!',
        description: 'Plataforma pedagógica institucional diseñada para la articulación curricular, cátedra RAG, diseño de situaciones problemáticas de orden superior y evaluación socrática con rúbricas Moodle.',
        badge: 'Bienvenida',
        tab: null
    },
    {
        id: 'header_career',
        targetId: 'headerCareerSelectBox',
        title: '🏛️ Carrera Activa',
        description: 'Selector global visible en todo momento. Cambia instantáneamente la carrera bajo análisis para auditar planes de estudio, materias transversales, matrices y mapas de calor de cualquier carrera de la UNM.',
        badge: 'Paso 1 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'header_role',
        targetId: 'btnUserMenuTrigger',
        title: '👤 Perfil y Selector de Rol Institucional',
        description: 'Alterna entre perfiles institucionales (Académica, Decano, Coordinador Epistémico, Coordinador de Carrera y Docente) o ingresa a la "🎒 Vista de Estudiante" para experimentar la resolución interactiva como alumno.',
        badge: 'Paso 2 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'header_vault',
        targetId: 'btnTabVault',
        title: '🔑 Bóveda de Claves API (BYOK)',
        description: 'Control de soberanía y privacidad: configura tus claves privadas de modelos LLM (Google Gemini o Groq). Las claves se cifran localmente y jamás se comparten.',
        badge: 'Paso 3 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'header_nav_subdeck',
        targetId: 'mainNavBar',
        title: '🧭 Navegación Lateral Colapsable',
        description: 'Barra lateral izquierda: accede de inmediato a cualquiera de las áreas sustantivas de la plataforma (Estructura, Laboratorio Curricular, Políticas de IA, Evaluación Asistida, Competencias, Usuarios y Bitácora Docente).',
        badge: 'Paso 4 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'matrix_career_card',
        targetId: 'careerSelectorCard',
        title: '📋 Jerarquía y Breadcrumb Institucional',
        description: 'Muestra la cadena de pertenencia orgánica (Universidad → Departamento → Carrera → Duración) y permite alternar la carrera y auditar las asignaturas correspondientes a cada año de cursada.',
        badge: 'Paso 5 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'matrix_view_modes',
        targetId: 'curriculumViewModesBar',
        title: '🔀 6 Perspectivas Curriculares Interactivas',
        description: 'Visualiza la carrera desde 6 ángulos analíticos: ⊞ Matriz Filtrada (sin columnas vacías), 📑 Inspector Lateral (Master-Detail), 🎯 Ejes Epistémicos Longitudinales, 📋 Tablero Kanban por Año, 🕸️ Grafo de Red Interdisciplinaria y 🌊 Flujo Aluvial (Sankey).',
        badge: 'Paso 6 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'matrix_quick_actions',
        targetId: 'quickCurriculumActionsBar',
        title: '➕ Altas Rápidas de Estructura',
        description: 'Herramientas ágiles de gestión: crea nuevas Áreas Epistémicas transversales con paletas de color accesibles, da de alta nuevas Asignaturas para cualquier cuatrimestre o incorpora nuevas Carreras al catálogo institucional.',
        badge: 'Paso 7 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'matrix_workspace',
        targetId: 'structureMatrixContainer',
        title: '⚡ Matriz de Doble Entrada Interactiva',
        description: 'Espacio operativo de articulación: haz clic en cualquier celda para vincular una materia con un área epistémica transversal y graduar su peso formativo (introductorio, formativo o intensivo).',
        badge: 'Paso 8 de 19',
        tab: 'matrixTab'
    },
    {
        id: 'teacher_wizard',
        targetId: 'btnOpenConversationalWizard',
        title: '🧙 Asistente Conversacional Pedagógico',
        description: 'Crea propuestas didácticas mediante diálogo socrático guiado. El asistente analiza el syllabus de tu cátedra y formula preguntas para calibrar instrumentos desafiantes de orden superior.',
        badge: 'Paso 9 de 19',
        tab: 'teacherTab'
    },
    {
        id: 'teacher_materials',
        targetId: 'curriculumMaterialsList',
        title: '📚 Programas de Cátedra & RAG Curricular',
        description: 'Repositorio documental de programas analíticos. El motor RAG local indexa unidades, descriptores mínimos y bibliografía obligatoria para fundamentar cada actividad y rúbrica.',
        badge: 'Paso 10 de 19',
        tab: 'teacherTab'
    },
    {
        id: 'inter_generator',
        targetId: 'interdisciplinaryTab',
        title: '🎯 Generador de Instrumentos Evaluativos',
        description: 'Genera actividades bajo el modelo tripartito: 1. Simulaciones What-If interactivas, 2. Problemas Situados Auténticos (con anexos fácticos y dinámica en dos tiempos) o 3. Cuestionarios reflexivos Bloom Nivel 2 y 4.',
        badge: 'Paso 11 de 19',
        tab: 'interdisciplinaryTab'
    },
    {
        id: 'heatmap_matrix',
        targetId: 'analyticsViewHeatmap',
        title: '📊 Mapa de Calor de Competencias Transversales',
        description: 'Matriz analítica institucional: evalúa la cobertura de cada área epistémica a lo largo de los años de la cohorte para informes de acreditación universitaria y diagnósticos CONEAU.',
        badge: 'Paso 12 de 19',
        tab: 'heatmapTab'
    },
    {
        id: 'heatmap_roster',
        targetId: 'btnSubAnalyticsRoster',
        title: '👥 Roster de Estudiantes & Expedientes',
        description: 'Padrón de cursantes por año académico: consulta el avance de cada estudiante, sus intentos en simulaciones y problemas, y su expediente individual de retroalimentación pedagógica.',
        badge: 'Paso 13 de 19',
        tab: 'heatmapTab'
    },
    {
        id: 'assisted_filter',
        targetId: 'selectFilterAssistedActivity',
        title: '📥 Bandeja de Entregas Estudiantiles',
        description: 'Filtra las producciones enviadas por los alumnos según actividad, cátedra o estado de corrección para una revisión docente ágil y contextualizada.',
        badge: 'Paso 14 de 19',
        tab: 'assistedTab'
    },
    {
        id: 'assisted_ai_eval',
        targetId: 'assistedTab',
        title: '🤖 Evaluación Socrática Asistida por IA',
        description: 'Al abrir cualquier entrega de la bandeja, podrás aplicar rúbricas analíticas oficiales de Moodle (gradingform_rubric) y generar borradores de devolución socrática que el docente revisa y aprueba antes de calificar.',
        badge: 'Paso 15 de 19',
        tab: 'assistedTab'
    },
    {
        id: 'users_rbac',
        targetId: 'usersTab',
        title: '🔐 Gestión de Usuarios & Gobernanza RBAC',
        description: 'Administración de personal y jerarquías universitarias. Asigna docentes a cátedras específicas y otorga permisos departamentales o rectorales con estricta delimitación de alcance.',
        badge: 'Paso 16 de 19',
        tab: 'usersTab'
    },
    {
        id: 'student_canvas',
        targetId: 'studentActivityTitle',
        title: '🎓 Entorno del Estudiante (Tutor Socrático)',
        description: 'Espacio inmersivo del alumno: enfrenta escenarios contrafactuales con indicadores dinámicos (reputación, solvencia, riesgo) o problemas situados cotidianos (peritajes, contratos o dosificación química).',
        badge: 'Paso 17 de 19',
        tab: 'studentTab'
    },
    {
        id: 'student_response_box',
        targetId: 'lblScenarioDeliverablePrompt',
        title: '✍️ Consigna y Devolución Reflexiva',
        description: 'El alumno redacta su justificación técnica frente a la consigna de cátedra y recibe retroalimentación socrática inmediata para probar nuevas hipótesis y refinar su comprensión.',
        badge: 'Paso 18 de 19',
        tab: 'studentTab'
    },
    {
        id: 'floating_fab',
        targetId: 'floatingTourFab',
        title: '💡 Botón Flotante de Guía Rápida',
        description: '¡Tour completado! Puedes volver a iniciar este recorrido explicativo en cualquier momento o minimizar el botón haciendo clic en su flecha lateral.',
        badge: 'Paso 19 de 19',
        tab: 'matrixTab'
    }
];

window.startOnboardingTour = function(force = false) {
    const tourState = localStorage.getItem('tutor_tour_state');
    if (!force && (tourState === 'blocked' || tourState === 'completed')) {
        return;
    }

    const overlay = document.getElementById('tourOverlayContainer');
    if (!overlay) return;

    window.currentTourStepIndex = 0;
    overlay.classList.remove('hidden');

    const chk = document.getElementById('chkTourDontShowAgain');
    if (chk) chk.checked = (tourState === 'blocked');

    renderTourStep(0);
};

window.renderTourStep = function(index) {
    if (index < 0 || index >= window.tourSteps.length) {
        closeTour(false);
        return;
    }

    window.currentTourStepIndex = index;
    const step = window.tourSteps[index];

    // Cambiar de pestaña si el paso lo requiere
    if (step.tab && typeof window.switchTab === 'function') {
        window.switchTab(step.tab);
    }

    // Actualizar Textos y Badges
    const badge = document.getElementById('tourStepBadge');
    const title = document.getElementById('tourStepTitle');
    const desc = document.getElementById('tourStepDescription');
    const btnPrev = document.getElementById('btnTourPrev');
    const btnNext = document.getElementById('btnTourNext');
    const dotsContainer = document.getElementById('tourProgressDots');

    if (badge) badge.textContent = step.badge;
    if (title) title.textContent = step.title;
    if (desc) desc.textContent = step.description;

    if (btnPrev) {
        btnPrev.style.visibility = index === 0 ? 'hidden' : 'visible';
    }

    if (btnNext) {
        btnNext.textContent = (index === window.tourSteps.length - 1) ? '¡Entendido! 🎉' : 'Siguiente ▶';
    }

    // Renderizar dots de progreso interactivos
    if (dotsContainer) {
        dotsContainer.innerHTML = window.tourSteps.map((s, i) => `
            <button type="button" onclick="renderTourStep(${i})" title="${s.title}" class="w-2 h-2 rounded-full transition-all duration-200 cursor-pointer ${i === index ? 'bg-blue-600 w-5' : 'bg-slate-300 hover:bg-slate-400'}"></button>
        `).join('');
    }

    setTimeout(() => {
        positionTourSpotlightAndPopover(step);
    }, 150);
};

window.positionTourSpotlightAndPopover = function(step) {
    const cutout = document.getElementById('tourSpotlightCutout');
    const highlightBox = document.getElementById('tourHighlightBox');
    const popover = document.getElementById('tourPopoverCard');

    if (!cutout || !highlightBox || !popover) return;

    const centerPopover = () => {
        cutout.setAttribute('x', '0');
        cutout.setAttribute('y', '0');
        cutout.setAttribute('width', '0');
        cutout.setAttribute('height', '0');
        highlightBox.style.display = 'none';

        popover.style.top = '50%';
        popover.style.left = '50%';
        popover.style.transform = 'translate(-50%, -50%)';
    };

    const target = step.targetId ? document.getElementById(step.targetId) : null;
    if (!target) {
        centerPopover();
        return;
    }

    // Verificar si el elemento está oculto (display:none o sin dimensiones)
    const initialRect = target.getBoundingClientRect();
    const isVisibleTarget = initialRect.width >= 2 && initialRect.height >= 2;
    if (!isVisibleTarget) {
        centerPopover();
        return;
    }

    // Scroll instantáneo al centro del viewport (evita medir coordenadas a mitad de una animación smooth)
    try {
        const computedPos = window.getComputedStyle(target).position;
        if (computedPos !== 'fixed' && computedPos !== 'sticky') {
            target.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
        }
    } catch (e) {}

    requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) {
            centerPopover();
            return;
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const pad = 8;

        // Acotar el spotlight al viewport visible para contenedores muy altos (p.ej. tablas o secciones completas)
        const rawX = Math.max(0, rect.left - pad);
        const rawY = Math.max(0, rect.top - pad);
        const rawRight = Math.min(vw, rect.right + pad);
        const rawBottom = Math.min(vh, rect.bottom + pad);
        const w = Math.max(0, rawRight - rawX);
        const h = Math.max(0, rawBottom - rawY);

        if (w < 8 || h < 8) {
            centerPopover();
            return;
        }

        // Posicionar recorte en SVG Mask
        cutout.setAttribute('x', String(rawX));
        cutout.setAttribute('y', String(rawY));
        cutout.setAttribute('width', String(w));
        cutout.setAttribute('height', String(h));

        // Posicionar marco resplandeciente
        highlightBox.style.display = 'block';
        highlightBox.style.left = rawX + 'px';
        highlightBox.style.top = rawY + 'px';
        highlightBox.style.width = w + 'px';
        highlightBox.style.height = h + 'px';

        // Calcular posición flotante del Popover garantizando que SIEMPRE quede 100% dentro del viewport
        popover.style.transform = 'none';
        const cardW = popover.offsetWidth || 380;
        const cardH = popover.offsetHeight || 280;
        const margin = 16;

        let top;
        const spaceBelow = vh - rawBottom - margin;
        const spaceAbove = rawY - margin;

        if (spaceBelow >= cardH + margin) {
            top = rawBottom + 14;
        } else if (spaceAbove >= cardH + margin) {
            top = rawY - cardH - 14;
        } else {
            // Si el elemento ocupa casi toda la altura del viewport, centrar verticalmente el popover
            top = Math.round((vh - cardH) / 2);
        }

        // Clamping estricto vertical y horizontal: la tarjeta JAMÁS puede quedar fuera de pantalla
        top = Math.max(margin, Math.min(vh - cardH - margin, top));

        let left = rawX + (w - cardW) / 2;
        left = Math.max(margin, Math.min(vw - cardW - margin, left));

        popover.style.top = Math.round(top) + 'px';
        popover.style.left = Math.round(left) + 'px';
    });
};

// Soporte de teclado (Esc, Flecha Izquierda / Derecha) cuando el tour está abierto
document.addEventListener('keydown', (e) => {
    const overlay = document.getElementById('tourOverlayContainer');
    if (!overlay || overlay.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
        closeTour(false);
    } else if (e.key === 'ArrowRight') {
        tourNextStep();
    } else if (e.key === 'ArrowLeft') {
        tourPrevStep();
    }
});

window.tourNextStep = function() {
    if (window.currentTourStepIndex >= window.tourSteps.length - 1) {
        closeTour(false);
    } else {
        renderTourStep(window.currentTourStepIndex + 1);
    }
};

window.tourPrevStep = function() {
    if (window.currentTourStepIndex > 0) {
        renderTourStep(window.currentTourStepIndex - 1);
    }
};

window.closeTour = function(userExplicitBlock = false) {
    const overlay = document.getElementById('tourOverlayContainer');
    if (overlay) overlay.classList.add('hidden');

    const chk = document.getElementById('chkTourDontShowAgain');
    const shouldBlock = userExplicitBlock || (chk && chk.checked);

    if (shouldBlock) {
        localStorage.setItem('tutor_tour_state', 'blocked');
    } else {
        localStorage.setItem('tutor_tour_state', 'completed');
    }
};

window.toggleFloatingTourFab = function() {
    const textSpan = document.getElementById('lblFloatingTourText');
    const iconSpan = document.getElementById('lblFloatingTourToggleIcon');
    if (!textSpan || !iconSpan) return;

    const isCollapsed = textSpan.classList.contains('hidden');
    if (isCollapsed) {
        textSpan.classList.remove('hidden');
        iconSpan.textContent = '◀';
        localStorage.setItem('tutor_tour_fab_minimized', 'false');
    } else {
        textSpan.classList.add('hidden');
        iconSpan.textContent = '▶';
        localStorage.setItem('tutor_tour_fab_minimized', 'true');
    }
};

// Auto-inicio del tour al cargar la plataforma (si no fue bloqueado)
document.addEventListener('DOMContentLoaded', () => {
    // Restaurar estado del FAB minimizado si existe
    if (localStorage.getItem('tutor_tour_fab_minimized') === 'true') {
        const textSpan = document.getElementById('lblFloatingTourText');
        const iconSpan = document.getElementById('lblFloatingTourToggleIcon');
        if (textSpan && iconSpan) {
            textSpan.classList.add('hidden');
            iconSpan.textContent = '▶';
        }
    }

    setTimeout(() => {
        const tourState = localStorage.getItem('tutor_tour_state');
        if (!tourState) {
            startOnboardingTour(false);
        }
    }, 900);
});

// ==============================================================================
// GOBIERNO JERÁRQUICO DE PROMPTS Y GENERACIÓN POLIRROL (RECTOR, DECANO, COORDINADOR)
// ==============================================================================
let allInstitutionalCareers = [];
let allInstitutionalDepts = [];
let allInstitutionalEpistemicAreas = [];

window.initPromptGovernanceView = async function() {
    try {
        const [res, resAreas] = await Promise.all([
            fetch('/api/v2/institutional/structure'),
            fetch('/api/v2/epistemic-areas')
        ]);
        if (resAreas.ok) {
            allInstitutionalEpistemicAreas = await resAreas.json();
        }
        if (res.ok) {
            const data = await res.json();
            allInstitutionalCareers = data.careers || [];
            allInstitutionalDepts = data.departments || [];
            
            // Llenar selectores de carreras, departamentos y áreas epistémicas
            populateGovernanceSelects();
        }
        await window.refreshPromptPoliciesTable();
    } catch (e) {
        console.error("Error al inicializar vista de gobernanza de prompts:", e);
    }
};

function populateGovernanceSelects() {
    const careerSelect = document.getElementById('policyCareerSelect');
    const polyCareerSelect = document.getElementById('polyroleCareerSelect');
    const deptSelect = document.getElementById('policyDepartmentSelect');
    const epAreaSelect = document.getElementById('policyEpistemicAreaSelect');

    if (careerSelect) {
        careerSelect.innerHTML = allInstitutionalCareers.map(c => `<option value="${c.id}">${c.name} (${c.code})</option>`).join('');
    }
    if (polyCareerSelect) {
        polyCareerSelect.innerHTML = allInstitutionalCareers.map(c => `<option value="${c.id}">${c.name} (${c.code})</option>`).join('');
    }
    if (deptSelect) {
        deptSelect.innerHTML = allInstitutionalDepts.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
    }
    if (epAreaSelect) {
        epAreaSelect.innerHTML = allInstitutionalEpistemicAreas.map(a => `<option value="${a.id}">${a.name}</option>`).join('');
    }

    window.handlePolicyCareerChange();
    window.handlePolyroleCareerChange();
}

window.handlePolicyScopeChange = function() {
    const scope = document.getElementById('policyScopeLevel')?.value;
    const boxDept = document.getElementById('boxPolicyDept');
    const boxEpArea = document.getElementById('boxPolicyEpistemicArea');
    const boxCareer = document.getElementById('boxPolicyCareer');
    const boxSubject = document.getElementById('boxPolicySubject');

    if (boxDept) boxDept.classList.add('hidden');
    if (boxEpArea) boxEpArea.classList.add('hidden');
    if (boxCareer) boxCareer.classList.add('hidden');
    if (boxSubject) boxSubject.classList.add('hidden');

    if (scope === 'department') {
        if (boxDept) boxDept.classList.remove('hidden');
    } else if (scope === 'epistemic_area') {
        if (boxEpArea) boxEpArea.classList.remove('hidden');
    } else if (scope === 'career') {
        if (boxCareer) boxCareer.classList.remove('hidden');
    } else if (scope === 'subject') {
        if (boxCareer) boxCareer.classList.remove('hidden');
        if (boxSubject) boxSubject.classList.remove('hidden');
    }
};

window.handlePolicyCareerChange = async function() {
    const careerId = document.getElementById('policyCareerSelect')?.value;
    const subjSelect = document.getElementById('policySubjectSelect');
    if (!careerId || !subjSelect) return;

    try {
        const res = await fetch(`/api/v2/curriculum/career-matrix?career_id=${careerId}`);
        if (res.ok) {
            const data = await res.json();
            const subjects = [];
            if (data.years) {
                Object.values(data.years).forEach(arr => {
                    arr.forEach(s => subjects.push(s));
                });
            }
            subjSelect.innerHTML = subjects.map(s => `<option value="${s.subject_id}">${s.name} (${s.code}) - ${s.year_level}° Año</option>`).join('');
        }
    } catch (e) {
        console.error("Error al cargar materias de la carrera:", e);
    }
};

window.handlePolyroleCareerChange = async function() {
    const careerId = document.getElementById('polyroleCareerSelect')?.value;
    const subjSelect = document.getElementById('polyroleSubjectSelect');
    if (!careerId || !subjSelect) return;

    try {
        const res = await fetch(`/api/v2/curriculum/career-matrix?career_id=${careerId}`);
        if (res.ok) {
            const data = await res.json();
            const subjects = [];
            if (data.years) {
                Object.values(data.years).forEach(arr => {
                    arr.forEach(s => subjects.push(s));
                });
            }
            subjSelect.innerHTML = '<option value="">-- Toda la Carrera / Desafío Interdisciplinar --</option>' +
                subjects.map(s => `<option value="${s.subject_id}">${s.name} (${s.code})</option>`).join('');
        }
    } catch (e) {
        console.error("Error al cargar materias en consola polirrol:", e);
    }
};

window.refreshPromptPoliciesTable = async function() {
    const tbody = document.getElementById('promptPoliciesTableBody');
    const badge = document.getElementById('policyCountBadge');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" class="p-4 text-center text-slate-400">Consultando directrices vigentes...</td></tr>';

    try {
        const res = await fetch('/api/v2/institutional/prompt-policies?is_active=true');
        if (!res.ok) throw new Error("Error en petición");
        const data = await res.json();
        const policies = data.policies || [];

        if (badge) badge.textContent = `${policies.length} activas`;

        if (policies.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400 italic">No hay directrices personalizadas creadas aún. Rige la Política Pedagógica Estándar UNM por defecto.</td></tr>';
            return;
        }

        const scopeLabels = {
            university: '<span class="bg-indigo-100 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded-full font-bold">🏛️ Universidad</span>',
            department: '<span class="bg-blue-100 text-blue-900 border border-blue-200 px-2 py-0.5 rounded-full font-bold">🏢 Decanato</span>',
            epistemic_area: '<span class="bg-teal-100 text-teal-900 border border-teal-200 px-2 py-0.5 rounded-full font-bold">🧭 Área Epistémica</span>',
            career: '<span class="bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-full font-bold">🎓 Carrera</span>',
            subject: '<span class="bg-emerald-100 text-emerald-900 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">📖 Cátedra</span>'
        };

        tbody.innerHTML = policies.map(p => {
            const contextName = p.epistemic_area_name || p.career_name || p.department_name || p.subject_name || "Institucional General";
            return `
                <tr class="hover:bg-slate-50 transition">
                    <td class="p-3 whitespace-nowrap">${scopeLabels[p.scope_level] || p.scope_level}</td>
                    <td class="p-3 font-semibold text-slate-800">${contextName}</td>
                    <td class="p-3">
                        <div class="font-bold text-slate-900">${p.title}</div>
                        <div class="text-[11px] text-slate-500 line-clamp-1">${p.pedagogical_guidelines}</div>
                    </td>
                    <td class="p-3 text-[11px] text-slate-600">
                        <div><b>Tono:</b> ${p.socratic_tone}</div>
                        <div><b>Bloom:</b> ${p.bloom_minimum_level}</div>
                    </td>
                    <td class="p-3 font-mono font-bold text-slate-700">v${p.version}</td>
                    <td class="p-3"><span class="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full">Activa</span></td>
                    <td class="p-3 text-right">
                        <button onclick="handleDeactivatePolicy(${p.id})" class="text-rose-600 hover:text-rose-800 text-xs font-semibold px-2 py-1 rounded hover:bg-rose-50 transition cursor-pointer">Desactivar</button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="7" class="p-4 text-center text-rose-500">Error al cargar políticas: ${e.message}</td></tr>`;
    }
};

window.handleSavePromptPolicy = async function() {
    const scope_level = document.getElementById('policyScopeLevel')?.value;
    const prompt_target = document.getElementById('policyPromptTarget')?.value;
    const title = document.getElementById('policyTitleInput')?.value?.trim();
    const guidelines = document.getElementById('policyGuidelinesText')?.value?.trim();
    const socratic_tone = document.getElementById('policySocraticTone')?.value;
    const bloom_level = document.getElementById('policyBloomLevel')?.value;

    if (!title || !guidelines) {
        alert("Por favor completa el título y las directrices pedagógicas obligatorias.");
        return;
    }

    let department_id = null;
    let epistemic_area_id = null;
    let career_id = null;
    let subject_id = null;

    if (scope_level === 'department') {
        department_id = parseInt(document.getElementById('policyDepartmentSelect')?.value) || null;
    } else if (scope_level === 'epistemic_area') {
        epistemic_area_id = parseInt(document.getElementById('policyEpistemicAreaSelect')?.value) || null;
    } else if (scope_level === 'career') {
        career_id = parseInt(document.getElementById('policyCareerSelect')?.value) || null;
    } else if (scope_level === 'subject') {
        career_id = parseInt(document.getElementById('policyCareerSelect')?.value) || null;
        subject_id = parseInt(document.getElementById('policySubjectSelect')?.value) || null;
    }

    const payload = {
        prompt_target: prompt_target || "evaluation_builder",
        scope_level: scope_level,
        title: title,
        pedagogical_guidelines: guidelines,
        socratic_tone: socratic_tone,
        bloom_minimum_level: bloom_level,
        department_id: department_id,
        epistemic_area_id: epistemic_area_id,
        career_id: career_id,
        subject_id: subject_id
    };

    try {
        const res = await fetch('/api/v2/institutional/prompt-policies', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const resData = await res.json();
        if (res.ok) {
            alert(`✅ ${resData.message}`);
            document.getElementById('policyTitleInput').value = '';
            document.getElementById('policyGuidelinesText').value = '';
            await window.refreshPromptPoliciesTable();
        } else {
            alert(`Error: ${resData.detail || "No se pudo guardar la política"}`);
        }
    } catch (e) {
        alert(`Fallo de red: ${e.message}`);
    }
};

window.handlePreviewEffectivePolicy = async function() {
    const scope = document.getElementById('policyScopeLevel')?.value;
    let url = `/api/v2/institutional/prompt-policies/effective?prompt_target=evaluation_builder`;
    if (scope === 'department') {
        url += `&department_id=${document.getElementById('policyDepartmentSelect')?.value || 1}`;
    } else if (scope === 'epistemic_area') {
        url += `&epistemic_area_id=${document.getElementById('policyEpistemicAreaSelect')?.value || 1}`;
    } else if (scope === 'career') {
        url += `&career_id=${document.getElementById('policyCareerSelect')?.value || 1}`;
    } else if (scope === 'subject') {
        url += `&subject_id=${document.getElementById('policySubjectSelect')?.value || 1}`;
    }

    const box = document.getElementById('policyPreviewBox');
    if (!box) return;
    box.classList.remove('hidden');
    box.innerHTML = '<span class="text-slate-500">Resolviendo cascada...</span>';

    try {
        const res = await fetch(url);
        const data = await res.json();
        box.innerHTML = `
            <div class="font-bold text-amber-950 flex items-center justify-between">
                <span>Cascada Resuelta: <b>${data.effective_scope?.toUpperCase()}</b></span>
                <span class="text-[10px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded font-mono">v${data.version || 1}</span>
            </div>
            <div class="text-xs text-amber-900"><b>Título:</b> ${data.title}</div>
            <div class="text-[11px] text-amber-800 bg-white/70 p-2 rounded border border-amber-200">
                "${data.pedagogical_guidelines}"
            </div>
            <div class="text-[10px] text-amber-700">Tono Socrático: <b>${data.socratic_tone}</b> · Bloom: <b>${data.bloom_minimum_level}</b></div>
        `;
    } catch (e) {
        box.innerHTML = `<span class="text-rose-600">Error: ${e.message}</span>`;
    }
};

window.handleDeactivatePolicy = async function(policyId) {
    if (!confirm("¿Deseas desactivar esta política pedagógica institucional?")) return;
    try {
        const res = await fetch(`/api/v2/institutional/prompt-policies/${policyId}`, { method: 'DELETE' });
        if (res.ok) {
            await window.refreshPromptPoliciesTable();
        }
    } catch (e) {
        alert(`Error al desactivar: ${e.message}`);
    }
};

window.handlePolyroleGenerateActivity = async function() {
    const creatorRole = document.getElementById('polyroleCreatorRole')?.value || 'coordinator';
    const scopeType = document.getElementById('polyroleScopeType')?.value || 'career';
    const careerId = parseInt(document.getElementById('polyroleCareerSelect')?.value) || 1;
    const subjectId = parseInt(document.getElementById('polyroleSubjectSelect')?.value) || null;
    const formatType = document.getElementById('polyroleFormatSelect')?.value || 'problema';
    const dynamic = document.getElementById('polyroleDynamicSelect')?.value || 'dos_tiempos';
    const topicPrompt = document.getElementById('polyroleTopicPrompt')?.value?.trim();
    const btn = document.getElementById('btnPolyroleGenerate');
    const resultBox = document.getElementById('polyroleResultBox');

    if (!topicPrompt || topicPrompt.length < 5) {
        alert("Por favor ingresa un tema o consigna de evaluación válida.");
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳ Generando Instrumento Institucional con IA...</span>';
    }
    if (resultBox) {
        resultBox.classList.remove('hidden');
        resultBox.innerHTML = '<span class="text-indigo-700 font-semibold animate-pulse">Consultando cascada de políticas pedagógicas y generando rúbricas...</span>';
    }

    const payload = {
        format_type: formatType,
        topic_prompt: topicPrompt,
        with_rubric: true,
        question_count: 5,
        question_type: "opcion_multiple",
        problem_dynamic: dynamic,
        created_by_role: creatorRole,
        scope_type: scopeType,
        target_career_id: careerId,
        target_subject_id: subjectId,
        teacher_id: "directivo_unm"
    };

    try {
        const res = await fetch('/api/activities/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (res.ok && data.shareable_token) {
            const studentUrl = `/estudiante?token=${data.shareable_token}`;
            resultBox.className = "p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-xs";
            resultBox.innerHTML = `
                <div class="font-bold text-emerald-950 flex items-center space-x-2">
                    <span>✅ Instrumento Generado Exitosamente</span>
                    <span class="bg-emerald-200 text-emerald-900 text-[10px] px-2 py-0.5 rounded-full font-mono">${data.shareable_token}</span>
                </div>
                <div class="text-emerald-900 font-semibold">${data.title}</div>
                <p class="text-slate-600 text-[11px] leading-relaxed">
                    Asignado con alcance <b>${scopeType}</b> por <b>${creatorRole.toUpperCase()}</b>. Vinculado automáticamente a las cátedras de la carrera.
                </p>
                <div class="pt-2 flex items-center space-x-2">
                    <a href="${studentUrl}" target="_blank" class="px-3 py-1.5 bg-emerald-600 text-white font-bold rounded-lg text-xs hover:bg-emerald-700 transition">
                        🔗 Abrir Vista Estudiante
                    </a>
                    <button onclick="navigator.clipboard.writeText(window.location.origin + '${studentUrl}'); alert('Enlace copiado al portapapeles');" class="px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 font-semibold rounded-lg text-xs hover:bg-emerald-50 transition">
                        📋 Copiar Enlace
                    </button>
                </div>
            `;
        } else {
            resultBox.className = "p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700";
            resultBox.innerHTML = `<b>Error al generar:</b> ${data.detail || "Respuesta inválida del servidor"}`;
        }
    } catch (e) {
        if (resultBox) {
            resultBox.className = "p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700";
            resultBox.innerHTML = `<b>Fallo de conexión:</b> ${e.message}`;
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>⚡ Generar Instrumento Institucional con IA</span>';
        }
    }
};

