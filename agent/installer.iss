; Inno Setup Script for Scan2Print Windows Local Print Agent
[Setup]
AppName=Scan2Print Print Agent
AppVersion=1.0.0
DefaultDirName={autopf}\Scan2PrintAgent
DefaultGroupName=Scan2Print Print Agent
OutputDir=dist
OutputBaseFilename=Scan2PrintAgentSetup
Compression=lzma
SolidCompression=yes
PrivilegesRequired=lowest

[Files]
Source: "dist\Scan2PrintAgent.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Scan2Print Print Agent"; Filename: "{app}\Scan2PrintAgent.exe"
Name: "{autodesktop}\Scan2Print Print Agent"; Filename: "{app}\Scan2PrintAgent.exe"

[Run]
Filename: "{app}\Scan2PrintAgent.exe"; Description: "Launch Scan2Print Print Agent"; Flags: nowait postinstall skipifsilent
