$ErrorActionPreference = "Stop"
$base = "http://localhost:4100"
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$user = "saver$ts"

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $user; email = "$user@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($auth.token)" }

Invoke-RestMethod -Method Post -Uri "$base/designs/seed_merch_1/save" -Headers $H | Out-Null
Invoke-RestMethod -Method Post -Uri "$base/designs/seed_ui_2/save" -Headers $H | Out-Null
$saved = Invoke-RestMethod "$base/profiles/me/saved" -Headers $H
Write-Output "saved count: $($saved.Count)"
$saved | ForEach-Object { Write-Output "  - $($_.title)" }
