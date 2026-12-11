import logging
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session
from core.llm_router import llm_router
from core.pedagogical_prompts import SYSTEM_SOCRATIC_TUTOR

logger = logging.getLogger("Module3_SocraticTutor")


class SocraticTutor:
    """
    Función 3: Motor de avisos, mentorías socráticas y tutorías adaptativas.
    Actúa en tiempo real ante errores de cálculo, dudas o tiempos muertos del estudiante,
    sin revelar jamás la solución final de forma directa.
    """

    async def get_adaptive_guidance(
        self,
        student_input: float,
        expected_value: float,
        tolerance: float,
        current_parameters: Dict[str, float],
        attempt_number: int,
        student_name: str = "Estudiante",
        db: Optional[Session] = None,
        teacher_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Genera intervención socrática según el error o nivel de ayuda requerido."""
        error_margin = abs(student_input - expected_value)
        is_correct = error_margin <= tolerance

        if is_correct:
            return {
                "intervention_type": "praise",
                "socratic_message": f"¡Excelente razonamiento, {student_name}! Tu cálculo de {student_input} coincide con la física del problema.",
                "suggested_action": "Modifica la altura de la vara o la hora solar para comprobar si tu fórmula sigue siendo válida bajo nuevos parámetros.",
                "encouragement": "Has dominado la relación de semejanza y proporciones trigonométricas."
            }

        # Detección heurística rápida de sesgos frecuentes
        ratio_inverted = False
        try:
            sombra_vara = current_parameters.get("sombra_vara", 1.0)
            altura_vara = current_parameters.get("altura_vara", 1.0)
            sombra_torre = current_parameters.get("sombra_torre", 1.0)
            inverted_val = sombra_torre * (sombra_vara / altura_vara)
            if abs(student_input - inverted_val) <= tolerance * 2:
                ratio_inverted = True
        except Exception:
            pass

        user_prompt = f"""El estudiante {student_name} introdujo la respuesta {student_input}, pero el valor esperado es {expected_value} (tolerancia: {tolerance}).
Parámetros actuales de la simulación: {current_parameters}
Número de intento: {attempt_number}
¿Invirtió la razón geométrica?: {'SÍ (calculó sombra/altura en lugar de altura/sombra)' if ratio_inverted else 'NO detectado'}.
Genera una intervención socrática guiada."""

        response = await llm_router.generate_response(
            system_prompt=SYSTEM_SOCRATIC_TUTOR,
            user_prompt=user_prompt,
            preferred_provider="gemini",
            db=db,
            teacher_id=teacher_id,
            json_output=True,
            temperature=0.3
        )

        return response


# Instancia singleton
mod3_tutor = SocraticTutor()
