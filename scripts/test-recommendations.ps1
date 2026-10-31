$ErrorActionPreference = 'Stop'
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { 'http://127.0.0.1:14100' }
if (-not $env:PDOS_TEST_COMPOSE_FILE -or ([uri]$base).Host -notin @('127.0.0.1','localhost')) { throw 'Recommendation tests require the isolated local Compose stack' }
$run = [guid]::NewGuid().ToString('N').Substring(0,8)
function New-Account($name) {
  Invoke-RestMethod -Method Post "$base/auth/signup" -ContentType 'application/json' -Body (@{ username=$name; email="$name@test.dev"; password='testpass123' } | ConvertTo-Json)
}
function Assert-True($condition, $message) { if (-not $condition) { throw $message } }
function Assert-Rejected($action, $code) {
  $rejected=$false
  try { & $action | Out-Null } catch { if ([int]$_.Exception.Response.StatusCode -ne $code) { throw }; $rejected=$true }
  Assert-True $rejected "Expected HTTP $code rejection"
}
$viewer=New-Account "viewer$run"
$candidate=New-Account "candidate$run"
$admin=New-Account "mod$run"
$viewerHeaders=@{ Authorization="Bearer $($viewer.token)" }
$endpoint="$base/admin/recommendation-controls"
$body=@{ excluded=$true; reason='test_account' } | ConvertTo-Json
Assert-Rejected { Invoke-RestMethod $endpoint -Headers $viewerHeaders } 401
Assert-Rejected { Invoke-RestMethod -Method Patch "$endpoint/$($candidate.user.id)" -Headers $viewerHeaders -ContentType 'application/json' -Body $body } 401
docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE exec -T postgres psql -U pdos -d dooniq_launch_test -v ON_ERROR_STOP=1 -c "INSERT INTO user_roles(user_id,role) VALUES ('$($admin.user.id)','admin')"
if ($LASTEXITCODE -ne 0) { throw 'Admin fixture setup failed' }
$login=Invoke-RestMethod -Method Post "$base/auth/login" -ContentType 'application/json' -Body (@{ username=$admin.user.username; password='testpass123' } | ConvertTo-Json)
$adminHeaders=@{ Authorization="Bearer $($login.token)" }
$privateList=Invoke-WebRequest $endpoint -Headers $adminHeaders
Assert-True ("$($privateList.Headers['Cache-Control'])" -match 'no-store') 'Administrative list lacks private cache protection'
$before=Invoke-RestMethod "$base/users/recommended?limit=24" -Headers $viewerHeaders
Assert-True ($before.id -contains $candidate.user.id) 'Candidate was not initially recommended'
$changed=Invoke-RestMethod -Method Patch "$endpoint/$($candidate.user.id)" -Headers $adminHeaders -ContentType 'application/json' -Body $body
Assert-True ($changed.excluded -and $changed.reason -eq 'test_account') 'Exclusion did not persist'
$list=Invoke-RestMethod "$endpoint`?q=$($candidate.user.username)" -Headers $adminHeaders
Assert-True ($list.users.Count -eq 1 -and $list.users[0].excluded -and $list.excluded_count -ge 1) 'Admin exclusion list was incorrect'
$after=Invoke-RestMethod "$base/users/recommended?limit=24" -Headers $viewerHeaders
Assert-True (-not ($after.id -contains $candidate.user.id)) 'Excluded account remained recommended'
$public=Invoke-RestMethod "$base/profiles/$($candidate.user.username)"
Assert-True (-not ($public.profile.PSObject.Properties.Name -contains 'excluded')) 'Public profile leaked moderation settings'
Assert-Rejected { Invoke-RestMethod -Method Patch "$endpoint/$($candidate.user.id)" -Headers $adminHeaders -ContentType 'application/json' -Body '{"excluded":true,"reason":"bad"}' } 400
Invoke-RestMethod -Method Patch "$endpoint/$($candidate.user.id)" -Headers $adminHeaders -ContentType 'application/json' -Body '{"excluded":false,"reason":"admin_decision"}' | Out-Null
$restored=Invoke-RestMethod "$base/users/recommended?limit=24" -Headers $viewerHeaders
Assert-True ($restored.id -contains $candidate.user.id) 'Admin restore did not return the account to recommendations'
docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE exec -T postgres psql -U pdos -d dooniq_launch_test -v ON_ERROR_STOP=1 -c "DELETE FROM user_roles WHERE user_id='$($admin.user.id)' AND role='admin'"
if ($LASTEXITCODE -ne 0) { throw 'Admin fixture revocation failed' }
Assert-Rejected { Invoke-RestMethod $endpoint -Headers $adminHeaders } 401
Assert-Rejected { Invoke-RestMethod -Method Patch "$endpoint/$($candidate.user.id)" -Headers $adminHeaders -ContentType 'application/json' -Body $body } 401
Write-Output 'Admin-only list/mutations, exclusion filtering, restore, validation, privacy, and role revocation passed'