/**
 * simulation_runtime.js
 * Motor de simulación interactiva HTML5 Canvas con soporte multimodo:
 * 1. Simulación Estadística: Organización de datos, distribución de frecuencias e histogramas/polígonos.
 * 2. Simulación Geométrica/Trigonométrica: Sombra solar, vara métrica y semejanzas.
 * Ejecución en hilo del cliente web (60 FPS, cero lag de servidor).
 */

class SimulationRuntime {
    constructor(canvasId, options = {}) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
        this.options = options;
        this.mode = 'trigonometry'; // 'trigonometry' | 'statistics' | 'physics' | 'parametric'

        // Parámetros Trigonometría
        this.params = {
            altura_vara: 1.5,
            sombra_vara: 0.9,
            sombra_torre: 18.0
        };

        // Parámetros Estadística
        this.statsParams = {
            sample_size: 120,
            class_intervals: 6,
            is_continuous: 1
        };

        // Parámetros Cinemática / Física
        this.physicsParams = {
            velocidad: 15.0,
            tiempo: 8.0,
            posicion_inicial: 0.0
        };

        // Parámetros Modelo Dinámico / General
        this.dynamicParams = {
            param_intensidad: 50.0,
            param_tasa: 2.5,
            param_factor: 10.0
        };

        this.currentPayload = null;
        this.startTime = performance.now();
        this.interactionLog = [];
        this.attemptCount = 0;

