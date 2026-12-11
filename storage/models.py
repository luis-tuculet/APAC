from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, String, Float, Text, Boolean, DateTime, ForeignKey, JSON, Index
)
from sqlalchemy.orm import relationship
from storage.database import Base


class CourseContext(Base):
    """
    Representa el contexto pedagógico del curso.
    Espejo conceptual de 'mdl_course' de Moodle.
    Permite desacoplar el entorno analítico de la instalación del campus.
    """
    __tablename__ = "course_contexts"

    id = Column(Integer, primary_key=True, index=True)
    moodle_course_id = Column(Integer, nullable=True, unique=True, index=True,
                              comment="ID de referencia en mdl_course para sincronización")
    fullname = Column(String(255), nullable=False)
    shortname = Column(String(100), nullable=False, index=True)
    idnumber = Column(String(100), nullable=True)
    summary = Column(Text, nullable=True)
    category_name = Column(String(150), default="General")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    # Relación con actividades
    activities = relationship("EducationalActivity", back_populates="course", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<CourseContext(id={self.id}, shortname='{self.shortname}', moodle_id={self.moodle_course_id})>"


class EducationalActivity(Base):
    """
    Instancia de actividad educativa generada por la IA o sincronizada de Moodle.
    Espejo conceptual de módulos como 'mdl_quiz' o 'mdl_assign', pero enriquecida
    con metadatos de simulación interactiva, tags de competencias y calibración Bloom.
    """
    __tablename__ = "educational_activities"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("course_contexts.id", ondelete="CASCADE"), nullable=False, index=True)
    moodle_cm_id = Column(Integer, nullable=True, unique=True,
                          comment="ID en mdl_course_modules para Moodle 5.x")
    moodle_instance_id = Column(Integer, nullable=True,
                                comment="ID de instancia en mdl_quiz o mdl_assign")

    title = Column(String(255), nullable=False)
    activity_type = Column(String(50), default="simulation_interactive", index=True,
                           comment="simulation_interactive, problem_everyday, socratic_quiz")
    
    # Formato de la herramienta de evaluación: 'cuestionario', 'simulacion' o 'problema'
    evaluation_format = Column(String(50), default="simulacion", index=True,
                               comment="cuestionario, simulacion, problema")
    
    # Token o código único de acceso para compartir con el estudiante
    shareable_token = Column(String(64), nullable=True, unique=True, index=True)

    # Vínculo opcional con una sesión de clase de la Bitácora Docente
    class_session_id = Column(Integer, ForeignKey("class_sessions.id", ondelete="SET NULL"), nullable=True, index=True)

    # Rol originante y alcance institucional (Generación Polirrol)
    created_by_role = Column(String(50), default="teacher", index=True, comment="teacher, coordinator, dean, rector")
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    scope_type = Column(String(50), default="class_session", index=True, comment="class_session, subject, career, institutional")
    originating_policy_id = Column(Integer, ForeignKey("institutional_prompt_policies.id", ondelete="SET NULL"), nullable=True)

    # Estado y ciclo de vida de la actividad
    is_open = Column(Boolean, default=True, nullable=False, comment="Indica si la actividad admite entregas")
    expires_at = Column(DateTime, nullable=True, comment="Fecha y hora de cierre de la actividad")

    # Política de intentos: True = formativo iterativo (permite reintentos); False = sumativo intento único
    allow_reattempts = Column(Boolean, default=True, nullable=False)

    # Especificación pedagógica estructurada (consigna de vida cotidiana, historia, objetivos)
    prompt_spec = Column(JSON, nullable=False, default=dict)
    
    # Payload interactivo ejecutable por simulation_runtime.js o motor de cuestionario/problema
    simulation_payload = Column(JSON, nullable=False, default=dict)
    
    # Rúbrica pedagógica de evaluación generada según el caso (criterios, niveles, descriptores)
    rubric_spec = Column(JSON, nullable=True, default=dict)

    # Competencias y taxonomía pedagógica (ej: ["razonamiento_espacial", "trigonometria_tangente"])
    competencies_tags = Column(JSON, nullable=False, default=list)
    
    # Calibración pedagógica generada por el Módulo 4 (nivel Bloom, dificultad 0.0-1.0, discriminación)
    pedagogical_calibration = Column(JSON, nullable=True, default=dict)

    is_published = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    # Relaciones
    course = relationship("CourseContext", back_populates="activities")
    class_session = relationship("ClassSession", back_populates="activities")
    attempts = relationship("StudentAttempt", back_populates="activity", cascade="all, delete-orphan")
    activity_subjects = relationship("ActivitySubject", back_populates="activity", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<EducationalActivity(id={self.id}, title='{self.title}', format='{self.evaluation_format}')>"


class StudentAttempt(Base):
    """
    Registro granular del intento del estudiante en una actividad o simulación.
    Espejo conceptual de 'mdl_quiz_attempts' / 'mdl_assign_submission'.
    Registra telemetría fina: tiempo de reacción en ms, logs de deslizadores y feedback socrático.
    """
    __tablename__ = "student_attempts"

    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("educational_activities.id", ondelete="CASCADE"), nullable=False, index=True)
    moodle_attempt_id = Column(Integer, nullable=True,
                               comment="ID en mdl_quiz_attempts para reconciliación de notas")
    
    student_id = Column(String(100), nullable=False, index=True,
                        comment="Identificador del estudiante (DNI, legajo o moodle_user_id)")
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True,
                     comment="Clave foránea opcional resuelta hacia la tabla users")
    student_name = Column(String(255), nullable=False)
    
    # Carga de la resolución entregada por el estudiante (texto de desarrollo, respuestas o estado)
    submission_payload = Column(JSON, nullable=False, default=dict)

    # Telemetría de desempeño
    response_time_ms = Column(Integer, nullable=False, default=0,
                              comment="Tiempo total en milisegundos medido en el cliente")
    score = Column(Float, nullable=False, default=0.0,
                   comment="Puntaje obtenido en escala 0.0 a 100.0")
    
    # Log de interacción paso a paso (eventos de deslizadores, clics, ángulos probados, errores cometidos)
    interaction_log = Column(JSON, nullable=False, default=list)
    
    # Retroalimentación adaptativa provista por el Módulo 3
    socratic_feedback = Column(Text, nullable=True)

    # Evaluación y desglose cualitativo/cuantitativo según la rúbrica pedagógica
    rubric_evaluation = Column(JSON, nullable=True, default=dict)
    
    # Estado de la entrega: 'submitted', 'evaluated', 'feedback_sent'
    evaluation_status = Column(String(50), default="submitted", index=True)

    # Doble Registro: Evaluación y Calificación de la IA
    ai_score = Column(Float, nullable=True, comment="Puntaje estimado originalmente por la IA")
    ai_provider_used = Column(String(50), nullable=True, default="heuristic", comment="gemini, groq, heuristic")

    # Doble Registro: Calificación Oficial y Comentarios del Docente (Human-in-the-Loop)
    teacher_score = Column(Float, nullable=True, comment="Calificación oficial validada por el docente")
    teacher_feedback = Column(Text, nullable=True, comment="Observaciones y devolución pedagógica del profesor")
    feedback_visibility_policy = Column(String(50), default="integral", comment="integral, docente_only, platform_only")

    # Ganancia de aprendizaje estimada (longitudinal) provista por el Módulo 2
    learning_gain = Column(Float, nullable=True, default=0.0)
    
    # Ciclo lectivo de cursada o entrega
    academic_year = Column(Integer, default=2026, nullable=False, index=True, comment="Ciclo lectivo del dictado")

    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    # Relación
    activity = relationship("EducationalActivity", back_populates="attempts")
    user = relationship("User", backref="attempts")
    epistemic_scores = relationship("AttemptEpistemicScore", back_populates="attempt", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<StudentAttempt(id={self.id}, student='{self.student_name}', score={self.score}, time_ms={self.response_time_ms})>"


class DocenteCredentialVault(Base):
    """
    Bóveda de credenciales local con encriptación Fernet (AES-128-CBC) para docentes.
    Garantiza el esquema BYOK (Bring Your Own Key) para Gemini Flash, Groq y proveedores LLM,
    evitando almacenar claves en texto plano en la notebook o bases de datos compartidas.
    """
    __tablename__ = "docente_credential_vault"

    id = Column(Integer, primary_key=True, index=True)
    teacher_identifier = Column(String(100), nullable=False, index=True,
                                comment="Email o identificador del docente")
    provider = Column(String(50), nullable=False, index=True,
                      comment="'gemini', 'groq', 'openai', etc.")
    encrypted_api_key = Column(Text, nullable=False,
                               comment="Token cifrado con Fernet usando clave derivada maestra")
    key_fingerprint = Column(String(20), nullable=False,
                            comment="Muestra pública de la clave (ej: ...Ab3x) para auditoría")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc),
                        onupdate=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        Index("idx_teacher_provider", "teacher_identifier", "provider", unique=True),
    )

    def __repr__(self):
        return f"<DocenteCredentialVault(teacher='{self.teacher_identifier}', provider='{self.provider}', active={self.is_active})>"


