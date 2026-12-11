"""
Módulo de Gobernanza Jerárquica de Prompts Pedagógicos (Prompt Governance).
Implementa el Patrón 'Prompt Sandwich':
1. Capa Invariante Técnica (Contrato JSON, sanitización, seguridad no negociable).
2. Capa de Política Institucional Dinámica (Rectorado -> Decanato -> Coordinación -> Cátedra).
3. Capa de Ejecución y Rol Contextual.
"""
import logging
from typing import Optional, Dict, Any, List
from sqlalchemy.orm import Session
from datetime import datetime, timezone

from storage.models import (
    InstitutionalPromptPolicy, Department, Career, Subject, CareerSubject,
    SubjectEpistemicArea, EpistemicArea, User
)

logger = logging.getLogger("PromptGovernance")


class PromptGovernanceManager:
    """
    Gestiona la resolución en cascada y aplicación de directrices pedagógicas de la IA
    definidas por Rectores, Decanos y Coordinadores de Carrera.
    """

    def resolve_effective_policy(
        self,
        db: Session,
        prompt_target: str = "evaluation_builder",
        subject_id: Optional[int] = None,
        career_id: Optional[int] = None,
        department_id: Optional[int] = None,
        epistemic_area_id: Optional[int] = None
    ) -> Optional[InstitutionalPromptPolicy]:
        """
        Resuelve la política efectiva aplicando herencia en cascada:
        1. Nivel Cátedra / Asignatura (subject_id)
        2. Nivel Área Epistémica Transversal (epistemic_area_id o área primaria de la materia)
        3. Nivel Carrera (career_id o resuelta desde CareerSubject)
        4. Nivel Departamento / Facultad (department_id o resuelta desde Career)
        5. Nivel Universidad / Rectorado (scope_level='university')
        """
        if not db:
            return None

        # 1. Intentar nivel Cátedra / Asignatura
        if subject_id:
            policy = db.query(InstitutionalPromptPolicy).filter(
                InstitutionalPromptPolicy.prompt_target == prompt_target,
                InstitutionalPromptPolicy.scope_level == "subject",
                InstitutionalPromptPolicy.subject_id == subject_id,
                InstitutionalPromptPolicy.is_active == True
            ).order_by(InstitutionalPromptPolicy.version.desc()).first()
            if policy:
                logger.info(f"Política resuelta a nivel Cátedra (Subject ID: {subject_id}) - Versión {policy.version}")
                return policy

            # Inferir área epistémica primaria de la materia si no se pasó explícitamente
            if not epistemic_area_id:
                sea = db.query(SubjectEpistemicArea).filter(
                    SubjectEpistemicArea.subject_id == subject_id
                ).order_by(SubjectEpistemicArea.is_primary.desc(), SubjectEpistemicArea.weight.desc()).first()
                if sea:
                    epistemic_area_id = sea.epistemic_area_id

            # Si no se pasó career_id, intentar inferirlo de CareerSubject
            if not career_id:
                cs = db.query(CareerSubject).filter(CareerSubject.subject_id == subject_id).first()
                if cs:
                    career_id = cs.career_id

        # 2. Intentar nivel Área Epistémica (Coordinador Epistémico transversal)
        if epistemic_area_id:
            policy = db.query(InstitutionalPromptPolicy).filter(
                InstitutionalPromptPolicy.prompt_target == prompt_target,
                InstitutionalPromptPolicy.scope_level == "epistemic_area",
                InstitutionalPromptPolicy.epistemic_area_id == epistemic_area_id,
                InstitutionalPromptPolicy.is_active == True
            ).order_by(InstitutionalPromptPolicy.version.desc()).first()
            if policy:
                logger.info(f"Política resuelta a nivel Área Epistémica (Area ID: {epistemic_area_id}) - Versión {policy.version}")
                return policy

        # 2. Intentar nivel Carrera / Coordinación
        if career_id:
            policy = db.query(InstitutionalPromptPolicy).filter(
                InstitutionalPromptPolicy.prompt_target == prompt_target,
                InstitutionalPromptPolicy.scope_level == "career",
                InstitutionalPromptPolicy.career_id == career_id,
                InstitutionalPromptPolicy.is_active == True
            ).order_by(InstitutionalPromptPolicy.version.desc()).first()
            if policy:
                logger.info(f"Política resuelta a nivel Carrera (Career ID: {career_id}) - Versión {policy.version}")
                return policy

            # Si no se pasó department_id, intentar inferirlo de Career
            if not department_id:
                car = db.query(Career).filter(Career.id == career_id).first()
                if car and car.department_id:
                    department_id = car.department_id

        # 3. Intentar nivel Departamento / Decanato
        if department_id:
            policy = db.query(InstitutionalPromptPolicy).filter(
                InstitutionalPromptPolicy.prompt_target == prompt_target,
                InstitutionalPromptPolicy.scope_level == "department",
                InstitutionalPromptPolicy.department_id == department_id,
                InstitutionalPromptPolicy.is_active == True
            ).order_by(InstitutionalPromptPolicy.version.desc()).first()
            if policy:
                logger.info(f"Política resuelta a nivel Departamento (Dept ID: {department_id}) - Versión {policy.version}")
                return policy

        # 4. Intentar nivel Universidad / Rectorado
        policy = db.query(InstitutionalPromptPolicy).filter(
            InstitutionalPromptPolicy.prompt_target == prompt_target,
            InstitutionalPromptPolicy.scope_level == "university",
            InstitutionalPromptPolicy.is_active == True
        ).order_by(InstitutionalPromptPolicy.version.desc()).first()
        if policy:
            logger.info(f"Política resuelta a nivel Universidad / Rectorado - Versión {policy.version}")
            return policy

        return None

    def build_sandwich_system_prompt(
        self,
        base_system_prompt: str,
        effective_policy: Optional[InstitutionalPromptPolicy] = None,
        discipline_stream: Optional[str] = None
    ) -> str:
        """
        Inyecta las directrices de la política pedagógica en el System Prompt base
        utilizando el patrón Sándwich para asegurar que no se vulneren los contratos JSON.
        """
        if not effective_policy:
            return base_system_prompt

        policy_block = f"""
================================================================================
🏛️ POLÍTICA PEDAGÓGICA Y DIRECTRICES INSTITUCIONALES VIGENTES:
Nivel de Gobierno: {effective_policy.scope_level.upper()}
Título: {effective_policy.title}
Tono del Asistente/Tutor: {effective_policy.socratic_tone}
Nivel Bloom Mínimo Exigido: {effective_policy.bloom_minimum_level}

DIRECTRICES FORMATIVAS OBLIGATORIAS:
{effective_policy.pedagogical_guidelines}
================================================================================
"""
        # Insertar la política inmediatamente antes de la sección de especificación de formato de salida
        if "Salida en formato JSON" in base_system_prompt:
            parts = base_system_prompt.split("Salida en formato JSON", 1)
            return parts[0] + policy_block + "\nSalida en formato JSON" + parts[1]
        elif "Responde en formato JSON:" in base_system_prompt:
            parts = base_system_prompt.split("Responde en formato JSON:", 1)
            return parts[0] + policy_block + "\nResponde en formato JSON:" + parts[1]
        elif "Debes generar la herramienta según el formato solicitado" in base_system_prompt:
            parts = base_system_prompt.split("Debes generar la herramienta según el formato solicitado", 1)
            return parts[0] + policy_block + "\nDebes generar la herramienta según el formato solicitado" + parts[1]
        else:
            return base_system_prompt + "\n" + policy_block

    def upsert_policy(
        self,
        db: Session,
        prompt_target: str,
        scope_level: str,
        title: str,
        pedagogical_guidelines: str,
        socratic_tone: str = "rigorous_empathic",
        bloom_minimum_level: str = "Aplicar / Analizar",
        department_id: Optional[int] = None,
        epistemic_area_id: Optional[int] = None,
        career_id: Optional[int] = None,
        subject_id: Optional[int] = None,
        created_by_user_id: Optional[int] = None,
        evaluation_criteria_weights: Optional[Dict[str, Any]] = None
    ) -> InstitutionalPromptPolicy:
        """
        Crea una nueva versión de la política pedagógica para el alcance indicado,
        desactivando las versiones anteriores para mantener auditoría y trazabilidad histórica.
        """
        # Buscar última versión existente
        query = db.query(InstitutionalPromptPolicy).filter(
            InstitutionalPromptPolicy.prompt_target == prompt_target,
            InstitutionalPromptPolicy.scope_level == scope_level
        )
        if scope_level == "department":
            query = query.filter(InstitutionalPromptPolicy.department_id == department_id)
        elif scope_level == "epistemic_area":
            query = query.filter(InstitutionalPromptPolicy.epistemic_area_id == epistemic_area_id)
        elif scope_level == "career":
            query = query.filter(InstitutionalPromptPolicy.career_id == career_id)
        elif scope_level == "subject":
            query = query.filter(InstitutionalPromptPolicy.subject_id == subject_id)

        last_policy = query.order_by(InstitutionalPromptPolicy.version.desc()).first()
        new_version = (last_policy.version + 1) if last_policy else 1

        # Desactivar versión anterior
        if last_policy:
            last_policy.is_active = False

        # Crear nueva política activa
        new_policy = InstitutionalPromptPolicy(
            prompt_target=prompt_target,
            scope_level=scope_level,
            department_id=department_id,
            epistemic_area_id=epistemic_area_id,
            career_id=career_id,
            subject_id=subject_id,
            title=title,
            pedagogical_guidelines=pedagogical_guidelines,
            socratic_tone=socratic_tone,
            bloom_minimum_level=bloom_minimum_level,
            evaluation_criteria_weights=evaluation_criteria_weights or {},
            is_active=True,
            version=new_version,
            created_by_user_id=created_by_user_id,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc)
        )
        db.add(new_policy)
        db.commit()
        db.refresh(new_policy)
        logger.info(f"Nueva política pedagógica creada: ID={new_policy.id}, Scope={scope_level}, Versión={new_version}")
        return new_policy


# Instancia singleton
prompt_governance = PromptGovernanceManager()
