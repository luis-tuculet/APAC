import logging
from typing import Dict, Any, Optional, List
from sqlalchemy.orm import Session
from sqlalchemy import func
from core.llm_router import llm_router
from core.pedagogical_prompts import SYSTEM_DUAL_ANALYTICS
from storage.models import (
    StudentAttempt, EducationalActivity, ActivitySubject,
    ClassSession, TeacherAssignment, StudentEnrollment
)

logger = logging.getLogger("Module5_DualAnalytics")


class DualAnalyticsAnalyzer:
    """
    Función 5: Analizador de rendimiento con doble salida.
    Genera simultáneamente:
    - Perspectiva Docente: Hallazgos didácticos para la clase y ajustes instruccionales.
    - Perspectiva Alumno: Plan de refuerzo personalizado y tutoría longitudinal.
    Optimizado para ejecución por lotes sin saturar la CPU de la notebook.
    """

    async def generate_dual_report(
        self,
        activity_id: int,
        student_id: Optional[str],
        db: Session,
        teacher_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Produce el reporte analítico dual (Docente + Alumno)."""
        activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
        if not activity:
            raise ValueError(f"Actividad {activity_id} no encontrada.")

        # Obtener intentos agregados
        query = db.query(StudentAttempt).filter(StudentAttempt.activity_id == activity_id)
        if student_id:
            student_attempts = query.filter(StudentAttempt.student_id == student_id).all()
        else:
            student_attempts = query.all()

        total_attempts = len(student_attempts)
        if total_attempts == 0:
            return {
                "teacher_report": {
                    "identified_bottlenecks": ["Sin datos registrados aún en la actividad."],
                    "didactic_recommendations": ["Compartir el enlace de la simulación con los estudiantes."],
                    "suggested_moodle_activities": ["Foro de debate sobre sombras solares."]
                },
                "student_report": {
                    "mastery_level": "Pendiente de inicio",
                    "reinforcement_path": ["Comenzar con la simulación interactiva básica."],
                    "motivational_summary": "¡Estás listo para resolver tu primer desafío práctico!"
                }
            }

        scores = [att.score for att in student_attempts]
        avg_score = round(sum(scores) / total_attempts, 2)
        avg_time_sec = round(sum(att.response_time_ms for att in student_attempts) / total_attempts / 1000, 1)

        user_prompt = f"""Actividad: {activity.title}
Total de intentos analizados: {total_attempts}
Puntaje promedio: {avg_score} / 100
Tiempo promedio de respuesta: {avg_time_sec} segundos
Competencias: {activity.competencies_tags}
Muestra de retroalimentaciones previas: {[att.socratic_feedback for att in student_attempts[:3] if att.socratic_feedback]}

Genera el reporte analítico dual de impacto pedagógico."""

        dual_output = await llm_router.generate_response(
            system_prompt=SYSTEM_DUAL_ANALYTICS,
            user_prompt=user_prompt,
            preferred_provider="gemini",
            db=db,
            teacher_id=teacher_id,
            json_output=True,
            temperature=0.2
        )

        # Inyectar métricas cuantitativas calculadas en el reporte final
        dual_output["telemetry_summary"] = {
            "total_attempts": total_attempts,
            "average_score": avg_score,
            "average_time_sec": avg_time_sec,
            "activity_title": activity.title
        }

        return dual_output

    def get_career_epistemic_heatmap(
        self,
        db: Session,
        career_id: int,
        cohort_year: Optional[int] = None,
        student_id: Optional[str] = None,
        epistemic_area_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Calcula la Matriz de Calor Longitudinal de Competencias por Área Epistémica.
        Permite desagregación por año, componente curricular y estudiante individual.
        Implementa tratamiento estadístico de sparsity (mínimo N=3 para considerar consolidado).
        """
        from storage.models import (
            Career, EpistemicArea, CareerSubject, Subject, SubjectEpistemicArea,
            StudentEnrollment, StudentAttempt, EducationalActivity, AttemptEpistemicScore,
            User, ActivitySubject, ClassSession, TeacherAssignment
        )

        career = db.query(Career).filter(Career.id == career_id).first()
        if not career:
            return {"error": f"Carrera con ID {career_id} no encontrada"}

        if epistemic_area_id:
            areas = db.query(EpistemicArea).filter(EpistemicArea.id == epistemic_area_id).all()
        else:
            areas = db.query(EpistemicArea).all()
        career_subjects = db.query(CareerSubject).filter(CareerSubject.career_id == career_id).all()

        # Mapeo: year_level -> lista de subjects
        year_subjects = {}
        for cs in career_subjects:
            year_subjects.setdefault(cs.year_level, []).append(cs.subject_id)

        # Mapeo: subject_id -> objeto Subject
        subjects_map = {s.id: s for s in db.query(Subject).all()}

        years = list(range(1, career.duration_years + 1))
        matrix_rows = []

        total_area_scores = {area.id: [] for area in areas}

        for y in years:
            subj_ids_in_year = year_subjects.get(y, [])
            row_cells = []

            for area in areas:
                # Buscar puntajes en AttemptEpistemicScore
                query = (
                    db.query(AttemptEpistemicScore.score, StudentAttempt.student_id, StudentAttempt.activity_id)
                    .join(StudentAttempt, AttemptEpistemicScore.attempt_id == StudentAttempt.id)
                    .join(EducationalActivity, StudentAttempt.activity_id == EducationalActivity.id)
                    .filter(AttemptEpistemicScore.epistemic_area_id == area.id)
                )

                # Filtrar por estudiante si se especificó
                if student_id:
                    query = query.filter(StudentAttempt.student_id == student_id)

                # Filtrar por cohorte / alumnos matriculados en la carrera
                enrollment_subq = db.query(StudentEnrollment.user_id).filter(
                    StudentEnrollment.career_id == career_id
                )
                if cohort_year:
                    enrollment_subq = enrollment_subq.filter(StudentEnrollment.cohort_year == cohort_year)

                if subj_ids_in_year:
                    # Filtrar por actividades de materias pertenecientes a este año de la carrera
                    query = query.filter(
                        EducationalActivity.activity_subjects.any(ActivitySubject.subject_id.in_(subj_ids_in_year)) |
                        EducationalActivity.class_session.has(
                            ClassSession.teacher_assignment.has(TeacherAssignment.subject_id.in_(subj_ids_in_year))
                        )
                    )
                else:
                    query = query.filter(False)

                if career_id:
                    stu_ids_list = [uid for (uid,) in enrollment_subq.all()]
                    if stu_ids_list:
                        query = query.filter(
                            (StudentAttempt.user_id.in_(stu_ids_list)) |
                            (StudentAttempt.student_id.in_([str(u) for u in stu_ids_list]))
                        )

                matching_scores = query.all()

                scores_vals = [s[0] for s in matching_scores]
                sample_count = len(scores_vals)

                if sample_count >= 1:
                    avg_score = round(sum(scores_vals) / sample_count, 1)
                    total_area_scores[area.id].extend(scores_vals)
                else:
                    avg_score = None

                # Determinar estado
                if sample_count < 2:
                    status = "insufficient"
                elif avg_score is not None and avg_score < 60.0:
                    status = "critical"
                elif avg_score is not None and avg_score < 75.0:
                    status = "in_progress"
                else:
                    status = "consolidated"

                # Desglose de asignaturas de ese año que tributan al área
                subj_breakdown = []
                for s_id in subj_ids_in_year:
                    link = (
                        db.query(SubjectEpistemicArea)
                        .filter(SubjectEpistemicArea.subject_id == s_id, SubjectEpistemicArea.epistemic_area_id == area.id)
                        .first()
                    )
                    if link and s_id in subjects_map:
                        subj_breakdown.append({
                            "subject_id": s_id,
                            "subject_name": subjects_map[s_id].name,
                            "contribution_weight": link.weight
                        })

                row_cells.append({
                    "epistemic_area_id": area.id,
                    "epistemic_area_name": area.name,
                    "color_hex": area.color_hex,
                    "score": avg_score,
                    "sample_count": sample_count,
                    "status": status,
                    "subjects_breakdown": subj_breakdown
                })

            matrix_rows.append({
                "row_type": "year",
                "label": f"{y}° Año",
                "year_level": y,
                "cells": row_cells
            })

        # Fila de Trayecto Total Acumulado
        total_cells = []
        for area in areas:
            vals = total_area_scores[area.id]
            if len(vals) >= 1:
                t_avg = round(sum(vals) / len(vals), 1)
                t_status = "insufficient" if len(vals) < 3 else ("critical" if t_avg < 60 else ("in_progress" if t_avg < 75 else "consolidated"))
            else:
                t_avg = None
                t_status = "insufficient"

            total_cells.append({
                "epistemic_area_id": area.id,
                "epistemic_area_name": area.name,
                "color_hex": area.color_hex,
                "score": t_avg,
                "sample_count": len(vals),
                "status": t_status
            })

        matrix_rows.append({
            "row_type": "total",
            "label": "Trayecto Total Acumulado",
            "year_level": 0,
            "cells": total_cells
        })

        return {
            "career_id": career.id,
            "career_name": career.name,
            "career_code": career.code,
            "epistemic_areas": [
                {"id": a.id, "name": a.name, "description": a.description, "color_hex": a.color_hex}
                for a in areas
            ],
            "matrix": matrix_rows
        }

    def get_cohort_comparison(
        self,
        db: Session,
        scope_role: str,
        user_id: Optional[int],
        year_a: int,
        year_b: int,
        dimension: str = "academic_year",
        subject_id: Optional[int] = None,
        career_id: Optional[int] = None,
        department_id: Optional[int] = None,
        epistemic_area_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Comparador interanual multinivel:
        - Docente: compara sus comisiones/materias entre cohortes o ciclos lectivos.
        - Coordinador Epistémico: visión transversal de todas las materias y carreras articuladas a su Área Epistémica.
        - Coordinador: compara toda la carrera y desglosa por materias/docentes.
        - Decano: compara todo el departamento y desglosa por carreras.
        - Rector / Admin: compara toda la universidad y desglosa por facultades.
        Soporta ambas dimensiones temporales: ciclo lectivo de cursada y cohorte de ingreso.
        """
        from storage.models import (
            Institution, Department, Career, Subject, CareerSubject, SubjectEpistemicArea,
            TeacherAssignment, StudentEnrollment, StudentAttempt, EducationalActivity,
            AttemptEpistemicScore, EpistemicArea, User, ActivitySubject
        )
        from core.auth import canonicalize_role
        scope_role = canonicalize_role(scope_role)
        if scope_role == "student":
            return {"error": "Acceso analítico restringido a personal docente y de gestión"}

        if scope_role == "epistemic_coordinator" and epistemic_area_id:
            areas = db.query(EpistemicArea).filter(EpistemicArea.id == epistemic_area_id).all()
        else:
            areas = db.query(EpistemicArea).all()

        # Determinar alcance y títulos institucionales
        scope_label = "Institución Completa (Rectorado)"
        if scope_role == "dean" and department_id:
            dept = db.query(Department).filter(Department.id == department_id).first()
            scope_label = f"Departamento: {dept.name}" if dept else "Departamento"
        elif scope_role == "epistemic_coordinator" and epistemic_area_id:
            ep_area = db.query(EpistemicArea).filter(EpistemicArea.id == epistemic_area_id).first()
            scope_label = f"Área Epistémica: {ep_area.name}" if ep_area else "Área Epistémica"
        elif scope_role == "coordinator" and career_id:
            car = db.query(Career).filter(Career.id == career_id).first()
            scope_label = f"Carrera: {car.name}" if car else "Carrera"
        elif scope_role == "teacher" and user_id:
            u_doc = db.query(User).filter(User.id == user_id).first()
            scope_label = f"Cátedras de: {u_doc.full_name}" if u_doc else "Mis Cátedras"

        def calculate_period_metrics(target_year: int) -> Dict[str, Any]:
            # Query base de intentos
            query = db.query(StudentAttempt).join(EducationalActivity, StudentAttempt.activity_id == EducationalActivity.id)

            # Filtro temporal según dimensión
            if dimension == "cohort_year":
                enrolled_uids = [str(e[0]) for e in db.query(StudentEnrollment.user_id).filter(StudentEnrollment.cohort_year == target_year).all()]
                if enrolled_uids:
                    query = query.filter(StudentAttempt.student_id.in_(enrolled_uids))
                else:
                    query = query.filter(False)
            else:
                # academic_year (ciclo lectivo)
                query = query.filter(StudentAttempt.academic_year == target_year)

            # Filtros de jerarquía y alcance con política Fail-Closed
            if scope_role == "teacher":
                teacher_subj_ids = [a.subject_id for a in db.query(TeacherAssignment).filter(TeacherAssignment.user_id == user_id).all()] if user_id else []
                if subject_id and subject_id in teacher_subj_ids:
                    query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id == subject_id)
                elif teacher_subj_ids:
                    query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id.in_(teacher_subj_ids))
                else:
                    query = query.filter(False)
            elif scope_role == "epistemic_coordinator":
                if not epistemic_area_id:
                    query = query.filter(False)
                else:
                    area_subj_ids = [
                        sea.subject_id
                        for sea in db.query(SubjectEpistemicArea)
                        .filter(SubjectEpistemicArea.epistemic_area_id == epistemic_area_id)
                        .all()
                    ]
                    if subject_id and subject_id in area_subj_ids:
                        query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id == subject_id)
                    elif area_subj_ids:
                        query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id.in_(area_subj_ids))
                    else:
                        query = query.filter(False)
            elif scope_role == "coordinator":
                if not career_id:
                    query = query.filter(False)
                else:
                    car_subj_ids = [cs.subject_id for cs in db.query(CareerSubject).filter(CareerSubject.career_id == career_id).all()]
                    if subject_id and subject_id in car_subj_ids:
                        query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id == subject_id)
                    elif car_subj_ids:
                        query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id.in_(car_subj_ids))
                    else:
                        query = query.filter(False)
            elif scope_role == "dean":
                if not department_id:
                    query = query.filter(False)
                else:
                    dept_car_ids = [c.id for c in db.query(Career).filter(Career.department_id == department_id).all()]
                    if career_id and career_id in dept_car_ids:
                        dept_car_ids = [career_id]
                    car_subj_ids = [cs.subject_id for cs in db.query(CareerSubject).filter(CareerSubject.career_id.in_(dept_car_ids)).all()]
                    if car_subj_ids:
                        query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id.in_(car_subj_ids))
                    else:
                        query = query.filter(False)
            elif scope_role == "admin":
                if department_id:
                    dept_car_ids = [c.id for c in db.query(Career).filter(Career.department_id == department_id).all()]
                    car_subj_ids = [cs.subject_id for cs in db.query(CareerSubject).filter(CareerSubject.career_id.in_(dept_car_ids)).all()]
                    if car_subj_ids:
                        query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id.in_(car_subj_ids))
                    else:
                        query = query.filter(False)
                elif career_id:
                    car_subj_ids = [cs.subject_id for cs in db.query(CareerSubject).filter(CareerSubject.career_id == career_id).all()]
                    query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id.in_(car_subj_ids))
                elif subject_id:
                    query = query.join(ActivitySubject, EducationalActivity.id == ActivitySubject.activity_id).filter(ActivitySubject.subject_id == subject_id)

            attempts = query.all()
            total_attempts = len(attempts)
            distinct_students = len(set(a.student_id for a in attempts))
            scores = [a.score for a in attempts]
            avg_score = round(sum(scores) / total_attempts, 1) if total_attempts > 0 else None
            pass_count = sum(1 for s in scores if s >= 60.0)
            pass_rate = round((pass_count / total_attempts) * 100, 1) if total_attempts > 0 else None

            # Desglose de áreas epistémicas en este período
            area_metrics = []
            for area in areas:
                score_query = (
                    db.query(AttemptEpistemicScore.score)
                    .join(StudentAttempt, AttemptEpistemicScore.attempt_id == StudentAttempt.id)
                    .filter(AttemptEpistemicScore.epistemic_area_id == area.id)
                )
                if attempts:
                    score_query = score_query.filter(AttemptEpistemicScore.attempt_id.in_([a.id for a in attempts]))
                else:
                    score_query = score_query.filter(False)

                area_scores = [s[0] for s in score_query.all()]
                a_avg = round(sum(area_scores) / len(area_scores), 1) if area_scores else None
                area_metrics.append({
                    "id": area.id,
                    "name": area.name,
                    "color_hex": area.color_hex,
                    "score": a_avg,
                    "count": len(area_scores)
                })

            return {
                "year_label": str(target_year),
                "total_students": distinct_students,
                "total_attempts": total_attempts,
                "avg_score": avg_score,
                "pass_rate": pass_rate,
                "epistemic_areas": area_metrics
            }

        period_a = calculate_period_metrics(year_a)
        period_b = calculate_period_metrics(year_b)

        # Cálculo de Deltas (B - A)
        delta_score = None
        if period_a["avg_score"] is not None and period_b["avg_score"] is not None:
            delta_score = round(period_b["avg_score"] - period_a["avg_score"], 1)

        delta_pass_rate = None
        if period_a["pass_rate"] is not None and period_b["pass_rate"] is not None:
            delta_pass_rate = round(period_b["pass_rate"] - period_a["pass_rate"], 1)

        # Desglose jerárquico según el rol
        subentities = []
        if scope_role == "admin":
            # Rector: desglose por Departamentos / Facultades
            depts = db.query(Department).all()
            for d in depts:
                subentities.append({
                    "id": d.id,
                    "type": "department",
                    "name": d.name,
                    "code": d.code,
                    "detail": f"{len(d.careers)} carreras"
                })
        elif scope_role == "dean" and department_id:
            # Decano: desglose por Carreras
            careers = db.query(Career).filter(Career.department_id == department_id).all()
            for c in careers:
                subentities.append({
                    "id": c.id,
                    "type": "career",
                    "name": c.name,
                    "code": c.code,
                    "detail": f"{c.duration_years} años de plan"
                })
        elif scope_role == "epistemic_coordinator" and epistemic_area_id:
            # Coordinador Epistémico: desglose transversal por todas las materias vinculadas a su Área Epistémica
            area_subj_ids = [
                sea.subject_id
                for sea in db.query(SubjectEpistemicArea)
                .filter(SubjectEpistemicArea.epistemic_area_id == epistemic_area_id)
                .all()
            ]
            if area_subj_ids:
                for s in db.query(Subject).filter(Subject.id.in_(area_subj_ids)).order_by(Subject.name).all():
                    subentities.append({
                        "id": s.id,
                        "type": "subject",
                        "name": s.name,
                        "code": s.code,
                        "detail": f"{s.default_year_level}° Año · Área Epistémica"
                    })
        elif scope_role in ("coordinator", "teacher"):
            # Coordinador o Docente: desglose por materias
            sub_query = db.query(Subject)
            if scope_role == "teacher" and user_id:
                t_subjs = [a.subject_id for a in db.query(TeacherAssignment).filter(TeacherAssignment.user_id == user_id).all()]
                sub_query = sub_query.filter(Subject.id.in_(t_subjs))
            elif career_id:
                c_subjs = [cs.subject_id for cs in db.query(CareerSubject).filter(CareerSubject.career_id == career_id).all()]
                sub_query = sub_query.filter(Subject.id.in_(c_subjs))

            for s in sub_query.all():
                subentities.append({
                    "id": s.id,
                    "type": "subject",
                    "name": s.name,
                    "code": s.code,
                    "detail": f"{s.default_year_level}° Año"
                })

        return {
            "scope_role": scope_role,
            "scope_label": scope_label,
            "dimension": dimension,
            "dimension_label": "Ciclo Lectivo de Cursada" if dimension == "academic_year" else "Cohorte de Ingreso",
            "period_a": period_a,
            "period_b": period_b,
            "delta": {
                "score": delta_score,
                "pass_rate": delta_pass_rate,
                "students_diff": period_b["total_students"] - period_a["total_students"]
            },
            "subentities_breakdown": subentities
        }

    def get_students_roster(
        self,
        db: Session,
        scope_role: str,
        user_id: Optional[int],
        cohort_year: Optional[int] = None,
        academic_year: Optional[int] = None,
        subject_id: Optional[int] = None,
        career_id: Optional[int] = None,
        department_id: Optional[int] = None,
        epistemic_area_id: Optional[int] = None,
        search: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Retorna el Roster o listado de estudiantes dentro del alcance del usuario logueado.
        Permite búsqueda por nombre/DNI y filtros por cohorte, ciclo lectivo o materia.
        """
        from storage.models import (
            User, StudentEnrollment, Career, Subject, CareerSubject, SubjectEpistemicArea,
            TeacherAssignment, StudentAttempt
        )

        query = (
            db.query(User, StudentEnrollment, Career)
            .join(StudentEnrollment, User.id == StudentEnrollment.user_id)
            .join(Career, StudentEnrollment.career_id == Career.id)
        )

        if cohort_year:
            query = query.filter(StudentEnrollment.cohort_year == cohort_year)

        if search:
            s_clean = f"%{search.strip().lower()}%"
            query = query.filter(
                (func.lower(User.full_name).like(s_clean)) |
                (func.lower(User.dni_legajo).like(s_clean)) |
                (func.lower(User.email).like(s_clean))
            )

        # Enforce scope con Fail-Closed
        from core.auth import canonicalize_role
        scope_role = canonicalize_role(scope_role)
        if scope_role == "student":
            return []

        if scope_role == "teacher":
            t_subjs = [a.subject_id for a in db.query(TeacherAssignment).filter(TeacherAssignment.user_id == user_id).all()] if user_id else []
            if not t_subjs:
                return []
            car_subjs = db.query(CareerSubject.career_id).filter(CareerSubject.subject_id.in_(t_subjs)).all()
            car_ids = [c[0] for c in car_subjs]
            if car_ids:
                query = query.filter(StudentEnrollment.career_id.in_(car_ids))
            else:
                return []
        elif scope_role == "epistemic_coordinator":
            if not epistemic_area_id:
                return []
            area_subj_ids = [
                sea.subject_id
                for sea in db.query(SubjectEpistemicArea)
                .filter(SubjectEpistemicArea.epistemic_area_id == epistemic_area_id)
                .all()
            ]
            if not area_subj_ids:
                return []
            car_ids = [c[0] for c in db.query(CareerSubject.career_id).filter(CareerSubject.subject_id.in_(area_subj_ids)).distinct().all()]
            if car_ids:
                query = query.filter(StudentEnrollment.career_id.in_(car_ids))
            else:
                return []
        elif scope_role == "coordinator":
            if not career_id:
                return []
            query = query.filter(StudentEnrollment.career_id == career_id)
        elif scope_role == "dean":
            if not department_id:
                return []
            d_cars = [c.id for c in db.query(Career).filter(Career.department_id == department_id).all()]
            if d_cars:
                query = query.filter(StudentEnrollment.career_id.in_(d_cars))
            else:
                return []

        results = query.all()
        roster = []

        for user, enr, car in results:
            # Métricas del estudiante
            att_query = db.query(StudentAttempt).filter(StudentAttempt.student_id == str(user.id))
            if academic_year:
                att_query = att_query.filter(StudentAttempt.academic_year == academic_year)
            student_attempts = att_query.all()

            att_count = len(student_attempts)
            scores = [a.score for a in student_attempts]
            avg_score = round(sum(scores) / att_count, 1) if att_count > 0 else None

            if avg_score is None:
                risk_status = "sin_actividad"
                risk_label = "Sin entregas"
            elif avg_score >= 80.0:
                risk_status = "sobresaliente"
                risk_label = "Sobresaliente"
            elif avg_score >= 60.0:
                risk_status = "regular"
                risk_label = "Regular"
            else:
                risk_status = "en_riesgo"
                risk_label = "En Riesgo (<60%)"

            roster.append({
                "student_id": user.id,
                "full_name": user.full_name,
                "email": user.email,
                "dni_legajo": user.dni_legajo or "S/D",
                "career_name": car.name,
                "career_code": car.code,
                "cohort_year": enr.cohort_year,
                "current_year_level": enr.current_year_level,
                "status": enr.status,
                "total_attempts": att_count,
                "avg_score": avg_score,
                "risk_status": risk_status,
                "risk_label": risk_label
            })

        return roster

    def get_student_dossier(self, db: Session, student_id: int) -> Dict[str, Any]:
        """
        Retorna la Hoja de Vida Académica / Expediente Formativo completo del estudiante.
        Incluye su radar de áreas epistémicas, historial cronológico de intentos,
        evaluaciones de rúbrica y devoluciones socráticas recibidas del Tutor Socrático.
        """
        from storage.models import (
            User, StudentEnrollment, Career, StudentAttempt, EducationalActivity,
            AttemptEpistemicScore, EpistemicArea
        )

        user = db.query(User).filter(User.id == student_id).first()
        if not user:
            return {"error": f"Estudiante con ID {student_id} no encontrado"}

        enr = db.query(StudentEnrollment).filter(StudentEnrollment.user_id == user.id).first()
        career = enr.career if enr else None

        attempts = (
            db.query(StudentAttempt)
            .filter(StudentAttempt.student_id == str(user.id))
            .order_by(StudentAttempt.created_at.desc())
            .all()
        )

        total_attempts = len(attempts)
        scores = [a.score for a in attempts]
        avg_score = round(sum(scores) / total_attempts, 1) if total_attempts > 0 else None

        # Desglose transversal por Áreas Epistémicas
        areas = db.query(EpistemicArea).all()
        areas_breakdown = []
        for a in areas:
            a_scores = (
                db.query(AttemptEpistemicScore.score)
                .join(StudentAttempt, AttemptEpistemicScore.attempt_id == StudentAttempt.id)
                .filter(StudentAttempt.student_id == str(user.id), AttemptEpistemicScore.epistemic_area_id == a.id)
                .all()
            )
            s_vals = [s[0] for s in a_scores]
            area_avg = round(sum(s_vals) / len(s_vals), 1) if s_vals else None
            areas_breakdown.append({
                "id": a.id,
                "name": a.name,
                "color_hex": a.color_hex,
                "score": area_avg,
                "attempts_count": len(s_vals)
            })

        # Historial de entregas
        attempts_history = []
        for att in attempts:
            act = att.activity
            attempts_history.append({
                "attempt_id": att.id,
                "activity_id": att.activity_id,
                "activity_title": act.title if act else "Actividad",
                "format": act.evaluation_format if act else "problema",
                "score": att.score,
                "ai_score": att.ai_score,
                "teacher_score": att.teacher_score,
                "teacher_feedback": att.teacher_feedback,
                "socratic_feedback": att.socratic_feedback,
                "academic_year": att.academic_year,
                "response_time_sec": round(att.response_time_ms / 1000, 1),
                "date": att.created_at.strftime("%d/%m/%Y %H:%M") if att.created_at else "",
                "rubric_evaluation": att.rubric_evaluation
            })

        return {
            "student": {
                "id": user.id,
                "full_name": user.full_name,
                "email": user.email,
                "dni_legajo": user.dni_legajo or "S/D",
                "career_name": career.name if career else "Sin carrera",
                "career_code": career.code if career else "",
                "cohort_year": enr.cohort_year if enr else 2026,
                "current_year_level": enr.current_year_level if enr else 1,
                "status": enr.status if enr else "regular"
            },
            "summary": {
                "total_attempts": total_attempts,
                "global_avg": avg_score,
                "risk_status": "en_riesgo" if (avg_score is not None and avg_score < 60) else "regular"
            },
            "epistemic_areas": areas_breakdown,
            "attempts": attempts_history
        }


# Instancia singleton
mod5_analytics = DualAnalyticsAnalyzer()
