import logging
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session
from adapters.base_adapter import BaseDataAdapter
from storage.database import SessionLocal
from storage.models import CourseContext, EducationalActivity, StudentAttempt

logger = logging.getLogger("StandaloneAdapter")


class StandaloneAdapter(BaseDataAdapter):
    """
    Adaptador para ejecución Standalone en Notebook estándar.
    Almacena directamente en la base SQLite local de alta velocidad.
    """

    def __init__(self, db_session: Optional[Session] = None):
        self._db = db_session

    def _get_session(self) -> Session:
        return self._db if self._db else SessionLocal()

    def get_course_context(self, course_id: int) -> Optional[Dict[str, Any]]:
        db = self._get_session()
        try:
            course = db.query(CourseContext).filter(CourseContext.id == course_id).first()
            if not course:
                return None
            return {
                "id": course.id,
                "fullname": course.fullname,
                "shortname": course.shortname,
                "summary": course.summary,
                "category_name": course.category_name,
                "moodle_course_id": course.moodle_course_id
            }
        finally:
            if not self._db:
                db.close()

    def list_activities(self, course_id: int) -> List[Dict[str, Any]]:
        db = self._get_session()
        try:
            activities = db.query(EducationalActivity).filter(
                EducationalActivity.course_id == course_id,
                EducationalActivity.is_published.is_(True)
            ).all()
            return [
                {
                    "id": act.id,
                    "title": act.title,
                    "activity_type": act.activity_type,
                    "competencies": act.competencies_tags,
                    "calibration": act.pedagogical_calibration
                }
                for act in activities
            ]
        finally:
            if not self._db:
                db.close()

    def save_attempt(self, attempt_data: Dict[str, Any]) -> Dict[str, Any]:
        db = self._get_session()
        try:
            attempt = StudentAttempt(
                activity_id=attempt_data["activity_id"],
                student_id=attempt_data["student_id"],
                student_name=attempt_data.get("student_name", "Estudiante"),
                response_time_ms=attempt_data.get("response_time_ms", 0),
                score=attempt_data.get("score", 0.0),
                interaction_log=attempt_data.get("interaction_log", []),
                socratic_feedback=attempt_data.get("socratic_feedback", ""),
                learning_gain=attempt_data.get("learning_gain", 0.0)
            )
            db.add(attempt)
            db.commit()
            db.refresh(attempt)
            return {
                "id": attempt.id,
                "status": "persisted_locally",
                "score": attempt.score,
                "learning_gain": attempt.learning_gain
            }
        finally:
            if not self._db:
                db.close()

    def sync_grades(self, course_id: int, activity_id: int) -> Dict[str, Any]:
        # En modo standalone, las notas ya están disponibles en SQLite
        return {
            "mode": "standalone",
            "message": "Calificaciones consolidadas localmente en SQLite sin requerir llamada de red."
        }
