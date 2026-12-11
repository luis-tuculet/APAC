import os
import sys
import hashlib

# Agregar raíz al sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from storage.database import SessionLocal, init_db
from storage.models import (
    Institution, Department, Career, EpistemicArea, Subject, CareerSubject,
    SubjectEpistemicArea, User, UserRole, TeacherAssignment, StudentEnrollment,
    SubjectEnrollment, CourseContext, EducationalActivity, StudentAttempt, AttemptEpistemicScore,
    CurriculumMaterial, ActivitySubject, DocenteCredentialVault
)
from core.rag_engine import rag_engine


def hash_pw(plain: str) -> str:
    """Hash SHA-256 para credenciales."""
    return hashlib.sha256(plain.encode("utf-8")).hexdigest()


def clean_platform_for_testing():
    """
    Protocolo de Vaciado y Reinicio a Cero para Tutor V2 (conforme GEMINI.md):
    - Purga completa de la colección vectorial en ChromaDB.
    - Purga consistente en cascada en SQLite de intentos, actividades, materiales y estructura curricular de prueba.
    - Elimina todos los usuarios y roles de prueba, dejando únicamente el usuario Rectorado / Administrador.
    - Preserva la institución UNM lista para una carga de datos completa desde cero.
    """
    print("Iniciando Protocolo de Vaciado y Reinicio a Cero...")
    init_db()

    # 1. Purgar colección vectorial en ChromaDB
    try:
        rag_engine.clear_all()
        print("✅ Colección vectorial en ChromaDB purgada a cero.")
    except Exception as e:
        print(f"⚠️ Aviso en purga de ChromaDB: {e}")

    # 2. Vaciado en SQLite
    db = SessionLocal()
    try:
        # Purgar analíticas y evaluaciones
        db.query(AttemptEpistemicScore).delete()
        db.query(StudentAttempt).delete()
        db.query(ActivitySubject).delete()
        db.query(EducationalActivity).delete()
        db.query(CurriculumMaterial).delete()
        db.query(DocenteCredentialVault).delete()
        print("✅ Actividades, intentos de estudiantes, materiales y bóveda docente eliminados.")

        # Purgar inscripciones y asignaciones
        db.query(TeacherAssignment).delete()
        db.query(SubjectEnrollment).delete()
        db.query(StudentEnrollment).delete()
        print("✅ Asignaciones docentes e inscripciones estudiantiles eliminadas.")

        # Purgar planes de estudio y estructura curricular
        db.query(SubjectEpistemicArea).delete()
        db.query(CareerSubject).delete()
        db.query(Subject).delete()
        db.query(Career).delete()
        db.query(Department).delete()
        db.query(EpistemicArea).delete()
        db.query(CourseContext).delete()
        print("✅ Estructura académica de prueba eliminada (materias, carreras, departamentos, áreas epistémicas).")

        # Asegurar CourseContext institucional base
        base_course = CourseContext(
            id=1,
            fullname="Contexto Académico General UNM",
            shortname="UNM-GEN",
            summary="Curso institucional unificado para articulación curricular y actividades evaluativas",
            category_name="Institucional"
        )
        db.add(base_course)
        db.flush()

        # Asegurar Institución UNM
        inst = db.query(Institution).first()
        if not inst:
            inst = Institution(
                name="Universidad Nacional de Moreno",
                code="UNM",
                rector_name="Lic. Hugo Andrade"
            )
            db.add(inst)
            db.flush()
        else:
            inst.name = "Universidad Nacional de Moreno"
            inst.code = "UNM"
            inst.rector_name = "Lic. Hugo Andrade"

        # Limpiar usuarios y roles: dejar únicamente el Administrador Central / Rectorado
        admin_user = db.query(User).filter(User.email == "admin@unm.edu.ar").first()
        if not admin_user:
            admin_user = User(
                email="admin@unm.edu.ar",
                full_name="Lic. Roberto Administrador",
                hashed_password=hash_pw("admin123"),
                dni_legajo="ADM-001",
                is_active=True
            )
            db.add(admin_user)
            db.flush()
        else:
            admin_user.full_name = "Lic. Roberto Administrador"
            admin_user.hashed_password = hash_pw("admin123")
            admin_user.dni_legajo = "ADM-001"
            admin_user.is_active = True

        # Eliminar todos los roles existentes
        db.query(UserRole).delete()
        # Eliminar todos los otros usuarios
        db.query(User).filter(User.id != admin_user.id).delete()

        # Asignar rol rectorate limpio al admin
        admin_role = UserRole(
            user_id=admin_user.id,
            role="rectorate",
            custom_title="Rectorado / Administrador Central",
            department_id=None,
            career_id=None
        )
        db.add(admin_role)

        db.commit()
        print("✅ Base de datos limpia y lista para carga masiva inicial.")
        print(f"   - Institución activa: {inst.name} ({inst.code})")
        print(f"   - Usuario Administrador: {admin_user.email} (Rol: {admin_role.role} - '{admin_role.custom_title}')")
        print(f"   - Departamentos: 0")
        print(f"   - Carreras: 0")
        print(f"   - Materias: 0")
        print(f"   - Áreas epistémicas: 0")
        print(f"   - Actividades: 0")
        print(f"   - Intentos / Analíticas: 0")

    except Exception as e:
        db.rollback()
        print(f"❌ Error durante el vaciado de la plataforma: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    clean_platform_for_testing()
