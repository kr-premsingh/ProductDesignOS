$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:14100" }
$run = [guid]::NewGuid().ToString("N").Substring(0, 8)
$username = "aitest$run"
$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $username; email = "$username@test.dev"; password = "testpass123" } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($auth.token)" }

function Assert-True($condition, $message) { if (-not $condition) { throw $message } }
function Balance($authHeaders) { (Invoke-RestMethod "$base/credits/balance" -Headers $authHeaders).balance }
function Submit-Job($prompt, $authHeaders) {
  $response = Invoke-WebRequest -Method Post -Uri "$base/ai/jobs" -Headers $authHeaders -ContentType "application/json" -Body (@{ category_slug = "posters"; prompt = $prompt } | ConvertTo-Json)
  Assert-True ($response.StatusCode -eq 202) "AI job did not return Accepted"
  $response.Content | ConvertFrom-Json
}
function Wait-Job($id, $authHeaders) {
  $deadline = [DateTime]::UtcNow.AddSeconds(30)
  do {
    $job = Invoke-RestMethod "$base/ai/jobs/$id" -Headers $authHeaders
    if ($job.status -in @("complete", "failed")) { return $job }
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "AI fixture job did not finish"
}
function Assert-Rejected($prompt, $statusCode, $authHeaders) {
  $before = Balance $authHeaders
  $rejected = $false
  try { Submit-Job $prompt $authHeaders | Out-Null } catch {
    if ([int]$_.Exception.Response.StatusCode -ne $statusCode) { throw }
    $rejected = $true
  }
  Assert-True $rejected "AI job was unexpectedly accepted"
  Assert-True ((Balance $authHeaders) -eq $before) "Rejected AI request deducted credits"
}

$status = Invoke-RestMethod "$base/ai/status"
if (-not $status.enabled) {
  Assert-Rejected "disabled generation" 503 $headers
  Write-Output "disabled AI rejects generation without charging credits"
  return
}
if ($env:PDOS_EXPECT_VERIFIED_GATE -eq "true") {
  Assert-Rejected "unverified generation" 401 $headers
  Write-Output "public AI requires a verified account and rejects unverified users without charging credits"
  return
}
if (-not $env:PDOS_TEST_AI_MOCK_URL) { throw "Run enabled AI tests only against the isolated local image fixture" }
Assert-True ($status.provider -eq "local") "Local image adapter is not active"
Invoke-WebRequest -Method Post "$($env:PDOS_TEST_AI_MOCK_URL)/control/unavailable" | Out-Null
Assert-True (-not (Invoke-RestMethod "$base/ai/status").enabled) "Unavailable model was reported ready"
Assert-Rejected "unavailable model" 503 $headers
Invoke-WebRequest -Method Post "$($env:PDOS_TEST_AI_MOCK_URL)/control/available" | Out-Null
$job = Submit-Job "successful fixture generation" $headers
Assert-True ($job.status -eq "running" -and $job.variants.Count -eq 0) "New job was falsely reported complete"
$complete = Wait-Job $job.job_id $headers
Assert-True ($complete.status -eq "complete" -and $complete.variants.Count -eq 3) "Local provider did not persist three variants"
Assert-True ((Balance $headers) -eq 49) "Successful generation did not charge exactly one credit"
foreach ($variant in $complete.variants) {
  Assert-True ($variant.asset_url -eq "/core-api/assets/$($variant.design_id)") "Generated image was not stored durably"
  $image = Invoke-WebRequest "$base/assets/$($variant.design_id)" -Headers $headers
  Assert-True ("$($image.Headers['Content-Type'])" -like "image/png*") "Generated image could not be served"
  $privateRejected = $false
  try { Invoke-WebRequest "$base/assets/$($variant.design_id)" | Out-Null } catch {
    if ([int]$_.Exception.Response.StatusCode -ne 404) { throw }
    $privateRejected = $true
  }
  Assert-True $privateRejected "Private generated image was exposed"
}
$failed = Submit-Job "fixture-fail" $headers
$failure = Wait-Job $failed.job_id $headers
Assert-True ($failure.status -eq "failed" -and [bool]$failure.error) "Generation failure was not recorded"
Assert-True ((Balance $headers) -eq 49) "Failed generation did not refund the credit"
$held = Submit-Job "fixture-hold" $headers
Assert-Rejected "busy fixture generation" 503 $headers
Invoke-WebRequest -Method Post "$($env:PDOS_TEST_AI_MOCK_URL)/control/release" | Out-Null
Assert-True ((Wait-Job $held.job_id $headers).status -eq "complete") "Held generation did not finish"
for ($index = 3; $index -lt $status.daily_limit; $index++) {
  $next = Submit-Job "quota fixture generation $index" $headers
  Assert-True ((Wait-Job $next.job_id $headers).status -eq "complete") "Quota fixture did not complete"
}
Assert-Rejected "over daily limit" 409 $headers

if ($env:PDOS_TEST_COMPOSE_FILE) {
  $recoveryName = "recovery$run"
  $recovery = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $recoveryName; email = "$recoveryName@test.dev"; password = "testpass123" } | ConvertTo-Json)
  $recoveryHeaders = @{ Authorization = "Bearer $($recovery.token)" }
  Invoke-WebRequest -Method Post "$($env:PDOS_TEST_AI_MOCK_URL)/control/reset" | Out-Null
  $interrupted = Submit-Job "fixture-hold for restart" $recoveryHeaders
  Assert-True ((Balance $recoveryHeaders) -eq 49) "Interrupted-job setup did not debit credits"
  docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE up -d --wait --force-recreate core-api
  if ($LASTEXITCODE -ne 0) { throw "Test API restart failed" }
  Assert-True ((Wait-Job $interrupted.job_id $recoveryHeaders).status -eq "failed") "Interrupted job was not reconciled"
  Assert-True ((Balance $recoveryHeaders) -eq 50) "Interrupted job did not refund credits"
  docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE up -d --wait --force-recreate core-api
  if ($LASTEXITCODE -ne 0) { throw "Second test API restart failed" }
  Assert-True ((Balance $recoveryHeaders) -eq 50) "Restart refunded the interrupted job twice"
}
Write-Output "local adapter, async polling, private assets, failure refunds, busy/quota rejection, and restart recovery passed"