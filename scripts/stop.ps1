$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimePath = Join-Path $projectRoot '.runtime'
$serverPath = Join-Path $runtimePath 'loco.exe'
$pidPath = Join-Path $runtimePath 'server.pid'

if (Test-Path -LiteralPath $pidPath) {
    $serverProcessId = [int](Get-Content -LiteralPath $pidPath)
    $server = Get-Process -Id $serverProcessId -ErrorAction SilentlyContinue
    if ($server -and $server.Path -eq $serverPath) { Stop-Process -Id $serverProcessId }
    Remove-Item -LiteralPath $pidPath
}

. (Join-Path $PSScriptRoot 'paths.ps1')
$pgRuntimePath = Join-Path (Get-PostgresRoot $projectRoot) '.runtime'
$pgControl = Join-Path $pgRuntimePath 'postgresql\bin\pg_ctl.exe'
$dataPath = Join-Path $pgRuntimePath 'data'
if ((Test-Path -LiteralPath $pgControl) -and (Test-Path -LiteralPath (Join-Path $dataPath 'PG_VERSION'))) {
    & $pgControl status -D $dataPath *> $null
    if ($LASTEXITCODE -eq 0) {
        $arguments = @('stop', '-D', ('"' + $dataPath + '"'), '-m', 'fast', '-w', '-t', '20')
        $stopper = Start-Process -FilePath $pgControl -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
        if ($stopper.ExitCode -ne 0) { throw 'Could not stop the local PostgreSQL instance.' }
    }
}
Write-Host 'LOCO stopped.'
