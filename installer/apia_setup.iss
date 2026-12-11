; Script de Inno Setup 6 - APIA (Asistente Pedagógico con IA - UNM)
; Compilado con Python 32-bit (x86) para compatibilidad universal 100% en Windows x32 y x64
; Instalación por usuario (%LOCALAPPDATA%) -> NO requiere permisos de Administrador

#define MyAppName "APIA - Asistente Pedagógico IA (UNM)"
#define MyAppShortName "APIA_UNM"
#define MyAppVersion "2.1.0"
#define MyAppPublisher "Universidad Nacional de Moreno (UNM) · STIC"
#define MyAppExeName "APIA_UNM.exe"

[Setup]
AppId={{8D4F6C2B-31A9-4B5E-9A71-2E8C44F9012B}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\{#MyAppShortName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x86compatible
OutputDir=..\dist\release
OutputBaseFilename=APIA_UNM_Setup_Universal_x32_x64
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=..\ui\apia_unm.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
InfoBeforeFile=..\LEEME_Guia_Instalacion_y_Pruebas.txt

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el Escritorio"; GroupDescription: "Accesos directos adicionales:"; Flags: checkedonce

[Files]
Source: "..\dist\APIA_UNM_Portable\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LEEME_Guia_Instalacion_y_Pruebas.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"
Name: "{autoprograms}\Guía de Pruebas APIA"; Filename: "{app}\LEEME_Guia_Instalacion_y_Pruebas.txt"
Name: "{autodesktop}\APIA - Tutor IA UNM"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Iniciar APIA (Asistente Pedagógico IA) ahora"; Flags: nowait postinstall skipifsilent
