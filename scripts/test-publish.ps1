$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:4100" }
$run = [guid]::NewGuid().ToString("N").Substring(0, 8)
$username = "artist$run"
$followerName = "follower$run"
$otherName = "other$run"
$image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII="

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $username; email = "$username@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$followerAuth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $followerName; email = "$followerName@test.dev"; password = "testpass123" } | ConvertTo-Json)
$otherAuth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $otherName; email = "$otherName@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($auth.token)" }
$followerHeaders = @{ Authorization = "Bearer $($followerAuth.token)" }
$otherHeaders = @{ Authorization = "Bearer $($otherAuth.token)" }

function Assert-True($condition, $message) {
  if (-not $condition) { throw $message }
}

Assert-True ($auth.user.verified -eq $false -and $null -eq $auth.user.avatar_url) "New password account verification or avatar defaults are incorrect"

$avatarUrl = "https://example.test/$run.png"
$followerAvatarUrl = "https://example.test/$followerName.png"
Invoke-RestMethod -Method Patch -Uri "$base/profiles/me" -ContentType "application/json" -Headers $headers -Body (@{ avatar_url = $avatarUrl } | ConvertTo-Json) | Out-Null
Invoke-RestMethod -Method Patch -Uri "$base/profiles/me" -ContentType "application/json" -Headers $followerHeaders -Body (@{ avatar_url = $followerAvatarUrl } | ConvertTo-Json) | Out-Null

$meWithAvatar = Invoke-RestMethod -Uri "$base/auth/me" -Headers $headers
Assert-True ($meWithAvatar.avatar_url -eq $avatarUrl -and $meWithAvatar.verified -eq $false) "Authenticated user response omitted avatar or verification state"

$design = Invoke-RestMethod -Method Post -Uri "$base/designs" -ContentType "application/json" -Headers $headers -Body (@{ category_slug = "posters"; title = "Uploaded poster test"; prompt = "Local upload smoke test"; asset_url = $image; visibility = "public"; tags = @("test", "poster") } | ConvertTo-Json)
Write-Output "created: id=$($design.id) owner=$($design.owner_id) visibility=$($design.visibility)"
Assert-True ($design.visibility -eq "public" -and $design.owner_id -eq $auth.user.id) "Uploaded design ownership or visibility is incorrect"

$feed = Invoke-RestMethod "$base/designs?limit=100"
$visible = $feed | Where-Object { $_.id -eq $design.id }
Assert-True ([bool]$visible) "Public feed did not contain the uploaded design"

$profile = Invoke-RestMethod "$base/profiles/$username"
Assert-True ([bool]($profile.designs | Where-Object { $_.id -eq $design.id })) "Owner profile did not contain the uploaded design"
Assert-True ($profile.profile.avatar_url -eq $avatarUrl -and $profile.profile.verified -eq $false) "Public profile omitted avatar or verification state"

$otherDesign = Invoke-RestMethod -Method Post -Uri "$base/designs" -ContentType "application/json" -Headers $otherHeaders -Body (@{ category_slug = "posters"; title = "Other public design"; asset_url = $image; visibility = "public" } | ConvertTo-Json)
$suggestions = Invoke-RestMethod -Uri "$base/users/recommended" -Headers $followerHeaders
$suggestedArtist = $suggestions | Where-Object { $_.id -eq $auth.user.id }
Assert-True ([bool]$suggestedArtist) "Recommendations did not include a real creator"
Assert-True ($suggestedArtist.avatar_url -eq $avatarUrl -and $suggestedArtist.verified -eq $false) "Recommendation omitted avatar or verification state"

$follow = Invoke-RestMethod -Method Post -Uri "$base/users/$username/follow" -Headers $followerHeaders
Assert-True $follow.active "Follow action did not activate"
$followStatus = Invoke-RestMethod -Uri "$base/users/$username/follow" -Headers $followerHeaders
Assert-True $followStatus.active "Follow status endpoint did not reflect the follow"
$followingList = Invoke-RestMethod -Uri "$base/profiles/me/following" -Headers $followerHeaders
Assert-True ([bool]($followingList | Where-Object { $_.id -eq $auth.user.id })) "Owner following list omitted a followed user"
$followersList = Invoke-RestMethod -Uri "$base/profiles/me/followers" -Headers $headers
Assert-True ([bool]($followersList | Where-Object { $_.id -eq $followerAuth.user.id })) "Owner followers list omitted a follower"
$suggestionsAfterFollow = Invoke-RestMethod -Uri "$base/users/recommended" -Headers $followerHeaders
Assert-True (-not [bool]($suggestionsAfterFollow | Where-Object { $_.id -eq $auth.user.id })) "Already-followed creator remained recommended"

