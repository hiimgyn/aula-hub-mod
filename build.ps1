# Builds dist\AulaHubMod-Setup.exe (mod CSS/JS and bundled fonts embedded). No SDK needed: uses the csc.exe that ships with Windows.
#   -Version v1.2.3   stamps the mod with its release (GitHub Actions passes the pushed tag); without it the build is a dev
#                     build that never checks for updates
#   -Repo owner/name  where the mod looks for new releases
param(
  [string]$Version = $(if ($env:GITHUB_REF_NAME -like 'v*') { $env:GITHUB_REF_NAME } else { '' }),
  [string]$Repo = $(if ($env:GITHUB_REPOSITORY) { $env:GITHUB_REPOSITORY } else { 'hiimgyn/aula-hub-mod' })
)
$ErrorActionPreference = 'Stop'
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$fx = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
New-Item -ItemType Directory -Force "$PSScriptRoot\dist\obj" | Out-Null
# stamp version + repo into a copy of the script
$js = [IO.File]::ReadAllText("$PSScriptRoot\src\aula-mod.js")
if ($Version) { $js = $js.Replace('__MOD_VERSION__', $Version.TrimStart('v')).Replace('__MOD_REPO__', $Repo) }
[IO.File]::WriteAllText("$PSScriptRoot\dist\obj\aula-mod.js", $js, (New-Object Text.UTF8Encoding $false))
# bundled fonts ride along as resources named by file (aula-mod-font-*.woff2)
$fonts = Get-ChildItem "$PSScriptRoot\src\fonts\*.woff2" | ForEach-Object { "/resource:$($_.FullName),$($_.Name)" }
# their SIL OFL licenses must travel with them (installed next to them as aula-mod-font-license-*.txt)
$fonts += Get-ChildItem "$PSScriptRoot\src\fonts\licenses\*.txt" | ForEach-Object { "/resource:$($_.FullName),aula-mod-font-license-$($_.Name)" }
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
  /out:"$PSScriptRoot\dist\AulaHubMod-Setup.exe" `
  /win32manifest:"$PSScriptRoot\installer\app.manifest" /win32icon:"$PSScriptRoot\installer\app.ico" `
  /resource:"$PSScriptRoot\src\aula-mod.css,aula-mod.css" `
  /resource:"$PSScriptRoot\dist\obj\aula-mod.js,aula-mod.js" `
  @fonts `
  /r:"$fx\System.Web.Extensions.dll" /r:System.Windows.Forms.dll /r:System.Drawing.dll `
  "$PSScriptRoot\installer\Installer.cs"
if ($LASTEXITCODE) { throw 'build failed' }
Get-Item "$PSScriptRoot\dist\AulaHubMod-Setup.exe" | Select-Object Name, Length
