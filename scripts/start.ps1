param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$runtimePath = Join-Path $projectRoot '.runtime'
. (Join-Path $PSScriptRoot 'paths.ps1')
$pgRuntimePath = Join-Path (Get-PostgresRoot $projectRoot) '.runtime'
$pgBin = Join-Path $pgRuntimePath 'postgresql\bin'
$dataPath = Join-Path $pgRuntimePath 'data'
$serverPath = Join-Path $runtimePath 'loco.exe'
$pidPath = Join-Path $runtimePath 'server.pid'
$pgControl = Join-Path $pgBin 'pg_ctl.exe'
$baseUrl = 'http://127.0.0.1:8080'

function Test-BindablePort([int]$Port) {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
    $listener.ExclusiveAddressUse = $true
    try {
        $listener.Start()
        return $true
    } catch {
        return $false
    } finally {
        $listener.Stop()
    }
}

function Get-AvailablePostgresPort {
    foreach ($candidate in @(55432, 55433, 5433, 5434)) {
        if (Test-BindablePort $candidate) { return $candidate }
    }
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    try {
        $listener.Start()
        return $listener.LocalEndpoint.Port
    } finally {
        $listener.Stop()
    }
}

try {
    if (-not (Test-Path -LiteralPath $serverPath)) { throw 'Server build not found: .runtime/loco.exe' }
    if (-not (Test-Path -LiteralPath $pgControl)) { throw 'PostgreSQL runtime not found.' }
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'frontend\dist\index.html'))) { throw 'Frontend build not found. Run npm run build in frontend.' }

    if (Test-Path -LiteralPath $pidPath) {
        $serverProcessId = [int](Get-Content -LiteralPath $pidPath)
        $existing = Get-Process -Id $serverProcessId -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $serverPath) {
            try {
                $health = Invoke-RestMethod "$baseUrl/api/health" -TimeoutSec 5
                if ($health.status -eq 'ok') {
                    Write-Host "LOCO is already running: $baseUrl"
                    if (-not $NoBrowser) { Start-Process $baseUrl }
                    exit 0
                }
            } catch { }
            Stop-Process -Id $serverProcessId
            Remove-Item -LiteralPath $pidPath
        }
    }
    if (-not (Test-BindablePort 8080)) { throw 'Port 8080 is unavailable. Stop the application using this port.' }

    $envPath = Join-Path $projectRoot '.env'
    if (-not (Test-Path -LiteralPath $envPath)) {
        if (Test-Path -LiteralPath (Join-Path $dataPath 'PG_VERSION')) { throw 'The existing database requires its original .env file. Restore .env before starting.' }
        $bytes = New-Object byte[] 24
        $jwtBytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        $rng.GetBytes($bytes)
        $rng.GetBytes($jwtBytes)
        $rng.Dispose()
        $password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $jwtSecret = [BitConverter]::ToString($jwtBytes).Replace('-', '').ToLowerInvariant()
        $defaultPgPort = Get-AvailablePostgresPort
        $configText = "DATABASE_URL=postgres://loco:${password}@127.0.0.1:${defaultPgPort}/loco?sslmode=disable`nHTTP_ADDR=127.0.0.1:8080`nFRONTEND_DIR=frontend/dist`nJWT_SECRET=${jwtSecret}`nUPLOADS_DIR=.runtime/uploads`n"
        [System.IO.File]::WriteAllText($envPath, $configText, (New-Object System.Text.UTF8Encoding($false)))
    }
    $configuration = @{}
    foreach ($line in Get-Content -LiteralPath $envPath) {
        $pair = $line -split '=', 2
        if ($pair.Length -eq 2) { $configuration[$pair[0].Trim()] = $pair[1].Trim() }
    }
    if ($configuration['HTTP_ADDR'] -ne '127.0.0.1:8080' -or $configuration['FRONTEND_DIR'] -ne 'frontend/dist') {
        throw 'START.cmd requires HTTP_ADDR=127.0.0.1:8080 and FRONTEND_DIR=frontend/dist. For custom settings, run the backend manually.'
    }
    $databaseUri = [Uri]$configuration['DATABASE_URL']
    $pgPort = $databaseUri.Port
    if ($databaseUri.Host -ne '127.0.0.1' -or $pgPort -lt 1024 -or $pgPort -gt 65535 -or $databaseUri.AbsolutePath -ne '/loco' -or $databaseUri.UserInfo -notlike 'loco:*') {
        throw 'START.cmd requires the local loco database at 127.0.0.1:<port>/loco. For another database, run the backend manually.'
    }
    $postgresRunning = $false
    if (Test-Path -LiteralPath (Join-Path $dataPath 'PG_VERSION')) {
        & $pgControl status -D $dataPath *> $null
        $postgresRunning = $LASTEXITCODE -eq 0
    }
    if (-not $postgresRunning -and -not (Test-BindablePort $pgPort)) {
        $previousPort = $pgPort
        $pgPort = Get-AvailablePostgresPort
        $updatedUri = New-Object System.UriBuilder($databaseUri)
        $updatedUri.Port = $pgPort
        $databaseUri = $updatedUri.Uri
        $configuration['DATABASE_URL'] = $databaseUri.AbsoluteUri
        $envLines = [System.IO.File]::ReadAllLines($envPath)
        for ($lineIndex = 0; $lineIndex -lt $envLines.Length; $lineIndex++) {
            if ($envLines[$lineIndex] -match '^\s*DATABASE_URL\s*=') {
                $envLines[$lineIndex] = 'DATABASE_URL=' + $configuration['DATABASE_URL']
            }
        }
        [System.IO.File]::WriteAllLines($envPath, $envLines, (New-Object System.Text.UTF8Encoding($false)))
        Write-Host "PostgreSQL port $previousPort is unavailable; using $pgPort."
    }
    if (-not (Test-Path -LiteralPath (Join-Path $dataPath 'PG_VERSION'))) {
        if (-not (Test-BindablePort $pgPort)) { throw "Port $pgPort is unavailable." }
        $password = [Uri]::UnescapeDataString(($databaseUri.UserInfo -split ':', 2)[1])
        $passwordFile = Join-Path $pgRuntimePath 'init-password.tmp'
        [System.IO.File]::WriteAllText($passwordFile, $password, (New-Object System.Text.UTF8Encoding($false)))
        try {
            & (Join-Path $pgBin 'initdb.exe') -D $dataPath -U loco --encoding=UTF8 --locale=C -A scram-sha-256 --pwfile=$passwordFile *> (Join-Path $runtimePath 'initdb.log')
            if ($LASTEXITCODE -ne 0) { throw 'Database initialization failed. See .runtime/initdb.log.' }
        } finally {
            if ([System.IO.File]::Exists($passwordFile)) { [System.IO.File]::Delete($passwordFile) }
        }
    }
    & $pgControl status -D $dataPath *> $null
    if ($LASTEXITCODE -ne 0) {
        if (-not (Test-BindablePort $pgPort)) { throw "Port $pgPort is unavailable." }
        $arguments = @('start', '-D', ('"' + $dataPath + '"'), '-l', ('"' + (Join-Path $pgRuntimePath 'postgresql.log') + '"'), '-o', "`"-h 127.0.0.1 -p $pgPort`"", '-w', '-t', '20')
        $pgStarter = Start-Process -FilePath $pgControl -ArgumentList $arguments -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimePath 'pg-start.log') -RedirectStandardError (Join-Path $runtimePath 'pg-start-error.log')
        if (-not $pgStarter.WaitForExit(25000)) { throw 'PostgreSQL start timed out.' }
        & $pgControl status -D $dataPath *> $null
        if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL start failed. See .runtime/postgresql.log.' }
    }
    $env:PGPASSWORD = [Uri]::UnescapeDataString(($databaseUri.UserInfo -split ':', 2)[1])
    try {
        $databaseExists = & (Join-Path $pgBin 'psql.exe') -h 127.0.0.1 -p $pgPort -U loco -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='loco'"
        if ($LASTEXITCODE -ne 0) { throw 'Database connection failed.' }
        if ($databaseExists -ne '1') {
            & (Join-Path $pgBin 'createdb.exe') -h 127.0.0.1 -p $pgPort -U loco loco
            if ($LASTEXITCODE -ne 0) { throw 'Database creation failed.' }
        }
    } finally {
        Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    }
    foreach ($key in $configuration.Keys) { [Environment]::SetEnvironmentVariable($key, $configuration[$key], 'Process') }
    & $serverPath migrate
    if ($LASTEXITCODE -ne 0) { throw 'Migration failed.' }
    $process = Start-Process -FilePath $serverPath -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimePath 'server.log') -RedirectStandardError (Join-Path $runtimePath 'server-error.log')
    Set-Content -LiteralPath $pidPath -Value $process.Id -Encoding ascii
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 250
        try {
            $health = Invoke-RestMethod "$baseUrl/api/health" -TimeoutSec 2
            if ($health.status -eq 'ok') { $ready = $true; break }
        } catch { }
    }
    if (-not $ready) { throw 'Server did not become ready. See .runtime/server-error.log.' }
    Write-Host "LOCO is running: $baseUrl"
    Write-Host 'Stop: STOP.cmd'
    if (-not $NoBrowser) { Start-Process $baseUrl }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
