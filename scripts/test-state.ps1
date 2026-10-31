$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:4100" }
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
if ($get.value.likes.Count -ne 1 -or $get.value.likes[0].id -ne 'seed_poster_1' -or $get.value.categories.'Posters & Wall Art' -ne 3) { throw "Taste state did not survive readback" }

$studioHistory = @(@{ id = "job-test-1"; jobId = "job-test-1"; prompt = "Riso poster"; categorySlug = "posters"; format = "poster"; variantCount = 3; createdAt = 1 })
$studioPut = Invoke-RestMethod -Method Put -Uri "$base/me/state/studio_history" -ContentType "application/json" -Headers $H -Body (@{ value = $studioHistory } | ConvertTo-Json -Depth 6)
$studioGet = Invoke-RestMethod "$base/me/state/studio_history" -Headers $H
Write-Output "studio history: saved=$($studioPut.value.Count) restored=$($studioGet.value.Count) job=$($studioGet.value[0].jobId)"
if ($studioGet.value.Count -ne 1 -or $studioGet.value[0].jobId -ne 'job-test-1') { throw "Studio history did not persist correctly" }

# reject unknown key
$unknownRejected = $false
try {
  Invoke-RestMethod -Method Put -Uri "$base/me/state/evil" -ContentType "application/json" -Headers $H -Body (@{ value = @{} } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 400) { throw }
  $unknownRejected = $true
  Write-Output "unknown key rejected: $($_.ErrorDetails.Message)"
}
if (-not $unknownRejected) { throw "Unknown user-state key was accepted" }
