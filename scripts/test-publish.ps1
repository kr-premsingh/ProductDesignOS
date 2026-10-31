$ErrorActionPreference = "Stop"
$base = if ($env:PDOS_CORE_API_URL) { $env:PDOS_CORE_API_URL } else { "http://localhost:4100" }
$run = [guid]::NewGuid().ToString("N").Substring(0, 8)
$username = "artist$run"
$followerName = "follower$run"
$otherName = "other$run"
$image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII="

$auth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $username; email = "$username@test.dev"; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$followerAuth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $followerName; email = "$followerName@test.dev"; password = "testpass123" } | ConvertTo-Json)
$otherEmail = if ($env:PDOS_TEST_ADMIN_EMAIL) { $env:PDOS_TEST_ADMIN_EMAIL } else { "$otherName@test.dev" }
$otherAuth = Invoke-RestMethod -Method Post -Uri "$base/auth/signup" -ContentType "application/json" -Body (@{ username = $otherName; email = $otherEmail; password = "testpass123"; role = "creator" } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($auth.token)" }
$followerHeaders = @{ Authorization = "Bearer $($followerAuth.token)" }
$otherHeaders = @{ Authorization = "Bearer $($otherAuth.token)" }

function Assert-True($condition, $message) {
  if (-not $condition) { throw $message }
}

Assert-True (-not ($otherAuth.user.roles -contains "admin")) "Unverified password signup granted admin privileges"
$otherMe = Invoke-RestMethod -Uri "$base/auth/me" -Headers $otherHeaders
Assert-True (-not ($otherMe.roles -contains "admin")) "Unverified account has administrative access"
$adminRejected = $false
try {
  Invoke-RestMethod -Uri "$base/admin/providers" -Headers $otherHeaders | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 401) { throw }
  $adminRejected = $true
}
Assert-True $adminRejected "Unverified account accessed the administrative API"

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
Assert-True ($design.asset_url -eq "/core-api/assets/$($design.id)") "Upload bytes were not moved out of the database"
$detail = Invoke-RestMethod "$base/designs/$($design.id)"
Assert-True ($detail.id -eq $design.id -and $detail.asset_url -eq $design.asset_url) "Single-design endpoint did not return the published design"
$storedImage = Invoke-WebRequest -Uri "$base/assets/$($design.id)"
Assert-True ($storedImage.StatusCode -eq 200 -and "$($storedImage.Headers['Content-Type'])" -like "image/png*") "Stored public image was not served as PNG"
Assert-True ("$($storedImage.Headers['X-Content-Type-Options'])" -eq "nosniff") "Stored image is missing content-type protection"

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
$privateImageRejected = $false
try {
  Invoke-WebRequest -Uri "$base/assets/$($privateDesign.id)" | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 404) { throw }
  $privateImageRejected = $true
}
Assert-True $privateImageRejected "Private image was served anonymously"
$privateDetailRejected = $false
try {
  Invoke-RestMethod "$base/designs/$($privateDesign.id)" | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 404) { throw }
  $privateDetailRejected = $true
}
Assert-True $privateDetailRejected "Private design details were exposed anonymously"
foreach ($kind in @('save', 'like')) {
  $privateInteractionRejected = $false
  try { Invoke-RestMethod -Method Post "$base/designs/$($privateDesign.id)/$kind" -Headers $followerHeaders | Out-Null } catch {
    if ([int]$_.Exception.Response.StatusCode -ne 404) { throw }
    $privateInteractionRejected = $true
  }
  Assert-True $privateInteractionRejected "Another user interacted with a private design"
}
$saveOther = Invoke-RestMethod -Method Post "$base/designs/$($otherDesign.id)/save" -Headers $followerHeaders
Assert-True $saveOther.active "Public design was not saved"
$otherInteraction = Invoke-RestMethod "$base/designs/$($otherDesign.id)/interactions" -Headers $followerHeaders
Assert-True ($otherInteraction.saved -and -not $otherInteraction.owned) "Interaction status did not reflect the server state"
Invoke-RestMethod -Method Patch "$base/designs/$($otherDesign.id)/visibility" -Headers $otherHeaders -ContentType "application/json" -Body '{"visibility":"private"}' | Out-Null
$savedAfterPrivacyChange = Invoke-RestMethod "$base/profiles/me/saved" -Headers $followerHeaders
Assert-True (-not ($savedAfterPrivacyChange.id -contains $otherDesign.id)) "Saved list exposed a design after it became private"
Assert-True ((Invoke-RestMethod "$base/designs/$($privateDesign.id)" -Headers $headers).id -eq $privateDesign.id) "Owner could not read their private design"
$ownedPrivateImage = Invoke-WebRequest -Uri "$base/assets/$($privateDesign.id)" -Headers $headers
Assert-True ($ownedPrivateImage.StatusCode -eq 200) "Owner could not access their private image"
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
$followerNotice=$artistNotifications.notifications|Where-Object{$_.kind -eq 'new_follower'}|Select-Object -First 1
Assert-True ([bool]$followerNotice) "New-follower notification was missing"
Assert-True ($followerNotice.actor_avatar_url -eq $followerAvatarUrl -and $followerNotice.actor_verified -eq $false) "Notification actor omitted avatar or verification state"
Assert-True ([bool]($artistNotifications.notifications|Where-Object{$_.kind -eq 'design_published' -and $_.target_id -eq $design.id})) 'Owner publication notification was missing'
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

$invalidImageRejected = $false
try {
  Invoke-RestMethod -Method Post -Uri "$base/designs" -ContentType "application/json" -Headers $headers -Body (@{ category_slug = "posters"; title = "Invalid image"; asset_url = "data:image/png;base64,aGVsbG8=" } | ConvertTo-Json) | Out-Null
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 400) { throw }
  $invalidImageRejected = $true
}
Assert-True $invalidImageRejected "Non-image bytes with an image prefix were accepted"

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
