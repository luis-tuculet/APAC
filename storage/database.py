import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

# Directorio de persistencia
BASE_DIR = os.environ.get("TUTOR_BASE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORAGE_DIR = os.path.join(BASE_DIR, "storage")
os.makedirs(STORAGE_DIR, exist_ok=True)

DB_PATH = os.path.join(STORAGE_DIR, "tutor.db")
SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH}")

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False} if SQLALCHEMY_DATABASE_URL.startswith("sqlite") else {},
    echo=False
)

# Forzar integridad referencial en SQLite
if SQLALCHEMY_DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")  # Optimización para concurrencia liviana
        cursor.execute("PRAGMA busy_timeout=15000") # Cola de reintento para evitar colisiones
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Generador de sesiones de base de datos para inyección de dependencias."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Crea todas las tablas si no existen y asegura migraciones livianas."""
    import storage.models  # noqa
    Base.metadata.create_all(bind=engine)
    if SQLALCHEMY_DATABASE_URL.startswith("sqlite"):
        try:
            with engine.connect() as conn:
                cursor = conn.connection.cursor()
                cursor.execute("PRAGMA table_info(educational_activities)")
                columns_act = [row[1] for row in cursor.fetchall()]
                if "allow_reattempts" not in columns_act:
                    cursor.execute("ALTER TABLE educational_activities ADD COLUMN allow_reattempts BOOLEAN DEFAULT 1")
                if "class_session_id" not in columns_act:
                    cursor.execute("ALTER TABLE educational_activities ADD COLUMN class_session_id INTEGER REFERENCES class_sessions(id)")
                if "created_by_role" not in columns_act:
                    cursor.execute("ALTER TABLE educational_activities ADD COLUMN created_by_role VARCHAR(50) DEFAULT 'teacher'")
                if "created_by_user_id" not in columns_act:
                    cursor.execute("ALTER TABLE educational_activities ADD COLUMN created_by_user_id INTEGER REFERENCES users(id)")
                if "scope_type" not in columns_act:
                    cursor.execute("ALTER TABLE educational_activities ADD COLUMN scope_type VARCHAR(50) DEFAULT 'class_session'")
                if "originating_policy_id" not in columns_act:
                    cursor.execute("ALTER TABLE educational_activities ADD COLUMN originating_policy_id INTEGER REFERENCES institutional_prompt_policies(id)")
                conn.connection.commit()

                cursor.execute("PRAGMA table_info(student_attempts)")
                columns_att = [row[1] for row in cursor.fetchall()]
                if "ai_score" not in columns_att:
                    cursor.execute("ALTER TABLE student_attempts ADD COLUMN ai_score FLOAT")
                if "ai_provider_used" not in columns_att:
                    cursor.execute("ALTER TABLE student_attempts ADD COLUMN ai_provider_used VARCHAR(50) DEFAULT 'heuristic'")
                if "teacher_score" not in columns_att:
                    cursor.execute("ALTER TABLE student_attempts ADD COLUMN teacher_score FLOAT")
                if "teacher_feedback" not in columns_att:
                    cursor.execute("ALTER TABLE student_attempts ADD COLUMN teacher_feedback TEXT")
                if "feedback_visibility_policy" not in columns_att:
                    cursor.execute("ALTER TABLE student_attempts ADD COLUMN feedback_visibility_policy VARCHAR(50) DEFAULT 'integral'")
                if "academic_year" not in columns_att:
                    cursor.execute("ALTER TABLE student_attempts ADD COLUMN academic_year INTEGER DEFAULT 2026")

                cursor.execute("PRAGMA table_info(departments)")
                columns_dept = [row[1] for row in cursor.fetchall()]
                if "institution_id" not in columns_dept:
                    cursor.execute("ALTER TABLE departments ADD COLUMN institution_id INTEGER REFERENCES institutions(id)")
                if "unit_type" not in columns_dept:
                    cursor.execute("ALTER TABLE departments ADD COLUMN unit_type VARCHAR(20) DEFAULT 'department'")

                cursor.execute("PRAGMA table_info(user_roles)")
                columns_ur = [row[1] for row in cursor.fetchall()]
                if "custom_title" not in columns_ur:
                    cursor.execute("ALTER TABLE user_roles ADD COLUMN custom_title VARCHAR(100)")
                if "epistemic_area_id" not in columns_ur:
                    cursor.execute("ALTER TABLE user_roles ADD COLUMN epistemic_area_id INTEGER REFERENCES epistemic_areas(id)")

                cursor.execute("PRAGMA table_info(institutional_prompt_policies)")
                columns_ipp = [row[1] for row in cursor.fetchall()]
                if "epistemic_area_id" not in columns_ipp:
                    cursor.execute("ALTER TABLE institutional_prompt_policies ADD COLUMN epistemic_area_id INTEGER REFERENCES epistemic_areas(id)")

                cursor.execute("PRAGMA table_info(subject_epistemic_areas)")
                columns_sea = [row[1] for row in cursor.fetchall()]
                if "is_primary" not in columns_sea:
                    cursor.execute("ALTER TABLE subject_epistemic_areas ADD COLUMN is_primary BOOLEAN DEFAULT 1")

                conn.connection.commit()
                cursor.close()
        except Exception as e:
            print(f"[Warning DB Migration]: {e}")
