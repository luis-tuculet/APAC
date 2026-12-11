import os
import sys
import uuid
import logging
import hashlib
import re
from typing import Dict, Any, List, Optional
from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends, HTTPException, Query, Header, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

# Importaciones internas de arquitectura desacoplada
from storage.database import init_db, get_db, SessionLocal
from storage.models import (
    CourseContext, EducationalActivity, StudentAttempt, DocenteCredentialVault, CurriculumMaterial,
    Institution, Department, Career, EpistemicArea, Subject, CareerSubject, SubjectEpistemicArea,
    User, UserRole, TeacherAssignment, StudentEnrollment, SubjectEnrollment,
    ActivitySubject, AttemptEpistemicScore, ClassSession, ClassStudentLog,
    PedagogicalAlert, CourseAnnouncement, AcademicPeriod, InstitutionalPromptPolicy
)
from core.prompt_governance import prompt_governance
from core.auth import create_jwt_token, verify_jwt_token, canonicalize_role
from core.crypto_vault import vault
from core.rag_engine import rag_engine
from core.feedback_store import feedback_store
from modules.mod1_problem_sim_generator import mod1_generator
from modules.mod2_learning_tracker import mod2_tracker
from modules.mod3_socratic_tutor import mod3_tutor
from modules.mod4_pedagogical_evaluator import mod4_evaluator
from modules.mod5_dual_analytics import mod5_analytics
from core.syllabus_parser import SyllabusParser
from core.scenario_calibrator import ScenarioCalibrator

# Configuración de logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("TutorAI_Main")

if getattr(sys, 'frozen', False):
    exe_dir = os.path.dirname(sys.executable)
    bundle_dir = getattr(sys, '_MEIPASS', exe_dir)
    BASE_DIR = os.environ.get("TUTOR_BASE_DIR") or exe_dir
    UI_DIR = os.path.join(exe_dir, "ui") if os.path.exists(os.path.join(exe_dir, "ui")) else os.path.join(bundle_dir, "ui")
else:
    BASE_DIR = os.environ.get("TUTOR_BASE_DIR") or os.path.dirname(os.path.abspath(__file__))
    UI_DIR = os.path.join(BASE_DIR, "ui")


# ==============================================================================
# Modelos Pydantic para Validación de Entrada/Salida
# ==============================================================================
class ActivityGeneratePayload(BaseModel):
    format_type: str = Field("simulacion", description="cuestionario, simulacion, problema")
    topic_prompt: str = Field(..., min_length=3)
    with_rubric: bool = True
    question_count: int = Field(5, ge=1, le=20, description="Cantidad de preguntas para cuestionarios")
    question_type: str = Field("opcion_multiple", description="opcion_multiple, desarrollo, verdadero_falso, mixto")
    course_id: int = 1
    teacher_id: Optional[str] = "docente_demo"
    material_id: Optional[int] = None
    search_web: bool = Field(True, description="Buscar referencias y dinámicas de simulación en internet")
    simulation_focus: str = Field("auto", description="auto, what_if, media_crisis, canvas_exact")
    scenario_depth: str = Field("estandar", description="directo, estandar, extendido")
    problem_dynamic: str = Field("dos_tiempos", description="dos_tiempos, integrada, contraste_ia")
    evidence_type: str = Field("auto", description="auto, fuentes_cronologia, dossier_medios, mediciones_sensores, matriz_datos")
    case_nature: str = Field("documented", description="documented, open_dilemma")
    moment2_closure: str = Field("ai_contrast", description="ai_contrast, student_metareflection")
    allow_reattempts: bool = Field(True, description="Política de reintentos: True = formativo iterativo, False = sumativo intento único")
    biblio_style: str = Field("conceptual", description="autoral (cita expresa de autores en preguntas), conceptual (sustento en rationale)")
    created_by_role: str = Field("teacher", description="teacher, coordinator, dean, rector")
    created_by_user_id: Optional[int] = None
    scope_type: str = Field("class_session", description="class_session, subject, career, institutional")
    target_career_id: Optional[int] = None
    target_department_id: Optional[int] = None
    target_subject_id: Optional[int] = None


class PromptPolicyUpsertPayload(BaseModel):
    prompt_target: str = Field("evaluation_builder", description="evaluation_builder, socratic_tutor, rubric_builder, dual_analytics")
    scope_level: str = Field("career", description="university, department, epistemic_area, career, subject")
    title: str = Field(..., min_length=3)
    pedagogical_guidelines: str = Field(..., min_length=10)
    socratic_tone: str = Field("rigorous_empathic", description="rigorous_empathic, socratic_strict, guiding_scaffold, open_inquiry")
    bloom_minimum_level: str = Field("Aplicar / Analizar", description="Nivel Bloom mínimo exigido")
    department_id: Optional[int] = None
    epistemic_area_id: Optional[int] = None
    career_id: Optional[int] = None
    subject_id: Optional[int] = None
    evaluation_criteria_weights: Optional[Dict[str, Any]] = None



class ClassSessionCreatePayload(BaseModel):
    teacher_assignment_id: int
    academic_year: int = 2026
    session_date: str
    session_number: int = 1
    topic_title: str
    pedagogical_notes: Optional[str] = ""
    teaching_modality: Optional[str] = "presencial"
    status: Optional[str] = "completed"


class ClassStudentLogItem(BaseModel):
    student_id: int
    attendance: str = "presente"
    intervention_tag: Optional[str] = None
    qualitative_comment: Optional[str] = None


class ClassSessionStudentsPayload(BaseModel):
    students: List[ClassStudentLogItem]


class QuickChallengeFromSessionPayload(BaseModel):
    format_type: str = "cuestionario"
    question_count: int = 5
    question_type: str = "opcion_multiple"
    custom_instructions: Optional[str] = None


class PedagogicalAlertCreatePayload(BaseModel):
    student_id: int
    teacher_assignment_id: int
    risk_level: str = "medio"  # bajo, medio, critico
    alert_reason: str = "dificultad_evaluativa"
    observations: Optional[str] = ""
    status: str = "activa"


class CourseAnnouncementCreatePayload(BaseModel):
    teacher_assignment_id: int
    title: str
    body: str
    is_urgent: bool = False


class CurriculumMaterialCreatePayload(BaseModel):
    subject: str = Field(..., min_length=1, description="Materia o Asignatura")
    unit: str = Field(..., min_length=1, description="Unidad temática o módulo")
    topic_title: str = Field(..., min_length=1, description="Título del tema o contenido")
    thematic_content: Optional[str] = Field(None, description="Núcleos y contenidos temáticos")
    bibliography: Optional[str] = Field(None, description="Bibliografía obligatoria, autores y textos")
    content: Optional[str] = Field(None, description="Contenido curricular consolidado")
    teacher_id: Optional[str] = "docente_demo"


class CurriculumMaterialUpdatePayload(BaseModel):
    subject: Optional[str] = None
    unit: Optional[str] = None
    topic_title: Optional[str] = None
    thematic_content: Optional[str] = None
    bibliography: Optional[str] = None
    content: Optional[str] = None


class SyllabusImportPayload(BaseModel):
    subject: Optional[str] = Field(None, description="Materia opcional o sugerida")
    syllabus_text: str = Field(..., min_length=20, description="Texto íntegro del programa de la cátedra")
    teacher_id: Optional[str] = "docente_demo"


class ScenarioSuggestPayload(BaseModel):
    material_id: int = Field(..., description="ID del material curricular base")
    format_type: str = Field("simulacion", description="simulacion, problema, cuestionario")
    role_preference: Optional[str] = Field(None, description="Preferencia de rol profesional")
    difficulty_level: Optional[str] = Field("intermedio", description="basico, intermedio, avanzado")
    biblio_style: Optional[str] = Field("conceptual", description="autoral, conceptual")
    scenario_perspective: Optional[str] = Field("rol_primera_persona", description="rol_primera_persona, auditoria_caso")
    teacher_id: Optional[str] = "docente_demo"


class StudentEvaluationSubmitPayload(BaseModel):
    student_id: str
    student_name: str = "Estudiante"
    submission_payload: Dict[str, Any]
    response_time_ms: int = Field(0, ge=0)
    score: Optional[float] = 0.0
    interaction_log: List[Dict[str, Any]] = []


class AttemptPayload(BaseModel):
    activity_id: int
    student_id: str
    student_name: str = "Estudiante"
    response_time_ms: int = Field(..., ge=0, description="Tiempo de reacción en ms")
    score: float = Field(..., ge=0.0, le=100.0)
    interaction_log: List[Dict[str, Any]] = []
    socratic_feedback: Optional[str] = ""
    submission_payload: Optional[Dict[str, Any]] = None


class SocraticQueryPayload(BaseModel):
    student_input: float
    expected_value: float
    tolerance: float = 0.6
    current_parameters: Dict[str, float]
    attempt_number: int = 1
    student_name: str = "Estudiante"
    teacher_id: Optional[str] = "docente_demo"


class VaultKeyPayload(BaseModel):
    teacher_id: str = "docente_demo"
    gemini_key: Optional[str] = None
    groq_key: Optional[str] = None


class RAGIngestPayload(BaseModel):
    doc_id: str
    text: str
    metadata: Optional[Dict[str, Any]] = None


class AssistedAIGeneratePayload(BaseModel):
    provider: str = Field("heuristic", description="gemini, groq, heuristic")
    custom_instructions: Optional[str] = None
    teacher_id: Optional[str] = "docente_demo"


class AssistedTeacherApprovalPayload(BaseModel):
    teacher_score: float = Field(..., ge=0.0, le=100.0, description="Calificación oficial humana 0-100")
    teacher_feedback: Optional[str] = Field("", description="Comentarios u observaciones pedagógicas del docente")
    feedback_visibility_policy: str = Field("integral", description="integral, docente_only, platform_only")


# ==============================================================================
# Modelos Pydantic V2: Autenticación, Jerarquía y Generación Interdisciplinar
# ==============================================================================
class LoginPayload(BaseModel):
    email: str
    password: str


class ImpersonatePayload(BaseModel):
    user_id: int
    role_id: Optional[int] = None


class CreateUserPayload(BaseModel):
    full_name: str
    email: str
    password: Optional[str] = "password123"
    dni_legajo: Optional[str] = None


