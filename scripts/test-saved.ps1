$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:4100" }
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$user = "saver$ts"

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $user; email = "$user@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($auth.token)" }

Invoke-RestMethod -Method Post -Uri "$base/designs/seed_merch_1/save" -Headers $H | Out-Null
Invoke-RestMethod -Method Post -Uri "$base/designs/seed_ui_2/save" -Headers $H | Out-Null
$saved = Invoke-RestMethod "$base/profiles/me/saved" -Headers $H
Write-Output "saved count: $($saved.Count)"
if ($saved.Count -ne 2 -or -not ($saved.id -contains 'seed_merch_1') -or -not ($saved.id -contains 'seed_ui_2')) { throw "Saved designs did not persist correctly" }
$saved | ForEach-Object { Write-Output "  - $($_.title)" }
