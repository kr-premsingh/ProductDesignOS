$ErrorActionPreference = "Stop"
$base = "http://localhost:4100"
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$providerName = "provider$ts"
$buyerName = "buyer$ts"

function New-Account($username) {
  return Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $username; email = "$username@test.dev"; password = "testpass123"; role = "provider" } | ConvertTo-Json)
}

$provider = New-Account $providerName
$providerHeaders = @{ Authorization = "Bearer $($provider.token)" }
Invoke-RestMethod -Method Post -Uri "$base/providers/onboard" -ContentType "application/json" -Headers $providerHeaders -Body (@{ categories = @("Posters"); capabilities = @("Print"); portfolio = @("https://example.com/1", "https://example.com/2", "https://example.com/3") } | ConvertTo-Json -Depth 4) | Out-Null

try {
  Invoke-RestMethod -Method Post -Uri "$base/offerings" -ContentType "application/json" -Headers $providerHeaders -Body (@{ category_slug = "posters"; title = "Premature listing"; description = "Must be blocked"; fulfillment_type = "physical"; pricing_type = "quote_only" } | ConvertTo-Json) | Out-Null
  throw "pending provider unexpectedly created an offering"
} catch {
  Write-Output "pending provider blocked: $($_.ErrorDetails.Message)"
}

$adminName = "admin$ts"
$admin = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $adminName; email = "prem@productdesignos.com"; password = "testpass123"; role = "user" } | ConvertTo-Json)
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

$started = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "in_progress" } | ConvertTo-Json)
$delivered = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "delivered" } | ConvertTo-Json)
$completed = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "completed" } | ConvertTo-Json)
$providerFinal = Invoke-RestMethod "$base/credits/balance" -Headers $providerHeaders
Write-Output "completed: $($completed.status); provider payout balance=$($providerFinal.balance)"

try {
  Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "in_progress" } | ConvertTo-Json) | Out-Null
  throw "illegal transition unexpectedly succeeded"
} catch {
  Write-Output "illegal buyer transition rejected: $($_.ErrorDetails.Message)"
}

$order2 = Invoke-RestMethod -Method Post -Uri "$base/offerings/$($offering.id)/orders" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ brief = "Print 2 more posters" } | ConvertTo-Json)
Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order2.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "quoted"; quoted_credits = 10 } | ConvertTo-Json) | Out-Null
Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order2.id)" -ContentType "application/json" -Headers $buyerHeaders -Body (@{ status = "accepted" } | ConvertTo-Json) | Out-Null
$cancelled = Invoke-RestMethod -Method Patch -Uri "$base/orders/$($order2.id)" -ContentType "application/json" -Headers $providerHeaders -Body (@{ status = "cancelled" } | ConvertTo-Json)
$buyerFinal = Invoke-RestMethod "$base/credits/balance" -Headers $buyerHeaders
Write-Output "cancel refund: $($cancelled.status); buyer balance=$($buyerFinal.balance)"