class UpdateUserPayload(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    dni_legajo: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None


class AssignRolePayload(BaseModel):
    role_type: str = Field(..., description="rectorate, department, faculty, epistemic_coordinator, coordinator, teacher, student")
    department_id: Optional[int] = None
    career_id: Optional[int] = None
    epistemic_area_id: Optional[int] = None
    custom_title: Optional[str] = None
    subject_ids: Optional[List[int]] = None
    commission: Optional[str] = "Comisión A"


class AssignTeacherSubjectPayload(BaseModel):
    subject_id: int
    commission: Optional[str] = "Comisión A"
    role_in_subject: Optional[str] = "titular"


class InterdisciplinaryActivityPayload(BaseModel):
    format_type: str = Field("problema", description="problema, simulacion, cuestionario")
    topic_prompt: str = Field(..., min_length=5)
    subject_ids: List[int] = Field(..., description="Lista de IDs de materias participantes")
    interdisciplinary_mode: str = Field("pure", description="pure (paritario) o anchor (ancla + satélites)")
    primary_subject_id: Optional[int] = Field(None, description="ID de materia ancla si el modo es anchor")
    with_rubric: bool = True
    teacher_id: Optional[str] = "docente_demo"
    course_id: int = 1


class MatrixCellUpdatePayload(BaseModel):
    subject_id: int
    epistemic_area_id: int
    active: bool
    weight: float = Field(1.0, ge=0.05, le=1.0)
    is_primary: bool = True


class QuickAddSubjectPayload(BaseModel):
    career_id: int
    name: str = Field(..., min_length=2)
    code: str = Field(..., min_length=2)
    year_level: int = Field(1, ge=1, le=6)
    primary_epistemic_area_id: Optional[int] = None


class QuickAddAreaPayload(BaseModel):
    name: str = Field(..., min_length=2)
    description: Optional[str] = None
    color_hex: str = Field("#3B82F6", min_length=4, max_length=9)


class QuickAddCareerPayload(BaseModel):
    department_id: int
    name: str = Field(..., min_length=2)
    code: str = Field(..., min_length=2)
    duration_years: int = Field(5, ge=1, le=6)


class QuickAddDepartmentPayload(BaseModel):
    name: str = Field(..., min_length=2)
    code: str = Field(..., min_length=2)
    description: Optional[str] = None


class ImportMatrixCSVPayload(BaseModel):
    csv_text: str = Field(..., min_length=10)


# ==============================================================================
# Ciclo de Vida de la Aplicación (Lifespan)
# ==============================================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Iniciando Tutor AI en modo Standalone (CPU-Optimized)...")
    init_db()

    # Asegurar institución y usuario Administrador inicial para plataforma limpia
    db = SessionLocal()
    try:
        from storage.models import Institution, User, UserRole

        inst = db.query(Institution).first()
        if not inst:
            inst = Institution(
                name="Universidad Nacional de Moreno",
                code="UNM",
                rector_name="Lic. Hugo Andrade"
            )
            db.add(inst)
            db.flush()

        admin_count = db.query(User).count()
        if admin_count == 0:
            logger.info("Creando usuario Administrador inicial para entorno limpio...")
            admin_user = User(
                email="admin@unm.edu.ar",
                full_name="Lic. Roberto Administrador",
                hashed_password=hashlib.sha256("admin123".encode("utf-8")).hexdigest(),
                dni_legajo="ADM-001",
                is_active=True
            )
            db.add(admin_user)
            db.flush()
            db.add(UserRole(
                user_id=admin_user.id,
                role="rectorate",
                custom_title="Rectorado / Administrador Central"
            ))
            db.commit()
    except Exception as e:
        logger.error(f"Error en inicialización de datos base: {e}")
    finally:
        db.close()

    yield
    logger.info("Apagando Tutor AI...")


# ==============================================================================
# Creación de la Aplicación FastAPI
# ==============================================================================
app = FastAPI(
    title="Montessori - Tutor IA",
    description="Centro de diseño pedagógico, evaluación auténtica con rúbricas y analítica.",
    version="1.1.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_no_cache_headers(request: Request, call_next):
    response = await call_next(request)
    # Evita que el navegador cachee archivos JS, CSS o la vista HTML durante desarrollo
    if request.url.path.startswith("/static") or request.url.path in ("/", "/docente", "/docente.html", "/bitacora", "/backoffice", "/backoffice.html", "/estudiante", "/estudiante.html"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response

app.mount("/static", StaticFiles(directory=UI_DIR), name="static")


@app.get("/")
@app.get("/docente")
@app.get("/docente.html")
@app.get("/bitacora")
def serve_docente_view():
    """Sirve la interfaz ágil de la Bitácora del Docente."""
    docente_file = os.path.join(UI_DIR, "docente.html")
    if os.path.exists(docente_file):
        return FileResponse(docente_file)
    return FileResponse(os.path.join(UI_DIR, "index.html"))


@app.get("/backoffice")
@app.get("/backoffice.html")
@app.get("/admin")
def serve_backoffice_view():
    """Sirve la Consola de Gobierno Curricular y Backoffice para roles superiores."""
    index_file = os.path.join(UI_DIR, "index.html")
    return FileResponse(index_file)


@app.get("/estudiante")
@app.get("/estudiante.html")
def serve_student_view():
    """Sirve la interfaz web autónoma exclusiva para el estudiante (sin dashboard docente)."""
    student_file = os.path.join(UI_DIR, "estudiante.html")
    if os.path.exists(student_file):
        return FileResponse(student_file)
    return FileResponse(os.path.join(UI_DIR, "index.html"))


# ==============================================================================
# ENDPOINTS: PANEL DOCENTE & CREACIÓN DE HERRAMIENTAS DE EVALUACIÓN
# ==============================================================================
@app.post("/api/activities/generate")
async def generate_evaluation_activity(payload: ActivityGeneratePayload, db: Session = Depends(get_db)):
    """
    PUNTO DE INICIO DOCENTE:
    Genera una herramienta de evaluación (cuestionario, simulación o problema)
    a partir del prompt docente y contexto RAG, con rúbrica analítica asociada.
    """
    try:
        activity_data = await mod1_generator.generate_evaluation_tool(
            format_type=payload.format_type,
            topic_prompt=payload.topic_prompt,
            course_id=payload.course_id,
            with_rubric=payload.with_rubric,
            question_count=payload.question_count,
            question_type=payload.question_type,
            teacher_id=payload.teacher_id,
            material_id=payload.material_id,
            search_web=payload.search_web,
            simulation_focus=payload.simulation_focus,
            scenario_depth=payload.scenario_depth,
            problem_dynamic=payload.problem_dynamic,
            evidence_type=payload.evidence_type,
            case_nature=payload.case_nature,
            moment2_closure=payload.moment2_closure,
            allow_reattempts=payload.allow_reattempts,
            biblio_style=payload.biblio_style,
            created_by_role=payload.created_by_role,
            created_by_user_id=payload.created_by_user_id,
            scope_type=payload.scope_type,
            career_id=payload.target_career_id,
            department_id=payload.target_department_id,
            subject_id=payload.target_subject_id,
            db=db
        )

        # Si se especificó una materia destino, asegurar su vínculo en ActivitySubject
        if payload.target_subject_id and "id" in activity_data:
            act_id = activity_data["id"]
            existing_subj = db.query(ActivitySubject).filter(
                ActivitySubject.activity_id == act_id,
                ActivitySubject.subject_id == payload.target_subject_id
            ).first()
            if not existing_subj:
                db.add(ActivitySubject(activity_id=act_id, subject_id=payload.target_subject_id, role="primary"))
                db.commit()

        return activity_data
    except Exception as e:
        logger.error(f"Error al generar herramienta de evaluación: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/activities/reset-all")
def reset_all_data(db: Session = Depends(get_db)):
    """Limpia todos los intentos, actividades, base curricular y ChromaDB para dejar la plataforma completamente en 0."""
    deleted_attempts = db.query(StudentAttempt).delete()
    deleted_activities = db.query(EducationalActivity).delete()
    deleted_materials = db.query(CurriculumMaterial).delete()
    db.commit()

    # Limpiar vector store de ChromaDB y memoria
    try:
        rag_engine.clear_all()
    except Exception as e:
        logger.error(f"Error al limpiar ChromaDB en reset_all: {e}")

    return {
        "status": "all_reset_to_zero",
        "deleted_activities": deleted_activities,
        "deleted_attempts": deleted_attempts,
        "deleted_curriculum_materials": deleted_materials,
        "rag_cleared": True
    }


@app.get("/api/activities")
def list_activities(db: Session = Depends(get_db)):
    """Lista todas las herramientas de evaluación disponibles."""
    acts = db.query(EducationalActivity).order_by(EducationalActivity.created_at.desc()).all()
    return [
        {
            "id": a.id,
            "title": a.title,
            "evaluation_format": a.evaluation_format,
            "shareable_token": a.shareable_token,
            "bloom_level": a.pedagogical_calibration.get("bloom_level", "N/A") if a.pedagogical_calibration else "N/A",
            "has_rubric": bool(a.rubric_spec and a.rubric_spec.get("criteria")),
            "created_at": a.created_at.isoformat() if a.created_at else None
        }
        for a in acts
    ]


@app.get("/api/activities/{activity_id}")
def get_activity_detail(activity_id: int, db: Session = Depends(get_db)):
    """Obtiene el detalle completo de la herramienta, consigna, payload y rúbrica."""
    activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Actividad no encontrada")

    return {
        "id": activity.id,
        "title": activity.title,
        "evaluation_format": activity.evaluation_format,
        "shareable_token": activity.shareable_token,
        "prompt_spec": activity.prompt_spec,
        "simulation_payload": activity.simulation_payload,
        "rubric_spec": activity.rubric_spec,
        "competencies_tags": activity.competencies_tags,
        "pedagogical_calibration": activity.pedagogical_calibration
    }


@app.get("/api/activities/by-token/{token}")
@app.get("/api/activities/public/{token}")
def get_activity_by_token(token: str, db: Session = Depends(get_db)):
    """Acceso público para el estudiante mediante el enlace o token compartido por el docente."""
    activity = db.query(EducationalActivity).filter(EducationalActivity.shareable_token == token).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Código de evaluación inválido o expirado.")

    # Verificar vigencia de la actividad
    is_open = getattr(activity, "is_open", True)
    if activity.expires_at:
        from datetime import datetime, timezone
        now_utc = datetime.now(timezone.utc)
        exp = activity.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if now_utc > exp:
            is_open = False

    # Sanitizar simulation_payload para el estudiante:
    # Ocultar índices correctos, explicaciones internas y el desenlace fáctico previo a entrega
    safe_sim = {}
    if activity.simulation_payload and isinstance(activity.simulation_payload, dict):
        import copy
        safe_sim = copy.deepcopy(activity.simulation_payload)
        if "items" in safe_sim and isinstance(safe_sim["items"], list):
            for it in safe_sim["items"]:
                if isinstance(it, dict):
                    it.pop("correct_index", None)
                    it.pop("rationale", None)
                    it.pop("expected_concepts", None)
                    it.pop("correct_answer", None)
                    it.pop("expected_value", None)
        safe_sim["has_moment2"] = bool(safe_sim.get("documented_real_outcome"))
        safe_sim.pop("documented_real_outcome", None)

    return {
        "id": activity.id,
        "title": activity.title,
        "evaluation_format": activity.evaluation_format,
        "shareable_token": activity.shareable_token,
        "prompt_spec": activity.prompt_spec,
        "simulation_payload": safe_sim,
        "rubric_spec": activity.rubric_spec,
        "competencies_tags": activity.competencies_tags,
        "allow_reattempts": getattr(activity, "allow_reattempts", True),
        "is_open": is_open,
        "expires_at": activity.expires_at.isoformat() if activity.expires_at else None,
        "course_name": activity.course.fullname if (activity.course and hasattr(activity.course, "fullname")) else "Cátedra Universitaria"
    }


@app.post("/api/activities/{activity_id}/reveal-moment2")
def reveal_moment2(activity_id: int, student_id: str = Query(...), db: Session = Depends(get_db)):
    """Revela el desenlace fáctico del Momento 2 para contrastar contra la hipótesis del alumno."""
    activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Actividad no encontrada")
    outcome = (activity.simulation_payload or {}).get("documented_real_outcome", "")
    return {"documented_real_outcome": outcome}


@app.get("/api/activities/{activity_id}/student-status")
def get_student_activity_status(
    activity_id: int,
    student_id: str = Query(..., description="ID / Legajo / DNI del estudiante"),
    db: Session = Depends(get_db)
):
    """Consulta el historial de intentos y habilitación de entrega para un estudiante específico."""
    activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Actividad no encontrada")

    attempts = db.query(StudentAttempt).filter(
        StudentAttempt.activity_id == activity_id,
        StudentAttempt.student_id == student_id
    ).order_by(StudentAttempt.created_at.desc()).all()

    allow_reattempts = getattr(activity, "allow_reattempts", True)
    can_submit = allow_reattempts or len(attempts) == 0

    latest = None
    if attempts:
        a = attempts[0]
        latest = {
            "attempt_id": a.id,
            "score": a.score,
            "ai_score": a.ai_score if a.ai_score is not None else a.score,
            "teacher_score": a.teacher_score,
            "teacher_feedback": a.teacher_feedback,
            "feedback_visibility_policy": a.feedback_visibility_policy or "integral",
            "learning_gain": a.learning_gain,
            "evaluation_status": a.evaluation_status,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "rubric_evaluation": a.rubric_evaluation,
            "socratic_feedback": a.socratic_feedback,
            "submission_payload": a.submission_payload
        }

    return {
        "activity_id": activity.id,
        "student_id": student_id,
        "allow_reattempts": allow_reattempts,
        "has_previous_attempts": len(attempts) > 0,
        "attempts_count": len(attempts),
        "can_submit": can_submit,
        "latest_attempt": latest
    }


@app.get("/api/activities/{activity_id}/cohort-tracking")
def get_cohort_tracking(
    activity_id: int,
    db: Session = Depends(get_db)
):
    """Retorna el listado completo y analíticas de las entregas de los estudiantes para la actividad."""
    activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Actividad no encontrada")

    attempts = db.query(StudentAttempt).filter(
        StudentAttempt.activity_id == activity_id
    ).order_by(StudentAttempt.created_at.desc()).all()

    scores = [a.score for a in attempts]
    avg_score = round(sum(scores) / len(scores), 1) if scores else 0.0
    unique_students = len(set(a.student_id for a in attempts))

    return {
        "activity_id": activity.id,
        "activity_title": activity.title,
        "evaluation_format": activity.evaluation_format,
        "allow_reattempts": getattr(activity, "allow_reattempts", True),
        "total_attempts": len(attempts),
        "unique_students": unique_students,
        "average_score": avg_score,
        "attempts": [
            {
                "id": a.id,
                "student_id": a.student_id,
                "student_name": a.student_name,
                "score": a.score,
                "learning_gain": a.learning_gain,
                "response_time_ms": a.response_time_ms,
                "evaluation_status": a.evaluation_status,
                "created_at": a.created_at.isoformat() if a.created_at else None,
                "submission_payload": a.submission_payload,
                "socratic_feedback": a.socratic_feedback,
                "rubric_evaluation": a.rubric_evaluation
            }
            for a in attempts
        ]
    }


# ==============================================================================
# ENDPOINTS: ENTREGA DE RESOLUCIÓN POR EL ESTUDIANTE Y EVALUACIÓN CON RÚBRICA
# ==============================================================================
@app.post("/api/activities/{activity_id}/submit-evaluation")
async def submit_student_evaluation(
    activity_id: int,
    payload: StudentEvaluationSubmitPayload,
    db: Session = Depends(get_db)
):
    """
    Carga de la resolución en la plataforma (cuestionario, problema o simulación).
    Si la actividad cuenta con Rúbrica, se evalúa cualitativa y cuantitativamente.
    Verifica la directiva de política de reintentos (intento único vs formativo).
    """
    activity = db.query(EducationalActivity).filter(EducationalActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Actividad no encontrada.")

    # Verificar si la actividad está abierta y vigente
    if getattr(activity, "is_open", True) is False:
        raise HTTPException(status_code=403, detail="Esta actividad se encuentra cerrada por la cátedra.")
    if getattr(activity, "expires_at", None):
        from datetime import datetime, timezone
        now_utc = datetime.now(timezone.utc)
        exp = activity.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if now_utc > exp:
            raise HTTPException(status_code=403, detail="El plazo límite para la entrega de esta actividad ha vencido.")

    # Resolver identidad canónica del alumno en base de datos
    clean_dni = re.sub(r'\D', '', str(payload.student_id or ''))
    stu_user = None
    if clean_dni:
        stu_user = db.query(User).filter((User.dni_legajo == payload.student_id) | (User.dni_legajo.like(f"%{clean_dni}%"))).first()
    if not stu_user and str(payload.student_id).isdigit():
        stu_user = db.query(User).filter(User.id == int(payload.student_id)).first()
    if not stu_user and payload.student_name:
        stu_user = db.query(User).filter(User.full_name.ilike(payload.student_name.strip())).first()

    # Verificar si la política de la cátedra bloquea reintentos
    if not getattr(activity, "allow_reattempts", True):
        filt = (StudentAttempt.activity_id == activity_id)
        if stu_user:
            existing_attempt = db.query(StudentAttempt).filter(filt & ((StudentAttempt.user_id == stu_user.id) | (StudentAttempt.student_id == payload.student_id))).first()
        else:
            existing_attempt = db.query(StudentAttempt).filter(filt & (StudentAttempt.student_id == payload.student_id)).first()

        if existing_attempt:
            raise HTTPException(
                status_code=403,
                detail=f"Esta evaluación está configurada como Intento Único y el estudiante '{payload.student_name}' ({payload.student_id}) ya cuenta con una entrega registrada con calificación de {existing_attempt.score}/100."
            )

    # 1. Registrar el intento con puntaje inicial en 0.0
    attempt = mod2_tracker.record_attempt(
        db=db,
        activity_id=activity_id,
        student_id=payload.student_id,
        student_name=payload.student_name,
        response_time_ms=payload.response_time_ms,
        score=0.0,
        interaction_log=payload.interaction_log,
        submission_payload=payload.submission_payload
    )

    if stu_user:
        attempt.user_id = stu_user.id
        # Asegurar matrícula del alumno en la materia para vincularlo inmediatamente a la continuidad docente
        sub_id = None
        comm = "Comisión 1"
        if activity.class_session and activity.class_session.teacher_assignment:
            sub_id = activity.class_session.teacher_assignment.subject_id
            comm = activity.class_session.teacher_assignment.commission or "Comisión 1"
        elif activity.activity_subjects:
            sub_id = activity.activity_subjects[0].subject_id

        if sub_id:
            enr = db.query(SubjectEnrollment).filter(
                SubjectEnrollment.user_id == stu_user.id,
                SubjectEnrollment.subject_id == sub_id
            ).first()
            if not enr:
                db.add(SubjectEnrollment(
                    user_id=stu_user.id,
                    subject_id=sub_id,
                    commission=comm,
                    academic_year=2026,
                    status="regular"
                ))
        db.commit()

    # 2. Evaluación pedagógica autoritativa obligatoria (servidor como única fuente de verdad)
    rubric_result = None
    try:
        rubric_result = await mod4_evaluator.evaluate_submission_with_rubric(
            attempt_id=attempt.id,
            db=db,
            teacher_id="docente_demo"
        )
    except Exception as e:
        logger.error(f"Error en evaluación autoritativa de la entrega: {e}", exc_info=True)

    db.refresh(attempt)

    # 3. Poblar AttemptEpistemicScore para alimentar en tiempo real el Heatmap de Coordinación
    try:
        sub_ids = [link.subject_id for link in activity.activity_subjects]
        if not sub_ids and activity.class_session and activity.class_session.teacher_assignment:
            sub_ids = [activity.class_session.teacher_assignment.subject_id]
        if sub_ids:
            areas = db.query(SubjectEpistemicArea).filter(SubjectEpistemicArea.subject_id.in_(sub_ids)).all()
            for sa in areas:
                existing_ep = db.query(AttemptEpistemicScore).filter(
                    AttemptEpistemicScore.attempt_id == attempt.id,
                    AttemptEpistemicScore.epistemic_area_id == sa.epistemic_area_id
                ).first()
                if not existing_ep:
                    db.add(AttemptEpistemicScore(
                        attempt_id=attempt.id,
                        epistemic_area_id=sa.epistemic_area_id,
                        score=attempt.score
                    ))
            db.commit()
    except Exception as ep_err:
        logger.warning(f"No se pudieron registrar scores epistémicos: {ep_err}")

    return {
        "status": "submitted_and_stored",
        "attempt_id": attempt.id,
        "score": attempt.score,
        "learning_gain": attempt.learning_gain,
        "evaluation_status": attempt.evaluation_status,
        "rubric_evaluation": attempt.rubric_evaluation or rubric_result,
        "socratic_feedback": attempt.socratic_feedback
    }


# ==============================================================================
# ENDPOINTS: SOLAPA 3 - EVALUACIÓN ASISTIDA POR IA Y GOBERNANZA HUMAN-IN-THE-LOOP
# ==============================================================================
@app.get("/api/assisted-evaluation/submissions")
def get_assisted_submissions(
    activity_id: Optional[int] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Retorna la bandeja global de entregas de estudiantes con filtros
    por actividad, estado y búsqueda en vivo por nombre o legajo.
    """
    query = db.query(StudentAttempt).join(EducationalActivity, StudentAttempt.activity_id == EducationalActivity.id)

    if activity_id:
        query = query.filter(StudentAttempt.activity_id == activity_id)

    if status and status != "all":
        query = query.filter(StudentAttempt.evaluation_status == status)

    if search:
        search_term = f"%{search.strip()}%"
        query = query.filter(
            (StudentAttempt.student_name.ilike(search_term)) |
            (StudentAttempt.student_id.ilike(search_term))
        )

    attempts = query.order_by(StudentAttempt.created_at.desc()).all()
    all_activities = db.query(EducationalActivity).order_by(EducationalActivity.title.asc()).all()

    scores = [
        a.teacher_score if a.teacher_score is not None else (a.ai_score if a.ai_score is not None else a.score)
        for a in attempts
        if (a.teacher_score is not None or a.ai_score is not None or a.score is not None)
    ]
    avg_score = round(sum(scores) / len(scores), 1) if scores else None

    items = [
        {
            "attempt_id": a.id,
            "id": a.id,
            "activity_id": a.activity_id,
            "activity_title": a.activity.title if a.activity else "Actividad",
            "activity_format": a.activity.evaluation_format if a.activity else "simulacion",
            "student_id": a.student_id,
            "student_name": a.student_name,
            "submission_date": a.created_at.isoformat() if a.created_at else None,
            "score": a.score,
            "ai_score": a.ai_score if a.ai_score is not None else a.score,
            "ai_provider_used": a.ai_provider_used or "heuristic",
            "teacher_score": a.teacher_score,
            "teacher_feedback": a.teacher_feedback,
            "feedback_visibility_policy": a.feedback_visibility_policy or "integral",
            "evaluation_status": a.evaluation_status,
            "learning_gain": a.learning_gain,
            "created_at": a.created_at.isoformat() if a.created_at else None
        }
        for a in attempts
    ]

    return {
        "total": len(items),
        "average_score": avg_score,
        "submissions": items,
        "activities": [{"id": act.id, "title": act.title} for act in all_activities]
    }


@app.get("/api/assisted-evaluation/submission/{attempt_id}")
def get_assisted_submission_detail(attempt_id: int, db: Session = Depends(get_db)):
    """Retorna el expediente completo de la entrega para evaluación y auditoría docente."""
    attempt = db.query(StudentAttempt).filter(StudentAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Entrega no encontrada.")

    activity = attempt.activity

    sub_payload = attempt.submission_payload or {}
    submission_text = (
        sub_payload.get("solution_text") or 
        sub_payload.get("scenario_deliverable") or 
        sub_payload.get("answer_text") or 
        str(sub_payload)
    )
    meta_reflection = sub_payload.get("meta_reflection") or ""

    narrative = ""
    prompt_spec = activity.prompt_spec or {} if activity else {}
    if isinstance(prompt_spec, dict):
        narrative = prompt_spec.get("narrative") or prompt_spec.get("case_narrative") or prompt_spec.get("context") or ""

    return {
        "id": attempt.id,
        "attempt": {
            "id": attempt.id,
            "activity_id": attempt.activity_id,
            "student_id": attempt.student_id,
            "student_name": attempt.student_name,
            "submission_text": submission_text,
            "meta_reflection": meta_reflection,
            "submission_payload": attempt.submission_payload,
            "score": attempt.score,
            "ai_score": attempt.ai_score if attempt.ai_score is not None else attempt.score,
            "ai_provider_used": attempt.ai_provider_used or "heuristic",
            "rubric_evaluation": attempt.rubric_evaluation,
            "socratic_feedback": attempt.socratic_feedback,
            "teacher_score": attempt.teacher_score,
            "teacher_feedback": attempt.teacher_feedback,
            "feedback_visibility_policy": attempt.feedback_visibility_policy or "integral",
            "evaluation_status": attempt.evaluation_status,
            "learning_gain": attempt.learning_gain,
            "created_at": attempt.created_at.isoformat() if attempt.created_at else None
        },
        "activity": {
            "id": activity.id if activity else 0,
            "title": activity.title if activity else "Actividad",
            "format": activity.evaluation_format if activity else "simulacion",
            "topic": (prompt_spec.get("topic") or prompt_spec.get("theme") or activity.title) if activity else "",
            "narrative": narrative,
            "rubric": activity.rubric_spec or (activity.rubric if hasattr(activity, 'rubric') else {}) if activity else {}
        }
    }


@app.post("/api/assisted-evaluation/generate-ai/{attempt_id}")
async def trigger_ai_assisted_evaluation(
    attempt_id: int,
    payload: AssistedAIGeneratePayload,
    db: Session = Depends(get_db)
):
    """
    Genera o recalcula la evaluación analítica por rúbrica con el proveedor de IA elegido
    (Gemini, Groq o Motor Heurístico Local), preservando el doble registro.
    """
    try:
        eval_result = await mod4_evaluator.generate_ai_assisted_evaluation(
            attempt_id=attempt_id,
            provider=payload.provider,
            custom_instructions=payload.custom_instructions,
            db=db,
            teacher_id=payload.teacher_id or "docente_demo"
        )
        attempt = db.query(StudentAttempt).filter(StudentAttempt.id == attempt_id).first()
        return {
            "status": "ai_evaluated",
            "success": True,
            "attempt_id": attempt.id,
            "ai_score": attempt.ai_score,
            "ai_provider_used": attempt.ai_provider_used,
            "score": attempt.score,
            "rubric_evaluation": attempt.rubric_evaluation,
            "socratic_feedback": attempt.socratic_feedback
        }
    except Exception as e:
        logger.error(f"Error en evaluación asistida con IA: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/assisted-evaluation/approve-teacher/{attempt_id}")
def approve_teacher_evaluation(
    attempt_id: int,
    payload: AssistedTeacherApprovalPayload,
    db: Session = Depends(get_db)
):
    """
    Valida y guarda la calificación oficial del docente (Human-in-the-Loop)
    y define la política de visibilidad para el estudiante.
    """
    attempt = db.query(StudentAttempt).filter(StudentAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Entrega no encontrada.")

    attempt.teacher_score = float(payload.teacher_score)
    attempt.score = attempt.teacher_score  # La nota docente es la nota definitiva
    attempt.teacher_feedback = (payload.teacher_feedback or "").strip()
    attempt.feedback_visibility_policy = payload.feedback_visibility_policy
    attempt.evaluation_status = "reviewed_teacher"

    # Actualizar socratic_feedback si el docente aportó observaciones
    if attempt.teacher_feedback:
        attempt.socratic_feedback = f"{attempt.socratic_feedback or ''}\n\n[Devolución del Docente de Cátedra]: {attempt.teacher_feedback}".strip()

    db.commit()
    db.refresh(attempt)

    return {
        "status": "reviewed_and_approved",
        "attempt_id": attempt.id,
        "score": attempt.score,
        "teacher_score": attempt.teacher_score,
        "ai_score": attempt.ai_score,
        "teacher_feedback": attempt.teacher_feedback,
        "feedback_visibility_policy": attempt.feedback_visibility_policy,
        "evaluation_status": attempt.evaluation_status
    }


@app.get("/api/assisted-evaluation/export-csv")
def export_assisted_submissions_csv(
    activity_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    """
    Genera un archivo CSV con las calificaciones de la cohorte
    compatible con el Libro de Calificaciones de Moodle y actas oficiales.
    """
    import csv
    import io

    query = db.query(StudentAttempt).join(EducationalActivity, StudentAttempt.activity_id == EducationalActivity.id)
    if activity_id:
        query = query.filter(StudentAttempt.activity_id == activity_id)

    attempts = query.order_by(StudentAttempt.created_at.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output, dialect="excel")
    writer.writerow([
        "ID_Intento",
        "Legajo_DNI",
        "Nombre_Estudiante",
        "ID_Actividad",
        "Titulo_Actividad",
        "Formato",
        "Nota_IA",
        "Proveedor_IA",
        "Nota_Docente",
        "Nota_Definitiva",
        "Estado_Revision",
        "Politica_Visibilidad",
        "Fecha_Entrega"
    ])

    for a in attempts:
        date_str = a.created_at.strftime("%Y-%m-%d %H:%M:%S") if a.created_at else ""
        writer.writerow([
            a.id,
            a.student_id,
            a.student_name,
            a.activity_id,
            a.activity.title if a.activity else "",
            a.activity.evaluation_format if a.activity else "",
            a.ai_score if a.ai_score is not None else a.score,
            a.ai_provider_used or "heuristic",
            a.teacher_score if a.teacher_score is not None else "No revisado",
            a.score,
            a.evaluation_status,
            a.feedback_visibility_policy or "integral",
            date_str
        ])

    csv_data = output.getvalue()
    filename = f"calificaciones_cohorte_{activity_id or 'todas'}.csv"

    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


# ==============================================================================
# ENDPOINTS: MÓDULO 3 (Tutor Socrático Adaptativo en Vivo)
# ==============================================================================
@app.post("/api/tutor/socratic-hint")
async def get_socratic_guidance(payload: SocraticQueryPayload, db: Session = Depends(get_db)):
    """Genera una intervención pedagógica socrática adaptativa sin dar la respuesta final."""
    guidance = await mod3_tutor.get_adaptive_guidance(
        student_input=payload.student_input,
        expected_value=payload.expected_value,
        tolerance=payload.tolerance,
        current_parameters=payload.current_parameters,
        attempt_number=payload.attempt_number,
        student_name=payload.student_name,
        db=db,
        teacher_id=payload.teacher_id
    )
    return guidance


# ==============================================================================
# ENDPOINTS: MÓDULOS 4 Y 5 (Calibración Bloom y Analítica Dual)
# ==============================================================================
@app.post("/api/activities/{activity_id}/calibrate")
async def calibrate_activity(
    activity_id: int,
    teacher_id: str = Query("docente_demo"),
    db: Session = Depends(get_db)
):
    try:
        return await mod4_evaluator.calibrate_activity(activity_id=activity_id, db=db, teacher_id=teacher_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/activities/{activity_id}/dual-analytics")
async def get_dual_analytics(
    activity_id: int,
    student_id: Optional[str] = Query(None),
    teacher_id: str = Query("docente_demo"),
    db: Session = Depends(get_db)
):
    try:
        return await mod5_analytics.generate_dual_report(
            activity_id=activity_id, student_id=student_id, db=db, teacher_id=teacher_id
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# ==============================================================================
# ENDPOINTS: BÓVEDA BYOK Y RAG INGESTION
# ==============================================================================
@app.post("/api/vault/keys")
def save_vault_keys(payload: VaultKeyPayload, db: Session = Depends(get_db)):
    saved = {}
    if payload.gemini_key:
        rec = vault.save_teacher_key(db, payload.teacher_id, "gemini", payload.gemini_key)
        saved["gemini"] = rec.key_fingerprint
    if payload.groq_key:
        rec = vault.save_teacher_key(db, payload.teacher_id, "groq", payload.groq_key)
        saved["groq"] = rec.key_fingerprint
    return {"status": "keys_encrypted_and_stored", "saved_fingerprints": saved}


@app.get("/api/vault/status")
def get_vault_status(teacher_id: str = Query("docente_demo"), db: Session = Depends(get_db)):
    gemini_rec = db.query(DocenteCredentialVault).filter(
        DocenteCredentialVault.teacher_identifier == teacher_id,
        DocenteCredentialVault.provider == "gemini",
        DocenteCredentialVault.is_active.is_(True)
    ).first()

    groq_rec = db.query(DocenteCredentialVault).filter(
        DocenteCredentialVault.teacher_identifier == teacher_id,
        DocenteCredentialVault.provider == "groq",
        DocenteCredentialVault.is_active.is_(True)
    ).first()

    return {
        "teacher_id": teacher_id,
        "gemini_fingerprint": gemini_rec.key_fingerprint if gemini_rec else None,
        "groq_fingerprint": groq_rec.key_fingerprint if groq_rec else None
    }


@app.post("/api/rag/ingest")
def ingest_rag_document(payload: RAGIngestPayload):
    rag_engine.ingest_document(payload.doc_id, payload.text, payload.metadata)
    return {"status": "document_indexed", "doc_id": payload.doc_id}


# ==============================================================================
# ENDPOINTS: GESTIÓN DE BASE CURRICULAR (ORGANIZADA POR MATERIA Y UNIDAD)
# ==============================================================================
@app.get("/api/curriculum")
def list_curriculum_materials(
    subject: Optional[str] = None,
    unit: Optional[str] = None,
    teacher_id: str = "docente_demo",
    db: Session = Depends(get_db)
):
    """Lista todos los materiales curriculares subidos por el docente con filtros opcionales."""
    query = db.query(CurriculumMaterial).filter(CurriculumMaterial.teacher_id == teacher_id)
    if subject:
        query = query.filter(CurriculumMaterial.subject == subject)
    if unit:
        query = query.filter(CurriculumMaterial.unit == unit)
    materials = query.order_by(CurriculumMaterial.subject.asc(), CurriculumMaterial.unit.asc(), CurriculumMaterial.id.desc()).all()
    return [
        {
            "id": m.id,
            "subject": m.subject,
            "unit": m.unit,
            "topic_title": m.topic_title,
            "thematic_content": m.thematic_content or m.content,
            "bibliography": m.bibliography or "",
            "content": m.content,
            "chroma_doc_id": m.chroma_doc_id,
            "created_at": m.created_at.isoformat() if m.created_at else None,
            "updated_at": m.updated_at.isoformat() if m.updated_at else None,
        }
        for m in materials
    ]


@app.get("/api/curriculum/structure")
def get_curriculum_structure(
    teacher_id: str = "docente_demo",
    db: Session = Depends(get_db)
):
    """Devuelve la estructura de materias y unidades para facilitar filtros y selectores."""
    materials = db.query(CurriculumMaterial).filter(CurriculumMaterial.teacher_id == teacher_id).all()
    structure = {}
    for m in materials:
        if m.subject not in structure:
            structure[m.subject] = set()
        structure[m.subject].add(m.unit)

    return {
        "subjects": [
            {"subject": subj, "units": sorted(list(units))}
            for subj, units in sorted(structure.items())
        ]
    }


@app.get("/api/curriculum/{material_id}")
def get_curriculum_material(material_id: int, db: Session = Depends(get_db)):
    """Obtiene un material curricular específico por su ID."""
    mat = db.query(CurriculumMaterial).filter(CurriculumMaterial.id == material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material curricular no encontrado")
    return {
        "id": mat.id,
        "subject": mat.subject,
        "unit": mat.unit,
        "topic_title": mat.topic_title,
        "thematic_content": mat.thematic_content or mat.content,
        "bibliography": mat.bibliography or "",
        "content": mat.content,
        "chroma_doc_id": mat.chroma_doc_id,
        "created_at": mat.created_at.isoformat() if mat.created_at else None,
        "updated_at": mat.updated_at.isoformat() if mat.updated_at else None,
    }


@app.post("/api/curriculum")
def create_curriculum_material(payload: CurriculumMaterialCreatePayload, db: Session = Depends(get_db)):
    """Crea un nuevo material curricular con temario y bibliografía separados y lo indexa en ChromaDB."""
    try:
        doc_uuid = f"mat_{uuid.uuid4().hex[:12]}"

        thematic = payload.thematic_content.strip() if payload.thematic_content else ""
        biblio = payload.bibliography.strip() if payload.bibliography else ""

        if payload.content and payload.content.strip():
            consolidated = payload.content.strip()
        else:
            consolidated = f"CONTENIDOS TEMÁTICOS:\n{thematic}\n\nBIBLIOGRAFÍA DE CÁTEDRA:\n{biblio}".strip()

        material = CurriculumMaterial(
            teacher_id=payload.teacher_id,
            subject=payload.subject.strip(),
            unit=payload.unit.strip(),
            topic_title=payload.topic_title.strip(),
            thematic_content=thematic or consolidated,
            bibliography=biblio,
            content=consolidated,
            chroma_doc_id=doc_uuid
        )
        db.add(material)
        db.commit()
        db.refresh(material)

        # Indexar en ChromaDB con metadatos estructurados (con fallback tolerante a fallos)
        try:
            index_text = f"[{material.subject} - {material.unit}] {material.topic_title}\n{material.content}"
            rag_engine.ingest_document(
                doc_id=doc_uuid,
                text=index_text,
                metadata={
                    "subject": material.subject,
                    "unit": material.unit,
                    "topic_title": material.topic_title,
                    "teacher_id": material.teacher_id,
                    "material_id": material.id
                }
            )
        except Exception as rag_err:
            logger.warning(f"Aviso: Fallback en indexación vectorial para material {material.id}: {rag_err}")

        return {
            "status": "created",
            "id": material.id,
            "subject": material.subject,
            "unit": material.unit,
            "topic_title": material.topic_title,
            "thematic_content": material.thematic_content,
            "bibliography": material.bibliography,
            "chroma_doc_id": material.chroma_doc_id
        }
    except Exception as e:
        logger.error(f"Error al registrar material curricular: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error al guardar material: {str(e)}")


@app.post("/api/curriculum/import-syllabus")
async def import_complete_syllabus(payload: SyllabusImportPayload, db: Session = Depends(get_db)):
    """
    Parser Inteligente de Programa Analítico Completo:
    Extrae materias, unidades, contenidos y bibliografía asociada e indexa todo en la base curricular.
    """
    try:
        parsed = await SyllabusParser.parse_syllabus(
            syllabus_text=payload.syllabus_text,
            default_subject=payload.subject,
            db=db,
            teacher_id=payload.teacher_id
        )

        subject = parsed.get("subject") or payload.subject or "Materia Curricular"
        units = parsed.get("units") or []

        created_items = []
        for u in units:
            unit_name = u.get("unit") or "Unidad"
            topic_title = u.get("topic_title") or f"Contenidos de {unit_name}"
            thematic = u.get("thematic_content") or ""
            biblio = u.get("bibliography") or ""
            consolidated = f"CONTENIDOS TEMÁTICOS:\n{thematic}\n\nBIBLIOGRAFÍA DE CÁTEDRA:\n{biblio}".strip()

            doc_uuid = f"mat_{uuid.uuid4().hex[:12]}"
            mat = CurriculumMaterial(
                teacher_id=payload.teacher_id,
                subject=subject,
                unit=unit_name,
                topic_title=topic_title,
                thematic_content=thematic,
                bibliography=biblio,
                content=consolidated,
                chroma_doc_id=doc_uuid
            )
            db.add(mat)
            db.commit()
            db.refresh(mat)

            # Ingesta en ChromaDB con tolerancia a fallos
            try:
                index_text = f"[{subject} - {unit_name}] {topic_title}\n{consolidated}"
                rag_engine.ingest_document(
                    doc_id=doc_uuid,
                    text=index_text,
                    metadata={
                        "subject": subject,
                        "unit": unit_name,
                        "topic_title": topic_title,
                        "teacher_id": payload.teacher_id,
                        "material_id": mat.id
                    }
                )
            except Exception as rag_err:
                logger.warning(f"Aviso: Fallback en indexación de unidad de programa {mat.id}: {rag_err}")
            created_items.append({
                "id": mat.id,
                "unit": mat.unit,
                "topic_title": mat.topic_title
            })

        return {
            "status": "syllabus_imported",
            "subject": subject,
            "total_units": len(created_items),
            "units": created_items,
            "method": parsed.get("method", "ai_parser")
        }
    except Exception as e:
        logger.error(f"Error al importar programa analítico: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/activities/suggest-scenario")
async def suggest_scenario_endpoint(payload: ScenarioSuggestPayload, db: Session = Depends(get_db)):
    """
    Motor de Pre-Calibración e Ideación de Escenarios:
    Analiza los temas y la bibliografía de la unidad y autocompleta el formulario docente.
    """
    mat = db.query(CurriculumMaterial).filter(CurriculumMaterial.id == payload.material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material curricular no encontrado")

    try:
        suggestions = await ScenarioCalibrator.suggest_scenarios(
            subject=mat.subject,
            unit=mat.unit,
            topic_title=mat.topic_title,
            thematic_content=mat.thematic_content or mat.content,
            bibliography=mat.bibliography or "Bibliografía de cátedra general.",
            format_type=payload.format_type,
            role_preference=payload.role_preference,
            difficulty_level=payload.difficulty_level or "intermedio",
            biblio_style=payload.biblio_style or "conceptual",
            scenario_perspective=payload.scenario_perspective or "rol_primera_persona",
            db=db,
            teacher_id=payload.teacher_id
        )
        return suggestions
    except Exception as e:
        logger.error(f"Error al sugerir escenarios: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.put("/api/curriculum/{material_id}")
def update_curriculum_material(
    material_id: int,
    payload: CurriculumMaterialUpdatePayload,
    db: Session = Depends(get_db)
):
    """Modifica un material curricular individualmente y actualiza su indexación en ChromaDB."""
    mat = db.query(CurriculumMaterial).filter(CurriculumMaterial.id == material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material curricular no encontrado")

    if payload.subject is not None:
        mat.subject = payload.subject.strip()
    if payload.unit is not None:
        mat.unit = payload.unit.strip()
    if payload.topic_title is not None:
        mat.topic_title = payload.topic_title.strip()
    if payload.thematic_content is not None:
        mat.thematic_content = payload.thematic_content.strip()
    if payload.bibliography is not None:
        mat.bibliography = payload.bibliography.strip()

    if payload.content is not None:
        mat.content = payload.content.strip()
    elif payload.thematic_content is not None or payload.bibliography is not None:
        mat.content = f"CONTENIDOS TEMÁTICOS:\n{mat.thematic_content or ''}\n\nBIBLIOGRAFÍA DE CÁTEDRA:\n{mat.bibliography or ''}".strip()

    db.commit()
    db.refresh(mat)

    # Re-indexar en ChromaDB con tolerancia a fallos
    if not mat.chroma_doc_id:
        mat.chroma_doc_id = f"mat_{uuid.uuid4().hex[:12]}"
        db.commit()

    try:
        index_text = f"[{mat.subject} - {mat.unit}] {mat.topic_title}\n{mat.content}"
        rag_engine.ingest_document(
            doc_id=mat.chroma_doc_id,
            text=index_text,
            metadata={
                "subject": mat.subject,
                "unit": mat.unit,
                "topic_title": mat.topic_title,
                "teacher_id": mat.teacher_id,
                "material_id": mat.id
            }
        )
    except Exception as rag_err:
        logger.warning(f"Aviso: Fallback en re-indexación para material {mat.id}: {rag_err}")

    return {
        "status": "updated",
        "id": mat.id,
        "subject": mat.subject,
        "unit": mat.unit,
        "topic_title": mat.topic_title,
        "thematic_content": mat.thematic_content,
        "bibliography": mat.bibliography,
        "content": mat.content
    }


@app.delete("/api/curriculum/{material_id}")
def delete_curriculum_material(material_id: int, db: Session = Depends(get_db)):
    """Elimina individualmente un material curricular de la base de datos y de ChromaDB."""
    mat = db.query(CurriculumMaterial).filter(CurriculumMaterial.id == material_id).first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material curricular no encontrado")

    if mat.chroma_doc_id:
        rag_engine.delete_document(mat.chroma_doc_id)

    db.delete(mat)
    db.commit()
    return {"status": "deleted", "id": material_id}


# ==============================================================================
# ENDPOINTS TUTOR V2: AUTENTICACIÓN, JERARQUÍA INSTITUCIONAL Y GENERADOR
# ==============================================================================

@app.get("/api/v2/auth/available-profiles")
def get_available_profiles(db: Session = Depends(get_db)):
    """
    Retorna los perfiles institucionales disponibles para el selector rápido ('Ver como...').
    Emite una entrada por cada rol activo asignado a cada usuario, permitiendo a usuarios
    multi-rol alternar dinámicamente entre sus responsabilidades institucionales.
    """
    users = db.query(User).filter(User.is_active == True).all()
    profiles = []

    for u in users:
        if not u.roles:
            profiles.append({
                "profile_key": f"{u.id}_0",
                "user_id": u.id,
                "role_id": None,
                "email": u.email,
                "full_name": u.full_name,
                "role": "user",
                "scope_role": "user",
                "role_label": f"👤 {u.full_name} (Sin Rol)",
                "custom_title": "Usuario",
                "department_id": None,
                "career_id": None,
                "detail": "Sin atribuciones específicas"
            })
            continue

        for r in u.roles:
            raw_role = r.role
            canonical_scope = canonicalize_role(raw_role)
            custom_title = r.custom_title or ""

            dept = r.department
            car = r.career
            ep_area = r.epistemic_area

            if canonical_scope == "admin":
                title_str = custom_title or "Rectorado / Gestión Central"
                role_label = f"🏛️ Rectorado - {u.full_name} ({title_str})"
                detail = "Institución Completa (Rectorado)"
            elif canonical_scope == "dean":
                unit_label = "Facultad" if (dept and getattr(dept, "unit_type", "") == "faculty") or raw_role == "faculty" else "Departamento"
                dept_name = dept.name if dept else "Sin asignar"
                title_str = custom_title or ("Decano/a" if unit_label == "Facultad" else "Director/a")
                role_label = f"🏢 {unit_label}: {dept_name} - {u.full_name} ({title_str})"
                detail = f"{unit_label}: {dept_name}"
            elif canonical_scope == "epistemic_coordinator":
                area_name = ep_area.name if ep_area else "Sin asignar"
                title_str = custom_title or "Coordinador/a Epistémico/a"
                role_label = f"🧭 Área Epistémica: {area_name} - {u.full_name} ({title_str})"
                detail = f"Área Epistémica: {area_name}"
            elif canonical_scope == "coordinator":
                car_name = car.name if car else "Sin asignar"
                title_str = custom_title or "Coordinador/a"
                role_label = f"🎓 Carrera: {car_name} - {u.full_name} ({title_str})"
                detail = f"Carrera: {car_name}"
            elif canonical_scope == "teacher":
                assigned = [a.subject.name for a in u.teacher_assignments if a.subject]
                detail = f"Materias: {', '.join(assigned[:2])}" if assigned else "Sin cátedra asignada"
                title_str = custom_title or "Docente"
                role_label = f"📚 Cátedra: {u.full_name} ({title_str})"
            elif canonical_scope == "student":
                enr = u.enrollments[0] if u.enrollments else None
                detail = f"{enr.career.name} ({enr.current_year_level}° Año)" if enr and enr.career else "Estudiante regular"
                role_label = f"🎯 Estudiante: {u.full_name} ({enr.career.code if enr and enr.career else 'UNM'})"
            else:
                role_label = f"👤 {u.full_name} ({raw_role.title()})"
                detail = ""

            profiles.append({
                "profile_key": f"{u.id}_{r.id}",
                "user_id": u.id,
                "role_id": r.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": raw_role,
                "scope_role": canonical_scope,
                "role_label": role_label,
                "custom_title": custom_title,
                "department_id": r.department_id,
                "career_id": r.career_id,
                "epistemic_area_id": r.epistemic_area_id,
                "epistemic_area_name": ep_area.name if ep_area else None,
                "detail": detail
            })

    return {"profiles": profiles}


@app.post("/api/v2/auth/impersonate")
def impersonate_profile(payload: ImpersonatePayload, db: Session = Depends(get_db)):
    """Emite un token JWT inmediato para simular el rol seleccionado en la barra de navegación."""
    user = db.query(User).filter(User.id == payload.user_id, User.is_active == True).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado o inactivo")

    selected_role = None
    if payload.role_id:
        selected_role = db.query(UserRole).filter(UserRole.id == payload.role_id, UserRole.user_id == user.id).first()

    if not selected_role and user.roles:
        selected_role = user.roles[0]

    raw_role = selected_role.role if selected_role else "user"
    scope_role = canonicalize_role(raw_role)
    dept_id = selected_role.department_id if selected_role else None
    car_id = selected_role.career_id if selected_role else None
    ep_area_id = selected_role.epistemic_area_id if selected_role else None
    ep_area_name = selected_role.epistemic_area.name if (selected_role and selected_role.epistemic_area) else None
    custom_title = getattr(selected_role, "custom_title", None) if selected_role else None

    # Si es coordinador y no tiene department_id, derivarlo de la carrera
    if scope_role == "coordinator" and car_id and not dept_id:
        car = db.query(Career).filter(Career.id == car_id).first()
        if car:
            dept_id = car.department_id

    token_payload = {
        "sub": user.email,
        "user_id": user.id,
        "role_id": selected_role.id if selected_role else None,
        "name": user.full_name,
        "role": raw_role,
        "scope_role": scope_role,
        "custom_title": custom_title,
        "department_id": dept_id,
        "career_id": car_id,
        "epistemic_area_id": ep_area_id
    }
    token = create_jwt_token(token_payload)

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "role_id": selected_role.id if selected_role else None,
            "email": user.email,
            "full_name": user.full_name,
            "role": raw_role,
            "scope_role": scope_role,
            "custom_title": custom_title,
            "department_id": dept_id,
            "career_id": car_id,
            "epistemic_area_id": ep_area_id,
            "epistemic_area_name": ep_area_name
        }
    }


@app.post("/api/v2/auth/login")
def login(payload: LoginPayload, db: Session = Depends(get_db)):
    """Login formal con validación de credenciales y emisión de JWT."""
    import hashlib
    pw_hash = hashlib.sha256(payload.password.encode("utf-8")).hexdigest()
    user = db.query(User).filter(User.email == payload.email, User.is_active == True).first()
    if not user or user.hashed_password != pw_hash:
        raise HTTPException(status_code=401, detail="Credenciales incorrectas")

    selected_role = user.roles[0] if user.roles else None
    raw_role = selected_role.role if selected_role else "user"
    scope_role = canonicalize_role(raw_role)
    dept_id = selected_role.department_id if selected_role else None
    car_id = selected_role.career_id if selected_role else None
    ep_area_id = selected_role.epistemic_area_id if selected_role else None

    if scope_role == "coordinator" and car_id and not dept_id:
        car = db.query(Career).filter(Career.id == car_id).first()
        if car:
            dept_id = car.department_id

    token = create_jwt_token({
        "sub": user.email,
        "user_id": user.id,
        "role_id": selected_role.id if selected_role else None,
        "name": user.full_name,
        "role": raw_role,
        "scope_role": scope_role,
        "custom_title": getattr(selected_role, "custom_title", None) if selected_role else None,
        "department_id": dept_id,
        "career_id": car_id,
        "epistemic_area_id": ep_area_id
    })

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "role_id": selected_role.id if selected_role else None,
            "email": user.email,
            "full_name": user.full_name,
            "role": raw_role,
            "scope_role": scope_role,
            "department_id": dept_id,
            "career_id": car_id,
            "epistemic_area_id": ep_area_id
        }
    }


# ==============================================================================
# ENDPOINTS TUTOR V2: GESTIÓN DE USUARIOS Y ROLES JERÁRQUICOS (RBAC)
# ==============================================================================

@app.get("/api/v2/users")
def list_users(
    search: Optional[str] = Query(None, description="Búsqueda por nombre, email o DNI"),
    role: Optional[str] = Query(None, description="Filtro por rol"),
    department_id: Optional[int] = Query(None),
    career_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    """Retorna la lista completa de usuarios con sus roles jerárquicos y asignaciones docentes."""
    from sqlalchemy import func
    query = db.query(User)
    if search:
        s = f"%{search.strip().lower()}%"
        query = query.filter((func.lower(User.full_name).like(s)) | (func.lower(User.email).like(s)) | (func.lower(User.dni_legajo).like(s)))

    users = query.order_by(User.full_name).all()
    results = []
    for u in users:
        u_roles = []
        for r in u.roles:
            dept = r.department
            car = r.career
            ep_area = r.epistemic_area
            unit_label = "Facultad" if (dept and getattr(dept, "unit_type", "") == "faculty") or r.role == "faculty" else "Departamento"
            u_roles.append({
                "id": r.id,
                "role": r.role,
                "scope_role": canonicalize_role(r.role),
                "custom_title": r.custom_title,
                "department_id": r.department_id,
                "department_name": dept.name if dept else None,
                "unit_label": unit_label,
                "career_id": r.career_id,
                "career_name": car.name if car else None,
                "epistemic_area_id": r.epistemic_area_id,
                "epistemic_area_name": ep_area.name if ep_area else None
            })

        t_assigns = []
        for a in u.teacher_assignments:
            subj = a.subject
            t_assigns.append({
                "id": a.id,
                "subject_id": a.subject_id,
                "subject_name": subj.name if subj else "Materia",
                "subject_code": subj.code if subj else "",
                "commission": a.commission,
                "role_in_subject": a.role_in_subject
            })

        # Filtros opcionales
        if role and not any(r["role"] == role or r["scope_role"] == canonicalize_role(role) for r in u_roles):
            continue
        if department_id and not any(r["department_id"] == department_id for r in u_roles):
            continue
        if career_id and not any(r["career_id"] == career_id for r in u_roles):
            continue

        results.append({
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "dni_legajo": u.dni_legajo or "",
            "is_active": u.is_active,
            "created_at": u.created_at.strftime("%d/%m/%Y") if u.created_at else "",
            "roles": u_roles,
            "teacher_assignments": t_assigns
        })

    return {"users": results, "total": len(results)}


@app.post("/api/v2/users")
def create_user(payload: CreateUserPayload, db: Session = Depends(get_db)):
    """Crea una nueva cuenta de usuario en el sistema."""
    existing = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if existing:
        raise HTTPException(status_code=400, detail="El correo electrónico ya se encuentra registrado")

    import hashlib
    pw_hash = hashlib.sha256((payload.password or "password123").encode("utf-8")).hexdigest()

    user = User(
        email=payload.email.strip().lower(),
        full_name=payload.full_name.strip(),
        hashed_password=pw_hash,
        dni_legajo=payload.dni_legajo.strip() if payload.dni_legajo else None,
        is_active=True
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"status": "success", "user_id": user.id, "message": f"Usuario {user.full_name} creado exitosamente"}


@app.put("/api/v2/users/{user_id}")
def update_user(user_id: int, payload: UpdateUserPayload, db: Session = Depends(get_db)):
    """Actualiza datos básicos, estado activo o contraseña de un usuario."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    # Protección contra Lockout: no desactivar al último rectorate activo
    if payload.is_active is False and user.is_active is True:
        is_rector = any(canonicalize_role(r.role) == "admin" for r in user.roles)
        if is_rector:
            other_rectors = db.query(User).join(UserRole).filter(
                User.id != user.id,
                User.is_active == True,
                UserRole.role.in_(["admin", "rectorate", "rectorado"])
            ).count()
            if other_rectors == 0:
                raise HTTPException(status_code=400, detail="No es posible desactivar al único usuario con rol de Rectorado activo en la institución")

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.dni_legajo is not None:
        user.dni_legajo = payload.dni_legajo.strip()
    if payload.is_active is not None:
        user.is_active = payload.is_active

    if payload.email is not None and payload.email.strip().lower() != user.email:
        new_email = payload.email.strip().lower()
        conflict = db.query(User).filter(User.email == new_email, User.id != user.id).first()
        if conflict:
            raise HTTPException(status_code=400, detail="El correo electrónico ya pertenece a otro usuario")
        db.query(CurriculumMaterial).filter(CurriculumMaterial.teacher_id == user.email).update({CurriculumMaterial.teacher_id: new_email})
        db.query(DocenteCredentialVault).filter(DocenteCredentialVault.teacher_identifier == user.email).update({DocenteCredentialVault.teacher_identifier: new_email})
        user.email = new_email

    if payload.password:
        import hashlib
        user.hashed_password = hashlib.sha256(payload.password.encode("utf-8")).hexdigest()

    db.commit()
    return {"status": "success", "user_id": user.id, "message": "Datos de usuario actualizados"}


@app.post("/api/v2/users/{user_id}/roles")
def assign_user_role(user_id: int, payload: AssignRolePayload, db: Session = Depends(get_db)):
    """Asigna un rol institucional (Rectorado, Departamento/Facultad, Coordinador, Docente) a un usuario."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    clean_role = payload.role_type.strip().lower()

    effective_dept = payload.department_id
    effective_car = payload.career_id
    effective_ep_area = payload.epistemic_area_id

    # Validaciones según rol
    if clean_role in ("department", "faculty", "dean"):
        if not effective_dept:
            raise HTTPException(status_code=400, detail="Debe especificar el Departamento o Facultad para este rol")
        dept = db.query(Department).filter(Department.id == effective_dept).first()
        if not dept:
            raise HTTPException(status_code=404, detail="El Departamento/Facultad especificado no existe")
        effective_car = None
        effective_ep_area = None
    elif clean_role in ("epistemic_coordinator", "coordinador_epistemico", "epistemic_area"):
        clean_role = "epistemic_coordinator"
        if not effective_ep_area:
            raise HTTPException(status_code=400, detail="Debe especificar el Área Epistémica para el rol de Coordinador Epistémico")
        area = db.query(EpistemicArea).filter(EpistemicArea.id == effective_ep_area).first()
        if not area:
            raise HTTPException(status_code=404, detail="El Área Epistémica especificada no existe")
        effective_dept = None
        effective_car = None
    elif clean_role == "coordinator":
        if not effective_car:
            raise HTTPException(status_code=400, detail="Debe especificar la Carrera para el rol de Coordinador")
        car = db.query(Career).filter(Career.id == effective_car).first()
        if not car:
            raise HTTPException(status_code=404, detail="La Carrera especificada no existe")
        effective_dept = car.department_id
        effective_ep_area = None
    elif clean_role in ("rectorate", "admin"):
        effective_dept = None
        effective_car = None
        effective_ep_area = None
    else:
        effective_ep_area = None

    duplicate = db.query(UserRole).filter(
        UserRole.user_id == user.id,
        UserRole.role == clean_role,
        UserRole.department_id == effective_dept,
        UserRole.career_id == effective_car,
        UserRole.epistemic_area_id == effective_ep_area
    ).first()
    if duplicate:
        raise HTTPException(status_code=400, detail="El usuario ya posee asignado este mismo rol institucional")

    new_role = UserRole(
        user_id=user.id,
        role=clean_role,
        department_id=effective_dept,
        career_id=effective_car,
        epistemic_area_id=effective_ep_area,
        custom_title=payload.custom_title.strip() if payload.custom_title else None
    )
    db.add(new_role)

    # Si es docente y envió asignaciones atómicas de materias
    if clean_role == "teacher" and payload.subject_ids:
        for s_id in payload.subject_ids:
            exists_ta = db.query(TeacherAssignment).filter(
                TeacherAssignment.user_id == user.id,
                TeacherAssignment.subject_id == s_id
            ).first()
            if not exists_ta:
                db.add(TeacherAssignment(
                    user_id=user.id,
                    subject_id=s_id,
                    commission=payload.commission or "Comisión A",
                    role_in_subject="titular"
                ))

    db.commit()
    db.refresh(new_role)
    return {"status": "success", "role_id": new_role.id, "message": f"Rol {clean_role} asignado exitosamente a {user.full_name}"}


@app.delete("/api/v2/users/{user_id}/roles/{role_id}")
def delete_user_role(user_id: int, role_id: int, db: Session = Depends(get_db)):
    """Elimina un rol institucional de un usuario con salvaguardas contra lockout y limpieza en cascada."""
    role = db.query(UserRole).filter(UserRole.id == role_id, UserRole.user_id == user_id).first()
    if not role:
        raise HTTPException(status_code=404, detail="Rol no encontrado para este usuario")

    # Protección contra Lockout de Rectorado
    if canonicalize_role(role.role) == "admin":
        other_admins = db.query(UserRole).join(User).filter(
            UserRole.id != role.id,
            User.is_active == True,
            UserRole.role.in_(["admin", "rectorate", "rectorado"])
        ).count()
        if other_admins == 0:
            raise HTTPException(status_code=400, detail="No es posible eliminar el último rol de Rectorado activo de la institución")

    # Si se elimina el rol docente, limpiar en cascada sus asignaciones
    if role.role == "teacher":
        db.query(TeacherAssignment).filter(TeacherAssignment.user_id == user_id).delete()

    db.delete(role)
    db.commit()
    return {"status": "success", "message": "Rol institucional eliminado exitosamente"}


@app.post("/api/v2/users/{user_id}/teacher-assignments")
def assign_teacher_subject(user_id: int, payload: AssignTeacherSubjectPayload, db: Session = Depends(get_db)):
    """Asigna una materia y comisión específica a un docente."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    subj = db.query(Subject).filter(Subject.id == payload.subject_id).first()
    if not subj:
        raise HTTPException(status_code=404, detail="Asignatura no encontrada")

    # Asegurar que el usuario tenga el rol teacher
    has_teacher_role = any(r.role == "teacher" for r in user.roles)
    if not has_teacher_role:
        db.add(UserRole(user_id=user.id, role="teacher", custom_title="Docente de Cátedra"))

    existing = db.query(TeacherAssignment).filter(
        TeacherAssignment.user_id == user.id,
        TeacherAssignment.subject_id == payload.subject_id,
        TeacherAssignment.commission == payload.commission
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="El docente ya está asignado a esta materia en dicha comisión")

    ta = TeacherAssignment(
        user_id=user.id,
        subject_id=payload.subject_id,
        commission=payload.commission or "Comisión A",
        role_in_subject=payload.role_in_subject or "titular"
    )
    db.add(ta)
    db.commit()
    return {"status": "success", "assignment_id": ta.id, "message": f"Docente asignado a {subj.name} ({ta.commission})"}


@app.delete("/api/v2/users/{user_id}/teacher-assignments/{assignment_id}")
def delete_teacher_assignment(user_id: int, assignment_id: int, db: Session = Depends(get_db)):
    """Desvincula una materia asignada a un docente."""
    ta = db.query(TeacherAssignment).filter(TeacherAssignment.id == assignment_id, TeacherAssignment.user_id == user_id).first()
    if not ta:
        raise HTTPException(status_code=404, detail="Asignación docente no encontrada")

    db.delete(ta)
    db.commit()
    return {"status": "success", "message": "Asignación docente desvinculada"}


@app.get("/api/v2/departments")
def get_departments(db: Session = Depends(get_db)):
    """Retorna los departamentos de la institución."""
    depts = db.query(Department).all()
    return [
        {
            "id": d.id,
            "name": d.name,
            "code": d.code,
            "description": d.description,
            "careers_count": len(d.careers)
        }
        for d in depts
    ]


@app.get("/api/v2/careers")
def get_careers(department_id: Optional[int] = None, db: Session = Depends(get_db)):
    """Retorna las carreras, opcionalmente filtradas por departamento, con conteo de materias y articulaciones epistémicas."""
    from sqlalchemy import func

    query = db.query(Career)
    if department_id:
        query = query.filter(Career.department_id == department_id)
    careers = query.all()

    subj_counts = dict(
        db.query(CareerSubject.career_id, func.count(CareerSubject.id))
        .group_by(CareerSubject.career_id)
        .all()
    )
    link_counts = dict(
        db.query(CareerSubject.career_id, func.count(SubjectEpistemicArea.id))
        .join(SubjectEpistemicArea, SubjectEpistemicArea.subject_id == CareerSubject.subject_id)
        .group_by(CareerSubject.career_id)
        .all()
    )

    return [
        {
            "id": c.id,
            "department_id": c.department_id,
            "department_name": c.department.name if c.department else "",
            "name": c.name,
            "code": c.code,
            "duration_years": c.duration_years,
            "degree_type": c.degree_type,
            "subjects_count": int(subj_counts.get(c.id, 0)),
            "epistemic_links_count": int(link_counts.get(c.id, 0)),
        }
        for c in careers
    ]


@app.get("/api/v2/epistemic-areas")
def get_epistemic_areas(db: Session = Depends(get_db)):
    """Retorna todas las áreas epistémicas transversales registradas."""
    areas = db.query(EpistemicArea).order_by(EpistemicArea.name.asc()).all()
    return [
        {
            "id": a.id,
            "name": a.name,
            "description": a.description,
            "color_hex": a.color_hex
        }
        for a in areas
    ]


@app.get("/api/v2/subjects")
def get_subjects(
    career_id: Optional[int] = None,
    year_level: Optional[int] = None,
    user_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    """
    Retorna asignaturas según filtros jerárquicos:
    - Si user_id corresponde a un docente, puede filtrar sus cátedras asignadas.
    - Si career_id está presente, filtra las materias de ese plan de estudio.
    """
    query = db.query(Subject)

    if user_id:
        assigned_sub_ids = [a.subject_id for a in db.query(TeacherAssignment).filter(TeacherAssignment.user_id == user_id).all()]
        if assigned_sub_ids:
            query = query.filter(Subject.id.in_(assigned_sub_ids))

    if career_id:
        career_sub_ids = [cs.subject_id for cs in db.query(CareerSubject).filter(CareerSubject.career_id == career_id).all()]
        query = query.filter(Subject.id.in_(career_sub_ids))

    if year_level:
        query = query.filter(Subject.default_year_level == year_level)

    subjects = query.all()
    result = []
    for s in subjects:
        epistemic = [
            {"id": link.epistemic_area.id, "name": link.epistemic_area.name, "color_hex": link.epistemic_area.color_hex, "weight": link.weight}
            for link in s.epistemic_areas if link.epistemic_area
        ]
        result.append({
            "id": s.id,
            "name": s.name,
            "code": s.code,
            "default_year_level": s.default_year_level,
            "description": s.description,
            "epistemic_areas": epistemic
        })

    return result


@app.post("/api/v2/activities/generate-interdisciplinary")
async def generate_interdisciplinary_activity(payload: InterdisciplinaryActivityPayload, db: Session = Depends(get_db)):
    """
    Genera una herramienta de evaluación interdisciplinar auténtica integrando contenidos RAG
    de múltiples materias y áreas epistémicas en modo Paritario o Ancla + Satélites.
    """
    try:
        activity = await mod1_generator.generate_interdisciplinary_tool(
            format_type=payload.format_type,
            topic_prompt=payload.topic_prompt,
            subject_ids=payload.subject_ids,
            interdisciplinary_mode=payload.interdisciplinary_mode,
            primary_subject_id=payload.primary_subject_id,
            teacher_id=payload.teacher_id or "docente_demo",
            course_id=payload.course_id,
            with_rubric=payload.with_rubric,
            db=db
        )
        return activity
    except Exception as e:
        logger.error(f"Error generando actividad interdisciplinar: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/v2/analytics/heatmap")
def get_epistemic_heatmap(
    career_id: int = Query(..., description="ID de la carrera a consultar"),
    cohort_year: Optional[int] = Query(None, description="Año de cohorte opcional"),
    student_id: Optional[str] = Query(None, description="ID o legajo de estudiante opcional"),
    epistemic_area_id: Optional[int] = Query(None, description="Filtro opcional por Área Epistémica"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Calcula y retorna la Matriz de Calor Longitudinal de Competencias por Área Epistémica
    con soporte para desglose granular por año y asignaturas.
    Si el usuario activo es Coordinador Epistémico, acota automáticamente a su Área Epistémica.
    """
    effective_area_id = epistemic_area_id
    if authorization and authorization.startswith("Bearer "):
        claims = verify_jwt_token(authorization.split(" ")[1]) or {}
        if canonicalize_role(claims.get("role")) == "epistemic_coordinator" and claims.get("epistemic_area_id"):
            effective_area_id = claims.get("epistemic_area_id")

    data = mod5_analytics.get_career_epistemic_heatmap(
        db=db,
        career_id=career_id,
        cohort_year=cohort_year,
        student_id=student_id,
        epistemic_area_id=effective_area_id
    )
    if "error" in data:
        raise HTTPException(status_code=404, detail=data["error"])
    return data


def resolve_scope_identity(
    authorization: Optional[str] = Header(None),
    role: Optional[str] = Query(None),
    user_id: Optional[int] = Query(None),
    department_id: Optional[int] = Query(None),
    career_id: Optional[int] = Query(None),
    epistemic_area_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    claims = {}
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ")[1]
        decoded = verify_jwt_token(token)
        if decoded:
            claims = decoded

    if claims:
        resolved_role = claims.get("role") or "user"
        resolved_uid = claims.get("user_id")
        resolved_role_id = claims.get("role_id")
        resolved_dept = claims.get("department_id")
        resolved_car = claims.get("career_id")
        resolved_ep_area = claims.get("epistemic_area_id")
    else:
        # Modo fallback seguro: permite desarrollo local/demo si TUTOR_DEMO_MODE=true
        is_demo = os.environ.get("TUTOR_DEMO_MODE", "true").lower() == "true"
        if is_demo:
            resolved_role = role or "admin"
            resolved_uid = user_id
            resolved_role_id = None
            resolved_dept = department_id
            resolved_car = career_id
            resolved_ep_area = epistemic_area_id
        else:
            resolved_role = "anonymous"
            resolved_uid = None
            resolved_role_id = None
            resolved_dept = None
            resolved_car = None
            resolved_ep_area = None

    if resolved_uid:
        user = db.query(User).filter(User.id == resolved_uid).first()
        if user and not user.is_active:
            raise HTTPException(status_code=401, detail="Usuario inactivo")

        if resolved_role_id:
            u_role = db.query(UserRole).filter(UserRole.id == resolved_role_id, UserRole.user_id == resolved_uid).first()
            if u_role:
                resolved_role = u_role.role
                resolved_dept = u_role.department_id
                resolved_car = u_role.career_id
                resolved_ep_area = u_role.epistemic_area_id
                if canonicalize_role(resolved_role) == "coordinator" and resolved_car and not resolved_dept:
                    car = db.query(Career).filter(Career.id == resolved_car).first()
                    if car:
                        resolved_dept = car.department_id

    canonical_scope = canonicalize_role(resolved_role)

    return {
        "role": resolved_role,
        "scope_role": canonical_scope,
        "user_id": resolved_uid,
        "role_id": resolved_role_id,
        "department_id": resolved_dept,
        "career_id": resolved_car,
        "epistemic_area_id": resolved_ep_area,
        "name": claims.get("name", "Usuario")
    }


@app.get("/api/v2/analytics/cohort-comparison")
def get_cohort_comparison(
    dimension: str = Query("academic_year", description="academic_year o cohort_year"),
    period_a: int = Query(2024, description="Año base A"),
    period_b: int = Query(2025, description="Año comparado B"),
    subject_id: Optional[int] = Query(None, description="Filtro opcional por materia"),
    career_id: Optional[int] = Query(None, description="Filtro opcional por carrera"),
    department_id: Optional[int] = Query(None, description="Filtro opcional por departamento"),
    identity: Dict[str, Any] = Depends(resolve_scope_identity),
    db: Session = Depends(get_db)
):
    """
    Retorna la comparativa interanual multinivel entre dos períodos temporales (A vs B)
    respetando el alcance del rol jerárquico activo (Rector, Decano, Coordinador o Docente).
    Soporta selector de Ciclo Lectivo (academic_year) y Cohorte de Ingreso (cohort_year).
    """
    effective_dept = department_id or identity.get("department_id")
    effective_car = career_id or identity.get("career_id")
    effective_ep_area = identity.get("epistemic_area_id")

    res = mod5_analytics.get_cohort_comparison(
        db=db,
        scope_role=identity.get("scope_role", "admin"),
        user_id=identity.get("user_id"),
        dimension=dimension,
        year_a=period_a,
        year_b=period_b,
        career_id=effective_car,
        department_id=effective_dept,
        subject_id=subject_id,
        epistemic_area_id=effective_ep_area
    )
    return res


@app.get("/api/v2/analytics/students-roster")
def get_students_roster(
    cohort_year: Optional[int] = Query(None, description="Filtro por cohorte de ingreso"),
    academic_year: Optional[int] = Query(None, description="Filtro por ciclo lectivo de entregas"),
    subject_id: Optional[int] = Query(None, description="Filtro por materia"),
    career_id: Optional[int] = Query(None, description="Filtro por carrera"),
    department_id: Optional[int] = Query(None, description="Filtro por departamento"),
    search: Optional[str] = Query(None, description="Búsqueda por texto (Nombre, DNI o Email)"),
    identity: Dict[str, Any] = Depends(resolve_scope_identity),
    db: Session = Depends(get_db)
):
    """
    Retorna el Roster institucional de estudiantes con métricas de rendimiento,
    indicadores de riesgo (<60%) y estado de avance dentro del alcance del usuario.
    """
    effective_dept = department_id or identity.get("department_id")
    effective_car = career_id or identity.get("career_id")
    effective_ep_area = identity.get("epistemic_area_id")

    roster = mod5_analytics.get_students_roster(
        db=db,
        scope_role=identity.get("scope_role", "admin"),
        user_id=identity.get("user_id"),
        cohort_year=cohort_year,
        academic_year=academic_year,
        subject_id=subject_id,
        career_id=effective_car,
        department_id=effective_dept,
        epistemic_area_id=effective_ep_area,
        search=search
    )
    return {"students": roster, "total": len(roster)}


@app.get("/api/v2/analytics/student-dossier/{student_id}")
def get_student_dossier(
    student_id: int,
    db: Session = Depends(get_db)
):
    """
    Retorna el Expediente Académico / Hoja de Vida Formativa completa del estudiante:
    - Radar de áreas epistémicas transversales.
    - Historial cronológico de entregas con notas y devoluciones del Tutor Socrático.
    - Detalle de criterios de rúbrica Moodle alcanzados.
    """
    dossier = mod5_analytics.get_student_dossier(db=db, student_id=student_id)
    if "error" in dossier:
        raise HTTPException(status_code=404, detail=dossier["error"])
    return dossier


# ==============================================================================
# ENDPOINTS TUTOR V2: MATRIZ DE DOBLE ENTRADA Y CARGA INICIAL DE ESTRUCTURA
# ==============================================================================

@app.get("/api/v2/curriculum/structure-matrix")
def get_structure_matrix(career_id: int = Query(...), db: Session = Depends(get_db)):
    """
    Retorna la Matriz de Doble Entrada completa para una Carrera:
    - Filas: Asignaturas agrupadas por año de cursada (1° a 5° año).
    - Columnas: Áreas Epistémicas Transversales.
    - Celdas: Estado de articulación (activo, ponderación, es_primaria).
    """
    career = db.query(Career).filter(Career.id == career_id).first()
    if not career:
        raise HTTPException(status_code=404, detail="Carrera no encontrada")

    department = career.department
    institution = department.institution if department else None
    areas = db.query(EpistemicArea).order_by(EpistemicArea.name.asc()).all()
    career_subjects = db.query(CareerSubject).filter(CareerSubject.career_id == career_id).order_by(CareerSubject.year_level, CareerSubject.id).all()

    years_map = {}
    for y in range(1, career.duration_years + 1):
        years_map[y] = []

    for cs in career_subjects:
        subj = cs.subject
        if not subj:
            continue
        # Mapeo de áreas asignadas a esta materia
        assigned_areas = {}
        for sea in subj.epistemic_areas:
            assigned_areas[sea.epistemic_area_id] = {
                "active": True,
                "weight": sea.weight,
                "is_primary": getattr(sea, 'is_primary', True)
            }

        years_map.setdefault(cs.year_level, []).append({
            "subject_id": subj.id,
            "career_subject_id": cs.id,
            "name": subj.name,
            "code": subj.code,
            "year_level": cs.year_level,
            "semester": cs.semester,
            "areas_map": assigned_areas
        })

    return {
        "institution": {
            "id": institution.id if institution else 1,
            "name": institution.name if institution else "Universidad Nacional de Moreno",
            "code": institution.code if institution else "UNM"
        },
        "department": {
            "id": department.id if department else None,
            "name": department.name if department else "Sin departamento",
            "code": department.code if department else ""
        },
        "career": {
            "id": career.id,
            "name": career.name,
            "code": career.code,
            "duration_years": career.duration_years,
            "degree_type": career.degree_type
        },
        "epistemic_areas": [
            {"id": a.id, "name": a.name, "description": a.description, "color_hex": a.color_hex}
            for a in areas
        ],
        "years": [
            {"year_level": y, "subjects": years_map.get(y, [])}
            for y in range(1, career.duration_years + 1)
        ]
    }


@app.post("/api/v2/curriculum/structure-matrix/cell")
def update_matrix_cell(payload: MatrixCellUpdatePayload, db: Session = Depends(get_db)):
    """
    Actualiza la intersección de una celda en la matriz:
    - Si active=True: crea o actualiza la vinculación con su ponderación y marca principal/secundaria.
    - Si active=False: remueve la vinculación.
    """
    link = db.query(SubjectEpistemicArea).filter(
        SubjectEpistemicArea.subject_id == payload.subject_id,
        SubjectEpistemicArea.epistemic_area_id == payload.epistemic_area_id
    ).first()

    if payload.active:
        if link:
            link.weight = payload.weight
            link.is_primary = payload.is_primary
        else:
            link = SubjectEpistemicArea(
                subject_id=payload.subject_id,
                epistemic_area_id=payload.epistemic_area_id,
                weight=payload.weight,
                is_primary=payload.is_primary
            )
            db.add(link)
    else:
        if link:
            db.delete(link)

    db.commit()
    return {"status": "success", "subject_id": payload.subject_id, "epistemic_area_id": payload.epistemic_area_id, "active": payload.active}


@app.post("/api/v2/curriculum/quick-add-subject")
def quick_add_subject(payload: QuickAddSubjectPayload, db: Session = Depends(get_db)):
    """Crea una materia y la asocia al plan de estudios de la carrera en el año indicado."""
    existing = db.query(Subject).filter(Subject.code == payload.code).first()
    if existing:
        subj = existing
    else:
        subj = Subject(
            name=payload.name,
            code=payload.code,
            default_year_level=payload.year_level,
            description=f"Asignatura de {payload.year_level}° año"
        )
        db.add(subj)
        db.flush()

    # Vincular a CareerSubject si no existe
    cs_link = db.query(CareerSubject).filter(
        CareerSubject.career_id == payload.career_id,
        CareerSubject.subject_id == subj.id,
        CareerSubject.year_level == payload.year_level
    ).first()
    if not cs_link:
        db.add(CareerSubject(career_id=payload.career_id, subject_id=subj.id, year_level=payload.year_level, semester=1))

    # Si se pasó un área epistémica principal, vincularla
    if payload.primary_epistemic_area_id:
        sea = db.query(SubjectEpistemicArea).filter(
            SubjectEpistemicArea.subject_id == subj.id,
            SubjectEpistemicArea.epistemic_area_id == payload.primary_epistemic_area_id
        ).first()
        if not sea:
            db.add(SubjectEpistemicArea(
                subject_id=subj.id,
                epistemic_area_id=payload.primary_epistemic_area_id,
                weight=1.0,
                is_primary=True
            ))

    db.commit()
    return {"status": "created", "subject_id": subj.id, "name": subj.name, "code": subj.code}


@app.post("/api/v2/curriculum/quick-add-area")
def quick_add_area(payload: QuickAddAreaPayload, db: Session = Depends(get_db)):
    """Crea una nueva Área Epistémica Transversal."""
    existing = db.query(EpistemicArea).filter(EpistemicArea.name == payload.name).first()
    if existing:
        return {"status": "exists", "id": existing.id, "name": existing.name}

    area = EpistemicArea(
        name=payload.name,
        description=payload.description or f"Área transversal de {payload.name}",
        color_hex=payload.color_hex
    )
    db.add(area)
    db.commit()
    db.refresh(area)
    return {"status": "created", "id": area.id, "name": area.name, "color_hex": area.color_hex}


@app.post("/api/v2/curriculum/quick-add-career")
def quick_add_career(payload: QuickAddCareerPayload, db: Session = Depends(get_db)):
    """Crea una nueva Carrera en un Departamento existente."""
    existing = db.query(Career).filter(Career.code == payload.code).first()
    if existing:
        return {"status": "exists", "id": existing.id, "name": existing.name}

    career = Career(
        department_id=payload.department_id,
        name=payload.name,
        code=payload.code,
        duration_years=payload.duration_years,
        degree_type="Grado"
    )
    db.add(career)
    db.commit()
    db.refresh(career)
    return {"status": "created", "id": career.id, "name": career.name, "code": career.code}


# ==============================================================================
# ENDPOINTS: GOBIERNO DE POLÍTICAS PEDAGÓGICAS DE LA IA (PROMPT GOVERNANCE)
# ==============================================================================

@app.get("/api/v2/institutional/prompt-policies")
def list_prompt_policies(
    scope_level: Optional[str] = Query(None, description="university, department, epistemic_area, career, subject"),
    career_id: Optional[int] = Query(None),
    department_id: Optional[int] = Query(None),
    epistemic_area_id: Optional[int] = Query(None),
    subject_id: Optional[int] = Query(None),
    is_active: Optional[bool] = Query(True),
    db: Session = Depends(get_db)
):
    """Lista las políticas pedagógicas institucionales con filtros por ámbito de gobierno."""
    query = db.query(InstitutionalPromptPolicy)
    if is_active is not None:
        query = query.filter(InstitutionalPromptPolicy.is_active == is_active)
    if scope_level:
        query = query.filter(InstitutionalPromptPolicy.scope_level == scope_level)
    if career_id:
        query = query.filter(InstitutionalPromptPolicy.career_id == career_id)
    if department_id:
        query = query.filter(InstitutionalPromptPolicy.department_id == department_id)
    if epistemic_area_id:
        query = query.filter(InstitutionalPromptPolicy.epistemic_area_id == epistemic_area_id)
    if subject_id:
        query = query.filter(InstitutionalPromptPolicy.subject_id == subject_id)

    policies = query.order_by(InstitutionalPromptPolicy.updated_at.desc()).all()
    results = []
    for p in policies:
        results.append({
            "id": p.id,
            "prompt_target": p.prompt_target,
            "scope_level": p.scope_level,
            "title": p.title,
            "pedagogical_guidelines": p.pedagogical_guidelines,
            "socratic_tone": p.socratic_tone,
            "bloom_minimum_level": p.bloom_minimum_level,
            "evaluation_criteria_weights": p.evaluation_criteria_weights or {},
            "is_active": p.is_active,
            "version": p.version,
            "department_id": p.department_id,
            "epistemic_area_id": p.epistemic_area_id,
            "career_id": p.career_id,
            "subject_id": p.subject_id,
            "department_name": p.department.name if p.department else None,
            "epistemic_area_name": p.epistemic_area.name if p.epistemic_area else None,
            "career_name": p.career.name if p.career else None,
            "subject_name": p.subject.name if p.subject else None,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "updated_at": p.updated_at.isoformat() if p.updated_at else None
        })
    return {"policies": results, "total": len(results)}


@app.get("/api/v2/institutional/prompt-policies/effective")
def get_effective_prompt_policy(
    prompt_target: str = Query("evaluation_builder"),
    career_id: Optional[int] = Query(None),
    department_id: Optional[int] = Query(None),
    epistemic_area_id: Optional[int] = Query(None),
    subject_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    """Resuelve e informa la política pedagógica efectiva para un contexto dado aplicando la cascada de herencia."""
    policy = prompt_governance.resolve_effective_policy(
        db=db,
        prompt_target=prompt_target,
        subject_id=subject_id,
        career_id=career_id,
        department_id=department_id,
        epistemic_area_id=epistemic_area_id
    )
    if not policy:
        return {
            "has_custom_policy": False,
            "effective_scope": "system_default",
            "title": "Política Pedagógica Estándar UNM",
            "pedagogical_guidelines": "Evaluación situada de adquisición de conocimientos, juicio crítico y retroalimentación socrática.",
            "socratic_tone": "rigorous_empathic",
            "bloom_minimum_level": "Aplicar / Analizar"
        }

    return {
        "has_custom_policy": True,
        "policy_id": policy.id,
        "effective_scope": policy.scope_level,
        "title": policy.title,
        "pedagogical_guidelines": policy.pedagogical_guidelines,
        "socratic_tone": policy.socratic_tone,
        "bloom_minimum_level": policy.bloom_minimum_level,
        "version": policy.version,
        "evaluation_criteria_weights": policy.evaluation_criteria_weights or {}
    }


@app.post("/api/v2/institutional/prompt-policies")
def upsert_prompt_policy(
    payload: PromptPolicyUpsertPayload,
    db: Session = Depends(get_db)
):
    """Crea o actualiza una directriz de política pedagógica institucional para Rector, Decano, Coordinador o Cátedra."""
    new_policy = prompt_governance.upsert_policy(
        db=db,
        prompt_target=payload.prompt_target,
        scope_level=payload.scope_level,
        title=payload.title,
        pedagogical_guidelines=payload.pedagogical_guidelines,
        socratic_tone=payload.socratic_tone,
        bloom_minimum_level=payload.bloom_minimum_level,
        department_id=payload.department_id,
        epistemic_area_id=payload.epistemic_area_id,
        career_id=payload.career_id,
        subject_id=payload.subject_id,
        evaluation_criteria_weights=payload.evaluation_criteria_weights
    )
    return {
        "status": "success",
        "policy_id": new_policy.id,
        "scope_level": new_policy.scope_level,
        "version": new_policy.version,
        "message": f"Política pedagógica de nivel {new_policy.scope_level} registrada con éxito (Versión {new_policy.version})."
    }


@app.delete("/api/v2/institutional/prompt-policies/{policy_id}")
def deactivate_prompt_policy(
    policy_id: int,
    db: Session = Depends(get_db)
):
    """Desactiva una política pedagógica institucional."""
    policy = db.query(InstitutionalPromptPolicy).filter(InstitutionalPromptPolicy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Política no encontrada")
    policy.is_active = False
    db.commit()
    return {"status": "deactivated", "policy_id": policy_id}



@app.post("/api/v2/curriculum/quick-add-department")
def quick_add_department(payload: QuickAddDepartmentPayload, db: Session = Depends(get_db)):
    """Crea un nuevo Departamento o Facultad."""
    existing = db.query(Department).filter(Department.code == payload.code).first()
    if existing:
        return {"status": "exists", "id": existing.id, "name": existing.name}

    inst = db.query(Institution).first()
    dept = Department(
        institution_id=inst.id if inst else None,
        name=payload.name,
        code=payload.code,
        description=payload.description
    )
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return {"status": "created", "id": dept.id, "name": dept.name, "code": dept.code}


@app.get("/api/v2/curriculum/template-csv")
def get_csv_template():
    """Descarga la plantilla CSV oficial para importación masiva de la estructura y matriz."""
    csv_header = "Departamento,Carrera,AnioNivel,CodigoMateria,NombreMateria,AreaPrincipal,AreasSecundarias\n"
    sample_rows = (
        "Ciencias Aplicadas y Tecnología,Diseño Industrial,1,DI-101,Matemática General,Modelado Físico-Matemático,\n"
        "Ciencias Aplicadas y Tecnología,Diseño Industrial,1,DI-102,Geometría Descriptiva,Morfología Arte y Proyecto,Modelado Físico-Matemático\n"
        "Ciencias Aplicadas y Tecnología,Diseño Industrial,1,DI-103,Taller de Diseño I,Morfología Arte y Proyecto,\n"
        "Ciencias Sociales y Humanidades,Licenciatura en Comunicación Social,1,CS-101,Ética y Deontología Periodística,Marco Ético-Jurídico,\n"
        "Ciencias Sociales y Humanidades,Licenciatura en Comunicación Social,1,CS-103,Taller Audiovisual I,Lenguajes y Comunicación Audiovisual,Sistemas y Computación\n"
    )
    return Response(content=csv_header + sample_rows, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=plantilla_estructura_unm.csv"})


@app.post("/api/v2/curriculum/import-matrix-csv")
def import_matrix_csv(payload: ImportMatrixCSVPayload, db: Session = Depends(get_db)):
    """
    Importación masiva e inteligente por CSV de la estructura académica y la matriz de áreas epistémicas.
    Detecta automáticamente delimitadores (coma o punto y coma), orden de columnas (plantilla estándar
    o exportación institucional con nombre antes de código), genera códigos únicos para departamentos
    y carreras, y vincula áreas epistémicas en una única transacción de alto rendimiento.
    """
    import csv
    import io
    import re

    raw_text = payload.csv_text.strip()
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    if not lines:
        raise HTTPException(status_code=400, detail="El archivo CSV está vacío.")

    # 1. Detección de encabezado
    has_header = False
    first_line_lower = lines[0].lower()
    if any(h in first_line_lower for h in ("departamento", "carrera", "materia", "codigo", "anio", "nivel", "area")):
        has_header = True

    # 2. Extracción de filas detectando delimitador por línea (, o ;)
    rows = []
    for idx, line in enumerate(lines):
        if idx == 0 and has_header:
            continue
        line_delim = ";" if line.count(";") >= line.count(",") else ","
        try:
            parsed_line = list(csv.reader([line], delimiter=line_delim))
            if parsed_line and len(parsed_line[0]) >= 4:
                rows.append(parsed_line[0])
        except Exception:
            continue

    if not rows:
        raise HTTPException(status_code=400, detail="No se encontraron filas de datos válidas en el archivo CSV.")

    inst = db.query(Institution).first()

    # Generador robusto de códigos nemotécnicos únicos
    def make_code(name: str, prefix: str = "", max_len: int = 18) -> str:
        stop_words = {"DE", "DEL", "LA", "LAS", "EL", "LOS", "Y", "EN", "PARA", "POR", "CON", "AL", "UN", "UNA"}
        words = [re.sub(r"[^A-Za-z0-9]", "", w.upper()) for w in name.split()]
        words = [w for w in words if w and w not in stop_words]
        if not words:
            acronym = re.sub(r"[^A-Za-z0-9]", "", name.upper())[:6] or "GEN"
        elif len(words) == 1:
            acronym = words[0][:8]
        else:
            acronym = "".join(w[0] for w in words)
        if prefix:
            code = f"{prefix}-{acronym}"
        else:
            code = acronym
        return code[:max_len]

    # Cachés en memoria para acelerar la importación masiva y prevenir colisiones
    dept_cache = {d.name: d for d in db.query(Department).all()}
    dept_code_cache = {d.code for d in db.query(Department).all()}

    career_cache = {(c.name, c.department_id): c for c in db.query(Career).all()}
    career_code_cache = {c.code for c in db.query(Career).all()}

    subject_cache = {s.code: s for s in db.query(Subject).all()}
    area_cache = {a.name: a for a in db.query(EpistemicArea).all()}

    palette = ["#3B82F6", "#8B5CF6", "#F59E0B", "#10B981", "#06B6D4", "#EC4899", "#6366F1", "#14B8A6"]
    palette_idx = 0

    cs_links = set()
    sea_links = set()

    imported_count = 0

    for r in rows:
        dept_name = r[0].strip()
        career_name = r[1].strip()
        val2 = r[2].strip() if len(r) > 2 else ""
        val3 = r[3].strip() if len(r) > 3 else ""
        val4 = r[4].strip() if len(r) > 4 else ""
        area_p = r[5].strip() if len(r) > 5 else ""
        area_s = r[6].strip() if len(r) > 6 else ""

        # Detección inteligente de orden de columnas:
        # Variante A (Plantilla): [Depto, Carrera, AnioNivel, Codigo, Nombre, AreaP, AreaS]
        # Variante B (Datos Reales): [Depto, Carrera, Nombre, Codigo, AnioNivel, AreaP, AreaS]
        is_val2_year = val2.isdigit() and int(val2) <= 10
        is_val4_year = (val4.isdigit() and int(val4) <= 10) or (val4 == "" and not val2.isdigit())

        if is_val2_year and not is_val4_year:
            year_str = val2
            subj_code = val3
            subj_name = val4
        else:
            subj_name = val2
            subj_code = val3
            year_str = val4

        if not subj_name or not subj_code:
            continue

        try:
            year_level = int(year_str) if year_str else 1
        except ValueError:
            year_level = 1

        # 1. Departamento
        dept = dept_cache.get(dept_name)
        if not dept:
            base_code = make_code(dept_name, max_len=12)
            code = base_code
            c = 1
            while code in dept_code_cache:
                c += 1
                code = f"{base_code[:9]}-{c}"
            dept_code_cache.add(code)
            dept = Department(institution_id=inst.id if inst else None, name=dept_name, code=code)
            db.add(dept)
            db.flush()
            dept_cache[dept_name] = dept

        # 2. Carrera
        career = career_cache.get((career_name, dept.id))
        if not career:
            base_code = f"{make_code(career_name, max_len=15)}-UNM"
            code = base_code
            c = 1
            while code in career_code_cache:
                c += 1
                code = f"{base_code[:12]}-{c}-UNM"
            career_code_cache.add(code)
            career = Career(department_id=dept.id, name=career_name, code=code, duration_years=5)
            db.add(career)
            db.flush()
            career_cache[(career_name, dept.id)] = career

        # 3. Materia
        subj = subject_cache.get(subj_code)
        if not subj:
            subj = Subject(name=subj_name, code=subj_code, default_year_level=year_level)
            db.add(subj)
            db.flush()
            subject_cache[subj_code] = subj
        else:
            # En caso de código compartido entre diplomaturas con nombres distintos
            if subj.name != subj_name:
                alt_code = f"{subj_code}-{career.code[:6]}"
                subj = subject_cache.get(alt_code)
                if not subj:
                    subj = Subject(name=subj_name, code=alt_code, default_year_level=year_level)
                    db.add(subj)
                    db.flush()
                    subject_cache[alt_code] = subj

        # 4. Vinculación Carrera - Materia (CareerSubject)
        cs_key = (career.id, subj.id)
        if cs_key not in cs_links:
            db.add(CareerSubject(career_id=career.id, subject_id=subj.id, year_level=year_level, semester=1))
            cs_links.add(cs_key)

        # 5. Área Epistémica Principal
        if area_p and area_p.lower() not in ("sin asignar", "sin_asignar", "ninguna", "none", "", "null"):
            area = area_cache.get(area_p)
            if not area:
                color = palette[palette_idx % len(palette)]
                palette_idx += 1
                area = EpistemicArea(name=area_p, color_hex=color)
                db.add(area)
                db.flush()
                area_cache[area_p] = area

            sea_key = (subj.id, area.id)
            if sea_key not in sea_links:
                db.add(SubjectEpistemicArea(subject_id=subj.id, epistemic_area_id=area.id, weight=1.0, is_primary=True))
                sea_links.add(sea_key)

        # 6. Áreas Epistémicas Secundarias
        if area_s:
            for sec_raw in area_s.replace(";", ",").split(","):
                sec_clean = sec_raw.strip()
                if not sec_clean or sec_clean.lower() in ("sin asignar", "sin_asignar", "ninguna", "none", "", "null"):
                    continue
                sec_area = area_cache.get(sec_clean)
                if not sec_area:
                    color = palette[palette_idx % len(palette)]
                    palette_idx += 1
                    sec_area = EpistemicArea(name=sec_clean, color_hex=color)
                    db.add(sec_area)
                    db.flush()
                    area_cache[sec_clean] = sec_area

                sea_sec_key = (subj.id, sec_area.id)
                if sea_sec_key not in sea_links:
                    db.add(SubjectEpistemicArea(subject_id=subj.id, epistemic_area_id=sec_area.id, weight=0.5, is_primary=False))
                    sea_links.add(sea_sec_key)

        imported_count += 1

    db.commit()
    return {"status": "success", "imported_rows": imported_count}


# ==============================================================================
# ENDPOINTS TUTOR V2: BITÁCORA DEL DOCENTE & GESTIÓN DE CÁTEDRA
# ==============================================================================

def _get_or_create_default_teacher(db: Session) -> Optional[User]:
    """Retorna el usuario activo para la vista docente."""
    teacher = db.query(User).filter(User.email.like("%docente%")).first()
    if not teacher:
        teacher = db.query(User).join(User.roles).filter(UserRole.role.in_(["teacher", "department", "rectorate"])).first()
    if not teacher:
        teacher = db.query(User).first()
    return teacher


@app.get("/api/v2/teacher/assignments")
def get_teacher_assignments(
    teacher_id: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Retorna las materias y comisiones asignadas al docente."""
    teacher = None
    if teacher_id:
        if teacher_id.isdigit():
            teacher = db.query(User).filter(User.id == int(teacher_id)).first()
        else:
            teacher = db.query(User).filter(User.email == teacher_id).first()
    if not teacher:
        teacher = _get_or_create_default_teacher(db)

    if not teacher:
        return {"teacher": None, "assignments": []}

    assignments = db.query(TeacherAssignment).filter(TeacherAssignment.user_id == teacher.id).all()
    results = []
    for a in assignments:
        subj = a.subject
        careers = [cs.career.name for cs in subj.career_subjects if cs.career] if subj and subj.career_subjects else ["UNM"]
        session_count = db.query(ClassSession).filter(ClassSession.teacher_assignment_id == a.id).count()
        results.append({
            "assignment_id": a.id,
            "subject_id": a.subject_id,
            "subject_name": subj.name if subj else "Materia",
            "subject_code": subj.code if subj else "",
            "commission": a.commission,
            "role_in_subject": a.role_in_subject,
            "careers": careers,
            "session_count": session_count
        })

    return {
        "teacher": {
            "id": teacher.id,
            "full_name": teacher.full_name,
            "email": teacher.email,
            "dni_legajo": teacher.dni_legajo or ""
        },
        "assignments": results
    }


@app.get("/api/v2/teacher/sessions")
def list_teacher_sessions(
    assignment_id: int = Query(..., description="ID de TeacherAssignment"),
    academic_year: int = Query(2026),
    db: Session = Depends(get_db)
):
    """Lista las sesiones de clase registradas para una comisión en orden cronológico."""
    sessions = db.query(ClassSession).filter(
        ClassSession.teacher_assignment_id == assignment_id,
        ClassSession.academic_year == academic_year
    ).order_by(ClassSession.session_number.asc()).all()

    output = []
    for s in sessions:
        student_logs_count = len(s.student_logs)
        present_count = sum(1 for sl in s.student_logs if sl.attendance == "presente")
        activities_count = len(s.activities)
        output.append({
            "id": s.id,
            "teacher_assignment_id": s.teacher_assignment_id,
            "academic_year": s.academic_year,
            "session_date": s.session_date,
            "session_number": s.session_number,
            "topic_title": s.topic_title,
            "pedagogical_notes": s.pedagogical_notes,
            "teaching_modality": s.teaching_modality,
            "status": s.status,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "student_logs_count": student_logs_count,
            "present_count": present_count,
            "activities_count": activities_count,
            "activities": [
                {
                    "id": act.id,
                    "title": act.title,
                    "evaluation_format": act.evaluation_format,
                    "shareable_token": act.shareable_token
                }
                for act in s.activities
            ]
        })
    return output


@app.post("/api/v2/teacher/sessions")
def create_teacher_session(
    payload: ClassSessionCreatePayload,
    db: Session = Depends(get_db)
):
    """Crea una nueva sesión de clase en la bitácora."""
    session = ClassSession(
        teacher_assignment_id=payload.teacher_assignment_id,
        academic_year=payload.academic_year,
        session_date=payload.session_date,
        session_number=payload.session_number,
        topic_title=payload.topic_title,
        pedagogical_notes=payload.pedagogical_notes,
        teaching_modality=payload.teaching_modality or "presencial",
        status=payload.status or "completed"
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return {"status": "success", "session_id": session.id, "message": "Clase registrada en la bitácora"}


@app.get("/api/v2/teacher/sessions/{session_id}")
def get_teacher_session_detail(
    session_id: int,
    db: Session = Depends(get_db)
):
    """Obtiene el detalle completo de una sesión, sus notas y los registros de alumnos."""
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    student_logs = [
        {
            "id": sl.id,
            "student_id": sl.student_id,
            "student_name": sl.student.full_name if sl.student else f"Estudiante {sl.student_id}",
            "student_dni": sl.student.dni_legajo if sl.student else "",
            "attendance": sl.attendance,
            "intervention_tag": sl.intervention_tag,
            "qualitative_comment": sl.qualitative_comment
        }
        for sl in session.student_logs
    ]

    activities = [
        {
            "id": act.id,
            "title": act.title,
            "evaluation_format": act.evaluation_format,
            "shareable_token": act.shareable_token,
            "bloom_level": act.pedagogical_calibration.get("bloom_level", "N/A") if act.pedagogical_calibration else "N/A"
        }
        for act in session.activities
    ]

    return {
        "id": session.id,
        "teacher_assignment_id": session.teacher_assignment_id,
        "academic_year": session.academic_year,
        "session_date": session.session_date,
        "session_number": session.session_number,
        "topic_title": session.topic_title,
        "pedagogical_notes": session.pedagogical_notes,
        "teaching_modality": session.teaching_modality,
        "status": session.status,
        "student_logs": student_logs,
        "activities": activities
    }


@app.put("/api/v2/teacher/sessions/{session_id}")
def update_teacher_session(
    session_id: int,
    payload: ClassSessionCreatePayload,
    db: Session = Depends(get_db)
):
    """Actualiza una sesión existente en la bitácora."""
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    session.session_date = payload.session_date
    session.session_number = payload.session_number
    session.topic_title = payload.topic_title
    session.pedagogical_notes = payload.pedagogical_notes
    session.teaching_modality = payload.teaching_modality or session.teaching_modality
    session.status = payload.status or session.status

    db.commit()
    return {"status": "success", "message": "Sesión actualizada"}


@app.delete("/api/v2/teacher/sessions/{session_id}")
def delete_teacher_session(
    session_id: int,
    db: Session = Depends(get_db)
):
    """Elimina una sesión de clase de la bitácora."""
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")
    db.delete(session)
    db.commit()
    return {"status": "success", "message": "Sesión eliminada"}


@app.get("/api/v2/teacher/assignments/{assignment_id}/students")
def get_assignment_students(
    assignment_id: int,
    db: Session = Depends(get_db)
):
    """Retorna los estudiantes matriculados en la comisión o genera la cohorte base si está vacía."""
    assignment = db.query(TeacherAssignment).filter(TeacherAssignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Asignación docente no encontrada")

    enrollments = db.query(SubjectEnrollment).filter(
        SubjectEnrollment.subject_id == assignment.subject_id,
        SubjectEnrollment.commission == assignment.commission
    ).all()

    if not enrollments:
        return []

    return [
        {
            "student_id": enr.user_id,
            "full_name": enr.student.full_name if enr.student else f"Estudiante {enr.user_id}",
            "dni_legajo": enr.student.dni_legajo if enr.student else "",
            "email": enr.student.email if enr.student else "",
            "status": enr.status
        }
        for enr in enrollments
    ]


@app.post("/api/v2/teacher/sessions/{session_id}/students")
def save_session_students_logs(
    session_id: int,
    payload: ClassSessionStudentsPayload,
    db: Session = Depends(get_db)
):
    """Guarda en lote la asistencia y notas de los alumnos para una sesión."""
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    db.query(ClassStudentLog).filter(ClassStudentLog.session_id == session_id).delete()
    for item in payload.students:
        log = ClassStudentLog(
            session_id=session_id,
            student_id=item.student_id,
            attendance=item.attendance,
            intervention_tag=item.intervention_tag,
            qualitative_comment=item.qualitative_comment
        )
        db.add(log)
    db.commit()
    return {"status": "success", "count": len(payload.students), "message": "Asistencia y observaciones guardadas"}


@app.post("/api/v2/teacher/sessions/{session_id}/generate-challenge")
async def generate_challenge_from_session(
    session_id: int,
    payload: QuickChallengeFromSessionPayload,
    db: Session = Depends(get_db)
):
    """
    PUENTE INTELIGENTE:
    Genera un desafío situado (simulación, problema o cuestionario) directamente
    desde el tema y notas de la sesión de clase, vinculándolo a la bitácora.
    """
    session = db.query(ClassSession).filter(ClassSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    assignment = session.teacher_assignment
    subj_name = assignment.subject.name if assignment and assignment.subject else "Materia Cátedra"

    contextual_prompt = (
        f"Tema disciplinar de la clase: {session.topic_title} (Asignatura: {subj_name}).\n"
        f"DIRECTIVA DE EVALUACIÓN AUTÉNTICA:\n"
        f"Asigna al estudiante un rol profesional o situado concreto en segunda persona ('Sos un... y debés...'). "
        f"Formula una consigna clara, transparente y directa ('role_mission') que interpele al alumno sobre qué decisión o recomendación debe fundamentar ante el escenario, "
        f"acompañada de 3 o 4 preguntas guía secuenciales ('guiding_tasks')."
    )
    if session.pedagogical_notes:
        contextual_prompt += f"\nObservaciones pedagógicas y dificultades de los alumnos en clase: {session.pedagogical_notes}."
    if payload.custom_instructions:
        contextual_prompt += f"\nConsigna y especificaciones del docente a incorporar: {payload.custom_instructions}."

    try:
        activity_data = await mod1_generator.generate_evaluation_tool(
            format_type=payload.format_type,
            topic_prompt=contextual_prompt,
            course_id=1,
            with_rubric=True,
            question_count=payload.question_count,
            question_type=payload.question_type,
            teacher_id="docente_demo",
            search_web=True,
            problem_dynamic="dos_tiempos",
            evidence_type="auto",
            db=db
        )

        if "id" in activity_data:
            act = db.query(EducationalActivity).filter(EducationalActivity.id == activity_data["id"]).first()
            if act:
                act.class_session_id = session.id
                if assignment and assignment.subject_id:
                    existing_link = db.query(ActivitySubject).filter(
                        ActivitySubject.activity_id == act.id,
                        ActivitySubject.subject_id == assignment.subject_id
                    ).first()
                    if not existing_link:
                        db.add(ActivitySubject(activity_id=act.id, subject_id=assignment.subject_id, role="primary"))
                db.commit()

        token = activity_data.get("shareable_token", "")
        return {
            "status": "success",
            "activity_id": activity_data.get("id"),
            "title": activity_data.get("title"),
            "format": payload.format_type,
            "shareable_token": token,
            "student_url": f"/estudiante?token={token}",
            "activity_data": activity_data
        }
    except Exception as e:
        logger.error(f"Error generando desafío desde sesión: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==============================================================================
# MÓDULOS DE CONTINUIDAD, PLANIFICACIÓN, CARGA DOCENTE Y COMUNICADOS
# ==============================================================================

@app.get("/api/v2/teacher/continuity")
def get_teacher_continuity(
    assignment_id: int = Query(...),
    db: Session = Depends(get_db)
):
    """
    Retorna la lista de estudiantes de la comisión con su nivel de riesgo,
    asistencias/inasistencias acumuladas y alertas pedagógicas activas.
    """
    assignment = db.query(TeacherAssignment).filter(TeacherAssignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Asignación docente no encontrada")

    enrollments = db.query(SubjectEnrollment).filter(
        SubjectEnrollment.subject_id == assignment.subject_id,
        SubjectEnrollment.commission == assignment.commission
    ).all()
    if not enrollments:
        return {
            "assignment_id": assignment_id,
            "summary": {"regular_count": 0, "medium_count": 0, "critical_count": 0},
            "students": []
        }

    sessions = db.query(ClassSession).filter(ClassSession.teacher_assignment_id == assignment_id).all()
    session_ids = [s.id for s in sessions]
    total_sessions = len(session_ids)

    alerts = db.query(PedagogicalAlert).filter(
        PedagogicalAlert.teacher_assignment_id == assignment_id,
        PedagogicalAlert.status != "resuelta"
    ).all()
    alerts_by_student = {al.student_id: al for al in alerts}

    student_stats = []
    for enr in enrollments:
        stu = enr.student
        if not stu:
            continue

        logs = db.query(ClassStudentLog).filter(
            ClassStudentLog.student_id == stu.id,
            ClassStudentLog.session_id.in_(session_ids) if session_ids else False
        ).all()
        absences = sum(1 for l in logs if l.attendance == "ausente")
        presents = sum(1 for l in logs if l.attendance == "presente")
        justified = sum(1 for l in logs if l.attendance == "justificado")

        clean_dni = re.sub(r'\D', '', str(stu.dni_legajo or ''))
        attempts_q = db.query(StudentAttempt).filter(
            (StudentAttempt.user_id == stu.id) |
            (StudentAttempt.student_id == str(stu.dni_legajo)) |
            (StudentAttempt.student_id == str(stu.id))
        )
        if clean_dni:
            attempts_q = db.query(StudentAttempt).filter(
                (StudentAttempt.user_id == stu.id) |
                (StudentAttempt.student_id == str(stu.dni_legajo)) |
                (StudentAttempt.student_id == str(stu.id)) |
                (StudentAttempt.student_id.like(f"%{clean_dni}%"))
            )
        latest_attempt = attempts_q.order_by(StudentAttempt.created_at.desc()).first()
        last_score = None
        if latest_attempt:
            last_score = latest_attempt.teacher_score if latest_attempt.teacher_score is not None else latest_attempt.score

        active_alert = alerts_by_student.get(stu.id)
        if active_alert:
            risk_level = active_alert.risk_level
            alert_reason = active_alert.alert_reason
            alert_obs = active_alert.observations or ""
        else:
            if (last_score is not None and last_score < 40.0) or absences >= 3:
                risk_level = "critico"
                alert_reason = "ausentismo_reiterado" if absences >= 3 else "dificultad_evaluativa"
            elif (last_score is not None and last_score < 60.0) or absences == 2:
                risk_level = "medio"
                alert_reason = "atencion_preventiva"
            else:
                risk_level = "bajo"
                alert_reason = "trayectoria_regular"
            alert_obs = ""

        student_stats.append({
            "student_id": stu.id,
            "full_name": stu.full_name,
            "dni_legajo": stu.dni_legajo or "",
            "email": stu.email,
            "total_classes": total_sessions,
            "presents": presents,
            "absences": absences,
            "justified": justified,
            "last_score": round(last_score, 1) if last_score is not None else None,
            "risk_level": risk_level,
            "alert_reason": alert_reason,
            "observations": alert_obs
        })

    order_map = {"critico": 0, "medio": 1, "bajo": 2}
    student_stats.sort(key=lambda s: (order_map.get(s["risk_level"], 3), s["full_name"]))

    summary = {
        "total_students": len(student_stats),
        "critical_count": sum(1 for s in student_stats if s["risk_level"] == "critico"),
        "medium_count": sum(1 for s in student_stats if s["risk_level"] == "medio"),
        "regular_count": sum(1 for s in student_stats if s["risk_level"] == "bajo")
    }

    return {
        "summary": summary,
        "students": student_stats
    }


@app.post("/api/v2/teacher/continuity/alert")
def create_or_update_alert(
    payload: PedagogicalAlertCreatePayload,
    db: Session = Depends(get_db)
):
    """Crea o actualiza una alerta de continuidad pedagógica para un alumno."""
    alert = db.query(PedagogicalAlert).filter(
        PedagogicalAlert.student_id == payload.student_id,
        PedagogicalAlert.teacher_assignment_id == payload.teacher_assignment_id
    ).first()

    if not alert:
        alert = PedagogicalAlert(
            student_id=payload.student_id,
            teacher_assignment_id=payload.teacher_assignment_id,
            risk_level=payload.risk_level,
            alert_reason=payload.alert_reason,
            observations=payload.observations,
            status=payload.status
        )
        db.add(alert)
    else:
        alert.risk_level = payload.risk_level
        alert.alert_reason = payload.alert_reason
        alert.observations = payload.observations
        alert.status = payload.status

    db.commit()
    return {"status": "success", "message": "Alerta de continuidad registrada"}


@app.get("/api/v2/teacher/planning")
def get_teacher_planning(
    assignment_id: int = Query(...),
    db: Session = Depends(get_db)
):
    """
    Retorna la planificación anual de la cátedra con sus unidades temáticas,
    bibliografía y el cálculo real de avance temático contrastado con las clases dictadas.
    """
    assignment = db.query(TeacherAssignment).filter(TeacherAssignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Asignación docente no encontrada")

    subj_name = assignment.subject.name if assignment.subject else "Materia"

    materials = db.query(CurriculumMaterial).filter(
        CurriculumMaterial.subject.ilike(f"%{subj_name[:15]}%")
    ).all()

    sessions = db.query(ClassSession).filter(ClassSession.teacher_assignment_id == assignment_id).all()
    completed_sessions = [s for s in sessions if (s.status or "").lower() == "dictada"]
    planned_sessions = [s for s in sessions if (s.status or "").lower() != "dictada"]

    total_units = len(materials)
    target_classes = 16 if total_units > 0 else 0
    progress_pct = min(100, round((len(completed_sessions) / target_classes) * 100)) if target_classes > 0 and len(completed_sessions) > 0 else 0

    units_data = []
    for idx, m in enumerate(materials):
        is_completed = idx < len(completed_sessions)
        units_data.append({
            "id": m.id,
            "unit": m.unit,
            "unit_number": idx + 1,
            "title": m.topic_title,
            "topic_title": m.topic_title,
            "thematic_content": m.thematic_content or "",
            "contents": m.thematic_content or "",
            "bibliography": m.bibliography or "",
            "hours": 16,
            "completed": is_completed,
            "status": "Completada" if is_completed else ("En curso" if idx == len(completed_sessions) else "Pendiente")
        })

    return {
        "subject_name": subj_name,
        "commission": assignment.commission,
        "total_units": total_units,
        "total_sessions": target_classes,
        "completed_sessions": len(completed_sessions),
        "classes_completed": len(completed_sessions),
        "classes_planned": len(planned_sessions),
        "target_classes_annual": target_classes,
        "progress_pct": progress_pct,
        "progress_percentage": progress_pct,
        "units": units_data
    }


@app.get("/api/v2/teacher/workload")
def get_teacher_workload(
    db: Session = Depends(get_db)
):
    """
    Retorna la ficha académica del docente, horas semanales estimadas,
    comisiones a cargo y métricas de desempeño pedagógico.
    """
    teacher = _get_or_create_default_teacher(db)
    if not teacher:
        return {
            "teacher": {
                "id": 0,
                "full_name": "Sin docente activo",
                "email": "",
                "dni_legajo": "",
                "legajo": "",
                "role_title": "Docente",
                "department": "Universidad Nacional de Moreno"
            },
            "stats": {"active_courses": 0, "total_students": 0, "weekly_hours": 0, "activities_created": 0, "attempts_evaluated": 0},
            "metrics": {"active_courses": 0, "total_students": 0, "weekly_hours": 0, "activities_created": 0, "attempts_evaluated": 0},
            "courses": []
        }

    assignments = db.query(TeacherAssignment).filter(TeacherAssignment.user_id == teacher.id).all()

    courses_list = []
    total_students_count = 0
    total_hours_weekly = 0

    for a in assignments:
        subj = a.subject
        enr_count = db.query(SubjectEnrollment).filter(
            SubjectEnrollment.subject_id == a.subject_id,
            SubjectEnrollment.commission == a.commission
        ).count()
        total_students_count += enr_count
        hours = 4
        total_hours_weekly += hours

        courses_list.append({
            "assignment_id": a.id,
            "subject_name": subj.name if subj else "Materia",
            "subject_code": subj.code if subj else "",
            "commission": a.commission,
            "role_in_subject": a.role_in_subject,
            "students_count": enr_count,
            "enrolled_count": enr_count,
            "weekly_hours": hours,
            "status": "Activa"
        })

    activities_created = db.query(EducationalActivity).count()
    attempts_evaluated = db.query(StudentAttempt).count()

    stats_obj = {
        "active_courses": len(courses_list),
        "total_students": total_students_count,
        "weekly_hours": total_hours_weekly,
        "activities_created": activities_created,
        "attempts_evaluated": attempts_evaluated
    }

    return {
        "teacher": {
            "id": teacher.id,
            "full_name": teacher.full_name,
            "email": teacher.email,
            "dni_legajo": teacher.dni_legajo or "DOC-UNM",
            "legajo": teacher.dni_legajo or "DOC-UNM",
            "role_title": "Profesor Titular de Cátedra",
            "department": "Departamento de Ciencias Aplicadas y Tecnología"
        },
        "stats": stats_obj,
        "metrics": stats_obj,
        "courses": courses_list
    }


@app.get("/api/v2/teacher/announcements")
def get_teacher_announcements(
    assignment_id: int = Query(...),
    db: Session = Depends(get_db)
):
    """Lista los comunicados de cátedra de la comisión."""
    announcements = db.query(CourseAnnouncement).filter(
        CourseAnnouncement.teacher_assignment_id == assignment_id
    ).order_by(CourseAnnouncement.created_at.desc()).all()

    return [
        {
            "id": a.id,
            "title": a.title,
            "body": a.body,
            "is_urgent": a.is_urgent,
            "created_at": a.created_at.strftime("%d/%m/%Y %H:%M") if a.created_at else ""
        }
        for a in announcements
    ]


@app.post("/api/v2/teacher/announcements")
def create_teacher_announcement(
    payload: CourseAnnouncementCreatePayload,
    db: Session = Depends(get_db)
):
    """Publica un nuevo comunicado en el tablón de la comisión."""
    ann = CourseAnnouncement(
        teacher_assignment_id=payload.teacher_assignment_id,
        title=payload.title.strip(),
        body=payload.body.strip(),
        is_urgent=payload.is_urgent
    )
    db.add(ann)
    db.commit()
    db.refresh(ann)
    return {"status": "success", "id": ann.id, "message": "Comunicado publicado"}


@app.get("/api/v2/teacher/academic-periods")
def get_academic_periods(
    db: Session = Depends(get_db)
):
    """Retorna los períodos académicos del ciclo lectivo 2026."""
    periods = db.query(AcademicPeriod).filter(AcademicPeriod.academic_year == 2026).all()
    if not periods:
        sample_periods = [
            ("1° Cuatrimestre 2026", "2026-03-16", "2026-07-04", "cuatrimestre", "en_curso"),
            ("Receso Académico Invernal", "2026-07-13", "2026-07-25", "receso", "proximo"),
            ("Turno Exámenes Finales Julio/Agosto", "2026-07-27", "2026-08-08", "examen", "proximo"),
            ("2° Cuatrimestre 2026", "2026-08-18", "2026-11-28", "cuatrimestre", "proximo"),
            ("Turno Exámenes Finales Diciembre", "2026-12-01", "2026-12-19", "examen", "proximo")
        ]
        for name, start, end, p_type, status in sample_periods:
            p = AcademicPeriod(
                academic_year=2026,
                name=name,
                start_date=start,
                end_date=end,
                period_type=p_type,
                status=status
            )
            db.add(p)
        db.commit()
        periods = db.query(AcademicPeriod).filter(AcademicPeriod.academic_year == 2026).all()

    return [
        {
            "id": p.id,
            "name": p.name,
            "start_date": p.start_date,
            "end_date": p.end_date,
            "period_type": p.period_type,
            "status": p.status
        }
        for p in periods
    ]


# ==============================================================================
# ENDPOINTS: REPORTE INTEGRADO DE PRUEBAS Y SUGERENCIAS DE MEJORA
# ==============================================================================
class FeedbackNotePayload(BaseModel):
    tester_name: str = Field("Evaluador UNM", max_length=120)
    category: str = Field("mejora", max_length=40)
    priority: str = Field("media", max_length=20)
    page_context: str = Field("Consola", max_length=120)
    active_tab: str = Field("", max_length=120)
    active_role: str = Field("", max_length=80)
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(..., min_length=2, max_length=4000)


@app.get("/api/feedback/notes")
def list_feedback_notes():
    return {"notes": feedback_store.list_notes()}


@app.post("/api/feedback/notes")
def create_feedback_note(payload: FeedbackNotePayload):
    note = feedback_store.add_note(
        tester_name=payload.tester_name,
        category=payload.category,
        priority=payload.priority,
        page_context=payload.page_context,
        active_tab=payload.active_tab,
        active_role=payload.active_role,
        title=payload.title,
        description=payload.description,
    )
    return {"status": "ok", "note": note}


@app.delete("/api/feedback/notes/{note_id}")
def delete_feedback_note(note_id: int):
    deleted = feedback_store.delete_note(note_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Nota no encontrada")
    return {"status": "deleted", "id": note_id}


@app.get("/api/feedback/export")
def export_feedback_report(format: str = Query("docx", pattern="^(docx|txt|json)$")):
    if format == "json":
        return JSONResponse(
            content={"notes": feedback_store.list_notes()},
            headers={"Content-Disposition": 'attachment; filename="Reporte_Pruebas_APIA.json"'},
        )
    if format == "docx":
        docx_bytes = feedback_store.build_docx_report()
        if docx_bytes:
            return Response(
                content=docx_bytes,
                media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                headers={"Content-Disposition": 'attachment; filename="Reporte_Pruebas_APIA.docx"'},
            )
    txt_report = feedback_store.build_txt_report()
    return Response(
        content=txt_report.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="Reporte_Pruebas_APIA.txt"'},
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
