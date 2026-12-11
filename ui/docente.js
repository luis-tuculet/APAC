/**
 * Bitácora Pedagógica • Cátedras UNM
 * Réplica visual idéntica al mockup y conectada al motor de Tutor V2.
 * Arquitectura SPA: 9 Módulos integrados con la base de datos y backend FastAPI.
 */

(function () {
  'use strict';

  // ============================================================================
  // ESTADO GLOBAL DE LA APLICACIÓN
  // ============================================================================
  let allAssignments = [];
  let currentTeacher = null;
  let allSessions = [];
  let selectedCourseFilter = 'all'; // 'all' o ID numérico de asignación
  let activeViewId = 'bitacora';

  // ============================================================================
  // ELEMENTOS DOM GLOBALES
  // ============================================================================
  const selCourseFilter = document.getElementById('selCourseFilter');
  const btnOpenNewClassModal = document.getElementById('btnOpenNewClassModal');
  const weeksContainer = document.getElementById('weeksContainer');

  // KPIs Bitácora
  const kpiClassesCompleted = document.getElementById('kpiClassesCompleted');
  const kpiClassesPlanned = document.getElementById('kpiClassesPlanned');
  const kpiClassesPlannedSub = document.getElementById('kpiClassesPlannedSub');
  const kpiProgressPct = document.getElementById('kpiProgressPct');
  const kpiProgressBar = document.getElementById('kpiProgressBar');

  // Sidebar info
  const lblSidebarTeacherName = document.getElementById('lblSidebarTeacherName');
  const lblSidebarTeacherRole = document.getElementById('lblSidebarTeacherRole');
  const userAvatarCircle = document.getElementById('userAvatarCircle');
  const sidebarLinks = document.querySelectorAll('.sidebar-link');
  const spaViews = document.querySelectorAll('.spa-view');

  // Modal Nueva Clase
  const modalClassForm = document.getElementById('modalClassForm');
  const modalClassFormTitle = document.getElementById('modalClassFormTitle');
  const formClass = document.getElementById('formClass');
  const editSessionId = document.getElementById('editSessionId');
  const inpFormAssignment = document.getElementById('inpFormAssignment');
  const inpFormDate = document.getElementById('inpFormDate');
  const inpFormStatus = document.getElementById('inpFormStatus');
  const inpFormModality = document.getElementById('inpFormModality');
  const inpFormTopic = document.getElementById('inpFormTopic');
  const inpFormNotes = document.getElementById('inpFormNotes');
  const btnCloseModalClassForm = document.getElementById('btnCloseModalClassForm');
  const btnCancelClassForm = document.getElementById('btnCancelClassForm');

  // Modal IA Challenge
  const modalAIChallenge = document.getElementById('modalAIChallenge');
  const aiSessionId = document.getElementById('aiSessionId');
  const aiClassCourse = document.getElementById('aiClassCourse');
  const aiClassTopic = document.getElementById('aiClassTopic');
  const aiQuestionCount = document.getElementById('aiQuestionCount');
  const aiQuestionType = document.getElementById('aiQuestionType');
  const aiCustomPrompt = document.getElementById('aiCustomPrompt');
  const aiResultBox = document.getElementById('aiResultBox');
  const aiResultTitle = document.getElementById('aiResultTitle');
  const aiResultShareUrl = document.getElementById('aiResultShareUrl');
  const btnCopyAILink = document.getElementById('btnCopyAILink');
  const btnPreviewAIStudent = document.getElementById('btnPreviewAIStudent');
  const btnTriggerAICreation = document.getElementById('btnTriggerAICreation');
  const aiSpinner = document.getElementById('aiSpinner');
  const btnCloseModalAI = document.getElementById('btnCloseModalAI');
  const btnCancelAIModal = document.getElementById('btnCancelAIModal');

  // Elementos Vista 2: Continuidad Pedagógica
  const contCriticalCount = document.getElementById('contCriticalCount');
  const contMediumCount = document.getElementById('contMediumCount');
  const contRegularCount = document.getElementById('contRegularCount');
  const contStudentsTbody = document.getElementById('contStudentsTbody');
  const contCourseSubtitle = document.getElementById('contCourseSubtitle');
  const btnNewPedagogicalAlert = document.getElementById('btnNewPedagogicalAlert');

  // Modal Alerta de Continuidad
  const modalAlertForm = document.getElementById('modalAlertForm');
  const formAlert = document.getElementById('formAlert');
  const inpAlertStudent = document.getElementById('inpAlertStudent');
  const inpAlertRiskLevel = document.getElementById('inpAlertRiskLevel');
  const inpAlertReason = document.getElementById('inpAlertReason');
  const inpAlertObs = document.getElementById('inpAlertObs');
  const btnCloseModalAlert = document.getElementById('btnCloseModalAlert');
  const btnCancelAlertForm = document.getElementById('btnCancelAlertForm');

  // Elementos Vista 3: Planificación Anual
  const planSubjectTitle = document.getElementById('planSubjectTitle');
  const planCommissionSubtitle = document.getElementById('planCommissionSubtitle');
  const planProgressLabel = document.getElementById('planProgressLabel');
  const planProgressBar = document.getElementById('planProgressBar');
  const planUnitsContainer = document.getElementById('planUnitsContainer');

  // Elementos Vista 4: Mi Trabajo Docente
  const workloadName = document.getElementById('workloadName');
  const workloadDept = document.getElementById('workloadDept');
  const workloadLegajo = document.getElementById('workloadLegajo');
  const workloadAvatar = document.getElementById('workloadAvatar');
  const workloadCoursesCount = document.getElementById('workloadCoursesCount');
  const workloadStudentsCount = document.getElementById('workloadStudentsCount');
  const workloadHoursCount = document.getElementById('workloadHoursCount');
  const workloadCoursesList = document.getElementById('workloadCoursesList');

  // Elementos Vista 6: Comunicados
  const announcementsContainer = document.getElementById('announcementsContainer');
  const btnNewAnnouncement = document.getElementById('btnNewAnnouncement');
  const modalAnnouncementForm = document.getElementById('modalAnnouncementForm');
  const formAnnouncement = document.getElementById('formAnnouncement');
  const inpAnnTitle = document.getElementById('inpAnnTitle');
  const inpAnnBody = document.getElementById('inpAnnBody');
  const inpAnnUrgent = document.getElementById('inpAnnUrgent');
  const btnCloseModalAnn = document.getElementById('btnCloseModalAnn');
  const btnCancelAnnForm = document.getElementById('btnCancelAnnForm');

  // Elementos Vista 7: Docentes
  const colleaguesList = document.getElementById('colleaguesList');

  // Elementos Vista 8: Materias
  const subjectsCatalogList = document.getElementById('subjectsCatalogList');

  // Elementos Vista 9: Períodos
  const periodsTimelineList = document.getElementById('periodsTimelineList');

  // Toast
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toastMsg');
  const toastIcon = document.getElementById('toastIcon');

  function showToast(message, icon = 'ℹ️', duration = 3000) {
    if (!toast) return;
    toastMsg.textContent = message;
    toastIcon.textContent = icon;
    toast.classList.remove('translate-y-20', 'opacity-0');
    setTimeout(() => {
      toast.classList.add('translate-y-20', 'opacity-0');
    }, duration);
  }
  window.showToast = showToast;

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTodayString() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const dayName = days[dateObj.getDay()] || '';
    return `${dayName} ${parts[2]}/${parts[1]}`;
  }

  function getSelectedAssignmentId() {
    if (selectedCourseFilter !== 'all') {
      return Number(selectedCourseFilter);
    }
    return allAssignments.length > 0 ? allAssignments[0].assignment_id : 1;
  }

  // ============================================================================
  // CARGA INICIAL: Asignaciones y Sesiones de Cátedra
  // ============================================================================
  async function init() {
    try {
      const res = await fetch('/api/v2/teacher/assignments');
      if (!res.ok) throw new Error('Error al conectar con la cátedra');
      const data = await res.json();
      currentTeacher = data.teacher;
      allAssignments = data.assignments || [];

      if (lblSidebarTeacherName && currentTeacher) {
        lblSidebarTeacherName.textContent = currentTeacher.full_name || 'Docente de Cátedra';
        lblSidebarTeacherRole.textContent = 'Docente • Cátedra UNM';
        if (userAvatarCircle) {
          const initials = (currentTeacher.full_name || 'DC').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
          userAvatarCircle.textContent = initials || 'DC';
        }
      }

      populateAssignmentSelects();
      await loadAllSessions();

      // Enrutador de vista inicial según hash o default 'bitacora'
      const hash = window.location.hash.replace('#', '').toLowerCase();
      if (hash && ['bitacora', 'continuidad', 'planificacion', 'trabajo', 'seguimiento', 'comunicados', 'docentes', 'materias', 'periodos'].includes(hash)) {
        switchView(hash);
      } else {
        switchView('bitacora');
      }
    } catch (err) {
      console.error(err);
      showToast('Error cargando datos de cátedra', '⚠️');
    }
  }

  function populateAssignmentSelects() {
    // Filtro superior
    if (selCourseFilter) {
      selCourseFilter.innerHTML = '<option value="all">Todos los cursos</option>';
      allAssignments.forEach(a => {
        const label = `${a.subject_name} (${a.commission})`;
        const optFilter = document.createElement('option');
        optFilter.value = String(a.assignment_id);
        optFilter.textContent = label;
        selCourseFilter.appendChild(optFilter);
      });
    }

    // Modal Form Clase
    if (inpFormAssignment) {
      inpFormAssignment.innerHTML = '';
      allAssignments.forEach(a => {
        const label = `${a.subject_name} (${a.commission})`;
        const optForm = document.createElement('option');
        optForm.value = String(a.assignment_id);
        optForm.textContent = label;
        inpFormAssignment.appendChild(optForm);
      });
    }
  }

  // ============================================================================
  // SPA ROUTER: NAVEGACIÓN ENTRE LOS 9 MÓDULOS
  // ============================================================================
  function switchView(viewId) {
    activeViewId = viewId;
    window.location.hash = viewId;

    // Actualizar clases activas en el sidebar
    sidebarLinks.forEach(link => {
      const v = link.dataset.view;
      if (v === viewId) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });

    // Ocultar todas las vistas y mostrar la seleccionada
    const targetMap = {
      bitacora: 'viewBitacora',
      continuidad: 'viewContinuidad',
      planificacion: 'viewPlanificacion',
      trabajo: 'viewTrabajo',
      seguimiento: 'viewSeguimiento',
      comunicados: 'viewComunicados',
      docentes: 'viewDocentes',
      materias: 'viewMaterias',
      periodos: 'viewPeriodos'
    };

    spaViews.forEach(viewEl => {
      viewEl.classList.add('hidden');
      viewEl.classList.remove('block');
    });

    const targetId = targetMap[viewId] || 'viewBitacora';
    const activeEl = document.getElementById(targetId);
    if (activeEl) {
      activeEl.classList.remove('hidden');
      activeEl.classList.add('block');
    }

    // Disparar carga de datos según la vista
    switch (viewId) {
      case 'bitacora':
        renderView();
        break;
      case 'continuidad':
        loadContinuityView();
        break;
      case 'planificacion':
        loadPlanningView();
        break;
      case 'trabajo':
        loadWorkloadView();
        break;
      case 'seguimiento':
        // Vista ejecutiva con enlaces directos al backoffice
        break;
      case 'comunicados':
        loadAnnouncementsView();
        break;
      case 'docentes':
        loadDocentesView();
        break;
      case 'materias':
        loadMateriasView();
        break;
      case 'periodos':
        loadPeriodosView();
        break;
    }
  }

  // ============================================================================
  // MÓDULO 1: BITÁCORA (TIMELINE SEMANAL Y KPIS)
  // ============================================================================
  async function loadAllSessions() {
    try {
      if (allAssignments.length === 0) {
        allSessions = [];
        renderView();
        return;
      }

      const sessionPromises = allAssignments.map(a =>
        fetch(`/api/v2/teacher/sessions?assignment_id=${a.assignment_id}&academic_year=2026`)
          .then(r => r.ok ? r.json() : [])
          .then(list => list.map(item => ({ ...item, assignment: a })))
      );

      const results = await Promise.all(sessionPromises);
      allSessions = results.flat();
      renderView();
    } catch (err) {
      console.error(err);
      showToast('Error cargando sesiones', '⚠️');
    }
  }

  function renderView() {
    let filtered = allSessions;
    if (selectedCourseFilter !== 'all') {
      filtered = allSessions.filter(s => String(s.teacher_assignment_id) === String(selectedCourseFilter));
    }

    updateKPIs(filtered);
    const weekGroups = groupSessionsByWeek(filtered);
    renderWeeks(weekGroups);
  }

  function updateKPIs(sessions) {
    const dictadas = sessions.filter(s => (s.status || '').toLowerCase() === 'dictada').length;
    const planificadas = sessions.filter(s => (s.status || '').toLowerCase() !== 'dictada').length;
    const total = dictadas + planificadas;
    const pct = total > 0 ? Math.round((dictadas / total) * 100) : 0;

    if (kpiClassesCompleted) kpiClassesCompleted.textContent = dictadas;
    if (kpiClassesPlanned) kpiClassesPlanned.textContent = planificadas;
    if (kpiProgressPct) kpiProgressPct.textContent = `${pct}%`;
    if (kpiProgressBar) kpiProgressBar.style.width = `${pct}%`;

    const todayStr = formatShortDate(getTodayString());
    if (kpiClassesPlannedSub) kpiClassesPlannedSub.textContent = `desde hoy, ${todayStr}`;
  }

  function groupSessionsByWeek(sessions) {
    const sorted = [...sessions].sort((a, b) => (b.session_date || '').localeCompare(a.session_date || ''));
    const groups = {};

    sorted.forEach(s => {
      const d = s.session_date ? new Date(s.session_date + 'T12:00:00') : new Date();
      const day = d.getDay();
      const diffToMonday = (day === 0 ? -6 : 1) - day;
      const monday = new Date(d);
      monday.setDate(d.getDate() + diffToMonday);

      const friday = new Date(monday);
      friday.setDate(monday.getDate() + 4);

      const key = `${monday.toISOString().slice(0, 10)}_${friday.toISOString().slice(0, 10)}`;
      if (!groups[key]) {
        groups[key] = { monday, friday, sessions: [] };
      }
      groups[key].sessions.push(s);
    });

    return Object.values(groups);
  }

  function getMonthName(mIdx) {
    const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return months[mIdx] || '';
  }

  function renderWeeks(weekGroups) {
    if (!weeksContainer) return;

    if (weekGroups.length === 0) {
      weeksContainer.innerHTML = `
        <div class="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
          <p class="text-slate-700 font-bold text-sm">No hay clases cargadas para este filtro</p>
          <p class="text-slate-400 text-xs mt-1">Presiona "+ Nueva clase" para registrar una sesión en la bitácora.</p>
        </div>
      `;
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    weeksContainer.innerHTML = weekGroups.map(group => {
      const mDay = group.monday.getDate();
      const fDay = group.friday.getDate();
      const monthName = getMonthName(group.friday.getMonth());
      const weekTitle = `Semana del ${mDay} al ${fDay} de ${monthName}`;

      let badgeHtml = '';
      if (today >= group.monday && today <= group.friday) {
        badgeHtml = `<span class="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">Esta semana</span>`;
      } else if (today < group.monday) {
        badgeHtml = `<span class="bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">Próxima</span>`;
      }

      const countLabel = `${group.sessions.length} clases`;

      return `
        <div class="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden transition-all duration-200">
          <div class="px-6 py-4 flex items-center justify-between border-b border-slate-100 bg-white">
            <div class="flex items-center gap-2.5">
              <span class="text-slate-400 text-xs">˅</span>
              <h3 class="text-xs sm:text-sm font-bold text-slate-800">${escapeHtml(weekTitle)}</h3>
              ${badgeHtml}
            </div>
            <span class="text-[11px] font-medium text-slate-400">${countLabel}</span>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-100 bg-slate-50/50">
                  <th class="py-3 px-6 font-semibold w-28">Fecha</th>
                  <th class="py-3 px-6 font-semibold w-48">Curso</th>
                  <th class="py-3 px-6 font-semibold">Eje / Tema</th>
                  <th class="py-3 px-6 font-semibold w-28 text-center">Estado</th>
                  <th class="py-3 px-6 font-semibold w-56 text-right">Evaluación vinculada</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${group.sessions.map(s => renderSessionRow(s)).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    attachTableEventListeners();
  }

  function renderSessionRow(s) {
    const dateFormatted = formatShortDate(s.session_date);
    const courseName = s.assignment
      ? `${s.assignment.subject_name} • ${s.assignment.commission}`
      : 'Cátedra UNM';

    const st = (s.status || 'Planificada').toLowerCase();
    let statusBadge = '';
    if (st === 'dictada') {
      statusBadge = `<span class="bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-3 py-0.5 rounded-full text-[11px] font-semibold">Dictada</span>`;
    } else if (st === 'adelantada') {
      statusBadge = `<span class="bg-purple-50 text-purple-700 border border-purple-200/80 px-3 py-0.5 rounded-full text-[11px] font-semibold">Adelantada</span>`;
    } else {
      statusBadge = `<span class="bg-blue-50 text-blue-700 border border-blue-200/80 px-3 py-0.5 rounded-full text-[11px] font-semibold">Planificada</span>`;
    }

    let evalHtml = '';
    if (s.activities && s.activities.length > 0) {
      evalHtml = s.activities.map(act => {
        const isInstitutional = act.created_by_role && act.created_by_role !== 'teacher';
        const instBadge = isInstitutional 
          ? `<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded text-[9px] font-bold" title="Evaluación encomendada por autoridad">🏛️ ${escapeHtml(act.created_by_role.toUpperCase())}</span>`
          : '';
        return `
          <div class="inline-flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg text-slate-700 font-medium text-[11px] transition">
            ${instBadge}
            <span>${act.evaluation_format === 'cuestionario' ? '📝' : '💼'} ${escapeHtml(act.title)}</span>
            <button type="button" class="btn-copy-eval text-slate-400 hover:text-slate-800 text-[10px] ml-1" data-token="${escapeHtml(act.shareable_token)}" title="Copiar enlace del alumno">📋</button>
            <a href="/estudiante?token=${escapeHtml(act.shareable_token)}" target="_blank" class="text-emerald-700 hover:underline text-[10px] font-bold" title="Probar como estudiante">Ver</a>
          </div>
        `;
      }).join('');
    } else {
      evalHtml = `
        <div class="flex items-center justify-end gap-2">
          <span class="text-slate-300 font-light">—</span>
          <button type="button" class="btn-quick-ai text-[11px] text-emerald-800 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 font-semibold px-2 py-0.5 rounded-md border border-emerald-200 transition" data-id="${s.id}">
            + Vincular IA
          </button>
        </div>
      `;
    }

    return `
      <tr class="hover:bg-slate-50/80 transition-colors">
        <td class="py-3.5 px-6 font-bold text-slate-900 whitespace-nowrap">${escapeHtml(dateFormatted)}</td>
        <td class="py-3.5 px-6 text-slate-600 font-medium whitespace-nowrap">${escapeHtml(courseName)}</td>
        <td class="py-3.5 px-6 font-medium text-slate-800">${escapeHtml(s.topic_title)}</td>
        <td class="py-3.5 px-6 text-center whitespace-nowrap">${statusBadge}</td>
        <td class="py-3.5 px-6 text-right whitespace-nowrap">${evalHtml}</td>
      </tr>
    `;
  }

  function attachTableEventListeners() {
    document.querySelectorAll('.btn-quick-ai').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        openAIModal(id);
      });
    });

    document.querySelectorAll('.btn-copy-eval').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const token = e.currentTarget.dataset.token;
        const fullUrl = `${window.location.origin}/estudiante?token=${token}`;
        navigator.clipboard.writeText(fullUrl).then(() => {
          showToast('Enlace para estudiantes copiado al portapapeles', '📋');
        }).catch(() => {
          showToast(`Token: ${token}`, '📋');
        });
      });
    });
  }

  // ============================================================================
  // MÓDULO 2: CONTINUIDAD PEDAGÓGICA (ALERTAS Y TRAYECTORIAS)
  // ============================================================================
  let currentContinuityStudents = [];

  async function loadContinuityView() {
    const aid = getSelectedAssignmentId();
    try {
      const res = await fetch(`/api/v2/teacher/continuity?assignment_id=${aid}`);
      if (!res.ok) throw new Error('Error al cargar continuidad pedagógica');
      const data = await res.json();

      const summary = data.summary || { regular_count: 0, medium_count: 0, critical_count: 0 };
      if (contCriticalCount) contCriticalCount.textContent = summary.critical_count || 0;
      if (contMediumCount) contMediumCount.textContent = summary.medium_count || 0;
      if (contRegularCount) contRegularCount.textContent = summary.regular_count || 0;

      // Actualizar subtítulo con el curso activo
      const activeAssign = allAssignments.find(a => a.assignment_id === aid);
      if (contCourseSubtitle && activeAssign) {
        contCourseSubtitle.textContent = `${activeAssign.subject_name} (${activeAssign.commission})`;
      }

      currentContinuityStudents = data.students || [];
      renderContinuityStudents(currentContinuityStudents);
    } catch (err) {
      console.error(err);
      showToast('Error cargando continuidad pedagógica', '⚠️');
    }
  }

  function renderContinuityStudents(students) {
    if (!contStudentsTbody) return;

    if (students.length === 0) {
      contStudentsTbody.innerHTML = `
        <tr>
          <td colspan="7" class="py-8 text-center text-slate-400">
            No hay estudiantes registrados en la nómina de esta comisión.
          </td>
        </tr>
      `;
      return;
    }

    contStudentsTbody.innerHTML = students.map(s => {
      const risk = s.risk_level || 'bajo';
      let riskBadge = '';
      if (risk === 'critico') {
        riskBadge = `<span class="bg-red-50 text-red-700 border border-red-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Crítico</span>`;
      } else if (risk === 'medio') {
        riskBadge = `<span class="bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Medio</span>`;
      } else {
        riskBadge = `<span class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Regular</span>`;
      }

      const alertDiag = (s.alert_reason && s.alert_reason !== 'trayectoria_regular')
        ? `<div class="text-[11px] text-slate-700 font-semibold">${escapeHtml(s.alert_reason.replace(/_/g, ' '))}</div>
           <div class="text-[10px] text-slate-400 mt-0.5 truncate max-w-xs">${escapeHtml(s.observations || '')}</div>`
        : `<span class="text-slate-400 text-[11px] italic">Sin alertas activas</span>`;

      const scoreDisplay = s.last_score !== null && s.last_score !== undefined
        ? `${s.last_score > 10 ? (s.last_score / 10).toFixed(1) : s.last_score} / 10`
        : '—';
      const attendancesCount = s.presents !== undefined ? s.presents : (s.attendances || 0);

      return `
        <tr class="hover:bg-slate-50/80 transition-colors">
          <td class="py-3 px-6 font-semibold text-slate-900">${escapeHtml(s.full_name)}</td>
          <td class="py-3 px-6 text-slate-500 font-mono text-[11px]">${escapeHtml(s.dni_legajo || s.dni || '')}</td>
          <td class="py-3 px-6 text-center font-bold text-slate-700">${attendancesCount} cls</td>
          <td class="py-3 px-6 text-center font-semibold text-slate-800">${scoreDisplay}</td>
          <td class="py-3 px-6 text-center">${riskBadge}</td>
          <td class="py-3 px-6">${alertDiag}</td>
          <td class="py-3 px-6 text-right">
            <button type="button" class="btn-create-alert-student text-emerald-800 hover:text-emerald-950 font-bold text-[11px] bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition" data-sid="${s.student_id}">
              + Alerta
            </button>
          </td>
        </tr>
      `;
    }).join('');

    // Listener para abrir modal con el estudiante preseleccionado
    document.querySelectorAll('.btn-create-alert-student').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const sid = Number(e.currentTarget.dataset.sid);
        openAlertModal(sid);
      });
    });
  }

  function openAlertModal(preselectedStudentId = null) {
    if (!modalAlertForm) return;

    if (inpAlertStudent) {
      inpAlertStudent.innerHTML = '';
      currentContinuityStudents.forEach(s => {
        const opt = document.createElement('option');
        opt.value = String(s.student_id);
        const docLabel = s.dni_legajo || s.dni || '';
        opt.textContent = `${s.full_name} (${docLabel})`;
        if (preselectedStudentId && s.student_id === preselectedStudentId) {
          opt.selected = true;
        }
        inpAlertStudent.appendChild(opt);
      });
    }

    if (inpAlertRiskLevel) inpAlertRiskLevel.value = 'medio';
    if (inpAlertReason) inpAlertReason.value = 'dificultad_evaluativa';
    if (inpAlertObs) inpAlertObs.value = '';

    modalAlertForm.classList.remove('hidden');
  }

  function closeAlertModal() {
    if (modalAlertForm) modalAlertForm.classList.add('hidden');
  }

  async function handleAlertSubmit(e) {
    e.preventDefault();
    const aid = getSelectedAssignmentId();
    const payload = {
      student_id: Number(inpAlertStudent.value),
      teacher_assignment_id: aid,
      risk_level: inpAlertRiskLevel.value,
      alert_reason: inpAlertReason.value,
      observations: inpAlertObs.value.trim(),
      status: 'activa'
    };

    try {
      const res = await fetch('/api/v2/teacher/continuity/alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Error al registrar alerta');
      closeAlertModal();
      showToast('Alerta de continuidad registrada', '✅');
      await loadContinuityView();
    } catch (err) {
      console.error(err);
      showToast('Error al registrar alerta', '⚠️');
    }
  }

  // ============================================================================
  // MÓDULO 3: PLANIFICACIÓN ANUAL (PROGRAMA DE CÁTEDRA)
  // ============================================================================
  async function loadPlanningView() {
    const aid = getSelectedAssignmentId();
    try {
      const res = await fetch(`/api/v2/teacher/planning?assignment_id=${aid}`);
      if (!res.ok) throw new Error('Error cargando planificación anual');
      const data = await res.json();

      if (planSubjectTitle) planSubjectTitle.textContent = data.subject_name || 'Materia de Cátedra';
      if (planCommissionSubtitle) {
        planCommissionSubtitle.textContent = `Comisión ${data.commission || 'A'} • ${data.total_sessions} clases planificadas (${data.completed_sessions} dictadas)`;
      }
      if (planProgressLabel) planProgressLabel.textContent = `${data.progress_pct}%`;
      if (planProgressBar) planProgressBar.style.width = `${data.progress_pct}%`;

      renderPlanningUnits(data.units || []);
    } catch (err) {
      console.error(err);
      showToast('Error cargando planificación anual', '⚠️');
    }
  }

  function renderPlanningUnits(units) {
    if (!planUnitsContainer) return;

    if (units.length === 0) {
      planUnitsContainer.innerHTML = `
        <div class="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300">
          <p class="text-slate-700 font-bold text-sm">No hay unidades cargadas en el programa oficial</p>
          <p class="text-slate-400 text-xs mt-1">Puedes cargarlas desde el Backoffice institucional.</p>
        </div>
      `;
      return;
    }

    planUnitsContainer.innerHTML = units.map(u => {
      const statusBadge = u.completed
        ? `<span class="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full">Completada</span>`
        : `<span class="bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full">En desarrollo</span>`;

      return `
        <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs hover:border-slate-300 transition">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div class="flex items-center gap-3">
              <span class="w-8 h-8 rounded-xl brand-emerald text-white flex items-center justify-center font-bold text-xs shrink-0">
                U${u.unit_number}
              </span>
              <div>
                <h4 class="text-sm font-bold text-slate-900">${escapeHtml(u.title)}</h4>
                <p class="text-xs text-slate-400">${u.hours} horas cátedra estimadas</p>
              </div>
            </div>
            <div>${statusBadge}</div>
          </div>
          <div class="pt-3 text-xs text-slate-600 leading-relaxed">
            <p class="font-semibold text-slate-700 mb-1">Núcleos de Contenido:</p>
            <p>${escapeHtml(u.contents)}</p>
            ${u.bibliography ? `<p class="mt-2 text-slate-500 font-medium"><span class="font-bold text-slate-700">Bibliografía:</span> ${escapeHtml(u.bibliography)}</p>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // MÓDULO 4: MI TRABAJO DOCENTE (CARGA Y FICHA ACADÉMICA)
  // ============================================================================
  async function loadWorkloadView() {
    try {
      const res = await fetch('/api/v2/teacher/workload');
      if (!res.ok) throw new Error('Error al cargar carga docente');
      const data = await res.json();

      const t = data.teacher || {};
      const m = data.metrics || { active_courses: 0, total_students: 0, weekly_hours: 0 };

      if (workloadName) workloadName.textContent = t.full_name || 'Sin docente asignado';
      if (workloadDept) workloadDept.textContent = t.department || 'Universidad Nacional de Moreno';
      if (workloadLegajo) workloadLegajo.textContent = `Legajo: ${t.legajo || '—'}`;
      if (workloadAvatar) {
        const initials = (t.full_name || 'UNM').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
        workloadAvatar.textContent = initials;
      }

      if (workloadCoursesCount) workloadCoursesCount.textContent = m.active_courses;
      if (workloadStudentsCount) workloadStudentsCount.textContent = m.total_students;
      if (workloadHoursCount) workloadHoursCount.textContent = `${m.weekly_hours}h`;

      renderWorkloadCourses(data.courses || []);
    } catch (err) {
      console.error(err);
      showToast('Error cargando trabajo docente', '⚠️');
    }
  }

  function renderWorkloadCourses(courses) {
    if (!workloadCoursesList) return;

    if (courses.length === 0) {
      workloadCoursesList.innerHTML = `
        <div class="p-6 text-center text-slate-400 text-xs">
          No hay asignaciones docentes registradas en este período.
        </div>
      `;
      return;
    }

    workloadCoursesList.innerHTML = courses.map(c => `
      <div class="p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/60 transition">
        <div class="flex items-center gap-3.5">
          <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center font-bold text-sm shrink-0">
            ${escapeHtml((c.subject_name || 'M')[0])}
          </div>
          <div>
            <h5 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(c.subject_name)}</h5>
            <p class="text-xs text-slate-500">Comisión ${escapeHtml(c.commission)} • Régimen Cuatrimestral</p>
          </div>
        </div>

        <div class="flex items-center gap-6 text-xs text-slate-600">
          <div>
            <span class="block font-bold text-slate-900 text-sm">${c.enrolled_count}</span>
            <span class="text-[10px] text-slate-400">Estudiantes</span>
          </div>
          <div>
            <span class="block font-bold text-slate-900 text-sm">${c.weekly_hours} hs</span>
            <span class="text-[10px] text-slate-400">Semanales</span>
          </div>
          <button type="button" class="btn-filter-this-course brand-emerald brand-emerald-hover text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow-2xs transition" data-aid="${c.assignment_id}">
            Ver Bitácora
          </button>
        </div>
      </div>
    `).join('');

    document.querySelectorAll('.btn-filter-this-course').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const aid = e.currentTarget.dataset.aid;
        selectedCourseFilter = String(aid);
        if (selCourseFilter) selCourseFilter.value = selectedCourseFilter;
        switchView('bitacora');
      });
    });
  }

  // ============================================================================
  // MÓDULO 6: COMUNICADOS (TABLÓN DE CÁTEDRA)
  // ============================================================================
  async function loadAnnouncementsView() {
    const aid = getSelectedAssignmentId();
    try {
      const res = await fetch(`/api/v2/teacher/announcements?assignment_id=${aid}`);
      if (!res.ok) throw new Error('Error al cargar comunicados');
      const list = await res.json();
      renderAnnouncements(list);
    } catch (err) {
      console.error(err);
      showToast('Error cargando comunicados', '⚠️');
    }
  }

  function renderAnnouncements(list) {
    if (!announcementsContainer) return;

    if (list.length === 0) {
      announcementsContainer.innerHTML = `
        <div class="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
          <p class="text-slate-700 font-bold text-sm">No hay comunicados publicados para este curso</p>
          <p class="text-slate-400 text-xs mt-1">Presiona "+ Nuevo Comunicado" para enviar un aviso a los alumnos.</p>
        </div>
      `;
      return;
    }

    announcementsContainer.innerHTML = list.map(a => {
      const urgentBadge = a.is_urgent
        ? `<span class="bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">🚨 Urgente</span>`
        : '';

      const dateStr = a.created_at ? a.created_at.slice(0, 10) : getTodayString();

      return `
        <div class="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs hover:border-slate-300 transition">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
            <div class="flex items-center gap-2.5">
              ${urgentBadge}
              <h4 class="text-sm font-bold text-slate-900">${escapeHtml(a.title)}</h4>
            </div>
            <span class="text-xs text-slate-400 font-mono">${escapeHtml(dateStr)}</span>
          </div>
          <p class="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">${escapeHtml(a.body)}</p>
        </div>
      `;
    }).join('');
  }

  function openAnnouncementModal() {
    if (inpAnnTitle) inpAnnTitle.value = '';
    if (inpAnnBody) inpAnnBody.value = '';
    if (inpAnnUrgent) inpAnnUrgent.checked = false;
    if (modalAnnouncementForm) modalAnnouncementForm.classList.remove('hidden');
  }

  function closeAnnouncementModal() {
    if (modalAnnouncementForm) modalAnnouncementForm.classList.add('hidden');
  }

  async function handleAnnouncementSubmit(e) {
    e.preventDefault();
    const aid = getSelectedAssignmentId();
    const payload = {
      teacher_assignment_id: aid,
      title: inpAnnTitle.value.trim(),
      body: inpAnnBody.value.trim(),
      is_urgent: inpAnnUrgent.checked
    };

    try {
      const res = await fetch('/api/v2/teacher/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Error al publicar comunicado');
      closeAnnouncementModal();
      showToast('Comunicado publicado con éxito', '📢');
      await loadAnnouncementsView();
    } catch (err) {
      console.error(err);
      showToast('Error al publicar comunicado', '⚠️');
    }
  }

  // ============================================================================
  // MÓDULO 7: DOCENTES (DIRECTORIO Y EQUIPO DE CÁTEDRA)
  // ============================================================================
  async function loadDocentesView() {
    try {
      const res = await fetch('/api/v2/users');
      if (!res.ok) throw new Error('Error al cargar docentes');
      const data = await res.json();
      const userList = Array.isArray(data) ? data : (data.users || []);

      // Filtrar estrictamente usuarios con roles docentes o de conducción académica (excluir estudiantes)
      const docentesOnly = userList.filter(u => {
        const roles = (u.roles || []).map(r => typeof r === 'string' ? r : r.role);
        const hasAcademicRole = roles.some(r => ['teacher', 'coordinator', 'dean', 'faculty', 'rectorate', 'admin'].includes(r));
        const isStudent = roles.includes('student');
        return hasAcademicRole && !isStudent;
      });
      renderDocentes(docentesOnly);
    } catch (err) {
      console.error(err);
      showToast('Error cargando docentes', '⚠️');
    }
  }

  function renderDocentes(users) {
    if (!colleaguesList) return;

    if (users.length === 0) {
      colleaguesList.innerHTML = `<div class="p-6 text-center text-slate-400 text-xs">No hay docentes registrados.</div>`;
      return;
    }

    colleaguesList.innerHTML = users.map(u => {
      const initials = (u.full_name || 'DC').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
      const rolesStr = (u.roles || []).map(r => r.custom_title || r.role).join(', ') || 'Docente de Cátedra';
      const deptStr = (u.roles && u.roles[0] && u.roles[0].department_name) ? u.roles[0].department_name : 'Departamento Académico UNM';

      return `
        <div class="p-4 flex items-center justify-between hover:bg-slate-50/60 transition">
          <div class="flex items-center gap-3.5">
            <div class="w-10 h-10 rounded-full bg-[#0d5f4e] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
              ${initials}
            </div>
            <div>
              <h5 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(u.full_name)}</h5>
              <p class="text-xs text-slate-500">${escapeHtml(rolesStr)} • ${escapeHtml(deptStr)}</p>
            </div>
          </div>
          <div class="text-right text-xs">
            <span class="text-slate-400 font-mono text-[11px]">${escapeHtml(u.email || '')}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // MÓDULO 8: MATERIAS (PLAN DE ESTUDIOS OFICIAL)
  // ============================================================================
  async function loadMateriasView() {
    try {
      const res = await fetch('/api/v2/subjects');
      if (!res.ok) throw new Error('Error al cargar materias');
      const subjects = await res.json();
      renderMaterias(subjects);
    } catch (err) {
      console.error(err);
      showToast('Error cargando materias', '⚠️');
    }
  }

  function renderMaterias(subjects) {
    if (!subjectsCatalogList) return;

    if (subjects.length === 0) {
      subjectsCatalogList.innerHTML = `<div class="p-6 text-center text-slate-400 text-xs">No hay materias disponibles.</div>`;
      return;
    }

    subjectsCatalogList.innerHTML = subjects.map(s => {
      const yearLabel = s.default_year_level ? `${s.default_year_level}° Año` : 'Curricular';
      const epistemicPills = (s.epistemic_areas || []).map(ep => `
        <span class="inline-block text-[10px] font-semibold px-2 py-0.5 rounded border" style="background-color: ${ep.color_hex}15; color: ${ep.color_hex}; border-color: ${ep.color_hex}40;">
          ${escapeHtml(ep.name)}
        </span>
      `).join(' ');

      return `
        <div class="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/60 transition">
          <div class="flex items-center gap-3">
            <span class="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 font-mono font-bold text-xs flex items-center justify-center border border-slate-200">
              ${escapeHtml(s.code || 'MAT')}
            </span>
            <div>
              <h5 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(s.name)}</h5>
              <div class="flex items-center gap-1.5 mt-1">
                <span class="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-semibold border border-slate-200">${yearLabel}</span>
                ${epistemicPills}
              </div>
            </div>
          </div>
          <div class="text-right text-xs">
            <span class="text-slate-400 font-mono text-[11px]">${s.total_hours_catalog || 64} hs</span>
          </div>
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // MÓDULO 9: PERÍODOS ACADÉMICOS
  // ============================================================================
  async function loadPeriodosView() {
    try {
      const res = await fetch('/api/v2/teacher/academic-periods');
      if (!res.ok) throw new Error('Error al cargar períodos');
      const periods = await res.json();
      renderPeriodos(periods);
    } catch (err) {
      console.error(err);
      showToast('Error cargando períodos académicos', '⚠️');
    }
  }

  function renderPeriodos(periods) {
    if (!periodsTimelineList) return;

    if (periods.length === 0) {
      periodsTimelineList.innerHTML = `<div class="p-6 text-center text-slate-400 text-xs">No hay períodos configurados para 2026.</div>`;
      return;
    }

    periodsTimelineList.innerHTML = periods.map(p => {
      const isVigente = p.status === 'en_curso' || p.is_active || false;
      const statusBadge = isVigente
        ? `<span class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">Vigente</span>`
        : `<span class="bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase">Programado</span>`;

      const codeTag = p.period_type ? p.period_type.toUpperCase().slice(0, 4) : (p.code || '2026');
      const descText = p.description || (p.period_type === 'clases' ? 'Período lectivo regular de dictado de clases' : 'Turno general y mesas de examen');

      return `
        <div class="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/60 transition">
          <div class="flex items-center gap-3.5">
            <div class="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center shrink-0">
              <span class="text-[10px] font-bold text-slate-400 uppercase">${escapeHtml(codeTag)}</span>
              <span class="text-xs font-bold text-slate-800">2026</span>
            </div>
            <div>
              <h5 class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(p.name)}</h5>
              <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(descText)}</p>
              <p class="text-[11px] font-mono text-slate-400 mt-0.5">Desde ${escapeHtml(p.start_date)} hasta ${escapeHtml(p.end_date)}</p>
            </div>
          </div>
          <div>${statusBadge}</div>
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // MODAL NUEVA CLASE
  // ============================================================================
  function openNewClassModal() {
    editSessionId.value = '';
    modalClassFormTitle.textContent = 'Registrar Clase en la Bitácora';
    inpFormDate.value = getTodayString();
    inpFormStatus.value = 'Planificada';
    inpFormModality.value = 'presencial';
    inpFormTopic.value = '';
    inpFormNotes.value = '';
    modalClassForm.classList.remove('hidden');
    inpFormTopic.focus();
  }

  function closeNewClassModal() {
    modalClassForm.classList.add('hidden');
  }

  async function handleClassSubmit(e) {
    e.preventDefault();
    const payload = {
      teacher_assignment_id: Number(inpFormAssignment.value),
      academic_year: 2026,
      session_number: allSessions.length + 1,
      session_date: inpFormDate.value,
      teaching_modality: inpFormModality.value,
      topic_title: inpFormTopic.value.trim(),
      pedagogical_notes: inpFormNotes.value.trim(),
      status: inpFormStatus.value
    };

    try {
      const res = await fetch('/api/v2/teacher/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Error al guardar sesión');
      closeNewClassModal();
      showToast('Clase registrada en la bitácora', '✅');
      await loadAllSessions();
    } catch (err) {
      console.error(err);
      showToast('Error al registrar la clase', '⚠️');
    }
  }

  // ============================================================================
  // MODAL PUENTE INTELIGENTE IA
  // ============================================================================
  function openAIModal(sessionId) {
    const session = allSessions.find(s => s.id === sessionId);
    if (!session) return;

    aiSessionId.value = session.id;
    const courseLabel = session.assignment
      ? `${session.assignment.subject_name} • ${session.assignment.commission}`
      : 'Cátedra UNM';
    aiClassCourse.textContent = courseLabel;
    aiClassTopic.textContent = `Tema: ${session.topic_title}`;
    aiCustomPrompt.value = '';
    aiResultBox.classList.add('hidden');
    btnTriggerAICreation.disabled = false;
    modalAIChallenge.classList.remove('hidden');
  }

  function closeAIModal() {
    modalAIChallenge.classList.add('hidden');
  }

  async function handleTriggerAICreation() {
    const sid = Number(aiSessionId.value);
    if (!sid) return;

    const formatRadio = document.querySelector('input[name="aiFormat"]:checked');
    const formatType = formatRadio ? formatRadio.value : 'cuestionario';
    const qCount = Number(aiQuestionCount.value) || 5;
    const qType = aiQuestionType.value;
    const promptCustom = aiCustomPrompt.value.trim();

    btnTriggerAICreation.disabled = true;
    aiSpinner.classList.remove('hidden');

    try {
      const res = await fetch(`/api/v2/teacher/sessions/${sid}/generate-challenge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format_type: formatType,
          question_count: qCount,
          question_type: qType,
          custom_instructions: promptCustom
        })
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.detail || 'Fallo al generar evaluación');
      }

      const result = await res.json();
      const token = result.shareable_token;
      const fullUrl = `${window.location.origin}/estudiante?token=${token}`;

      aiResultTitle.textContent = `"${result.title}" vinculado a la clase`;
      aiResultShareUrl.value = fullUrl;
      btnPreviewAIStudent.href = `/estudiante?token=${token}`;
      aiResultBox.classList.remove('hidden');

      showToast('¡Desafío evaluativo vinculado con éxito!', '🎉');
      await loadAllSessions();
    } catch (err) {
      console.error(err);
      alert(`Error al generar con IA: ${err.message}`);
    } finally {
      btnTriggerAICreation.disabled = false;
      aiSpinner.classList.add('hidden');
    }
  }

  // ============================================================================
  // EVENT LISTENERS GLOBALES
  // ============================================================================
  document.addEventListener('DOMContentLoaded', () => {
    init();

    // Filtro superior reactivo
    if (selCourseFilter) {
      selCourseFilter.addEventListener('change', (e) => {
        selectedCourseFilter = e.target.value;
        switchView(activeViewId);
      });
    }

    // Navegación Sidebar SPA
    sidebarLinks.forEach(link => {
      link.addEventListener('click', (e) => {
        const targetView = e.currentTarget.dataset.view;
        if (targetView) {
          switchView(targetView);
        }
      });
    });

    // Modal Nueva Clase
    if (btnOpenNewClassModal) btnOpenNewClassModal.addEventListener('click', openNewClassModal);
    if (btnCloseModalClassForm) btnCloseModalClassForm.addEventListener('click', closeNewClassModal);
    if (btnCancelClassForm) btnCancelClassForm.addEventListener('click', closeNewClassModal);
    if (formClass) formClass.addEventListener('submit', handleClassSubmit);

    // Modal IA
    if (btnCloseModalAI) btnCloseModalAI.addEventListener('click', closeAIModal);
    if (btnCancelAIModal) btnCancelAIModal.addEventListener('click', closeAIModal);
    if (btnTriggerAICreation) btnTriggerAICreation.addEventListener('click', handleTriggerAICreation);

    if (btnCopyAILink) {
      btnCopyAILink.addEventListener('click', () => {
        if (aiResultShareUrl && aiResultShareUrl.value) {
          navigator.clipboard.writeText(aiResultShareUrl.value);
          showToast('Enlace copiado al portapapeles', '📋');
        }
      });
    }

    // Modal Alertas de Continuidad
    if (btnNewPedagogicalAlert) {
      btnNewPedagogicalAlert.addEventListener('click', () => openAlertModal());
    }
    if (btnCloseModalAlert) btnCloseModalAlert.addEventListener('click', closeAlertModal);
    if (btnCancelAlertForm) btnCancelAlertForm.addEventListener('click', closeAlertModal);
    if (formAlert) formAlert.addEventListener('submit', handleAlertSubmit);

    // Modal Comunicados
    if (btnNewAnnouncement) btnNewAnnouncement.addEventListener('click', openAnnouncementModal);
    if (btnCloseModalAnn) btnCloseModalAnn.addEventListener('click', closeAnnouncementModal);
    if (btnCancelAnnForm) btnCancelAnnForm.addEventListener('click', closeAnnouncementModal);
    if (formAnnouncement) formAnnouncement.addEventListener('submit', handleAnnouncementSubmit);

    // Soporte para popstate / botón atrás
    window.addEventListener('hashchange', () => {
      const hash = window.location.hash.replace('#', '').toLowerCase();
      if (hash && hash !== activeViewId) {
        switchView(hash);
      }
    });
  });

})();
