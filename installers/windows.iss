[Setup]
AppId=com.lawdmin.cli
AppName=Lawdmin CLI
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Lawdmin
PrivilegesRequired=lowest
ChangesEnvironment=yes
OutputDir=..\dist
OutputBaseFilename=ldm-windows-x64
UninstallDisplayName=Lawdmin CLI
[Files]
Source: "NODE-LICENSE.txt"; DestDir: "{app}"
Source: "..\LICENSE"; DestDir: "{app}"
Source: "{#Runtime}"; DestDir: "{app}"; DestName: "node.exe"
Source: "..\lawadmin.mjs"; DestDir: "{app}"
Source: "..\node_modules\playwright\*"; DestDir: "{app}\node_modules\playwright"; Flags: recursesubdirs
Source: "..\node_modules\playwright-core\*"; DestDir: "{app}\node_modules\playwright-core"; Flags: recursesubdirs
Source: "ldm.cmd"; DestDir: "{app}\bin"
[Registry]
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}\bin"; Check: NeedsPath
[Code]
function NeedsPath: Boolean;
var P: String;
begin
  RegQueryStringValue(HKCU, 'Environment', 'Path', P);
  Result := Pos(';' + Lowercase(ExpandConstant('{app}\bin')) + ';', ';' + Lowercase(P) + ';') = 0;
end;
