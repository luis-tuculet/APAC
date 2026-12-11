import os
import hmac
import json
import base64
import hashlib
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, Optional

SECRET_KEY = os.environ.get("TUTOR_JWT_SECRET") or "unm_tutor_v2_super_secret_jwt_key_2026"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 12

ROLE_TIER_MAP = {
    "admin": "admin",
    "rectorate": "admin",
    "rectorado": "admin",
    "dean": "dean",
    "department": "dean",
    "departamento": "dean",
    "faculty": "dean",
    "facultad": "dean",
    "epistemic_coordinator": "epistemic_coordinator",
    "coordinador_epistemico": "epistemic_coordinator",
    "coordinador epistémico": "epistemic_coordinator",
    "epistemic_area": "epistemic_coordinator",
    "area_epistemica": "epistemic_coordinator",
    "coordinator": "coordinator",
    "coordinador": "coordinator",
    "career": "coordinator",
    "carrera": "coordinator",
    "teacher": "teacher",
    "docente": "teacher",
    "student": "student",
    "estudiante": "student"
}


def canonicalize_role(role: Optional[str]) -> str:
    """Mapea cualquier variante o alias de rol a su nivel jerárquico canónico."""
    if not role:
        return "user"
    clean = str(role).strip().lower()
    return ROLE_TIER_MAP.get(clean, clean)


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _b64_decode(data_str: str) -> bytes:
    padding = "=" * (4 - (len(data_str) % 4)) if (len(data_str) % 4) != 0 else ""
    return base64.urlsafe_b64decode(data_str + padding)


def create_jwt_token(payload: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Genera un token JWT (HS256) estándar sin dependencias externas."""
    header = {"alg": ALGORITHM, "typ": "JWT"}
    exp = datetime.now(timezone.utc) + (expires_delta or timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS))
    
    to_encode = payload.copy()
    to_encode["exp"] = int(exp.timestamp())
    to_encode["iat"] = int(datetime.now(timezone.utc).timestamp())

    header_b64 = _b64_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64_encode(json.dumps(to_encode, separators=(",", ":")).encode("utf-8"))
    
    message = f"{header_b64}.{payload_b64}".encode("utf-8")
    signature = hmac.new(SECRET_KEY.encode("utf-8"), message, hashlib.sha256).digest()
    sig_b64 = _b64_encode(signature)

    return f"{header_b64}.{payload_b64}.{sig_b64}"


def verify_jwt_token(token: str) -> Optional[Dict[str, Any]]:
    """Verifica la validez y firma de un token JWT."""
    try:
        parts = token.strip().split(".")
        if len(parts) != 3:
            return None

        header_b64, payload_b64, sig_b64 = parts
        message = f"{header_b64}.{payload_b64}".encode("utf-8")
        expected_sig = hmac.new(SECRET_KEY.encode("utf-8"), message, hashlib.sha256).digest()
        actual_sig = _b64_decode(sig_b64)

        if not hmac.compare_digest(expected_sig, actual_sig):
            return None

        payload = json.loads(_b64_decode(payload_b64).decode("utf-8"))
        if "exp" in payload and payload["exp"] < datetime.now(timezone.utc).timestamp():
            return None  # Expirado

        return payload
    except Exception:
        return None
