#define MyAppName "算法档案"
#define MyAppEnglishName "AlgoArchive"
#ifndef MyAppVersion
  #define MyAppVersion "2.8.0"
#endif
#define MyAppPublisher "Aqiw"
#define MyAppExeName "AlgoArchive.exe"
#ifndef MyAppPackageRoot
  #define MyAppPackageRoot "..\dist\AlgoArchive-" + MyAppVersion + "-Windows-x64"
#endif

[Setup]
AppId={{66E6CC98-742D-4B90-9A18-4A5125AA4F21}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL=https://github.com/Aqiw-source/AlgoArchive
AppSupportURL=https://github.com/Aqiw-source/AlgoArchive
AppUpdatesURL=https://github.com/Aqiw-source/AlgoArchive/releases/latest
VersionInfoVersion={#MyAppVersion}
VersionInfoDescription={#MyAppName} Windows x64 安装程序
DefaultDirName={localappdata}\Programs\AlgoArchive
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline dialog
UsePreviousAppDir=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=AlgoArchive-{#MyAppVersion}-Windows-x64-Setup
SetupIconFile=..\ACM-ICPC-Windows.ico
UninstallDisplayIcon={app}\AlgoArchive.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
AllowNoIcons=yes

[Languages]
Name: "chinesesimp"; MessagesFile: "ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#MyAppPackageRoot}\app.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\archive_console.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\cph_runner.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\run.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\AlgoArchive.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\start.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\自检.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\self_check.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\使用说明.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\CHANGELOG.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\TEST_REPORT.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\THIRD_PARTY.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\DISCLAIMER.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\ACM-ICPC-Windows.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\SHA256SUMS.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\build-info.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\runtime\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#MyAppPackageRoot}\web\*"; DestDir: "{app}\web"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#MyAppPackageRoot}\licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#MyAppPackageRoot}\scripts\create-desktop-shortcut.ps1"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\docs\screenshots\*"; DestDir: "{app}\docs\screenshots"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#MyAppPackageRoot}\docs\PERFORMANCE.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#MyAppPackageRoot}\docs\history\TEST_REPORT-through-2.4.0.md"; DestDir: "{app}\docs\history"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\AlgoArchive.exe"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\AlgoArchive.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Description: "启动 {#MyAppName}"; Flags: postinstall nowait skipifsilent

[Code]
var
  DataDirPage: TInputDirWizardPage;

function NormalizeDirectory(Value: String): String;
begin
  Result := RemoveBackslashUnlessRoot(Trim(Value));
end;

function IsAbsoluteDirectory(Value: String): Boolean;
begin
  Result :=
    (Copy(Value, 1, 2) = '\\') or
    (
      (Length(Value) >= 3) and
      (Value[2] = ':') and
      ((Value[3] = '\') or (Value[3] = '/'))
    );
end;

function DirectoryContains(ParentDir, ChildDir: String): Boolean;
var
  ParentValue, ChildValue: String;
begin
  ParentValue := AddBackslash(Lowercase(NormalizeDirectory(ParentDir)));
  ChildValue := AddBackslash(Lowercase(NormalizeDirectory(ChildDir)));
  Result := Copy(ChildValue, 1, Length(ParentValue)) = ParentValue;
end;

function JsonEscape(Value: String): String;
begin
  Result := Value;
  StringChangeEx(Result, '\', '\\', True);
  StringChangeEx(Result, '"', '\"', True);
end;

function UserConfigPath(): String;
begin
  Result := GetEnv('USERPROFILE') + '\AlgoArchive\config.json';
end;

procedure InitializeWizard;
begin
  DataDirPage := CreateInputDirPage(
    wpSelectDir,
    '数据目录',
    '选择题库与源码的完整数据目录',
    '仅在“仅为我安装”且当前账户尚无用户配置时显示。这里选择的目录会写入当前账户配置，用于保存数据库、代码、头像和业务设置。',
    False,
    ''
  );
  DataDirPage.Add('数据目录：');
  DataDirPage.Values[0] := GetEnv('USERPROFILE') + '\AlgoArchive\data';
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result :=
    (DataDirPage <> nil) and
    (PageID = DataDirPage.ID) and
    (IsAdminInstallMode or FileExists(UserConfigPath()));
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  AppDir, DataDir, ProbeFile: String;
begin
  Result := True;
  if DataDirPage = nil then
    Exit;
  if CurPageID <> DataDirPage.ID then
    Exit;

  AppDir := NormalizeDirectory(WizardDirValue);
  DataDir := NormalizeDirectory(DataDirPage.Values[0]);
  if DataDir = '' then
  begin
    MsgBox('请选择完整的数据目录。', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if not IsAbsoluteDirectory(DataDir) then
  begin
    MsgBox('数据目录必须是完整路径。', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if DirectoryContains(AppDir, DataDir) or DirectoryContains(DataDir, AppDir) then
  begin
    MsgBox('程序目录与数据目录不能相同，也不能互相包含。', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  if not ForceDirectories(DataDir) then
  begin
    MsgBox('无法创建数据目录。请检查路径和当前账户权限。', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  ProbeFile := AddBackslash(DataDir) + '.algoarchive-write-test';
  if not SaveStringToFile(ProbeFile, 'ok', False) then
  begin
    MsgBox('数据目录不可写。请选择当前账户有写入权限的位置。', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  DeleteFile(ProbeFile);
  DataDirPage.Values[0] := DataDir;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ConfigDir, ConfigPath, DataDir: String;
  ConfigLines: TArrayOfString;
begin
  if CurStep <> ssPostInstall then
    Exit;
  if IsAdminInstallMode or (DataDirPage = nil) then
    Exit;
  ConfigPath := UserConfigPath();
  if FileExists(ConfigPath) then
    Exit;
  ConfigDir := ExtractFileDir(ConfigPath);
  if not ForceDirectories(ConfigDir) then
  begin
    MsgBox(
      '程序已安装，但无法创建用户配置目录。请检查当前账户权限后重新安装或手动创建配置。',
      mbError,
      MB_OK
    );
    Abort;
    Exit;
  end;
  DataDir := NormalizeDirectory(DataDirPage.Values[0]);
  SetArrayLength(ConfigLines, 9);
  ConfigLines[0] := '{';
  ConfigLines[1] := '  "format": 1,';
  ConfigLines[2] := '  "data_dir": "' + JsonEscape(DataDir) + '",';
  ConfigLines[3] := '  "browser": {';
  ConfigLines[4] := '    "mode": "default",';
  ConfigLines[5] := '    "custom_path": "",';
  ConfigLines[6] := '    "window_mode": "tab"';
  ConfigLines[7] := '  }';
  ConfigLines[8] := '}';
  if not SaveStringsToUTF8FileWithoutBOM(ConfigPath, ConfigLines, False) then
  begin
    MsgBox(
      '程序已安装，但无法保存用户配置。请检查当前账户权限后重新安装或手动创建配置。',
      mbError,
      MB_OK
    );
    Abort;
  end;
end;
