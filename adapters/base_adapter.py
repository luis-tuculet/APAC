from abc import ABC, abstractmethod
from typing import Dict, Any, List, Optional


class BaseDataAdapter(ABC):
    """
    Contrato de interfaz para la persistencia y sincronización de datos.
    Permite intercambiar limpiamente el almacenamiento local (SQLite en notebook)
    por el backend del campus Moodle 5.x sin modificar los 5 módulos centrales.
    """

    @abstractmethod
    def get_course_context(self, course_id: int) -> Optional[Dict[str, Any]]:
        """Recupera el contexto pedagógico del curso."""
        pass

    @abstractmethod
    def list_activities(self, course_id: int) -> List[Dict[str, Any]]:
        """Lista las actividades educativas disponibles."""
        pass

    @abstractmethod
    def save_attempt(self, attempt_data: Dict[str, Any]) -> Dict[str, Any]:
        """Registra un intento y telemetría de estudiante."""
        pass

    @abstractmethod
    def sync_grades(self, course_id: int, activity_id: int) -> Dict[str, Any]:
        """Sincroniza calificaciones hacia el libro de calificaciones (gradebook)."""
        pass
