/**
 * Módulo Integrado de Reporte de Pruebas y Sugerencias de Mejora (APIA Standalone)
 * Disponible de forma autónoma en Backoffice (/backoffice), Bitácora Docente (/docente)
 * y Portal del Estudiante (/estudiante).
 */
(function () {
    if (window.__apiaFeedbackReporterInitialized) return;
    window.__apiaFeedbackReporterInitialized = true;

    const CAT_META = {
        mejora: { label: '💡 Sugerencia de Mejora', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
        bug: { label: '🐞 Error / Bug', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
        ux: { label: '🎨 Diseño / UX', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
        pedagogia: { label: '🎓 Pedagogía / Contenidos', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
        acierto: { label: '✅ Punto Fuerte', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
    };

    const PRIO_META = {
        alta: { label: 'Alta', cls: 'bg-rose-100 text-rose-800' },
        media: { label: 'Media', cls: 'bg-amber-100 text-amber-800' },
        baja: { label: 'Baja', cls: 'bg-slate-100 text-slate-700' }
    };

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function detectContext() {
        const path = window.location.pathname.toLowerCase();
        let pageContext = 'Consola Institucional';
        let activeTab = 'General';
        let activeRole = 'Sin especificar';

        if (path.includes('docente') || path === '/' || path.includes('bitacora')) {
            pageContext = 'Bitácora Docente';
            const activeLink = document.querySelector('.sidebar-link.active');
            if (activeLink) activeTab = activeLink.textContent.trim();
            activeRole = 'Docente';
        } else if (path.includes('estudiante')) {
            pageContext = 'Portal del Estudiante';
            const titleEl = document.getElementById('lblHeaderCourseName');
            if (titleEl) activeTab = titleEl.textContent.trim().slice(0, 60);
            activeRole = 'Estudiante';
        } else {
            pageContext = 'Backoffice / Gobierno Curricular';
            const crumb = document.getElementById('headerCurrentTabTitle');
            if (crumb) activeTab = crumb.textContent.trim();
            const roleEl = document.getElementById('lblUserActiveRole');
            if (roleEl) activeRole = roleEl.textContent.trim();
        }

        return { pageContext, activeTab, activeRole };
    }

    function injectWidget() {
        const wrapper = document.createElement('div');
        wrapper.id = 'apiaFeedbackWidgetRoot';
        wrapper.innerHTML = `
            <!-- Botón Flotante Inferior Izquierdo -->
            <button id="btnOpenFeedbackReporter" type="button"
                title="Registrar observaciones, errores o sugerencias de mejora para generar el reporte final"
                style="position:fixed;bottom:18px;left:18px;z-index:45;"
                class="flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-900 hover:bg-emerald-900 text-white text-xs font-bold shadow-lg border border-slate-700 transition cursor-pointer">
                <span>📝</span>
                <span>Reporte de Pruebas</span>
                <span id="badgeFeedbackCount" class="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold leading-none">0</span>
            </button>

            <!-- Modal / Panel Lateral de Reporte -->
            <div id="modalFeedbackReporter" class="hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
                <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                    <!-- Cabecera -->
                    <div class="px-5 py-4 bg-gradient-to-r from-[#0d5f4e] to-slate-900 text-white flex items-center justify-between">
                        <div>
                            <h3 class="text-sm font-bold flex items-center gap-2">
                                <span>📝</span>
                                <span>Reporte de Pruebas y Sugerencias de Mejora</span>
                            </h3>
                            <p id="lblFeedbackCapturedCtx" class="text-[11px] text-emerald-100 mt-0.5">Contexto capturado automáticamente</p>
                        </div>
                        <button id="btnCloseFeedbackReporter" type="button" class="p-1.5 rounded-lg hover:bg-white/10 text-white text-sm font-bold cursor-pointer">✕</button>
                    </div>

                    <!-- Cuerpo -->
                    <div class="p-5 overflow-y-auto space-y-4 flex-1">
                        <!-- Formulario Nueva Nota -->
                        <form id="formFeedbackNote" class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-600 mb-1">Tu nombre (Evaluador):</label>
                                    <input id="inpFeedbackTester" type="text" placeholder="Ej: Lic. María Gómez"
                                        class="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none">
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-600 mb-1">Categoría:</label>
                                    <select id="selFeedbackCategory" class="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600">
                                        <option value="mejora">💡 Sugerencia de Mejora</option>
                                        <option value="bug">🐞 Error / Bug</option>
                                        <option value="ux">🎨 Diseño / Usabilidad (UX)</option>
                                        <option value="pedagogia">🎓 Pedagogía / Contenidos</option>
                                        <option value="acierto">✅ Punto Fuerte</option>
                                    </select>
                                </div>
                                <div>
                                    <label class="block text-[11px] font-bold text-slate-600 mb-1">Prioridad:</label>
                                    <select id="selFeedbackPriority" class="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600">
                                        <option value="media">Media</option>
                                        <option value="alta">Alta</option>
                                        <option value="baja">Baja</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label class="block text-[11px] font-bold text-slate-600 mb-1">Título breve de la observación:</label>
                                <input id="inpFeedbackTitle" type="text" required placeholder="Ej: Simplificar la carga de unidades desde Word"
                                    class="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none">
                            </div>

                            <div>
                                <label class="block text-[11px] font-bold text-slate-600 mb-1">Detalle / Propuesta de mejora:</label>
                                <textarea id="inpFeedbackDesc" rows="3" required placeholder="Describí qué probaste, qué ocurrió o qué mejora sugerís..."
                                    class="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none"></textarea>
                            </div>

                            <div class="flex items-center justify-between pt-1">
                                <span id="lblFeedbackSaveStatus" class="text-[11px] text-emerald-700 font-semibold"></span>
                                <button type="submit" class="px-4 py-2 bg-[#0d5f4e] hover:bg-[#09483b] text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer">
                                    + Guardar Observación
                                </button>
                            </div>
                        </form>

                        <!-- Listado de Observaciones Guardadas -->
                        <div>
                            <div class="flex items-center justify-between mb-2">
                                <h4 class="text-xs font-bold text-slate-700 uppercase tracking-wider">Observaciones Registradas</h4>
                                <span id="lblFeedbackListCount" class="text-[11px] text-slate-400 font-semibold">0 notas</span>
                            </div>
                            <div id="listFeedbackNotes" class="space-y-2 max-h-60 overflow-y-auto pr-1">
                                <p class="text-xs text-slate-400 italic py-4 text-center">Aún no registraste observaciones.</p>
                            </div>
                        </div>
                    </div>

                    <!-- Pie con Exportación -->
                    <div class="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <span class="text-[11px] text-slate-500">Las notas se guardan localmente aunque limpies los datos de prueba.</span>
                        <div class="flex items-center gap-2">
                            <a href="/api/feedback/export?format=txt" download="Reporte_Pruebas_APIA.txt"
                                class="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition">
                                📋 Exportar .TXT
                            </a>
                            <a href="/api/feedback/export?format=docx" download="Reporte_Pruebas_APIA.docx"
                                class="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs transition">
                                📄 Descargar Reporte Word (.docx)
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(wrapper);

        const modal = document.getElementById('modalFeedbackReporter');
        const btnOpen = document.getElementById('btnOpenFeedbackReporter');
        const btnClose = document.getElementById('btnCloseFeedbackReporter');
        const form = document.getElementById('formFeedbackNote');
        const inpTester = document.getElementById('inpFeedbackTester');

        try {
            const savedName = localStorage.getItem('apia_feedback_tester_name');
            if (savedName) inpTester.value = savedName;
        } catch (e) {}

        btnOpen.addEventListener('click', () => {
            const ctx = detectContext();
            const ctxLbl = document.getElementById('lblFeedbackCapturedCtx');
            if (ctxLbl) {
                ctxLbl.textContent = `Contexto actual: ${ctx.pageContext} · ${ctx.activeTab} (Rol: ${ctx.activeRole})`;
            }
            modal.classList.remove('hidden');
            loadNotes();
        });

        btnClose.addEventListener('click', () => modal.classList.add('hidden'));
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.classList.add('hidden');
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const ctx = detectContext();
            const testerName = (inpTester.value || 'Evaluador UNM').trim();
            try { localStorage.setItem('apia_feedback_tester_name', testerName); } catch (err) {}

            const payload = {
                tester_name: testerName,
                category: document.getElementById('selFeedbackCategory').value,
                priority: document.getElementById('selFeedbackPriority').value,
                page_context: ctx.pageContext,
                active_tab: ctx.activeTab,
                active_role: ctx.activeRole,
                title: document.getElementById('inpFeedbackTitle').value.trim(),
                description: document.getElementById('inpFeedbackDesc').value.trim()
            };

            const statusEl = document.getElementById('lblFeedbackSaveStatus');
            try {
                const res = await fetch('/api/feedback/notes', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!res.ok) throw new Error('Error al guardar');
                document.getElementById('inpFeedbackTitle').value = '';
                document.getElementById('inpFeedbackDesc').value = '';
                if (statusEl) {
                    statusEl.textContent = '✅ Observación guardada en el reporte.';
                    setTimeout(() => { statusEl.textContent = ''; }, 2500);
                }
                await loadNotes();
            } catch (err) {
                if (statusEl) statusEl.textContent = '⚠️ No se pudo guardar la observación.';
            }
        });

        loadNotes();
    }

    async function loadNotes() {
        try {
            const res = await fetch('/api/feedback/notes');
            if (!res.ok) return;
            const data = await res.json();
            const notes = data.notes || [];

            const badge = document.getElementById('badgeFeedbackCount');
            if (badge) badge.textContent = String(notes.length);
            const countLbl = document.getElementById('lblFeedbackListCount');
            if (countLbl) countLbl.textContent = `${notes.length} nota${notes.length === 1 ? '' : 's'}`;

            const container = document.getElementById('listFeedbackNotes');
            if (!container) return;
            if (notes.length === 0) {
                container.innerHTML = '<p class="text-xs text-slate-400 italic py-4 text-center">Aún no registraste observaciones. Probá la app y anotá aquí tus sugerencias.</p>';
                return;
            }

            container.innerHTML = notes.map(n => {
                const c = CAT_META[n.category] || CAT_META.mejora;
                const p = PRIO_META[n.priority] || PRIO_META.media;
                return `
                    <div class="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                        <div class="min-w-0 flex-1 space-y-1">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="text-[10px] font-bold px-2 py-0.5 rounded-md border ${c.cls}">${c.label}</span>
                                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md ${p.cls}">Prioridad ${p.label}</span>
                                <span class="text-[10px] text-slate-400">${escapeHtml(n.page_context)} · ${escapeHtml(n.active_tab || '')}</span>
                            </div>
                            <p class="text-xs font-bold text-slate-900">${escapeHtml(n.title)}</p>
                            <p class="text-xs text-slate-600 whitespace-pre-line">${escapeHtml(n.description)}</p>
                            <p class="text-[10px] text-slate-400">${escapeHtml(n.tester_name)} · ${escapeHtml(n.created_at)}</p>
                        </div>
                        <button type="button" data-delete-feedback-id="${n.id}" title="Eliminar nota"
                            class="text-slate-400 hover:text-rose-600 text-xs font-bold px-1.5 py-1 rounded-lg hover:bg-rose-50 transition cursor-pointer shrink-0">🗑️</button>
                    </div>
                `;
            }).join('');

            container.querySelectorAll('[data-delete-feedback-id]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-delete-feedback-id');
                    await fetch(`/api/feedback/notes/${id}`, { method: 'DELETE' });
                    await loadNotes();
                });
            });
        } catch (err) {
            console.warn('Error cargando notas de feedback:', err);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectWidget);
    } else {
        injectWidget();
    }
})();
