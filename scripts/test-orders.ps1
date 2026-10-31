$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:4100" }
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$providerName = "provider$ts"
$buyerName = "buyer$ts"

function New-Account($username) {
  return Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $username; email = "$username@test.dev"; password = "testpass123"; role = "provider" } | ConvertTo-Json)
}

$provider = New-Account $providerName
$providerHeaders = @{ Authorization = "Bearer $($provider.token)" }
Invoke-RestMethod -Method Post -Uri "$base/providers/onboard" -ContentType "application/json" -Headers $providerHeaders -Body (@{ categories = @("Posters"); capabilities = @("Print"); portfolio = @("https://example.com/1", "https://example.com/2", "https://example.com/3") } | ConvertTo-Json -Depth 4) | Out-Null

$pendingRejected = $false
try {
  Invoke-RestMethod -Method Post -Uri "$base/offerings" -ContentType "application/json" -Headers $providerHeaders -Body (@{ category_slug = "posters"; title = "Premature listing"; description = "Must be blocked"; fulfillment_type = "physical"; pricing_type = "quote_only" } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -notin @(400, 401, 409)) { throw }
  $pendingRejected = $true
  Write-Output "pending provider blocked: $($_.ErrorDetails.Message)"
}
if (-not $pendingRejected) { throw "pending provider unexpectedly created an offering" }

$adminName = "admin$ts"
if (-not $env:PDOS_TEST_COMPOSE_FILE) { throw "Order tests require the isolated test Compose stack for an explicit admin fixture" }
$admin = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $adminName; email = "$adminName@test.dev"; password = "testpass123"; role = "user" } | ConvertTo-Json)
docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE exec -T postgres psql -U pdos -d dooniq_launch_test -v ON_ERROR_STOP=1 -c "INSERT INTO user_roles(user_id, role) VALUES ('$($admin.user.id)', 'admin')"
if ($LASTEXITCODE -ne 0) { throw "Could not create isolated order-test admin fixture" }
$adminHeaders = @{ Authorization = "Bearer $($admin.token)" }
$pending = Invoke-RestMethod "$base/admin/providers" -Headers $adminHeaders
$pendingProvider = $pending | Where-Object { $_.username -eq $providerName } | Select-Object -First 1
if (-not $pendingProvider) { throw "pending application missing from admin review" }
Invoke-RestMethod -Method Post -Uri "$base/admin/providers/$($pendingProvider.id)/approve" -Headers $adminHeaders | Out-Null
Write-Output "provider approved through admin review"

$offering = Invoke-RestMethod -Method Post -Uri "$base/offerings" -ContentType "application/json" -Headers $providerHeaders -Body (@{ category_slug = "posters"; title = "Poster printing"; description = "Print and ship posters"; fulfillment_type = "physical"; pricing_type = "quote_only"; lead_time_days = 5 } | ConvertTo-Json)

$buyer = New-Account $buyerName
$buyerHeaders = @{ Authorization = "Bearer $($buyer.token)" }
$order = Invoke-RestMethod -Method Post -Uri "$base/offerings/$($offering.id)/orders" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ brief = "Print 10 posters" } | ConvertTo-Json)
$quote = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "quoted"; quoted_credits = 30 } | ConvertTo-Json)
Write-Output "quote: $($quote.status) $($quote.quoted_credits) credits"

$accepted = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "accepted" } | ConvertTo-Json)
$buyerBalance = Invoke-RestMethod "$base/credits/balance" -Headers $buyerHeaders
$providerBalance = Invoke-RestMethod "$base/credits/balance" -Headers $providerHeaders
Write-Output "accepted: $($accepted.status); buyer=$($buyerBalance.balance); provider=$($providerBalance.balance) (held, not paid yet)"
if ($accepted.status -ne 'accepted' -or $buyerBalance.balance -ne 20 -or $providerBalance.balance -ne 50) { throw "Order acceptance did not hold credits correctly" }

$started = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "in_progress" } | ConvertTo-Json)
$delivered = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "delivered" } | ConvertTo-Json)
$completed = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "completed" } | ConvertTo-Json)
$providerFinal = Invoke-RestMethod "$base/credits/balance" -Headers $providerHeaders
Write-Output "completed: $($completed.status); provider payout balance=$($providerFinal.balance)"
if ($completed.status -ne 'completed' -or $providerFinal.balance -ne 80) { throw "Order completion did not transfer held credits" }

$transitionRejected = $false
try {
  Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "in_progress" } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -notin @(400, 409)) { throw }
  $transitionRejected = $true
  Write-Output "illegal buyer transition rejected: $($_.ErrorDetails.Message)"
}
if (-not $transitionRejected) { throw "Illegal order transition was accepted" }

$order2 = Invoke-RestMethod -Method Post -Uri "$base/offerings/$($offering.id)/orders" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ brief = "Print 2 more posters" } | ConvertTo-Json)
Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order2.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "quoted"; quoted_credits = 10 } | ConvertTo-Json) | Out-Null
Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order2.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "accepted" } | ConvertTo-Json) | Out-Null
$cancelled = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order2.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "cancelled" } | ConvertTo-Json)
$buyerFinal = Invoke-RestMethod "$base/credits/balance" -Headers $buyerHeaders
Write-Output "cancel refund: $($cancelled.status); buyer balance=$($buyerFinal.balance)"
if ($cancelled.status -ne 'cancelled' -or $buyerFinal.balance -ne 20) { throw "Cancelled order did not refund held credits" }
