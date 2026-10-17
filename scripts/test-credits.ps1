$ErrorActionPreference = "Stop"
$base = "http://localhost:4100"
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$user = "buyer$ts"

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $user; email = "$user@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$tok = $auth.token
$H = @{ Authorization = "Bearer $tok" }

$bal = Invoke-RestMethod "$base/credits/balance" -Headers $H
Write-Output "balance after signup: $($bal.balance)"

$buy = Invoke-RestMethod -Method Post -Uri "$base/designs/seed_poster_1/purchase" -ContentType "application/json" -Headers $H -Body (@{ credits = 49 } | ConvertTo-Json)
Write-Output "purchase: ok=$($buy.ok) already_owned=$($buy.already_owned) balance=$($buy.balance)"

$buy2 = Invoke-RestMethod -Method Post -Uri "$base/designs/seed_poster_1/purchase" -ContentType "application/json" -Headers $H -Body (@{ credits = 49 } | ConvertTo-Json)
Write-Output "re-buy:  already_owned=$($buy2.already_owned) balance=$($buy2.balance)"

$top = Invoke-RestMethod -Method Post -Uri "$base/credits/topup" -ContentType "application/json" -Headers $H -Body (@{ credits = 200 } | ConvertTo-Json)
Write-Output "after topup +200: balance=$($top.balance)"

try {
  Invoke-RestMethod -Method Post -Uri "$base/designs/seed_ui_1/purchase" -ContentType "application/json" -Headers $H -Body (@{ credits = 99999 } | ConvertTo-Json) | Out-Null
} catch {
  Write-Output "overspend rejected: $($_.ErrorDetails.Message)"
}