        this.init();
    }

    setMode(newMode, payload = {}) {
        this.currentPayload = payload;
        const pType = payload.type || '';
        if (newMode === 'physics' || pType === 'canvas_physics_kinematics') {
            this.mode = 'physics';
            if (payload.default_params) {
                this.physicsParams = { ...this.physicsParams, ...payload.default_params };
            }
        } else if (newMode === 'parametric' || pType === 'canvas_parametric_dynamic') {
            this.mode = 'parametric';
            if (payload.default_params) {
                this.dynamicParams = { ...this.dynamicParams, ...payload.default_params };
            }
        } else if (newMode === 'statistics' || pType === 'canvas_statistics_frequencies') {
            this.mode = 'statistics';
            if (payload.default_params) {
                this.statsParams.sample_size = payload.default_params.sample_size || 120;
                this.statsParams.class_intervals = payload.default_params.class_intervals || 6;
            }
        } else {
            this.mode = 'trigonometry';
            if (payload.default_params) {
                this.params = { ...this.params, ...payload.default_params };
            }
        }
        this.logEvent('simulation_mode_switched', { mode: this.mode });
        this.render();
    }

    init() {
        if (!this.canvas) return;
        this.logEvent('simulation_initialized', { initial_mode: this.mode });
        this.render();
    }

    logEvent(eventType, details = {}) {
        const timeOffsetMs = Math.round(performance.now() - this.startTime);
        this.interactionLog.push({
            event: eventType,
            time_ms: timeOffsetMs,
            details: details
        });
    }

    updateParam(key, value) {
        const numVal = parseFloat(value);
        if (isNaN(numVal)) return;

        if (this.mode === 'physics') {
            this.physicsParams[key] = numVal;
            this.logEvent('physics_slider_changed', { param: key, value: numVal });
        } else if (this.mode === 'parametric') {
            this.dynamicParams[key] = numVal;
            this.logEvent('parametric_slider_changed', { param: key, value: numVal });
        } else if (this.mode === 'statistics') {
            this.statsParams[key] = numVal;
            this.logEvent('stats_slider_changed', { param: key, value: numVal });
        } else {
            this.params[key] = numVal;
            this.logEvent('trig_slider_changed', { param: key, value: numVal });
        }
        this.render();
    }

    render() {
        if (!this.ctx) return;
        if (this.mode === 'physics') {
            this._renderPhysics();
        } else if (this.mode === 'parametric') {
            this._renderParametric();
        } else if (this.mode === 'statistics') {
            this._renderStatistics();
        } else {
            this._renderTrigonometry();
        }
    }

    // =========================================================================
    // RENDERIZADO: LABORATORIO DE ESTADÍSTICA Y FRECUENCIAS (UNM)
    // =========================================================================
    _renderStatistics() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        ctx.clearRect(0, 0, w, h);

        // Fondo
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, w, h);

        const padLeft = 65;
        const padRight = 30;
        const padTop = 45;
        const padBottom = 60;
        const plotW = w - padLeft - padRight;
        const plotH = h - padTop - padBottom;

        const N = this.statsParams.sample_size;
        const K = Math.max(4, Math.min(12, Math.round(this.statsParams.class_intervals)));
        const isContinuous = this.statsParams.is_continuous === 1;

        // Distribución simulada (Campana asimétrica realista tipo salarios o edades)
        // Generación de frecuencias que suman exactamente N
        const rawWeights = [];
        for (let i = 0; i < K; i++) {
            const z = (i - K * 0.35) / (K * 0.28);
            const wVal = Math.exp(-0.5 * z * z) + 0.12;
            rawWeights.push(wVal);
        }
        const sumW = rawWeights.reduce((a, b) => a + b, 0);
        let freqs = rawWeights.map(w => Math.round((w / sumW) * N));
        const diffN = N - freqs.reduce((a, b) => a + b, 0);
        freqs[Math.floor(K / 2)] += diffN;

        const maxFreq = Math.max(...freqs, 10);

        // Ejes
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, padTop);
        ctx.lineTo(padLeft, h - padBottom);
        ctx.lineTo(w - padRight, h - padBottom);
        ctx.stroke();

        // Título y Leyenda
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.fillText(`Distribución de Frecuencias (N = ${N} casos, K = ${K} intervalos)`, padLeft, 25);

        ctx.font = '11px Inter, sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('f_i (Frecuencia Absoluta)', 12, padTop - 10);
        ctx.fillText(isContinuous ? 'Intervalos de Clase [Li, Ls) — Histograma Contiguo' : 'Categorías Separadas — Diagrama de Barras', padLeft + plotW / 2 - 120, h - 15);

        // Líneas guía horizontales
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        const yTicks = 4;
        for (let i = 1; i <= yTicks; i++) {
            const tickVal = Math.round((maxFreq / yTicks) * i);
            const yPos = (h - padBottom) - (plotH / yTicks) * i;
            ctx.beginPath();
            ctx.moveTo(padLeft, yPos);
            ctx.lineTo(w - padRight, yPos);
            ctx.stroke();

            ctx.fillStyle = '#64748b';
            ctx.font = '10px monospace';
            ctx.fillText(tickVal.toString(), padLeft - 30, yPos + 3);
        }
        ctx.setLineDash([]);

        // Dibujar Barras / Histograma
        const barTotalW = plotW / K;
        const gap = isContinuous ? 0 : barTotalW * 0.25;
        const barW = barTotalW - gap;
        const polygonPoints = [];

        const baseVal = 20; // e.g. Edad o Ingresos inicial
        const stepVal = Math.round(60 / K);

        for (let i = 0; i < K; i++) {
            const fi = freqs[i];
            const hi = ((fi / N) * 100).toFixed(1);
            const barH = (fi / maxFreq) * plotH;
            const x = padLeft + i * barTotalW + gap / 2;
            const y = (h - padBottom) - barH;

            // Relleno degradado azul UNM
            const grad = ctx.createLinearGradient(0, y, 0, h - padBottom);
            grad.addColorStop(0, '#2563eb');
            grad.addColorStop(1, '#1d4ed8');
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, barW, barH);

            // Borde
            ctx.strokeStyle = '#1e3a8a';
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, barW, barH);

            // Etiqueta de frecuencia sobre la barra
            ctx.fillStyle = '#1e293b';
            ctx.font = 'bold 10px monospace';
            ctx.fillText(`${fi} (${hi}%)`, x + (barW / 2) - 18, y - 6);

            // Etiqueta del intervalo en el eje X
            const lInf = baseVal + i * stepVal;
            const lSup = lInf + stepVal;
            ctx.fillStyle = '#475569';
            ctx.font = '9px Inter, sans-serif';
            ctx.fillText(`[${lInf}-${lSup})`, x + (barW / 2) - 16, h - padBottom + 16);

            // Punto medio para el polígono de frecuencias
            polygonPoints.push({ x: x + barW / 2, y: y });
        }

        // Trazar Polígono de Frecuencias (línea magenta sobre marcas de clase)
        if (polygonPoints.length > 1) {
            ctx.strokeStyle = '#d946ef';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(polygonPoints[0].x, polygonPoints[0].y);
            for (let i = 1; i < polygonPoints.length; i++) {
                ctx.lineTo(polygonPoints[i].x, polygonPoints[i].y);
            }
            ctx.stroke();

            // Puntos en marcas de clase
            ctx.fillStyle = '#a21caf';
            polygonPoints.forEach(pt => {
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
                ctx.fill();
            });
        }
    }

    // =========================================================================
    // RENDERIZADO: TRIGONOMETRÍA / GEOMETRÍA
    // =========================================================================
    _renderTrigonometry() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        ctx.clearRect(0, 0, w, h);

        const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
        skyGrad.addColorStop(0, '#e0f2fe');
        skyGrad.addColorStop(1, '#f8fafc');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, w, h);

        const groundY = h - 60;
        ctx.fillStyle = '#64748b';
        ctx.fillRect(0, groundY, w, 60);

        ctx.fillStyle = '#22c55e';
        ctx.fillRect(0, groundY - 4, w, 4);

        const angle = Math.atan2(this.params.altura_vara, this.params.sombra_vara);
        const sunX = w - 120;
        const sunY = 50;

        ctx.save();
        ctx.beginPath();
        ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 18;
        ctx.fill();
        ctx.restore();

        const varaBaseX = 160;
        const pxPerMeter = 7.0;
        const varaVisualH = Math.min(this.params.altura_vara * 35, 120);
        const varaVisualS = this.params.sombra_vara * 35;

        ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
        ctx.fillRect(varaBaseX, groundY - 2, varaVisualS, 6);

        ctx.strokeStyle = '#f59e0b';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(varaBaseX + varaVisualS, groundY);
        ctx.lineTo(varaBaseX, groundY - varaVisualH);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#b45309';
        ctx.fillRect(varaBaseX - 3, groundY - varaVisualH, 6, varaVisualH);

        ctx.fillStyle = '#0f172a';
        ctx.font = '12px Inter, sans-serif';
        ctx.fillText(`Vara: ${this.params.altura_vara}m`, varaBaseX - 35, groundY - varaVisualH - 10);
        ctx.fillText(`Sombra: ${this.params.sombra_vara}m`, varaBaseX + 5, groundY + 20);

        const torreBaseX = 400;
        const torreRealH = this.params.sombra_torre * (this.params.altura_vara / this.params.sombra_vara);
        const torreVisualH = Math.min(torreRealH * pxPerMeter, groundY - 20);
        const torreVisualS = Math.min(this.params.sombra_torre * pxPerMeter, w - torreBaseX - 20);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
        ctx.fillRect(torreBaseX, groundY - 2, torreVisualS, 6);

        ctx.strokeStyle = '#eab308';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(torreBaseX + torreVisualS, groundY);
        ctx.lineTo(torreBaseX, groundY - torreVisualH);
        ctx.stroke();
        ctx.setLineDash([]);

        this._drawTrussTower(ctx, torreBaseX, groundY, torreVisualH);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.fillText('Torre: H = ? (Incógnita)', torreBaseX - 45, groundY - torreVisualH - 12);
        ctx.fillText(`Sombra: ${this.params.sombra_torre}m`, torreBaseX + 25, groundY + 20);

        const angleDeg = ((angle * 180) / Math.PI).toFixed(1);
        ctx.fillStyle = '#b45309';
        ctx.font = '11px monospace';
        ctx.fillText(`θ solar = ${angleDeg}°`, varaBaseX + varaVisualS + 8, groundY - 10);
    }

    _drawTrussTower(ctx, x, groundY, height) {
        ctx.save();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.5;

        const baseHalfW = 20;
        const topHalfW = 6;
        const topY = groundY - height;

        ctx.beginPath();
        ctx.moveTo(x - baseHalfW, groundY);
        ctx.lineTo(x - topHalfW, topY);
        ctx.lineTo(x + topHalfW, topY);
        ctx.lineTo(x + baseHalfW, groundY);
        ctx.stroke();

        ctx.lineWidth = 1;
        const steps = 8;
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const currentY = groundY - height * t;
            const currentHalfW = baseHalfW * (1 - t) + topHalfW * t;

            ctx.beginPath();
            ctx.moveTo(x - currentHalfW, currentY);
            ctx.lineTo(x + currentHalfW, currentY);
            ctx.stroke();

            if (i < steps) {
                const nextT = (i + 1) / steps;
                const nextY = groundY - height * nextT;
                const nextHalfW = baseHalfW * (1 - nextT) + topHalfW * nextT;

                ctx.beginPath();
                ctx.moveTo(x - currentHalfW, currentY);
                ctx.lineTo(x + nextHalfW, nextY);
                ctx.moveTo(x + currentHalfW, currentY);
                ctx.lineTo(x - nextHalfW, nextY);
                ctx.stroke();
            }
        }

        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(x, topY - 18);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, topY - 18, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();

        ctx.restore();
    }

    _renderPhysics() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        ctx.clearRect(0, 0, w, h);

        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#f8fafc');
        grad.addColorStop(1, '#e2e8f0');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        const v = this.physicsParams.velocidad || 15.0;
        const t = this.physicsParams.tiempo || 8.0;
        const x0 = this.physicsParams.posicion_inicial || 0.0;
        const dist = x0 + (v * t);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Laboratorio de Cinemática: Movimiento Rectilíneo Uniforme (MRU)', 24, 32);

        ctx.font = '12px system-ui, sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText(`Ley horaria: x(t) = x₀ + v · t | Distancia alcanzada: Δx = ${dist.toFixed(1)} m`, 24, 52);

        const trackY = h - 75;
        const trackStartX = 50;
        const trackEndX = w - 50;
        const trackW = trackEndX - trackStartX;

        ctx.fillStyle = '#334155';
        ctx.fillRect(trackStartX, trackY, trackW, 14);

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(trackStartX, trackY + 7);
        ctx.lineTo(trackEndX, trackY + 7);
        ctx.stroke();
        ctx.setLineDash([]);

        const maxScaleDist = 350.0;
        const stepDist = 50.0;
        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        for (let m = 0; m <= maxScaleDist; m += stepDist) {
            const mx = trackStartX + (m / maxScaleDist) * trackW;
            ctx.beginPath();
            ctx.moveTo(mx, trackY + 14);
            ctx.lineTo(mx, trackY + 22);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillText(`${m}m`, mx, trackY + 34);
        }

        const clampedDist = Math.min(dist, maxScaleDist);
        const carX = trackStartX + (clampedDist / maxScaleDist) * trackW;
        const carY = trackY - 2;

        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath();
        ctx.ellipse(carX, carY + 3, 26, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(carX - 25, carY - 20, 50, 16, [6, 10, 2, 2]);
        else ctx.rect(carX - 25, carY - 20, 50, 16);
        ctx.fill();

        ctx.fillStyle = '#93c5fd';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(carX - 12, carY - 30, 24, 12, [4, 4, 0, 0]);
        else ctx.rect(carX - 12, carY - 30, 24, 12);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(carX - 15, carY - 2, 6, 0, Math.PI * 2);
        ctx.arc(carX + 15, carY - 2, 6, 0, Math.PI * 2);
        ctx.fill();

        const vecLen = Math.min(70, Math.max(25, v * 1.8));
        ctx.strokeStyle = '#059669';
        ctx.fillStyle = '#059669';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(carX + 25, carY - 12);
        ctx.lineTo(carX + 25 + vecLen, carY - 12);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(carX + 25 + vecLen, carY - 17);
        ctx.lineTo(carX + 33 + vecLen, carY - 12);
        ctx.lineTo(carX + 25 + vecLen, carY - 7);
        ctx.closePath();
        ctx.fill();

        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`v = ${v.toFixed(1)} m/s`, carX + 30 + vecLen, carY - 9);

        const insetX = w - 240;
        const insetY = 20;
        const insetW = 210;
        const insetH = 150;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(insetX, insetY, insetW, insetH, 10);
        else ctx.rect(insetX, insetY, insetW, insetH);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText('Gráfico Horario: x(t)', insetX + 12, insetY + 18);

        const axX = insetX + 35;
        const axY = insetY + insetH - 25;
        const axW = insetW - 50;
        const axH = insetH - 50;

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(axX, insetY + 28);
        ctx.lineTo(axX, axY);
        ctx.lineTo(axX + axW, axY);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '9px monospace';
        ctx.textAlign = 'right';
        ctx.fillText('t (s)', axX + axW, axY + 14);
        ctx.textAlign = 'center';
        ctx.fillText('x (m)', axX - 16, insetY + 36);

        const normT = Math.min(1.0, t / 20.0);
        const normX = Math.min(1.0, dist / maxScaleDist);
        const ptX = axX + normT * axW;
        const ptY = axY - normX * axH;

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(axX, axY - (x0 / maxScaleDist) * axH);
        ctx.lineTo(ptX, ptY);
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(ptX, ptY, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`(${t.toFixed(1)}s, ${dist.toFixed(1)}m)`, Math.min(ptX + 6, insetX + insetW - 65), ptY - 6);
    }

    _renderParametric() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        ctx.clearRect(0, 0, w, h);

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);

        const intensidad = this.dynamicParams.param_intensidad || 50.0;
        const tasa = this.dynamicParams.param_tasa || 2.5;
        const factor = this.dynamicParams.param_factor || 10.0;
        const targetVal = intensidad * tasa;

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        for (let x = 40; x < w; x += 40) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        for (let y = 30; y < h; y += 30) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Laboratorio de Experimentación Paramétrica y Dinámica', 24, 34);

        ctx.font = '12px system-ui, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`Modelo Dinámico: Y = Intensidad (${intensidad}) × Tasa (${tasa}) = ${targetVal.toFixed(1)} pts`, 24, 54);

        const startX = 60;
        const endX = w - 60;
        const baseY = h - 70;
        const curveH = h - 160;

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let px = startX; px <= endX; px += 4) {
            const prog = (px - startX) / (endX - startX);
            const val = Math.sin(prog * Math.PI * 1.5 + (tasa * 0.2)) * 0.4 + prog * 0.8;
            const py = baseY - (val * (intensidad / 100.0)) * curveH;
            if (px === startX) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.stroke();

        const activeX = startX + (intensidad / 100.0) * (endX - startX);
        const activeY = baseY - (targetVal / 250.0) * curveH;

        ctx.fillStyle = '#ec4899';
        ctx.beginPath();
        ctx.arc(activeX, activeY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(`Equilibrio: ${targetVal.toFixed(1)}`, activeX + 12, activeY - 10);
    }

    getAttemptTelemetry(studentInput) {
        const totalDurationMs = Math.round(performance.now() - this.startTime);
        let expected = 30.0;
        let tolerance = 2.0;

        if (this.mode === 'physics') {
            expected = (this.physicsParams.posicion_inicial || 0.0) + ((this.physicsParams.velocidad || 15.0) * (this.physicsParams.tiempo || 8.0));
            tolerance = 2.0;
        } else if (this.mode === 'parametric') {
            expected = (this.dynamicParams.param_intensidad || 50.0) * (this.dynamicParams.param_tasa || 2.5);
            tolerance = 3.0;
        } else if (this.mode === 'statistics') {
            expected = (this.currentPayload && this.currentPayload.correct_value) ? this.currentPayload.correct_value : 32.5;
            tolerance = 2.0;
        } else {
            expected = this.params.sombra_torre * (this.params.altura_vara / this.params.sombra_vara);
            tolerance = 1.0;
        }

        const diff = Math.abs(studentInput - expected);
        const isCorrect = diff <= tolerance;

        this.attemptCount++;
        this.logEvent('answer_submitted', {
            input: studentInput,
            expected: expected,
            is_correct: isCorrect
        });

        let score = isCorrect ? 100.0 : (diff < (tolerance * 3) ? 70.0 : 40.0);

        let curParams = {};
        if (this.mode === 'physics') curParams = { ...this.physicsParams };
        else if (this.mode === 'parametric') curParams = { ...this.dynamicParams };
        else if (this.mode === 'statistics') curParams = { ...this.statsParams };
        else curParams = { ...this.params };

        return {
            response_time_ms: totalDurationMs,
            score: score,
            is_correct: isCorrect,
            expected_value: Number(expected.toFixed(2)),
            interaction_log: this.interactionLog,
            attempt_number: this.attemptCount,
            current_params: curParams
        };
    }
}

window.SimulationRuntime = SimulationRuntime;
