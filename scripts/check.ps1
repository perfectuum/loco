$ErrorActionPreference = 'Stop'
$baseUrl = 'http://127.0.0.1:8080'

$health = Invoke-RestMethod "$baseUrl/api/health" -TimeoutSec 5
if ($health.status -ne 'ok' -or $health.database -ne 'connected') { throw 'Health check failed.' }
Write-Host 'PASS health and PostgreSQL connection'

# Вход под демонстрационной учётной записью
$loginBody = @{ login = 'ilya_sushkov'; password = 'loco2026' } | ConvertTo-Json
$session = Invoke-RestMethod "$baseUrl/api/auth/login" -Method POST -ContentType 'application/json' -Body $loginBody -TimeoutSec 5
if (-not $session.accessToken -or $session.user.username -ne 'ilya_sushkov') { throw 'Login failed.' }
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Write-Host 'PASS JWT login and session issuance'

foreach ($resource in @('users', 'posts', 'chats', 'tracks', 'playlists', 'videos', 'images', 'boards', 'news', 'notifications')) {
    $result = Invoke-RestMethod "$baseUrl/api/$resource" -Headers $headers -TimeoutSec 5
    if ($result.data.Count -eq 0) { throw "Empty response: $resource" }
    Write-Host "PASS /api/$resource ($($result.data.Count) records)"
}

$search = Invoke-RestMethod "$baseUrl/api/search?q=LOCO&type=all" -Headers $headers -TimeoutSec 5
if (-not $search.data) { throw 'Search failed.' }
Write-Host 'PASS /api/search?q=LOCO'

$cases = @(
    @{ Method = 'GET'; Path = '/api/chats'; Status = 401; Auth = $false },
    @{ Method = 'DELETE'; Path = '/api/users'; Status = 405; Auth = $true },
    @{ Method = 'GET'; Path = '/api/health?unexpected=1'; Status = 400; Auth = $false },
    @{ Method = 'GET'; Path = '/api/unknown'; Status = 404; Auth = $false }
)
foreach ($case in $cases) {
    $actual = 0
    try {
        $reqHeaders = if ($case.Auth) { $headers } else { @{} }
        $response = Invoke-WebRequest "$baseUrl$($case.Path)" -Method $case.Method -Headers $reqHeaders -UseBasicParsing -TimeoutSec 5
        $actual = [int]$response.StatusCode
    } catch {
        if ($_.Exception.Response) { $actual = [int]$_.Exception.Response.StatusCode } else { throw }
    }
    if ($actual -ne $case.Status) { throw "Unexpected status $actual for $($case.Method) $($case.Path)" }
    Write-Host "PASS $($case.Method) $($case.Path) -> $actual"
}

foreach ($route in @('/home', '/messages', '/music', '/video', '/images', '/news', '/profile', '/search', '/login')) {
    $response = Invoke-WebRequest "$baseUrl$route" -UseBasicParsing -TimeoutSec 5
    if ($response.StatusCode -ne 200 -or $response.Content -notlike '*id="root"*') { throw "Frontend route failed: $route" }
    Write-Host "PASS frontend $route"
}
