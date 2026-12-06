# Run from a checked-out Tender360 Africa repository. No administrator required.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (!(Test-Path 'package.json') -or !(Test-Path 'prisma/schema.prisma')) { throw 'Repository not found.' }
$bunPath = Join-Path $HOME '.bun\bin'
$env:Path = "$bunPath;$env:Path"
if (!(Get-Command bun -ErrorAction SilentlyContinue)) {
    throw 'Install Bun from https://bun.sh/docs/installation, reopen PowerShell and retry.'
}
function Invoke-BunChecked {
    & bun @args
    if ($LASTEXITCODE -ne 0) { throw 'Bun command failed.' }
}
Invoke-BunChecked --version
Invoke-BunChecked install --frozen-lockfile
$directory = Join-Path ([System.IO.Path]::GetTempPath()) ('tender360-pilot-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $directory | Out-Null
$database = Join-Path $directory 'pilot.db'
$env:DATABASE_URL = 'file:' + ($database -replace '\\','/')
$env:ALLOW_DEMO_SEED = 'false'
$env:ENABLE_PUBLISHER_COLLECTION = 'false'
$env:ENABLE_PILOT_LOGIN = 'false'
$env:ENABLE_REVIEWED_FEED_IMPORT = 'false'
$env:ENABLE_LEGACY_ANALYSIS_DEMO = 'false'
Invoke-BunChecked x prisma generate
Invoke-BunChecked x prisma db push --skip-generate
Write-Host "Isolated temporary database created: $database"
Write-Host 'No publisher contacted. No existing database modified. Environment variables apply to this PowerShell process only.'
