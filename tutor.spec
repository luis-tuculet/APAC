# -*- mode: python ; coding: utf-8 -*-
import os
import sys
from PyInstaller.utils.hooks import collect_all

block_cipher = None

datas = [
    ('ui', 'ui'),
]

# Incluir base de datos inicial, vectorstore y caché offline de HuggingFace si existen
if os.path.exists('storage/tutor.db'):
    datas.append(('storage/tutor.db', 'storage'))
if os.path.exists('storage/.vault_key'):
    datas.append(('storage/.vault_key', 'storage'))
if os.path.exists('storage/chroma_db'):
    datas.append(('storage/chroma_db', 'storage/chroma_db'))
if os.path.exists('storage/hf_cache'):
    datas.append(('storage/hf_cache', 'storage/hf_cache'))

chroma_datas, chroma_binaries, chroma_hidden = collect_all('chromadb')
datas += chroma_datas

st_datas, st_binaries, st_hidden = collect_all('sentence_transformers')
datas += st_datas

hidden_imports = [
    'uvicorn',
    'uvicorn.logging',
    'uvicorn.loops',
    'uvicorn.loops.auto',
    'uvicorn.protocols',
    'uvicorn.protocols.http',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.http.h11_impl',
    'uvicorn.protocols.http.httptools_impl',
    'uvicorn.protocols.websockets',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.lifespan',
    'uvicorn.lifespan.on',
    'fastapi',
    'fastapi.staticfiles',
    'fastapi.responses',
    'fastapi.middleware.cors',
    'pydantic',
    'pydantic_settings',
    'sqlalchemy',
    'sqlalchemy.dialects.sqlite',
    'cryptography',
    'cryptography.fernet',
    'google.genai',
    'groq',
    'sqlite3',
    'multiprocessing',
    'scipy',
    'scipy.special',
    'torch',
] + chroma_hidden + st_hidden

a = Analysis(
    ['tutor_launcher.py'],
    pathex=['.'],
    binaries=chroma_binaries + st_binaries,
    datas=datas,
    hiddenimports=hidden_imports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib'],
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
    name='Tutor',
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
    icon=None
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='Tutor_Portable',
)
