import sys
import os
import time
import shutil
import socket
import threading
import webbrowser
import multiprocessing


def _is_dir_writable(path: str) -> bool:
    try:
        os.makedirs(path, exist_ok=True)
        probe = os.path.join(path, ".write_test_tmp")
        with open(probe, "w", encoding="utf-8") as f:
            f.write("ok")
        os.remove(probe)
        return True
    except Exception:
        return False


def _resolve_runtime_paths():
    """
    Resuelve el directorio de ejecución y el directorio escribible de datos.
    - En modo portable (pendrive / carpeta de usuario), guarda datos junto al .exe.
    - Si la carpeta de instalación no tiene permisos de escritura (p.ej. Program Files),
      migra automáticamente los datos iniciales a %LOCALAPPDATA%\\APIA_UNM.
    """
    if getattr(sys, "frozen", False):
        exe_dir = os.path.dirname(sys.executable)
        bundle_dir = getattr(sys, "_MEIPASS", exe_dir)
    else:
        exe_dir = os.path.dirname(os.path.abspath(__file__))
        bundle_dir = exe_dir

    candidate_storage = os.path.join(exe_dir, "storage")
    if _is_dir_writable(candidate_storage):
        base_dir = exe_dir
    else:
        local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
        base_dir = os.path.join(local_app, "APIA_UNM")
        os.makedirs(os.path.join(base_dir, "storage"), exist_ok=True)

    # Copiar base de datos inicial precargada si aún no existe en el directorio de datos
    target_storage = os.path.join(base_dir, "storage")
    os.makedirs(target_storage, exist_ok=True)
    seed_sources = [
        os.path.join(exe_dir, "storage"),
        os.path.join(bundle_dir, "storage"),
        os.path.join(exe_dir, "_internal", "storage"),
    ]
    for filename in ("tutor.db", ".vault_key", "rag_index.db"):
        dst = os.path.join(target_storage, filename)
        if not os.path.exists(dst) or (filename == "tutor.db" and os.path.getsize(dst) == 0):
            for src_dir in seed_sources:
                src = os.path.join(src_dir, filename)
                if os.path.exists(src) and os.path.abspath(src) != os.path.abspath(dst):
                    if filename != "tutor.db" or os.path.getsize(src) > 0:
                        try:
                            shutil.copy2(src, dst)
                            break
                        except Exception:
                            pass

    return exe_dir, base_dir


def _find_free_port(preferred: int = 8000, max_tries: int = 20) -> int:
    for port in range(preferred, preferred + max_tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return preferred


def open_browser_delayed(port: int):
    """Espera a que FastAPI responda (sin pasar por proxy de Windows) y abre el navegador."""
    import urllib.request

    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    backoffice_url = f"http://127.0.0.1:{port}/backoffice"
    for _ in range(50):
        time.sleep(0.4)
        try:
            with opener.open(backoffice_url, timeout=1.5) as resp:
                if resp.status == 200:
                    print(f"\n[OK] APIA activo. Abriendo navegador en {backoffice_url} ...")
                    webbrowser.open(backoffice_url)
                    break
        except Exception:
            pass


if __name__ == "__main__":
    multiprocessing.freeze_support()

    exe_dir, base_dir = _resolve_runtime_paths()
    os.environ["TUTOR_BASE_DIR"] = base_dir
    os.environ["NO_PROXY"] = "127.0.0.1,localhost"

    port = _find_free_port(8000)

    print("=" * 70)
    print("  APIA · Asistente Pedagógico con IA (Edición Standalone Universal)")
    print("  Universidad Nacional de Moreno (UNM) · Compatible x32 y x64")
    print("=" * 70)
    print(f"  [INFO] Carpeta de datos   : {os.path.join(base_dir, 'storage')}")
    print(f"  [INFO] Consola / Backoffice: http://127.0.0.1:{port}/backoffice")
    print(f"  [INFO] Bitácora Docente    : http://127.0.0.1:{port}/docente")
    print(f"  [INFO] Portal Estudiante   : http://127.0.0.1:{port}/estudiante")
    print("-" * 70)
    print("  [TIP] Usa el botón 'Reporte de Pruebas' (abajo a la izquierda) para")
    print("        anotar sugerencias y exportar el informe en Word (.docx).")
    print("  [!]   Deja esta ventana abierta mientras utilizas la aplicación.")
    print("        Cierra esta ventana cuando termines para detener el servidor.")
    print("=" * 70)

    threading.Thread(target=open_browser_delayed, args=(port,), daemon=True).start()

    import uvicorn
    from main import app

    uvicorn.run(
        app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )
