; VaiVarrer Setup - Inno Setup Script
; Requer: Inno Setup 6.x
; Compilar: iscc vaivarrer.iss

#define AppName "VaiVarrer"
#ifndef AppVersion
#define AppVersion "1.0.0"
#endif
#define AppPublisher "jauzin23"
#define AppURL "https://vaivarrer.jauzin23.com"
#define AppExeName "vaivarrer.exe"
#define BotExeName "vaivarrer-bot.exe"

[Setup]
AppId={{A1B2C3D4-E5F6-7890-ABCD-EF1234567890}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}
AppUpdatesURL={#AppURL}
DefaultDirName={localappdata}\VaiVarrer
DefaultGroupName={#AppName}
AllowNoIcons=yes
PrivilegesRequired=lowest
OutputDir=Output
OutputBaseFilename=VaiVarrer-Setup-{#AppVersion}
SetupIconFile=..\build\windows\icon.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
MinVersion=10.0.15063
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=force
RestartApplications=yes
VersionInfoProductVersion={#AppVersion}
VersionInfoTextVersion={#AppVersion}

[Languages]
Name: "portuguese"; MessagesFile: "compiler:Languages\Portuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; Aplicação principal autocontida (Wails Desktop UI com bot integrado via embed)
; NOTA: O bot já está 100% embutido dentro de vaivarrer.exe via go:embed e é extraído em tempo de execução.
; Empacotar vaivarrer-bot.exe novamente duplicava o tamanho do instalador desnecessariamente.
Source: "..\build\bin\{#AppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\backend\bot\bin\vaivarrer-bot\*"; DestDir: "{app}\bin"; Flags: ignoreversion recursesubdirs createallsubdirs

[UninstallDelete]
; Limpar binários extraídos e caches da pasta privada da app
Type: filesandordirs; Name: "{localappdata}\VaiVarrer\bin"
Type: filesandordirs; Name: "{localappdata}\VaiVarrer\updates"

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"
Name: "{group}\{cm:UninstallProgram,{#AppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
; Lançamento interativo ao terminar o assistente manual
Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
; Lançamento automático em atualizações silenciosas (/SILENT)
Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Flags: nowait; Check: WizardSilent
