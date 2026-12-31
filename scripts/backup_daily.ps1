# DarziDesk — Daily PostgreSQL Backup Script (Windows PowerShell)
# Usage: Set $env:SUPABASE_DB_URL to your Supabase PostgreSQL connection string
# and schedule daily in Windows Task Scheduler.

param(
  [string]$OutDir = "$PSScriptRoot\..\backups"
)

if (-not $env:SUPABASE_DB_URL) {
  Write-Error "Set SUPABASE_DB_URL environment variable first."
  exit 1
}

if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
  Write-Error "pg_dump not found. Install PostgreSQL client tools."
  exit 1
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyy-MM-dd_HHmm"
$file = Join-Path $OutDir "darzidesk-$stamp.sql"

pg_dump --no-owner --no-privileges --clean --if-exists "$env:SUPABASE_DB_URL" > $file
Write-Output "Backup written to $file"
