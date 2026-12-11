"""
Script de Carga de Datos de Prueba para Tutor V2 (UNM).
Genera una estructura institucional completa, docentes con asignación de cátedras,
cohortes de estudiantes (2024 y 2025) y entregas evaluadas con áreas epistémicas
y devoluciones del Tutor Socrático.
"""

import sys
import hashlib
from datetime import datetime, timezone, timedelta
from storage.database import init_db, SessionLocal
from storage.models import (
    CourseContext, Institution, Department, Career, Subject, CareerSubject, EpistemicArea,
    SubjectEpistemicArea, User, UserRole, TeacherAssignment, StudentEnrollment,
    SubjectEnrollment, EducationalActivity, ActivitySubject, StudentAttempt,
    AttemptEpistemicScore
)

def run_seed():
    print("--- Inicializando Base de Datos ---")
    init_db()
    db = SessionLocal()

    # 1. Institución Raíz
    inst = db.query(Institution).first()
    if not inst:
        inst = Institution(name="Universidad Nacional de Moreno", code="UNM")
        db.add(inst)
        db.flush()

    print(f"Institución: {inst.name} ({inst.code})")

    # 2. Departamentos
    dcat = db.query(Department).filter(Department.code == "DCAT").first()
    if not dcat:
        dcat = Department(institution_id=inst.id, name="Departamento de Ciencias Aplicadas y Tecnología", code="DCAT")
        db.add(dcat)

    dhycs = db.query(Department).filter(Department.code == "DHYCS").first()
    if not dhycs:
        dhycs = Department(institution_id=inst.id, name="Departamento de Humanidades y Ciencias Sociales", code="DHYCS")
        db.add(dhycs)

    db.flush()
    print("Departamentos creados: DCAT, DHYCS")

    # 3. Carreras
    car_di = db.query(Career).filter(Career.code == "DI-UNM").first()
    if not car_di:
        car_di = Career(department_id=dcat.id, name="Licenciatura en Diseño Industrial", code="DI-UNM", duration_years=5)
        db.add(car_di)

    car_cs = db.query(Career).filter(Career.code == "CS-UNM").first()
    if not car_cs:
        car_cs = Career(department_id=dhycs.id, name="Licenciatura en Comunicación Social", code="CS-UNM", duration_years=5)
        db.add(car_cs)

    db.flush()
    print("Carreras creadas: Diseño Industrial, Comunicación Social")

    # 4. Áreas Epistémicas
    areas_data = [
        ("Matemática y Cálculo Numérico", "#3B82F6", "Modelado cuantitativo, trigonometría y cálculo diferencial"),
        ("Geometría Descriptiva y Morfología", "#8B5CF6", "Proyecciones monge, volumetría espacial y congruencia formal"),
        ("Teoría y Metodología del Diseño", "#10B981", "Procesos proyectuales, ergonomía y heurística del producto"),
        ("Tecnología de Materiales", "#F59E0B", "Resistencia mecánica, ensayos térmicos y sustentabilidad"),
        ("Ética y Legislación Profesional", "#EF4444", "Marco normativo, derechos de autor y deontología"),
        ("Comunicación Visual y Medios", "#06B6D4", "Retórica de la imagen, semiótica y lenguajes audiovisuales")
    ]

    area_objs = {}
    for name, color, desc in areas_data:
        a = db.query(EpistemicArea).filter(EpistemicArea.name == name).first()
        if not a:
            a = EpistemicArea(name=name, color_hex=color, description=desc)
            db.add(a)
            db.flush()
        area_objs[name] = a

    print(f"Áreas Epistémicas registradas: {len(area_objs)}")

    # 5. Asignaturas y Mapeo en Carrera
    subjects_data = [
        ("DI-101", "Matemática Aplicada I", 1, car_di.id, "Matemática y Cálculo Numérico", "Geometría Descriptiva y Morfología"),
        ("DI-102", "Morfología y Sistemas de Representación", 1, car_di.id, "Geometría Descriptiva y Morfología", "Teoría y Metodología del Diseño"),
        ("DI-103", "Introducción al Diseño Industrial", 1, car_di.id, "Teoría y Metodología del Diseño", "Tecnología de Materiales"),
        ("DI-201", "Tecnología de Materiales I", 2, car_di.id, "Tecnología de Materiales", "Matemática y Cálculo Numérico"),
        ("CS-101", "Taller de Lenguajes y Comunicación Audiovisual", 1, car_cs.id, "Comunicación Visual y Medios", "Teoría y Metodología del Diseño"),
        ("CS-102", "Derecho a la Información y Ética", 1, car_cs.id, "Ética y Legislación Profesional", "Comunicación Visual y Medios")
    ]

    subj_objs = {}
    for code, name, year_lvl, car_id, pri_area, sec_area in subjects_data:
        s = db.query(Subject).filter(Subject.code == code).first()
        if not s:
            s = Subject(name=name, code=code, default_year_level=year_lvl)
            db.add(s)
            db.flush()
        subj_objs[code] = s

        # CareerSubject link
        cs_link = db.query(CareerSubject).filter(CareerSubject.career_id == car_id, CareerSubject.subject_id == s.id).first()
        if not cs_link:
            db.add(CareerSubject(career_id=car_id, subject_id=s.id, year_level=year_lvl, semester=1))

        # SubjectEpistemicArea links
        if pri_area in area_objs:
            pa_link = db.query(SubjectEpistemicArea).filter(SubjectEpistemicArea.subject_id == s.id, SubjectEpistemicArea.epistemic_area_id == area_objs[pri_area].id).first()
            if not pa_link:
                db.add(SubjectEpistemicArea(subject_id=s.id, epistemic_area_id=area_objs[pri_area].id, weight=1.0, is_primary=True))

        if sec_area in area_objs:
            sa_link = db.query(SubjectEpistemicArea).filter(SubjectEpistemicArea.subject_id == s.id, SubjectEpistemicArea.epistemic_area_id == area_objs[sec_area].id).first()
            if not sa_link:
                db.add(SubjectEpistemicArea(subject_id=s.id, epistemic_area_id=area_objs[sec_area].id, weight=0.6, is_primary=False))

    db.flush()
    print("Asignaturas y vinculaciones epistémicas cargadas exitosamente.")

    # 6. Usuarios Jerárquicos y Docentes
    pwd_hash = hashlib.sha256("password123".encode("utf-8")).hexdigest()
    users_data = [
        ("rector@unm.edu.ar", "Lic. Hugo Andrade", "rectorate", None, None, "10001", "Rector"),
        ("sec.academica@unm.edu.ar", "Mg. Roxana Carelli", "rectorate", None, None, "10006", "Secretaria Académica"),
        ("decano.dcat@unm.edu.ar", "Ing. Roberto Gómez", "department", dcat.id, None, "10002", "Decano DCAT"),
        ("coord.di@unm.edu.ar", "DI Martín Benítez", "coordinator", dcat.id, car_di.id, "10003", "Coordinador Titular"),
        ("docente.rossi@unm.edu.ar", "Prof. Alejandro Rossi", "teacher", dcat.id, car_di.id, "10004", "Profesor Titular"),
        ("docente.mendez@unm.edu.ar", "Prof. Laura Méndez", "teacher", dcat.id, car_di.id, "10005", "Profesora Adjunta")
    ]

    for email, full_name, role_name, dept_id, career_id, dni, title in users_data:
        u = db.query(User).filter(User.email == email).first()
        if not u:
            u = User(email=email, full_name=full_name, hashed_password=pwd_hash, dni_legajo=dni)
            db.add(u)
            db.flush()
        
        # UserRole
        existing_role = db.query(UserRole).filter(UserRole.user_id == u.id, UserRole.role == role_name).first()
        if not existing_role:
            db.add(UserRole(user_id=u.id, role=role_name, department_id=dept_id, career_id=career_id, custom_title=title))
            print(f"Usuario y rol asignado: {full_name} ({role_name} - {title})")

    # Demostración Multi-Rol: Asignar a Prof. Laura Méndez un segundo rol como Coordinadora de Carrera
    doc_mendez = db.query(User).filter(User.email == "docente.mendez@unm.edu.ar").first()
    if doc_mendez:
        has_coord = db.query(UserRole).filter(UserRole.user_id == doc_mendez.id, UserRole.role == "coordinator").first()
        if not has_coord:
            db.add(UserRole(user_id=doc_mendez.id, role="coordinator", department_id=dcat.id, career_id=car_di.id, custom_title="Coordinadora de Carrera"))
            print("Multi-rol configurado: Prof. Laura Méndez es Docente y Coordinadora.")

    # Asignaciones docentes a materias
    doc_rossi = db.query(User).filter(User.email == "docente.rossi@unm.edu.ar").first()
    if doc_rossi:
        for s_code in ["DI-101", "DI-201"]:
            s_obj = subj_objs[s_code]
            ta = db.query(TeacherAssignment).filter(TeacherAssignment.user_id == doc_rossi.id, TeacherAssignment.subject_id == s_obj.id).first()
            if not ta:
                db.add(TeacherAssignment(user_id=doc_rossi.id, subject_id=s_obj.id, commission="Comisión A - Turno Mañana", role_in_subject="titular"))

    doc_mendez = db.query(User).filter(User.email == "docente.mendez@unm.edu.ar").first()
    if doc_mendez:
        s_obj = subj_objs["DI-102"]
        ta = db.query(TeacherAssignment).filter(TeacherAssignment.user_id == doc_mendez.id, TeacherAssignment.subject_id == s_obj.id).first()
        if not ta:
            db.add(TeacherAssignment(user_id=doc_mendez.id, subject_id=s_obj.id, commission="Comisión B - Taller", role_in_subject="titular"))

    db.flush()

    # 7. Curso y Actividades Pedagógicas Situadas
    course = db.query(CourseContext).first()
    if not course:
        course = CourseContext(
            fullname="Licenciatura en Diseño Industrial - 1° Año",
            shortname="LDI-1A",
            summary="Cátedras integradas de 1° año"
        )
        db.add(course)
        db.flush()

    act_di1 = db.query(EducationalActivity).filter(EducationalActivity.title == "Peritaje de Frenado en Asfalto Húmedo vs Seco").first()
    if not act_di1:
        act_di1 = EducationalActivity(
            course_id=course.id,
            title="Peritaje de Frenado en Asfalto Húmedo vs Seco",
            activity_type="problem_everyday",
            evaluation_format="problema",
            prompt_spec={"discipline": "Física y Cinemática Aplicada", "narrative": "Peritaje vial de motocicleta ante frenado intempestivo en asfalto húmedo vs seco."},
            simulation_payload={"type": "dos_tiempos", "context": "Caso pericial vial"},
            shareable_token="TOKEN_PERITAJE_VIAL_2025"
        )
        db.add(act_di1)
        db.flush()
        db.add(ActivitySubject(activity_id=act_di1.id, subject_id=subj_objs["DI-101"].id, role="primary"))
        db.add(ActivitySubject(activity_id=act_di1.id, subject_id=subj_objs["DI-102"].id, role="satellite"))

    act_di2 = db.query(EducationalActivity).filter(EducationalActivity.title == "Optimización Volumétrica de Luminaria Solar").first()
    if not act_di2:
        act_di2 = EducationalActivity(
            course_id=course.id,
            title="Optimización Volumétrica de Luminaria Solar",
            activity_type="simulation_interactive",
            evaluation_format="simulacion",
            prompt_spec={"discipline": "Diseño Industrial", "narrative": "Simulación paramétrica de captación fotovoltaica y resistencia morfológica."},
            simulation_payload={"type": "interactive_scenario", "context": "Luminaria solar urbana"},
            shareable_token="TOKEN_LUMINARIA_SOLAR_2025"
        )
        db.add(act_di2)
        db.flush()
        db.add(ActivitySubject(activity_id=act_di2.id, subject_id=subj_objs["DI-102"].id, role="primary"))
        db.add(ActivitySubject(activity_id=act_di2.id, subject_id=subj_objs["DI-103"].id, role="satellite"))

    db.flush()

    # 8. Estudiantes de Cohortes 2024 y 2025 con Entregas Longitudinales
    sample_students = [
        # Cohorte 2024
        ("camila.fernandez@alumnos.unm.edu.ar", "Camila Fernández", "44102931", 2024, 2, car_di.id, [
            (act_di1.id, 2024, 88.0, 90.0, "Excelente desarrollo cinemático. Muy rigurosa."),
            (act_di2.id, 2024, 82.0, 85.0, "Buena articulación volumétrica y justificación de material.")
        ]),
        ("lucas.benitez@alumnos.unm.edu.ar", "Lucas Benítez", "43991204", 2024, 2, car_di.id, [
            (act_di1.id, 2024, 72.0, 75.0, "Correcto cálculo de desaceleración. Ajustar unidades."),
            (act_di2.id, 2024, 68.0, 70.0, "Propuesta formal interesante, aunque con sobrepeso en la base.")
        ]),
        ("mateo.gomez@alumnos.unm.edu.ar", "Mateo Gómez", "44219401", 2024, 2, car_di.id, [
            (act_di1.id, 2024, 52.0, 50.0, "Omitió el tiempo de percepción y reacción del conductor."),
            (act_di2.id, 2024, 58.0, 55.0, "Inconsistencia en la proyección ortogonal del soporte.")
        ]),
        ("valentina.rossi@alumnos.unm.edu.ar", "Valentina Rossi", "44302911", 2024, 2, car_di.id, [
            (act_di1.id, 2024, 94.0, 95.0, "Desarrollo impecable y gráfico de velocidades impecable."),
            (act_di2.id, 2024, 91.0, 90.0, "Excelente resolución ergonómica y morfológica.")
        ]),
        ("tomas.morales@alumnos.unm.edu.ar", "Tomás Morales", "44183029", 2024, 2, car_di.id, [
            (act_di1.id, 2024, 64.0, 65.0, "Aprobado con observaciones metodológicas.")
        ]),
        ("julieta.diaz@alumnos.unm.edu.ar", "Julieta Díaz", "44502918", 2024, 2, car_di.id, [
            (act_di1.id, 2024, 78.0, 80.0, "Buen razonamiento físico. Profundizar en coeficiente mu.")
        ]),

        # Cohorte 2025
        ("sofia.albarracin@alumnos.unm.edu.ar", "Sofía Albarracín", "45102938", 2025, 1, car_di.id, [
            (act_di1.id, 2025, 92.0, 90.0, "Gran precisión en el planteo de ecuaciones."),
            (act_di2.id, 2025, 88.0, 88.0, "Diseño depurado y óptimo ángulo solar.")
        ]),
        ("nicolas.romero@alumnos.unm.edu.ar", "Nicolás Romero", "45293019", 2025, 1, car_di.id, [
            (act_di1.id, 2025, 84.0, 85.0, "Muy buen informe pericial."),
            (act_di2.id, 2025, 79.0, 80.0, "Buen equilibrio formal y centro de gravedad.")
        ]),
        ("martina.castro@alumnos.unm.edu.ar", "Martina Castro", "45304918", 2025, 1, car_di.id, [
            (act_di1.id, 2025, 76.0, 75.0, "Comprensión sólida del rozamiento."),
            (act_di2.id, 2025, 81.0, 80.0, "Solución morfológica atractiva.")
        ]),
        ("joaquin.suarez@alumnos.unm.edu.ar", "Joaquín Suárez", "45192830", 2025, 1, car_di.id, [
            (act_di1.id, 2025, 48.0, 45.0, "No discriminó asfalto húmedo vs seco."),
            (act_di2.id, 2025, 54.0, 50.0, "Colapso estructural por falta de refuerzo en aristas.")
        ]),
        ("florencia.paredes@alumnos.unm.edu.ar", "Florencia Paredes", "45402911", 2025, 1, car_di.id, [
            (act_di1.id, 2025, 86.0, 88.0, "Resolución rigurosa."),
            (act_di2.id, 2025, 85.0, 85.0, "Excelente documentación técnica.")
        ]),
        ("agustin.vera@alumnos.unm.edu.ar", "Agustín Vera", "45601928", 2025, 1, car_di.id, [
            (act_di1.id, 2025, 62.0, 60.0, "Regular. Requiere reforzar trigonometría básica.")
        ])
    ]

    total_attempts_created = 0

    for email, full_name, dni, cohort_yr, yr_lvl, career_id, attempts in sample_students:
        u = db.query(User).filter(User.email == email).first()
        if not u:
            u = User(email=email, full_name=full_name, hashed_password=pwd_hash, dni_legajo=dni)
            db.add(u)
            db.flush()
            db.add(UserRole(user_id=u.id, role="student"))

        # Enrollment
        enr = db.query(StudentEnrollment).filter(StudentEnrollment.user_id == u.id, StudentEnrollment.career_id == career_id).first()
        if not enr:
            enr = StudentEnrollment(
                user_id=u.id,
                career_id=career_id,
                cohort_year=cohort_yr,
                current_year_level=yr_lvl,
                status="regular"
            )
            db.add(enr)
            db.flush()

        # Attempts
        for act_id, acad_yr, score, ai_sc, feedback in attempts:
            prev_att = db.query(StudentAttempt).filter(
                StudentAttempt.activity_id == act_id,
                StudentAttempt.student_id == str(u.id),
                StudentAttempt.academic_year == acad_yr
            ).first()
            if not prev_att:
                created_date = datetime(acad_yr, 6, 15, 14, 30, tzinfo=timezone.utc)
                att = StudentAttempt(
                    activity_id=act_id,
                    student_id=str(u.id),
                    student_name=u.full_name,
                    submission_payload={"answers": "Resolución analítica entregada en tiempo y forma."},
                    response_time_ms=185000,
                    score=score,
                    ai_score=ai_sc,
                    teacher_score=score,
                    teacher_feedback=feedback,
                    socratic_feedback=f"¿Qué variable física modificarías si el coeficiente de rozamiento disminuyera un 20% adicional? Recuerda cómo interactúa la desaceleración con la distancia de frenado.",
                    academic_year=acad_yr,
                    evaluation_status="evaluado",
                    created_at=created_date
                )
                db.add(att)
                db.flush()

                # Puntajes en Áreas Epistémicas
                mat_area = area_objs["Matemática y Cálculo Numérico"]
                geo_area = area_objs["Geometría Descriptiva y Morfología"]
                teo_area = area_objs["Teoría y Metodología del Diseño"]

                # Ponderaciones según nota
                db.add(AttemptEpistemicScore(attempt_id=att.id, epistemic_area_id=mat_area.id, score=score + (2 if score < 95 else 0)))
                db.add(AttemptEpistemicScore(attempt_id=att.id, epistemic_area_id=geo_area.id, score=score - (3 if score > 50 else 0)))
                db.add(AttemptEpistemicScore(attempt_id=att.id, epistemic_area_id=teo_area.id, score=score + 1))

                total_attempts_created += 1

    db.commit()
    print(f"--- Carga Finalizada con Éxito ---")
    print(f"Estudiantes matriculados: {len(sample_students)}")
    print(f"Entregas registradas: {total_attempts_created}")
    print("Todo listo para comparar cohortes (2024 vs 2025) y navegar expedientes formativos.")

if __name__ == "__main__":
    run_seed()
