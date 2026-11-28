# Prints the SHA-256 of every file matching the given paths or wildcards, one line each: <hash>  <path>.
# Exits 1 when a pattern matches nothing, so a missing installer is never reported as a success.
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Patterns)
$ErrorActionPreference = 'Stop'
$missing = $false
foreach ($p in $Patterns) {
  $files = @(Get-ChildItem -Path $p -File -ErrorAction SilentlyContinue)
  if ($files.Count -eq 0) { Write-Host "Not found: $p"; $missing = $true; continue }
  foreach ($f in $files) { '{0}  {1}' -f (Get-FileHash -Algorithm SHA256 $f.FullName).Hash.ToLower(), $f.FullName }
}
if ($missing) { exit 1 }
