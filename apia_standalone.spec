# -*- mode: python ; coding: utf-8 -*-
import os

block_cipher = None

datas = [
    ('ui', 'ui'),
]

# Incluir la base de datos SQLite actual precargada (carreras, materias, áreas, usuarios)
if os.path.exists('storage/tutor.db') and os.path.getsize('storage/tutor.db') > 0:
    datas.append(('storage/tutor.db', 'storage'))
if os.path.exists('storage/.vault_key'):
    datas.append(('storage/.vault_key', 'storage'))

hidden_imports = [
    'uvicorn',
    'uvicorn.logging',
    'uvicorn.loops',
    'uvicorn.loops.auto',
    'uvicorn.loops.asyncio',
    'uvicorn.protocols',
    'uvicorn.protocols.http',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.http.h11_impl',
    'uvicorn.protocols.websockets',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.lifespan',
    'uvicorn.lifespan.on',
    'uvicorn.lifespan.off',
    'fastapi',
    'fastapi.staticfiles',
    'fastapi.responses',
    'fastapi.middleware.cors',
    'starlette',
    'starlette.staticfiles',
    'pydantic',
    'sqlalchemy',
    'sqlalchemy.dialects.sqlite',
    'cryptography',
    'cryptography.fernet',
    'google.genai',
    'groq',
    'httpx',
    'sqlite3',
    'multiprocessing',
    'docx',
    'core.rag_engine',
    'core.feedback_store',
    'core.crypto_vault',
    'core.llm_router',
    'core.auth',
    'core.prompt_governance',
    'core.syllabus_parser',
    'core.scenario_calibrator',
    'core.pedagogical_synthesizer',
    'core.pedagogical_prompts',
    'core.discipline_detector',
    'modules.mod1_problem_sim_generator',
    'modules.mod2_learning_tracker',
    'modules.mod3_socratic_tutor',
    'modules.mod4_pedagogical_evaluator',
    'modules.mod5_dual_analytics',
    'adapters.web_search_adapter',
    'adapters.standalone_adapter',
    'adapters.moodle_api_client',
    'storage.database',
    'storage.models',
]

icon_file = 'ui/apia_unm.ico' if os.path.exists('ui/apia_unm.ico') else None

a = Analysis(
    ['tutor_launcher.py'],
    pathex=['.'],
    binaries=[],
    datas=datas,
    hiddenimports=hidden_imports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        'tkinter', 'matplotlib', 'torch', 'torchvision', 'torchaudio',
        'chromadb', 'sentence_transformers', 'transformers', 'onnxruntime',
        'scipy', 'numpy', 'pandas', 'pytest', 'IPython', 'jupyter',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='APIA_UNM',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=icon_file,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='APIA_UNM_Portable',
)
