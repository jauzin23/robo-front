; VaiVarrer Setup — Inno Setup Script
; Requer: Inno Setup 6.x
; Compilar: iscc vaivarrer.iss

#define AppName "VaiVarrer"
#define AppVersion "1.0.0"
#define AppPublisher "jauzin23"
#define AppURL "https://vaivarrer.jauzin23.com"
#define AppExeName "vaivarrer-desktop.exe"
#define BotExeName "vaivarrer-bot.exe"

[Setup]
AppId={{A1B2C3D4-E5F6-7890-ABCD-EF1234567890}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}
AppUpdatesURL={#AppURL}
DefaultDirName={autopf}\VaiVarrer
DefaultGroupName={#AppName}
AllowNoIcons=yes
; Requer elevação de admin para instalar o driver Interception
PrivilegesRequired=admin
OutputDir=Output
OutputBaseFilename=VaiVarrer-Setup-{#AppVersion}
SetupIconFile=assets\icon.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Requer Windows 10 1703+ (x64)
MinVersion=10.0.15063
ArchitecturesInstallIn64BitMode=x64

[Languages]
Name: "portuguese"; MessagesFile: "compiler:Languages\Portuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; Aplicação principal
Source: "..\build\bin\{#AppExeName}"; DestDir: "{app}"; Flags: ignoreversion

; Bot Python (compilado com Nuitka)
Source: "..\python\{#BotExeName}"; DestDir: "{app}"; Flags: ignoreversion

; Driver Interception (instalado silenciosamente durante o setup)
Source: "interception\install-interception.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall
Source: "interception\install-interception.bat"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{group}\{cm:UninstallProgram,{#AppName}}"; Filename: "{uninstallexe}"
Name: "{commondesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
; 1. Instalar driver Interception (silencioso, admin)
Filename: "{tmp}\install-interception.bat"; Parameters: ""; StatusMsg: "A instalar driver de entrada (Interception)..."; Flags: runhidden waituntilterminated

; 2. Lançar a app no final do setup
Filename: "{app}\{#AppExeName}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

[Code]
var
  InterceptionInstalled: Boolean;
  RebootNeeded: Boolean;

procedure InitializeWizard;
begin
  RebootNeeded := False;
  InterceptionInstalled := False;
end;

function IsInterceptionInstalled(): Boolean;
var
  KbdFilters: string;
  MouFilters: string;
begin
  Result := False;
  if RegQueryMultiStringValue(HKEY_LOCAL_MACHINE, 'System\CurrentControlSet\Control\Class\{4d36e96b-e325-11ce-bfc1-08002be10318}', 'UpperFilters', KbdFilters) and
     RegQueryMultiStringValue(HKEY_LOCAL_MACHINE, 'System\CurrentControlSet\Control\Class\{4d36e96f-e325-11ce-bfc1-08002be10318}', 'UpperFilters', MouFilters) then
  begin
    if (Pos('keyboard', Lowercase(KbdFilters)) > 0) and (Pos('mouse', Lowercase(MouFilters)) > 0) then
      Result := True;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    InterceptionInstalled := IsInterceptionInstalled();
    // Se o driver acabou de ser instalado ou não estiver presente, sugerir reinício
    if not InterceptionInstalled then
      RebootNeeded := True;
  end;
end;

function NeedRestart(): Boolean;
begin
  Result := RebootNeeded;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpFinished) and RebootNeeded then
  begin
    WizardForm.FinishedLabel.Caption :=
      'O VaiVarrer foi instalado com sucesso!' + #13#10 + #13#10 +
      '⚠️  IMPORTANTE: O driver de entrada foi instalado mas requer um REINÍCIO DO PC para funcionar.' + #13#10 + #13#10 +
      'Depois de reiniciar, abre o VaiVarrer e inicia sessão.';
  end;
end;
