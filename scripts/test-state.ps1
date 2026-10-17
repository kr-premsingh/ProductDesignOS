$ErrorActionPreference = "Stop"
$base = "http://localhost:4100"
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$user = "sync$ts"

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $user; email = "$user@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($auth.token)" }

# empty state first
$empty = Invoke-RestMethod "$base/me/state/taste" -Headers $H
Write-Output "initial taste: $($empty.value | ConvertTo-Json -Compress)"

# put a taste profile
$put = Invoke-RestMethod -Method Put -Uri "$base/me/state/taste" -ContentType "application/json" -Headers $H -Body (@{ value = @{ likes = @(@{ id = "seed_poster_1"; at = 1 }); nopes = @(); categories = @{ "Posters & Wall Art" = 3 } } } | ConvertTo-Json -Depth 6)
Write-Output "put taste: $($put.value.categories.'Posters & Wall Art') liked=$($put.value.likes.Count)"

# read back
$get = Invoke-RestMethod "$base/me/state/taste" -Headers $H
Write-Output "get taste: likes=$($get.value.likes.Count) categories=$($get.value.categories.PSObject.Properties.Name -join ',')"

# reject unknown key
try {
  Invoke-RestMethod -Method Put -Uri "$base/me/state/evil" -ContentType "application/json" -Headers $H -Body (@{ value = @{} } | ConvertTo-Json) | Out-Null
} catch {
  Write-Output "unknown key rejected: $($_.ErrorDetails.Message)"
}