$followedDesign = Invoke-RestMethod -Method Post -Uri "$base/designs" -ContentType "application/json" -Headers $headers -Body (@{ category_slug = "posters"; title = "New followed design"; asset_url = $image; visibility = "public" } | ConvertTo-Json)
$privateDesign = Invoke-RestMethod -Method Post -Uri "$base/designs" -ContentType "application/json" -Headers $headers -Body (@{ category_slug = "posters"; title = "Private followed design"; asset_url = $image; visibility = "private" } | ConvertTo-Json)
$followingFeed = Invoke-RestMethod -Uri "$base/feed/following" -Headers $followerHeaders
Assert-True ([bool]($followingFeed | Where-Object { $_.id -eq $followedDesign.id })) "Following feed omitted a followed creator's public design"
Assert-True (-not [bool]($followingFeed | Where-Object { $_.id -eq $privateDesign.id })) "Following feed exposed a private design"
Assert-True (-not [bool]($followingFeed | Where-Object { $_.id -eq $otherDesign.id })) "Following feed included a non-followed creator's design"

Invoke-RestMethod -Method Delete -Uri "$base/users/$username/follow" -Headers $followerHeaders | Out-Null
$followingAfterUnfollow = Invoke-RestMethod -Uri "$base/profiles/me/following" -Headers $followerHeaders
Assert-True (-not [bool]($followingAfterUnfollow | Where-Object { $_.id -eq $auth.user.id })) "Unfollow did not remove the creator from Following"
$statusAfterUnfollow = Invoke-RestMethod -Uri "$base/users/$username/follow" -Headers $followerHeaders
Assert-True (-not $statusAfterUnfollow.active) "Follow status remained active after unfollow"

$artistNotifications = Invoke-RestMethod -Uri "$base/notifications" -Headers $headers
Assert-True ($artistNotifications.unread_count -eq 1 -and $artistNotifications.notifications[0].kind -eq "new_follower") "New-follower notification was missing"
Assert-True ($artistNotifications.notifications[0].actor_avatar_url -eq $followerAvatarUrl -and $artistNotifications.notifications[0].actor_verified -eq $false) "Notification actor omitted avatar or verification state"
$followerNotifications = Invoke-RestMethod -Uri "$base/notifications" -Headers $followerHeaders
Assert-True ($followerNotifications.unread_count -eq 1 -and $followerNotifications.notifications[0].kind -eq "new_design") "New-design notification was missing"
Assert-True ($followerNotifications.notifications[0].actor_avatar_url -eq $avatarUrl -and $followerNotifications.notifications[0].actor_verified -eq $false) "Design notification actor omitted avatar or verification state"
Invoke-RestMethod -Method Patch -Uri "$base/notifications/$($followerNotifications.notifications[0].id)/read" -Headers $followerHeaders | Out-Null
$readNotifications = Invoke-RestMethod -Uri "$base/notifications" -Headers $followerHeaders
Assert-True ($readNotifications.unread_count -eq 0) "Mark-read did not clear the unread count"
Invoke-RestMethod -Method Patch -Uri "$base/notifications/read-all" -Headers $headers | Out-Null
$artistReadNotifications = Invoke-RestMethod -Uri "$base/notifications" -Headers $headers
Assert-True ($artistReadNotifications.unread_count -eq 0) "Mark-all-read did not clear the unread count"

$invalidRejected = $false
try {
  Invoke-RestMethod -Method Post -Uri "$base/designs" -ContentType "application/json" -Headers $headers -Body (@{ category_slug = "unknown"; title = "Invalid category"; asset_url = $image } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 400) { throw }
  $invalidRejected = $true
}
Assert-True $invalidRejected "Invalid category was unexpectedly accepted"

$newUsername = "renamed$run"
$renamedProfile = Invoke-RestMethod -Method Patch -Uri "$base/profiles/me" -ContentType "application/json" -Headers $headers -Body (@{ username = $newUsername } | ConvertTo-Json)
Assert-True ($renamedProfile.username -eq $newUsername) "Profile handle did not update"
$me = Invoke-RestMethod -Uri "$base/auth/me" -Headers $headers
Assert-True ($me.username -eq $newUsername) "Authenticated session did not reflect the new handle"
$renamedPublicProfile = Invoke-RestMethod -Uri "$base/profiles/$newUsername"
Assert-True ($renamedPublicProfile.profile.username -eq $newUsername) "Renamed public profile was not found"

$duplicateRejected = $false
try {
  Invoke-RestMethod -Method Patch -Uri "$base/profiles/me" -ContentType "application/json" -Headers $headers -Body (@{ username = $otherName } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 409) { throw }
  $duplicateRejected = $true
}
Assert-True $duplicateRejected "An existing username was unexpectedly accepted"
Write-Output "publish, recommendations, owner connections, unfollow, handle updates, and notifications passed"
