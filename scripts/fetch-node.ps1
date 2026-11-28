# Downloads a pinned portable Node.js into .tools and checks it against the SHASUMS256.txt published by nodejs.org.
# Prints the folder that holds node.exe on its last line. Exits non-zero on any failure; never leaves a half-unpacked folder.
param(
  [string]$Version = '22.12.0',
  [string]$Dest = (Join-Path (Split-Path -Parent $PSScriptRoot) '.tools')
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$name = "node-v$Version-win-x64"
$home_ = Join-Path $Dest $name
if (Test-Path (Join-Path $home_ 'node.exe')) { Write-Output $home_; exit 0 }

New-Item -ItemType Directory -Force -Path $Dest | Out-Null
# Keep downloaded tools out of version control without touching the repository's own ignore file.
if (-not (Test-Path (Join-Path $Dest '.gitignore'))) { Set-Content -Path (Join-Path $Dest '.gitignore') -Value '*' }

$base = "https://nodejs.org/dist/v$Version"
$zip = Join-Path $Dest "$name.zip"
$sums = Join-Path $Dest "SHASUMS256-$Version.txt"
Write-Host "Downloading Node.js $Version (portable) from nodejs.org"
Invoke-WebRequest -UseBasicParsing -Uri "$base/SHASUMS256.txt" -OutFile $sums
Invoke-WebRequest -UseBasicParsing -Uri "$base/$name.zip" -OutFile $zip

$line = Get-Content $sums | Where-Object { $_ -match "\s$([regex]::Escape("$name.zip"))$" } | Select-Object -First 1
if (-not $line) { Remove-Item -Force $zip; throw "SHASUMS256.txt has no entry for $name.zip" }
$expected = ($line -split '\s+')[0].ToLower()
$actual = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
if ($expected -ne $actual) { Remove-Item -Force $zip; throw "SHA-256 mismatch for $name.zip (expected $expected, got $actual)" }
Write-Host "SHA-256 verified: $actual"

$tmp = Join-Path $Dest "unpack-$PID"
Expand-Archive -Path $zip -DestinationPath $tmp -Force
Move-Item -Path (Join-Path $tmp $name) -Destination $home_
Remove-Item -Recurse -Force $tmp
Remove-Item -Force $zip
Write-Output $home_