class CurriculumMaterial(Base):
    """
    Materiales, programas y apuntes curriculares de cátedra organizados por Materia y Unidad.
    Permite al docente gestionar múltiples cursos, niveles y asignaturas de forma desacoplada
    e individualmente editable, sincronizándolos con ChromaDB local para RAG contextual.
    """
    __tablename__ = "curriculum_materials"

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(String(100), default="docente_demo", index=True)
    subject = Column(String(150), nullable=False, index=True, comment="Materia o Asignatura (ej: Estadística Social)")
    unit = Column(String(100), nullable=False, index=True, comment="Unidad temática (ej: Unidad 1)")
    topic_title = Column(String(255), nullable=False, comment="Título o tema específico (ej: Medidas de Posición y Dispersión)")
    thematic_content = Column(Text, nullable=True, comment="Núcleos y contenidos temáticos desagregados")
    bibliography = Column(Text, nullable=True, comment="Bibliografía obligatoria, autores, textos y normas de referencia")
    content = Column(Text, nullable=False, comment="Apuntes, criterios de logro y contenidos conceptuales consolidados")
    chroma_doc_id = Column(String(100), nullable=True, index=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc),
                        onupdate=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        Index("idx_curriculum_subject_unit", "subject", "unit"),
    )

    def __repr__(self):
        return f"<CurriculumMaterial(id={self.id}, subject='{self.subject}', unit='{self.unit}', title='{self.topic_title}')>"


