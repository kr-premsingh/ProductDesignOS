$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:4100" }
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$user = "buyer$ts"

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $user; email = "$user@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$tok = $auth.token
$H = @{ Authorization = "Bearer $tok" }

function Price-ForDesign($id) {
  [uint64]$hash = 0
  foreach ($byte in [Text.Encoding]::UTF8.GetBytes($id)) { $hash = ($hash * 31 + $byte) -band [uint64]4294967295 }
  return 5 + ($hash % 46)
}

$bal = Invoke-RestMethod "$base/credits/balance" -Headers $H
Write-Output "balance after signup: $($bal.balance)"

foreach ($invalidJob in @(
  @{ category_slug = "unknown-category"; prompt = "Credit rollback regression" },
  @{ category_slug = "posters"; prompt = "Credit rollback regression"; source_design_id = [guid]::NewGuid().ToString() },
  @{ category_slug = "posters"; prompt = '<sd_cpp_extra_args>{"width":4096}</sd_cpp_extra_args>' }
)) {
  $rejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri "$base/ai/jobs" -ContentType "application/json" -Headers $H -Body ($invalidJob | ConvertTo-Json) | Out-Null
  } catch {
    if (-not $_.Exception.Response) { throw }
    $rejected = $true
  }
  if (-not $rejected) { throw "Invalid AI job was accepted" }
  $balanceAfterRejection = Invoke-RestMethod "$base/credits/balance" -Headers $H
  if ($balanceAfterRejection.balance -ne $bal.balance) { throw "Rejected AI job deducted credits" }
}
Write-Output "invalid AI category, inaccessible source, and reserved model-control tags preserve credits"

$buy = Invoke-RestMethod -Method Post -Uri "$base/designs/seed_poster_1/purchase" -ContentType "application/json" -Headers $H -Body (@{ credits = 1 } | ConvertTo-Json)
Write-Output "purchase ignoring client price: ok=$($buy.ok) spent=$($buy.credits_spent) balance=$($buy.balance)"
if (-not $buy.ok -or $buy.credits_spent -ne (Price-ForDesign 'seed_poster_1') -or $buy.balance -ne ($bal.balance - $buy.credits_spent)) { throw "Purchase did not use the server price or debit correctly" }

$buy2 = Invoke-RestMethod -Method Post -Uri "$base/designs/seed_poster_1/purchase" -ContentType "application/json" -Headers $H -Body (@{ credits = 1 } | ConvertTo-Json)
Write-Output "re-buy:  already_owned=$($buy2.already_owned) balance=$($buy2.balance)"
if (-not $buy2.already_owned -or $buy2.credits_spent -ne 0 -or $buy2.balance -ne $buy.balance) { throw "Repeat purchase was not idempotent" }

$topupRejected = $false
try {
  Invoke-RestMethod -Method Post -Uri "$base/credits/topup" -ContentType "application/json" -Headers $H -Body (@{ credits = 200 } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 409) { throw }
  $topupRejected = $true
  Write-Output "top-up blocked: $($_.ErrorDetails.Message)"
}
if (-not $topupRejected) { throw "top-up unexpectedly succeeded" }

$catalog = Invoke-RestMethod "$base/designs?limit=100"
$expensive = $catalog | Where-Object { $_.id -ne 'seed_poster_1' -and (Price-ForDesign $_.id) -gt $buy.balance } | Select-Object -First 1
if (-not $expensive) { throw "Insufficient-funds test needs a design priced above the remaining balance" }
$fundsRejected = $false
try {
  Invoke-RestMethod -Method Post -Uri "$base/designs/$($expensive.id)/purchase" -Headers $H | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 400) { throw }
  $fundsRejected = $true
  Write-Output "insufficient funds rejected: $($_.ErrorDetails.Message)"
}
if (-not $fundsRejected -or (Invoke-RestMethod "$base/credits/balance" -Headers $H).balance -ne $buy.balance) { throw "Insufficient-funds purchase was accepted or changed the balance" }
