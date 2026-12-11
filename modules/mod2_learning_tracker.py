import logging
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func
from storage.models import StudentAttempt, EducationalActivity

logger = logging.getLogger("Module2_LearningTracker")


class LearningTracker:
    """
    Función 2: Tracker de aprendizaje y adquisición de conocimientos.
    Mantiene un registro longitudinal del progreso del estudiante, evaluando
    curva de aprendizaje, ganancia cognitiva y correlación tiempo-desempeño.
    """

    def record_attempt(
        self,
        db: Session,
        activity_id: int,
        student_id: str,
        student_name: str,
        response_time_ms: int,
        score: float,
        interaction_log: List[Dict[str, Any]],
        socratic_feedback: str = "",
        submission_payload: Optional[Dict[str, Any]] = None
    ) -> StudentAttempt:
        """Registra un nuevo intento y computa el incremento longitudinal de aprendizaje."""
        previous_attempts = db.query(StudentAttempt).filter(
            StudentAttempt.student_id == student_id,
            StudentAttempt.activity_id == activity_id
        ).order_by(StudentAttempt.created_at.desc()).all()

        if previous_attempts:
            baseline_score = previous_attempts[-1].score
            learning_gain = round(score - baseline_score, 2)
        else:
            learning_gain = round(score, 2)

        attempt = StudentAttempt(
            activity_id=activity_id,
            student_id=student_id,
            student_name=student_name,
            response_time_ms=response_time_ms,
            score=score,
            interaction_log=interaction_log,
            socratic_feedback=socratic_feedback,
            submission_payload=submission_payload or {},
            learning_gain=learning_gain,
            evaluation_status="submitted"
        )
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
        return attempt

    def get_student_trajectory(self, db: Session, student_id: str) -> Dict[str, Any]:
        """Calcula la curva de maestría longitudinal del estudiante."""
        attempts = db.query(StudentAttempt).join(EducationalActivity).filter(
            StudentAttempt.student_id == student_id
        ).order_by(StudentAttempt.created_at.asc()).all()

        if not attempts:
            return {
                "student_id": student_id,
                "total_attempts": 0,
                "average_score": 0.0,
                "mastery_trend": "Sin datos suficientes",
                "timeline": []
            }

        scores = [att.score for att in attempts]
        avg_score = round(sum(scores) / len(scores), 2)
        total_time_ms = sum(att.response_time_ms for att in attempts)

        # Análisis de tendencia simple
        trend = "Estable"
        if len(scores) >= 2:
            delta = scores[-1] - scores[0]
            if delta > 10:
                trend = "En ascenso positivo (+)"
            elif delta < -10:
                trend = "En descenso (-)"

        timeline = [
            {
                "attempt_id": att.id,
                "activity_id": att.activity_id,
                "score": att.score,
                "time_sec": round(att.response_time_ms / 1000, 2),
                "gain": att.learning_gain,
                "timestamp": att.created_at.isoformat() if att.created_at else None
            }
            for att in attempts
        ]

        return {
            "student_id": student_id,
            "student_name": attempts[-1].student_name,
            "total_attempts": len(attempts),
            "average_score": avg_score,
            "total_time_seconds": round(total_time_ms / 1000, 1),
            "mastery_trend": trend,
            "timeline": timeline
        }


# Instancia singleton
mod2_tracker = LearningTracker()