# ==============================================================================
# MODELOS TUTOR V2: GOBERNANZA ACADÉMICA Y ÁREAS EPISTÉMICAS TRANSVERSALES
# ==============================================================================

class Institution(Base):
    """
    Rectorado / Universidad (Nivel 0 Institucional).
    """
    __tablename__ = "institutions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    code = Column(String(50), nullable=False, unique=True, index=True)
    rector_name = Column(String(150), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    departments = relationship("Department", back_populates="institution", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Institution(code='{self.code}', name='{self.name}')>"


class Department(Base):
    """
    Departamento Académico / Facultad (ej: Ciencias Aplicadas y Tecnología, Economía y Administración).
    Gestionado por un Decano.
    """
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    institution_id = Column(Integer, ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(150), nullable=False)
    code = Column(String(50), nullable=False, unique=True, index=True)
    unit_type = Column(String(20), default="department", comment="department o faculty")
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    institution = relationship("Institution", back_populates="departments")
    careers = relationship("Career", back_populates="department", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Department(code='{self.code}', name='{self.name}')>"


class Career(Base):
    """
    Carrera de grado o tecnicatura (ej: Diseño Industrial, Lic. en Comunicación Social).
    Supervisada por un Coordinador de Carrera.
    """
    __tablename__ = "careers"

    id = Column(Integer, primary_key=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    code = Column(String(50), nullable=False, unique=True, index=True)
    duration_years = Column(Integer, default=5, nullable=False)
    degree_type = Column(String(50), default="Grado")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    department = relationship("Department", back_populates="careers")
    career_subjects = relationship("CareerSubject", back_populates="career", cascade="all, delete-orphan")
    enrollments = relationship("StudentEnrollment", back_populates="career", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Career(code='{self.code}', name='{self.name}')>"


class EpistemicArea(Base):
    """
    Área Epistémica Transversal a múltiples materias, carreras o departamentos.
    Ejemplos: Modelado Físico-Matemático, Marco Ético-Jurídico, Morfología & Proyecto, etc.
    """
    __tablename__ = "epistemic_areas"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False, unique=True, index=True)
    description = Column(Text, nullable=True)
    color_hex = Column(String(10), default="#3B82F6")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    subject_areas = relationship("SubjectEpistemicArea", back_populates="epistemic_area", cascade="all, delete-orphan")
    attempt_scores = relationship("AttemptEpistemicScore", back_populates="epistemic_area", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<EpistemicArea(name='{self.name}', color='{self.color_hex}')>"


class Subject(Base):
    """
    Asignatura o Cátedra formal.
    Puede pertenecer a varias carreras y tributar a una o más áreas epistémicas.
    """
    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    code = Column(String(50), nullable=False, unique=True, index=True)
    default_year_level = Column(Integer, default=1)
    description = Column(Text, nullable=True)
    v1_course_id = Column(Integer, ForeignKey("course_contexts.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    career_subjects = relationship("CareerSubject", back_populates="subject", cascade="all, delete-orphan")
    epistemic_areas = relationship("SubjectEpistemicArea", back_populates="subject", cascade="all, delete-orphan")
    teacher_assignments = relationship("TeacherAssignment", back_populates="subject", cascade="all, delete-orphan")
    activity_links = relationship("ActivitySubject", back_populates="subject", cascade="all, delete-orphan")
    enrollments = relationship("SubjectEnrollment", back_populates="subject", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Subject(code='{self.code}', name='{self.name}')>"


class CareerSubject(Base):
    """
    Plan de estudios: Vincula una materia a una carrera específica en un año/nivel y cuatrimestre.
    """
    __tablename__ = "career_subjects"

    id = Column(Integer, primary_key=True, index=True)
    career_id = Column(Integer, ForeignKey("careers.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    year_level = Column(Integer, default=1, nullable=False, index=True)
    semester = Column(Integer, default=1)
    is_mandatory = Column(Boolean, default=True)

    career = relationship("Career", back_populates="career_subjects")
    subject = relationship("Subject", back_populates="career_subjects")

    __table_args__ = (
        Index("idx_career_subject_year", "career_id", "subject_id", "year_level", unique=True),
    )


class SubjectEpistemicArea(Base):
    """
    Mapeo de asignatura a área epistémica transversal con su ponderación de aporte.
    """
    __tablename__ = "subject_epistemic_areas"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    epistemic_area_id = Column(Integer, ForeignKey("epistemic_areas.id", ondelete="CASCADE"), nullable=False, index=True)
    weight = Column(Float, default=1.0, nullable=False, comment="Grado de contribución al área (0.1 a 1.0)")
    is_primary = Column(Boolean, default=True, comment="True si es área principal, False si es secundaria/complementaria")

    subject = relationship("Subject", back_populates="epistemic_areas")
    epistemic_area = relationship("EpistemicArea", back_populates="subject_areas")

    __table_args__ = (
        Index("idx_subject_epistemic_area", "subject_id", "epistemic_area_id", unique=True),
    )


class User(Base):
    """
    Usuario del sistema Tutor V2 con credenciales y soporte de roles múltiples.
    """
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(150), nullable=False, unique=True, index=True)
    full_name = Column(String(200), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    dni_legajo = Column(String(50), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    roles = relationship("UserRole", back_populates="user", cascade="all, delete-orphan")
    teacher_assignments = relationship("TeacherAssignment", back_populates="user", cascade="all, delete-orphan")
    enrollments = relationship("StudentEnrollment", back_populates="user", cascade="all, delete-orphan")
    subject_enrollments = relationship("SubjectEnrollment", back_populates="student", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<User(email='{self.email}', name='{self.full_name}')>"


class UserRole(Base):
    """
    Rol institucional asignado al usuario.
    Puede ser: 'admin', 'dean' (depto/facultad), 'epistemic_coordinator' (área epistémica transversal),
    'coordinator' (carrera), 'teacher', 'student'.
    """
    __tablename__ = "user_roles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(50), nullable=False, index=True, comment="admin/rectorate, dean/department/faculty, epistemic_coordinator, coordinator, teacher, student")
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="CASCADE"), nullable=True)
    career_id = Column(Integer, ForeignKey("careers.id", ondelete="CASCADE"), nullable=True)
    epistemic_area_id = Column(Integer, ForeignKey("epistemic_areas.id", ondelete="CASCADE"), nullable=True)
    custom_title = Column(String(100), nullable=True, comment="ej. Rector, Secretario Académico, Decano, Coordinador Epistémico")

    user = relationship("User", back_populates="roles")
    department = relationship("Department")
    career = relationship("Career")
    epistemic_area = relationship("EpistemicArea")


class TeacherAssignment(Base):
    """
    Designación docente formal a una o más cátedras/materias con su comisión.
    """
    __tablename__ = "teacher_assignments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    commission = Column(String(50), default="Comisión A")
    role_in_subject = Column(String(50), default="titular", comment="titular, adjunto, jtp")

    user = relationship("User", back_populates="teacher_assignments")
    subject = relationship("Subject", back_populates="teacher_assignments")


class StudentEnrollment(Base):
    """
    Matriculación y trayecto del estudiante en una carrera y cohorte determinada.
    Clave para agrupar cohortes y calcular la matriz de calor analítica por año.
    """
    __tablename__ = "student_enrollments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    career_id = Column(Integer, ForeignKey("careers.id", ondelete="CASCADE"), nullable=False, index=True)
    cohort_year = Column(Integer, default=2026, nullable=False, index=True)
    current_year_level = Column(Integer, default=1, nullable=False, index=True)
    status = Column(String(50), default="regular", index=True)

    user = relationship("User", back_populates="enrollments")
    career = relationship("Career", back_populates="enrollments")


class SubjectEnrollment(Base):
    """
    Matriculación específica del estudiante en una materia y comisión para un ciclo lectivo.
    Permite contrastar cohortes interanuales (2024 vs 2025) por cátedra y docente.
    """
    __tablename__ = "subject_enrollments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    academic_year = Column(Integer, default=2026, nullable=False, index=True, comment="Ciclo lectivo de cursada (ej. 2024, 2025, 2026)")
    commission = Column(String(50), default="Comisión A")
    status = Column(String(50), default="regular", comment="regular, promocionado, aprobado, libre")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    student = relationship("User", back_populates="subject_enrollments")
    subject = relationship("Subject", back_populates="enrollments")

    __table_args__ = (
        Index("idx_student_subject_year", "user_id", "subject_id", "academic_year", unique=True),
    )


class ActivitySubject(Base):
    """
    Asociación N a M de una Actividad Evaluativa a una o más Materias (Modo Interdisciplinar).
    Permite rol 'primary' (ancla) o 'satellite' (complementaria).
    """
    __tablename__ = "activity_subjects"

    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("educational_activities.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(50), default="primary", comment="primary, satellite")

    activity = relationship("EducationalActivity", back_populates="activity_subjects")
    subject = relationship("Subject", back_populates="activity_links")


class AttemptEpistemicScore(Base):
    """
    Puntuación normalizada por área epistémica alcanzada en una entrega.
    Permite calcular métricas de calor instantáneas sin procesamiento lento de JSONs.
    """
    __tablename__ = "attempt_epistemic_scores"

    id = Column(Integer, primary_key=True, index=True)
    attempt_id = Column(Integer, ForeignKey("student_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    epistemic_area_id = Column(Integer, ForeignKey("epistemic_areas.id", ondelete="CASCADE"), nullable=False, index=True)
    score = Column(Float, nullable=False, default=0.0)
    evaluated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)

    attempt = relationship("StudentAttempt", back_populates="epistemic_scores")
    epistemic_area = relationship("EpistemicArea", back_populates="attempt_scores")


class ClassSession(Base):
    """
    Sesión de Clase / Registro Diario de la Bitácora Docente.
    Vinculada formalmente a una asignación docente (materia, comisión, ciclo lectivo).
    """
    __tablename__ = "class_sessions"

    id = Column(Integer, primary_key=True, index=True)
    teacher_assignment_id = Column(Integer, ForeignKey("teacher_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    academic_year = Column(Integer, default=2026, nullable=False, index=True)
    session_date = Column(String(20), nullable=False, index=True, comment="YYYY-MM-DD")
    session_number = Column(Integer, nullable=False, default=1)
    topic_title = Column(String(255), nullable=False)
    pedagogical_notes = Column(Text, nullable=True, comment="Notas de clase, dudas detectadas, observaciones de cátedra")
    teaching_modality = Column(String(50), default="presencial", comment="presencial, virtual_sincronica, taller, laboratorio")
    status = Column(String(50), default="completed", comment="completed, planned, cancelled")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    teacher_assignment = relationship("TeacherAssignment", backref="class_sessions")
    student_logs = relationship("ClassStudentLog", back_populates="session", cascade="all, delete-orphan")
    activities = relationship("EducationalActivity", back_populates="class_session")


class ClassStudentLog(Base):
    """
    Registro individual de asistencia y notas cualitativas de un estudiante en una sesión de clase.
    """
    __tablename__ = "class_student_logs"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("class_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    attendance = Column(String(20), default="presente", comment="presente, ausente, justificado")
    intervention_tag = Column(String(50), nullable=True, comment="dificultad_critica, participacion_destacada, duda_metodologica")
    qualitative_comment = Column(Text, nullable=True)

    session = relationship("ClassSession", back_populates="student_logs")
    student = relationship("User")


class PedagogicalAlert(Base):
    """
    Alertas y seguimiento de continuidad pedagógica por estudiante en una comisión.
    Permite detectar ausentismo, nudos conceptuales críticos y planes de acompañamiento.
    """
    __tablename__ = "pedagogical_alerts"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_assignment_id = Column(Integer, ForeignKey("teacher_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    risk_level = Column(String(20), default="medio", index=True, comment="bajo, medio, critico")
    alert_reason = Column(String(50), default="dificultad_evaluativa", comment="ausentismo_reiterado, dificultad_evaluativa, desvinculacion, solicitud_apoyo")
    observations = Column(Text, nullable=True)
    status = Column(String(30), default="activa", index=True, comment="activa, en_seguimiento, resuelta")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    student = relationship("User")
    teacher_assignment = relationship("TeacherAssignment")


class CourseAnnouncement(Base):
    """
    Tablón de avisos y comunicados de cátedra dirigidos a los alumnos de la comisión.
    """
    __tablename__ = "course_announcements"

    id = Column(Integer, primary_key=True, index=True)
    teacher_assignment_id = Column(Integer, ForeignKey("teacher_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    body = Column(Text, nullable=False)
    is_urgent = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    teacher_assignment = relationship("TeacherAssignment")


class AcademicPeriod(Base):
    """
    Cronograma de períodos académicos de la universidad (cuatrimestres, recesos, mesas de examen).
    """
    __tablename__ = "academic_periods"

    id = Column(Integer, primary_key=True, index=True)
    academic_year = Column(Integer, default=2026, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    start_date = Column(String(20), nullable=False)
    end_date = Column(String(20), nullable=False)
    period_type = Column(String(50), default="cuatrimestre", comment="cuatrimestre, receso, examen")
    status = Column(String(30), default="en_curso", comment="en_curso, proximo, finalizado")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class InstitutionalPromptPolicy(Base):
    """
    Políticas y directrices pedagógicas configurables por nivel de gobierno.
    Permite a Rectores, Decanos y Coordinadores gobernar el comportamiento de la IA
    mediante el patrón 'Prompt Sandwich' (invariantes técnicas inmutables + directivas pedagógicas dinámicas).
    """
    __tablename__ = "institutional_prompt_policies"

    id = Column(Integer, primary_key=True, index=True)
    prompt_target = Column(String(50), nullable=False, default="evaluation_builder", index=True,
                           comment="evaluation_builder, socratic_tutor, rubric_builder, dual_analytics")
    
    scope_level = Column(String(30), nullable=False, default="career", index=True,
                         comment="university (rectorado), department (decanato), epistemic_area (coord. epistemico), career (coordinacion), subject (catedra)")
    
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="CASCADE"), nullable=True, index=True)
    epistemic_area_id = Column(Integer, ForeignKey("epistemic_areas.id", ondelete="CASCADE"), nullable=True, index=True)
    career_id = Column(Integer, ForeignKey("careers.id", ondelete="CASCADE"), nullable=True, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True)
    
    title = Column(String(200), nullable=False, default="Política Pedagógica Institucional")
    pedagogical_guidelines = Column(Text, nullable=False,
                                    comment="Directrices pedagógicas redactadas por la autoridad académica")
    socratic_tone = Column(String(50), default="rigorous_empathic",
                           comment="rigorous_empathic, socratic_strict, guiding_scaffold, open_inquiry")
    bloom_minimum_level = Column(String(50), default="Aplicar / Analizar",
                                comment="Nivel Bloom mínimo exigido por la política")
    evaluation_criteria_weights = Column(JSON, nullable=True, default=dict,
                                        comment="Ponderación de competencias o criterios de evaluación")
    
    is_active = Column(Boolean, default=True, index=True)
    version = Column(Integer, default=1)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    department = relationship("Department")
    epistemic_area = relationship("EpistemicArea")
    career = relationship("Career")
    subject = relationship("Subject")
    author = relationship("User", foreign_keys=[created_by_user_id])



