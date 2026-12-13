$ErrorActionPreference = 'Stop'

$postgresRoot = Join-Path $env:LOCALAPPDATA 'HussainiLaw\PostgreSQL'
$pgCtl = Join-Path $postgresRoot '18\pgsql\bin\pg_ctl.exe'
$dataDirectory = Join-Path $postgresRoot 'data'
$logFile = Join-Path $postgresRoot 'postgresql.log'

if (-not (Test-Path $pgCtl)) {
  throw "PostgreSQL was not found at $pgCtl."
}
if (-not (Test-Path $dataDirectory)) {
  throw "The local PostgreSQL data directory was not found at $dataDirectory."
}

& $pgCtl status -D $dataDirectory *> $null
if ($LASTEXITCODE -eq 0) {
  Write-Output 'Local Hussaini Law PostgreSQL is already running.'
  exit 0
}

& $pgCtl start -D $dataDirectory -l $logFile -w -t 60
if ($LASTEXITCODE -ne 0) {
  throw "PostgreSQL did not start. Check $logFile for details."
}

Write-Output 'Local Hussaini Law PostgreSQL is running on 127.0.0.1:5432.'
