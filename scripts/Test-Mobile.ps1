#Requires -Version 7
param([switch]$TypecheckOnly)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path (Split-Path $PSScriptRoot) 'mobile')
try {
    if (!(Test-Path -LiteralPath 'node_modules')) { throw 'Run npm ci in mobile first.' }
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if (!$TypecheckOnly) {
        npm test
        exit $LASTEXITCODE
    }
} finally { Pop-Location }
