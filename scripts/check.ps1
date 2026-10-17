$ErrorActionPreference = 'Stop'
$baseUrl = 'http://127.0.0.1:8080'

$health = Invoke-RestMethod "$baseUrl/api/health" -TimeoutSec 5
if ($health.status -ne 'ok' -or $health.database -ne 'connected') { throw 'Health check failed.' }
Write-Host 'PASS health and PostgreSQL connection'

foreach ($resource in @('users', 'posts', 'chats')) {
    $result = Invoke-RestMethod "$baseUrl/api/$resource" -TimeoutSec 5
    if ($result.data.Count -eq 0) { throw "Empty response: $resource" }
    Write-Host "PASS /api/$resource ($($result.data.Count) records)"
}

$cases = @(
    @{ Method = 'POST'; Path = '/api/chats'; Status = 405 },
    @{ Method = 'GET'; Path = '/api/chats?unexpected=1'; Status = 400 },
    @{ Method = 'GET'; Path = '/api/unknown'; Status = 404 }
)
foreach ($case in $cases) {
    $actual = 0
    try {
        $response = Invoke-WebRequest "$baseUrl$($case.Path)" -Method $case.Method -UseBasicParsing -TimeoutSec 5
        $actual = [int]$response.StatusCode
    } catch {
        if ($_.Exception.Response) { $actual = [int]$_.Exception.Response.StatusCode } else { throw }
    }
    if ($actual -ne $case.Status) { throw "Unexpected status $actual for $($case.Method) $($case.Path)" }
    Write-Host "PASS $($case.Method) $($case.Path) -> $actual"
}

foreach ($route in @('/messages', '/login', '/music')) {
    $response = Invoke-WebRequest "$baseUrl$route" -UseBasicParsing -TimeoutSec 5
    if ($response.StatusCode -ne 200 -or $response.Content -notlike '*id="root"*') { throw "Frontend route failed: $route" }
    Write-Host "PASS frontend $route"
}
