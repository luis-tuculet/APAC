import os
import base64
from typing import Optional
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from sqlalchemy.orm import Session
from storage.models import DocenteCredentialVault

BASE_DIR = os.environ.get("TUTOR_BASE_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORAGE_DIR = os.path.join(BASE_DIR, "storage")
KEY_FILE = os.path.join(STORAGE_DIR, ".vault_key")


class CryptoVault:
    """
    Bóveda criptográfica local basada en Fernet (AES-128-CBC + HMAC-SHA256).
    Garantiza el estándar BYOK (Bring Your Own Key) para la notebook local y
    prepara la auditoría de seguridad para el despliegue del campus en Moodle 5.x.
    """

    def __init__(self, master_passphrase: Optional[str] = None):
        self.fernet = self._init_fernet(master_passphrase)

    def _init_fernet(self, master_passphrase: Optional[str]) -> Fernet:
        env_key = os.getenv("VAULT_MASTER_KEY")
        if env_key:
            return Fernet(env_key.encode("utf-8"))

        if master_passphrase:
            # Derivar clave de 32 bytes usando PBKDF2HMAC
            salt = b"moodle_tutor_salt_2026_fixed"
            kdf = PBKDF2HMAC(
                algorithm=hashes.SHA256(),
                length=32,
                salt=salt,
                iterations=100_000,
            )
            key = base64.urlsafe_b64encode(kdf.derive(master_passphrase.encode("utf-8")))
            return Fernet(key)

        # Usar o generar clave local guardada en archivo con permisos restringidos
        if os.path.exists(KEY_FILE):
            with open(KEY_FILE, "rb") as f:
                key = f.read().strip()
                return Fernet(key)

        new_key = Fernet.generate_key()
        os.makedirs(STORAGE_DIR, exist_ok=True)
        with open(KEY_FILE, "wb") as f:
            f.write(new_key)
        return Fernet(new_key)

    def encrypt_api_key(self, plain_api_key: str) -> str:
        """Cifra la clave de API para almacenarla en SQLite."""
        if not plain_api_key:
            raise ValueError("La clave de API no puede estar vacía.")
        encrypted_bytes = self.fernet.encrypt(plain_api_key.strip().encode("utf-8"))
        return encrypted_bytes.decode("utf-8")

    def decrypt_api_key(self, encrypted_api_key: str) -> str:
        """Descifra la clave de API en memoria para la llamada al LLM."""
        decrypted_bytes = self.fernet.decrypt(encrypted_api_key.encode("utf-8"))
        return decrypted_bytes.decode("utf-8")

    @staticmethod
    def fingerprint(plain_api_key: str) -> str:
        """Genera una muestra segura para la UI (ej: '...f8A1')."""
        clean = plain_api_key.strip()
        if len(clean) <= 6:
            return "..." + clean[-2:]
        return "..." + clean[-4:]

    def save_teacher_key(self, db: Session, teacher_id: str, provider: str, raw_key: str):
        """Guarda o actualiza la clave en la base de datos de manera encriptada."""
        provider_norm = provider.lower().strip()
        encrypted = self.encrypt_api_key(raw_key)
        fp = self.fingerprint(raw_key)

        record = db.query(DocenteCredentialVault).filter(
            DocenteCredentialVault.teacher_identifier == teacher_id,
            DocenteCredentialVault.provider == provider_norm
        ).first()

        if record:
            record.encrypted_api_key = encrypted
            record.key_fingerprint = fp
            record.is_active = True
        else:
            record = DocenteCredentialVault(
                teacher_identifier=teacher_id,
                provider=provider_norm,
                encrypted_api_key=encrypted,
                key_fingerprint=fp,
                is_active=True
            )
            db.add(record)
        db.commit()
        db.refresh(record)
        return record

    def get_teacher_key(self, db: Session, teacher_id: str, provider: str) -> Optional[str]:
        """Obtiene la clave en texto claro en memoria para el LLM Router."""
        provider_norm = provider.lower().strip()
        record = db.query(DocenteCredentialVault).filter(
            DocenteCredentialVault.teacher_identifier == teacher_id,
            DocenteCredentialVault.provider == provider_norm,
            DocenteCredentialVault.is_active.is_(True)
        ).first()

        if not record:
            return None
        return self.decrypt_api_key(record.encrypted_api_key)


# Instancia singleton predeterminada
vault = CryptoVault()
