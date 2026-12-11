import os
import sys
import hashlib
from datetime import datetime, timezone

# Agregar raíz al sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from storage.database import init_db, SessionLocal, engine
from storage.models import (
    Base, Institution, Department, Career, EpistemicArea, Subject, CareerSubject,
    SubjectEpistemicArea, User, UserRole, TeacherAssignment, StudentEnrollment,
    CourseContext, EducationalActivity, StudentAttempt, AttemptEpistemicScore,
    CurriculumMaterial
)


def hash_pw(plain: str) -> str:
    """Hash SHA-256 simple para entorno educativo / demo."""
    return hashlib.sha256(plain.encode("utf-8")).hexdigest()


def seed_database():
    """Siembra la base de datos de Tutor V2 con carreras, materias y roles de la UNM."""
    print("Iniciando creación de tablas e infraestructura V2...")
    init_db()

    db = SessionLocal()
    try:
        # Verificar si ya existen datos para no duplicar
        existing_admin = db.query(User).filter(User.email == "admin@unm.edu.ar").first()
        if existing_admin:
            print("Base de datos ya sembrada con datos V2. Omitiendo reinicialización.")
            return

        print("Creando Rectorado / Institución UNM...")
        inst_unm = Institution(
            name="Universidad Nacional de Moreno",
            code="UNM",
            rector_name="Lic. Hugo Andrade"
        )
        db.add(inst_unm)
        db.flush()

        print("Creando Departamentos Académicos de la UNM...")
        dcat = Department(
            institution_id=inst_unm.id,
            name="Departamento de Ciencias Aplicadas y Tecnología",
            code="DCAT",
            description="Ingenierías, Arquitectura, Diseño Industrial y Biotecnología"
        )
        dcsyh = Department(
            institution_id=inst_unm.id,
            name="Departamento de Ciencias Sociales y Humanidades",
            code="DCSyH",
            description="Comunicación Social, Trabajo Social, Educación y Derecho"
        )
        dea = Department(
            institution_id=inst_unm.id,
            name="Departamento de Economía y Administración",
            code="DEA",
            description="Contador Público, Lic. en Administración y Gestión Ambiental"
        )
        db.add_all([dcat, dcsyh, dea])
        db.flush()

        print("Creando Carreras...")
        car_di = Career(
            department_id=dcat.id,
            name="Diseño Industrial",
            code="DI-UNM",
            duration_years=5,
            degree_type="Grado"
        )
        car_cs = Career(
            department_id=dcsyh.id,
            name="Licenciatura en Comunicación Social",
            code="CS-UNM",
            duration_years=5,
            degree_type="Grado"
        )
        db.add_all([car_di, car_cs])
        db.flush()

        print("Creando Áreas Epistémicas Transversales...")
        area_mat = EpistemicArea(
            name="Modelado Físico-Matemático",
            description="Cálculo diferencial, trigonometría, física estática/dinámica y modelos cuantitativos",
            color_hex="#3B82F6"  # Azul
        )
        area_morf = EpistemicArea(
            name="Morfología, Arte y Proyecto",
            description="Geometría descriptiva, proporciones, semiótica de la forma, ergonomía y diseño proyectual",
            color_hex="#8B5CF6"  # Púrpura
        )
        area_etica = EpistemicArea(
            name="Marco Ético-Jurídico",
            description="Deontología profesional, responsabilidad civil/penal, derechos humanos y marco regulatorio",
            color_hex="#F59E0B"  # Ámbar
        )
        area_audio = EpistemicArea(
            name="Lenguajes y Comunicación Audiovisual",
            description="Narrativa transmedia, semiótica discursiva, edición audiovisual y periodismo digital",
            color_hex="#10B981"  # Esmeralda
        )
        area_sist = EpistemicArea(
            name="Sistemas y Computación",
            description="Redes de datos, seguridad informática, algoritmos y tecnologías digitales",
            color_hex="#06B6D4"  # Cian
        )
        db.add_all([area_mat, area_morf, area_etica, area_audio, area_sist])
        db.flush()

        print("Creando Asignaturas de las Carreras...")
        # Materias Diseño Industrial (1° y 2° año)
        sub_mat_gen = Subject(name="Matemática General", code="DI-101", default_year_level=1, description="Cálculo elemental y trigonometría aplicada al diseño")
        sub_geo_desc = Subject(name="Geometría Descriptiva", code="DI-102", default_year_level=1, description="Proyecciones diédricas, axonometría y curvas espaciales")
        sub_taller_d1 = Subject(name="Taller de Diseño I", code="DI-103", default_year_level=1, description="Morfología básica, biónica y generación de volumen")
        sub_fisica_ap = Subject(name="Física Aplicada", code="DI-201", default_year_level=2, description="Estática, resistencia de materiales y cinemática")
        sub_taller_d2 = Subject(name="Taller de Diseño II", code="DI-202", default_year_level=2, description="Diseño de producto, funcionalidad y ergonomía")

        # Materias Comunicación Social
        sub_etica_per = Subject(name="Ética y Deontología Periodística", code="CS-101", default_year_level=1, description="Verdad, intimidad, secreto profesional y códigos éticos")
        sub_leg_com = Subject(name="Legislación de la Comunicación", code="CS-102", default_year_level=1, description="Libertad de expresión, calumnias/injurias y ley de medios")
        sub_audio_1 = Subject(name="Taller de Comunicación Audiovisual I", code="CS-103", default_year_level=1, description="Guion, narrativa visual y producción sonora")
        sub_sist_inf = Subject(name="Sistemas Informáticos y Redes", code="CS-201", default_year_level=2, description="Plataformas digitales, algoritmos de recomendación y ciberseguridad")

        all_subjects = [
            sub_mat_gen, sub_geo_desc, sub_taller_d1, sub_fisica_ap, sub_taller_d2,
            sub_etica_per, sub_leg_com, sub_audio_1, sub_sist_inf
        ]
        db.add_all(all_subjects)
        db.flush()

        print("Asociando Materias a Planes de Estudio (CareerSubject)...")
        # DI
        db.add(CareerSubject(career_id=car_di.id, subject_id=sub_mat_gen.id, year_level=1, semester=1))
        db.add(CareerSubject(career_id=car_di.id, subject_id=sub_geo_desc.id, year_level=1, semester=1))
        db.add(CareerSubject(career_id=car_di.id, subject_id=sub_taller_d1.id, year_level=1, semester=2))
        db.add(CareerSubject(career_id=car_di.id, subject_id=sub_fisica_ap.id, year_level=2, semester=1))
        db.add(CareerSubject(career_id=car_di.id, subject_id=sub_taller_d2.id, year_level=2, semester=2))

        # CS
        db.add(CareerSubject(career_id=car_cs.id, subject_id=sub_etica_per.id, year_level=1, semester=1))
        db.add(CareerSubject(career_id=car_cs.id, subject_id=sub_leg_com.id, year_level=1, semester=2))
        db.add(CareerSubject(career_id=car_cs.id, subject_id=sub_audio_1.id, year_level=1, semester=2))
        db.add(CareerSubject(career_id=car_cs.id, subject_id=sub_sist_inf.id, year_level=2, semester=1))
        db.flush()

        print("Vinculando Materias a Áreas Epistémicas Transversales...")
        # DI: Matemática General -> Modelado Físico-Matemático (1.0)
        db.add(SubjectEpistemicArea(subject_id=sub_mat_gen.id, epistemic_area_id=area_mat.id, weight=1.0))
        # DI: Geometría Descriptiva -> Morfología (0.7) + Modelado Mat (0.3)
        db.add(SubjectEpistemicArea(subject_id=sub_geo_desc.id, epistemic_area_id=area_morf.id, weight=0.7))
        db.add(SubjectEpistemicArea(subject_id=sub_geo_desc.id, epistemic_area_id=area_mat.id, weight=0.3))
        # DI: Taller de Diseño I -> Morfología & Proyecto (0.9)
        db.add(SubjectEpistemicArea(subject_id=sub_taller_d1.id, epistemic_area_id=area_morf.id, weight=0.9))
        # DI: Física Aplicada -> Modelado Mat (1.0)
        db.add(SubjectEpistemicArea(subject_id=sub_fisica_ap.id, epistemic_area_id=area_mat.id, weight=1.0))
        # DI: Taller de Diseño II -> Morfología & Proyecto (0.8) + Modelado Mat (0.2)
        db.add(SubjectEpistemicArea(subject_id=sub_taller_d2.id, epistemic_area_id=area_morf.id, weight=0.8))
        db.add(SubjectEpistemicArea(subject_id=sub_taller_d2.id, epistemic_area_id=area_mat.id, weight=0.2))

        # CS: Ética Periodística -> Marco Ético-Jurídico (1.0)
        db.add(SubjectEpistemicArea(subject_id=sub_etica_per.id, epistemic_area_id=area_etica.id, weight=1.0))
        # CS: Legislación de la Comunicación -> Marco Ético-Jurídico (1.0)
        db.add(SubjectEpistemicArea(subject_id=sub_leg_com.id, epistemic_area_id=area_etica.id, weight=1.0))
        # CS: Taller Audiovisual I -> Lenguajes Audiovisuales (0.9) + Sistemas (0.1)
        db.add(SubjectEpistemicArea(subject_id=sub_audio_1.id, epistemic_area_id=area_audio.id, weight=0.9))
        db.add(SubjectEpistemicArea(subject_id=sub_audio_1.id, epistemic_area_id=area_sist.id, weight=0.1))
        # CS: Sistemas Informáticos -> Sistemas y Computación (0.8) + Marco Ético (0.2)
        db.add(SubjectEpistemicArea(subject_id=sub_sist_inf.id, epistemic_area_id=area_sist.id, weight=0.8))
        db.add(SubjectEpistemicArea(subject_id=sub_sist_inf.id, epistemic_area_id=area_etica.id, weight=0.2))
        db.flush()

        print("Creando Usuarios y Roles Jerárquicos...")
        # 1. Admin General
        u_admin = User(
            email="admin@unm.edu.ar",
            full_name="Lic. Roberto Administrador",
            hashed_password=hash_pw("admin123"),
            dni_legajo="ADM-001"
        )
        db.add(u_admin)
        db.flush()
        db.add(UserRole(user_id=u_admin.id, role="admin"))

        # 2. Decano DCAT
        u_decano = User(
            email="decano.dcat@unm.edu.ar",
            full_name="Dra. Claudia Decana DCAT",
            hashed_password=hash_pw("decano123"),
            dni_legajo="DEC-101"
        )
        db.add(u_decano)
        db.flush()
        db.add(UserRole(user_id=u_decano.id, role="dean", department_id=dcat.id))

        # 3. Coordinador de Diseño Industrial
        u_coord = User(
            email="coordinador.di@unm.edu.ar",
            full_name="Arq. Marcelo Coordinador DI",
            hashed_password=hash_pw("coord123"),
            dni_legajo="COR-201"
        )
        db.add(u_coord)
        db.flush()
        db.add(UserRole(user_id=u_coord.id, role="coordinator", career_id=car_di.id))

        # 4. Docente de Diseño Industrial (dicta Taller de Diseño I y Geometría)
        u_doc_di = User(
            email="docente.diseno@unm.edu.ar",
            full_name="Prof. Laura Docente DI",
            hashed_password=hash_pw("docente123"),
            dni_legajo="DOC-301"
        )
        db.add(u_doc_di)
        db.flush()
        db.add(UserRole(user_id=u_doc_di.id, role="teacher"))
        db.add(TeacherAssignment(user_id=u_doc_di.id, subject_id=sub_taller_d1.id, commission="Comisión 1", role_in_subject="titular"))
        db.add(TeacherAssignment(user_id=u_doc_di.id, subject_id=sub_geo_desc.id, commission="Comisión A", role_in_subject="adjunto"))

        # 5. Docente de Comunicación Social
        u_doc_cs = User(
            email="docente.comunicacion@unm.edu.ar",
            full_name="Lic. Santiago Docente CS",
            hashed_password=hash_pw("docente123"),
            dni_legajo="DOC-302"
        )
        db.add(u_doc_cs)
        db.flush()
        db.add(UserRole(user_id=u_doc_cs.id, role="teacher"))
        db.add(TeacherAssignment(user_id=u_doc_cs.id, subject_id=sub_etica_per.id, commission="Comisión Única", role_in_subject="titular"))
        db.add(TeacherAssignment(user_id=u_doc_cs.id, subject_id=sub_audio_1.id, commission="Comisión 2", role_in_subject="titular"))

        # 6. Estudiantes de Diseño Industrial
        u_est_1 = User(
            email="estudiante.di@unm.edu.ar",
            full_name="Federico Alumno DI (1° Año)",
            hashed_password=hash_pw("estudiante123"),
            dni_legajo="EST-401"
        )
        u_est_2 = User(
            email="estudiante2.di@unm.edu.ar",
            full_name="Sofía Estudiante DI (2° Año)",
            hashed_password=hash_pw("estudiante123"),
            dni_legajo="EST-402"
        )
        db.add_all([u_est_1, u_est_2])
        db.flush()
        db.add(UserRole(user_id=u_est_1.id, role="student"))
        db.add(UserRole(user_id=u_est_2.id, role="student"))
        db.add(StudentEnrollment(user_id=u_est_1.id, career_id=car_di.id, cohort_year=2026, current_year_level=1, status="regular"))
        db.add(StudentEnrollment(user_id=u_est_2.id, career_id=car_di.id, cohort_year=2025, current_year_level=2, status="regular"))
        db.flush()

        # Materiales curriculares de ejemplo para RAG
        print("Cargando Materiales Curriculares base...")
        mat1 = CurriculumMaterial(
            teacher_id="docente.diseno@unm.edu.ar",
            subject="Taller de Diseño I",
            unit="Unidad 1: Morfología y Relaciones Volumétricas",
            topic_title="Generación Formal y Proporción Aurea",
            thematic_content="Estructuras espaciales, poliedros regulares, planos seriados, escala humana y proporción áurea.",
            bibliography="Wong, Wucius. Fundamentos del diseño bi y tridimensional. Munari, Bruno. Diseño y comunicación visual.",
            content="La relación entre volumen y masa debe responder tanto a una lógica geométrica de rigidez estructural como a una semiótica formal coherente."
        )
        mat2 = CurriculumMaterial(
            teacher_id="docente.diseno@unm.edu.ar",
            subject="Geometría Descriptiva",
            unit="Unidad 2: Proyecciones e Intersecciones",
            topic_title="Intersección de Planos y Superficies Curvas",
            thematic_content="Verdadera magnitud, trazas de planos, intersección de cilindros y prismas rectos.",
            bibliography="Izquierdo Asensi. Geometría Descriptiva Superior.",
            content="El cálculo de la verdadera magnitud geométrica es indispensable para el desarrollo de superficies desplegadas en chapa metálica o polímeros termoformados."
        )
        mat3 = CurriculumMaterial(
            teacher_id="docente.diseno@unm.edu.ar",
            subject="Matemática General",
            unit="Unidad 1: Funciones y Trigonometría",
            topic_title="Razones Trigonométricas y Cálculo de Esfuerzos",
            thematic_content="Triángulos rectángulos, teorema del seno y coseno, descomposición vectorial de fuerzas en apoyos.",
            bibliography="Stewart, James. Precálculo: Matemáticas para el cálculo.",
            content="En cualquier estructura autoportante, el ángulo de incidencia determina la magnitud de las fuerzas de compresión y tracción sobre los apoyos."
        )
        db.add_all([mat1, mat2, mat3])
        db.flush()

        # Sembrar un CourseContext para retrocompatibilidad V1
        c_ctx = CourseContext(
            fullname="Taller de Diseño Industrial I - 2026",
            shortname="TDI-2026",
            category_name="Diseño Industrial"
        )
        db.add(c_ctx)
        db.flush()

        # Actividad Interdisciplinar de Prueba
        print("Generando Actividad Interdisciplinar y registros de prueba para Heatmap...")
        act = EducationalActivity(
            course_id=c_ctx.id,
            title="Desafío Interdisciplinar 1° Año: Mobiliario Urbano Efímero para el Campus UNM",
            activity_type="problem_everyday",
            evaluation_format="problema",
            shareable_token="DEMO-DI-2026-UNM",
            allow_reattempts=True,
            prompt_spec={
                "title": "Mobiliario Urbano Efímero para el Campus UNM",
                "narrative": "La Secretaría de Infraestructura de la UNM convoca al taller para diseñar un módulo de descanso y estudio autoportante para la plaza central del campus. Debe utilizar láminas de polímero reciclado y tubos estructurales.",
                "guiding_tasks": [
                    "Determinar las proporciones geométricas de la envolvente garantizando sombra diurna (Geometría Descriptiva)",
                    "Calcular la carga máxima admisible y la descomposición vectorial en los 3 puntos de apoyo (Matemática General)",
                    "Elaborar la memoria descriptiva morfológica justificando la relación volumen-vacío y accesibilidad (Taller de Diseño I)",
                    "Explicar cómo la restricción geométrica condicionó tu decisión estética final"
                ]
            },
            rubric_spec={
                "criteria": [
                    {"name": "Modelado Físico-Matemático (Área Cuantitativa)", "weight": 30},
                    {"name": "Resolución Morfología y Geometría (Área Morfología)", "weight": 40},
                    {"name": "Articulación Interdisciplinar", "weight": 30}
                ]
            },
            competencies_tags=["calculo_cargas", "geometria_descriptiva", "morfologia_urbana"]
        )
        db.add(act)
        db.flush()

        # Intentos de prueba para poblar el Heatmap con datos iniciales
        att1 = StudentAttempt(
            activity_id=act.id,
            student_id=str(u_est_1.id),
            student_name=u_est_1.full_name,
            score=82.0,
            response_time_ms=720000,
            evaluation_status="evaluated",
            submission_payload={"text": "Resolución del módulo con 3 apoyos y cubierta translúcida."}
        )
        att2 = StudentAttempt(
            activity_id=act.id,
            student_id=str(u_est_2.id),
            student_name=u_est_2.full_name,
            score=70.0,
            response_time_ms=650000,
            evaluation_status="evaluated",
            submission_payload={"text": "Propuesta basada en planos seriados con cálculo de catenarias."}
        )
        db.add_all([att1, att2])
        db.flush()

        # Desglose en attempt_epistemic_scores para alimentar la matriz de calor instantánea
        # Alumno 1 (1° año):
        db.add(AttemptEpistemicScore(attempt_id=att1.id, epistemic_area_id=area_mat.id, score=78.0))
        db.add(AttemptEpistemicScore(attempt_id=att1.id, epistemic_area_id=area_morf.id, score=86.0))
        # Alumno 2 (2° año):
        db.add(AttemptEpistemicScore(attempt_id=att2.id, epistemic_area_id=area_mat.id, score=65.0))
        db.add(AttemptEpistemicScore(attempt_id=att2.id, epistemic_area_id=area_morf.id, score=75.0))

        db.commit()
        print("Siembra de datos V2 completada exitosamente.")

    except Exception as e:
        db.rollback()
        print(f"Error durante la siembra de la base de datos: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
