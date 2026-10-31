$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:14100" }
$run = [guid]::NewGuid().ToString("N").Substring(0, 8)
$username = "session$run"
$body = @{ username = $username; email = "$username@test.dev"; password = "testpass123" } | ConvertTo-Json
function Assert-True($condition, $message) { if (-not $condition) { throw $message } }
function Assert-Unauthorized($action, $message) {
  $rejected = $false
  try { & $action | Out-Null } catch {
    if ([int]$_.Exception.Response.StatusCode -ne 401) { throw }
    $rejected = $true
  }
  Assert-True $rejected $message
}
$methods = Invoke-RestMethod "$base/auth/google/status"
if (-not $methods.password_enabled) {
  foreach ($route in @('signup', 'login')) {
    $rejected = $false
    try { Invoke-RestMethod -Method Post "$base/auth/$route" -ContentType 'application/json' -Body $body | Out-Null } catch {
      if ([int]$_.Exception.Response.StatusCode -ne 503) { throw }
      $rejected = $true
    }
    Assert-True $rejected "Disabled password $route endpoint accepted a request"
  }
  Write-Output 'Password signup/login are disabled and do not create a session'
  return
}
$auth = Invoke-RestMethod -Method Post "$base/auth/signup" -ContentType "application/json" -Body $body -SessionVariable browserSession
$bearer = @{ Authorization = "Bearer $($auth.token)" }
$me = Invoke-RestMethod "$base/auth/me" -WebSession $browserSession
Assert-True ($me.id -eq $auth.user.id) "Cookie-backed session did not authenticate"
Assert-Unauthorized {
  Invoke-RestMethod -Method Patch "$base/profiles/me" -WebSession $browserSession -Headers @{ Origin = "https://hostile.example" } -ContentType "application/json" -Body '{"display_name":"forged"}'
} "Cross-origin cookie mutation was allowed"
Assert-Unauthorized {
  Invoke-RestMethod -Method Post "$base/auth/login" -Headers @{ Origin = "https://hostile.example" } -ContentType "application/json" -Body (@{ username = $username; password = "testpass123" } | ConvertTo-Json)
} "Cross-origin login was allowed"
$origin = if ($env:PDOS_TEST_APP_PUBLIC_URL) { $env:PDOS_TEST_APP_PUBLIC_URL } else { "http://localhost:14100" }
$profile = Invoke-RestMethod -Method Patch "$base/profiles/me" -WebSession $browserSession -Headers @{ Origin = $origin } -ContentType "application/json" -Body '{"display_name":"Safe update"}'
Assert-True ($profile.display_name -eq "Safe update") "Same-origin cookie mutation was rejected"
Invoke-RestMethod -Method Post "$base/auth/logout" -WebSession $browserSession -Headers @{ Origin = $origin } | Out-Null
Assert-Unauthorized { Invoke-RestMethod "$base/auth/me" -Headers $bearer } "Logout left the old bearer token valid"
Assert-Unauthorized { Invoke-RestMethod "$base/auth/me" -Headers @{ Cookie = "pdos_session=$($auth.token)" } } "Logout left the old cookie token valid"
$login = Invoke-RestMethod -Method Post "$base/auth/login" -ContentType "application/json" -Body (@{ username = $username; password = "testpass123" } | ConvertTo-Json)
$freshHeaders = @{ Authorization = "Bearer $($login.token)" }
Assert-True ((Invoke-RestMethod "$base/auth/me" -Headers $freshHeaders).id -eq $auth.user.id) "Fresh login failed after logout"

if ($env:PDOS_TEST_COMPOSE_FILE) {
  $id = $auth.user.id
  docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE exec -T postgres psql -U pdos -d dooniq_launch_test -v ON_ERROR_STOP=1 -c "INSERT INTO user_roles(user_id, role) VALUES ('$id', 'admin')"
  if ($LASTEXITCODE -ne 0) { throw "Could not set the isolated role fixture" }
  Invoke-RestMethod "$base/admin/providers" -Headers $freshHeaders | Out-Null
  docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE exec -T postgres psql -U pdos -d dooniq_launch_test -v ON_ERROR_STOP=1 -c "DELETE FROM user_roles WHERE user_id='$id' AND role='admin'"
  if ($LASTEXITCODE -ne 0) { throw "Could not revoke the isolated role fixture" }
  Assert-Unauthorized { Invoke-RestMethod "$base/admin/providers" -Headers $freshHeaders } "Revoked admin role remained authorized through a stale JWT"
}
Write-Output "cookie sessions, browser-origin protection, logout revocation, fresh login, and current-role authorization passed"