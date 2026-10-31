$ErrorActionPreference='Stop'
$base=if($env:PDOS_CORE_API_URL){$env:PDOS_CORE_API_URL}else{'http://127.0.0.1:14100'}
if(-not $env:PDOS_TEST_COMPOSE_FILE -or -not $env:PDOS_TEST_AI_MOCK_URL -or ([uri]$base).Host -notin @('127.0.0.1','localhost')){throw 'Use only the isolated moderation fixture stack'}
$run=[guid]::NewGuid().ToString('N').Substring(0,8)
$png=[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=')
$image='data:image/png;base64,'+[Convert]::ToBase64String($png)
function Assert-True($condition,$message){if(-not $condition){throw $message}}
function Assert-Rejected($action,$code){$rejected=$false;try{& $action|Out-Null}catch{if([int]$_.Exception.Response.StatusCode -ne $code){throw};$rejected=$true};Assert-True $rejected "Expected HTTP $code"}
function New-Account($name){Invoke-RestMethod -Method Post "$base/auth/signup" -ContentType 'application/json' -Body (@{username=$name;email="$name@test.dev";password='testpass123'}|ConvertTo-Json)}
function Mode($mode){Invoke-WebRequest -Method Post "$($env:PDOS_TEST_AI_MOCK_URL)/control/moderation/$mode"|Out-Null}
function Upload($asset,$headers,$visibility='public'){Invoke-RestMethod -Method Post "$base/designs" -Headers $headers -ContentType 'application/json' -Body (@{category_slug='posters';title="Moderation $run";asset_url=$asset;visibility=$visibility;publication_status='approved'}|ConvertTo-Json)}
$owner=New-Account "uploader$run"
$admin=New-Account "reviewer$run"
$ownerHeaders=@{Authorization="Bearer $($owner.token)"}
$adminHeaders=@{Authorization="Bearer $($admin.token)"}
docker compose -p dooniq-launch-check -f $env:PDOS_TEST_COMPOSE_FILE exec -T postgres psql -U pdos -d dooniq_launch_test -v ON_ERROR_STOP=1 -c "INSERT INTO user_roles(user_id,role) VALUES ('$($admin.user.id)','admin')"
if($LASTEXITCODE -ne 0){throw 'Moderation admin fixture failed'}
Mode 'safe'
$large=New-Object byte[] (5*1024*1024)
[Array]::Copy($png,$large,$png.Length)
$fiveMB=Upload ('data:image/png;base64,'+[Convert]::ToBase64String($large)) $ownerHeaders
Assert-True ($fiveMB.visibility -eq 'public' -and $fiveMB.publication_status -eq 'approved') 'Exact 5 MB upload failed'
$tooLarge=New-Object byte[] (5*1024*1024+1)
[Array]::Copy($png,$tooLarge,$png.Length)
Assert-Rejected {Upload ('data:image/png;base64,'+[Convert]::ToBase64String($tooLarge)) $ownerHeaders} 400
Assert-Rejected {Upload 'https://example.com/changeable.png' $ownerHeaders} 400
Mode 'block'
Assert-Rejected {Upload $image $ownerHeaders} 400
Mode 'review'
$pending=Upload $image $ownerHeaders
Assert-True ($pending.visibility -eq 'private' -and $pending.publication_status -eq 'pending') 'Uncertain upload was publicly exposed'
Assert-Rejected {Invoke-WebRequest "$base/assets/$($pending.id)"} 404
Assert-Rejected {Invoke-RestMethod "$base/admin/image-reviews" -Headers $ownerHeaders} 401
Assert-Rejected {Invoke-RestMethod -Method Patch "$base/admin/image-reviews/$($pending.id)" -Headers $ownerHeaders -ContentType 'application/json' -Body '{"decision":"approve"}'} 401
$queueResponse=Invoke-WebRequest "$base/admin/image-reviews" -Headers $adminHeaders
Assert-True ("$($queueResponse.Headers['Cache-Control'])" -match 'no-store') 'Review queue is cacheable'
$queue=$queueResponse.Content|ConvertFrom-Json
Assert-True ($queue.designs.id -contains $pending.id) 'Uncertain image was not in the approval queue'
Assert-True ((Invoke-WebRequest "$base/assets/$($pending.id)" -Headers $adminHeaders).StatusCode -eq 200) 'Admin could not inspect pending image'
$approved=Invoke-RestMethod -Method Patch "$base/admin/image-reviews/$($pending.id)" -Headers $adminHeaders -ContentType 'application/json' -Body '{"decision":"approve"}'
Assert-True ($approved.visibility -eq 'public') 'Approved image was not published'
Assert-True ((Invoke-WebRequest "$base/assets/$($pending.id)").StatusCode -eq 200) 'Approved image is not public'
$withdrawn=Upload $image $ownerHeaders
Invoke-RestMethod -Method Patch "$base/designs/$($withdrawn.id)/visibility" -Headers $ownerHeaders -ContentType 'application/json' -Body '{"visibility":"private"}'|Out-Null
Assert-Rejected {Invoke-RestMethod -Method Patch "$base/admin/image-reviews/$($withdrawn.id)" -Headers $adminHeaders -ContentType 'application/json' -Body '{"decision":"approve"}'} 409
Invoke-RestMethod -Method Patch "$base/designs/$($approved.id)/visibility" -Headers $ownerHeaders -ContentType 'application/json' -Body '{"visibility":"private"}'|Out-Null
$resubmitted=Invoke-RestMethod -Method Patch "$base/designs/$($approved.id)/visibility" -Headers $ownerHeaders -ContentType 'application/json' -Body '{"visibility":"public"}'
Assert-True ($resubmitted.visibility -eq 'private' -and $resubmitted.publication_status -eq 'pending') 'Withdrawal reused a stale approval without screening'
Mode 'unavailable'
$unavailable=Upload $image $ownerHeaders
Assert-True ($unavailable.visibility -eq 'private' -and $unavailable.publication_status -eq 'pending') 'Screening failure published an image'
Invoke-RestMethod -Method Patch "$base/admin/image-reviews/$($unavailable.id)" -Headers $adminHeaders -ContentType 'application/json' -Body '{"decision":"reject"}'|Out-Null
Assert-Rejected {Invoke-RestMethod -Method Patch "$base/designs/$($unavailable.id)/visibility" -Headers $ownerHeaders -ContentType 'application/json' -Body '{"visibility":"public"}'} 400
Mode 'safe'
$private=Upload $image $ownerHeaders 'private'
Mode 'block'
Assert-Rejected {Invoke-RestMethod -Method Patch "$base/designs/$($private.id)/visibility" -Headers $ownerHeaders -ContentType 'application/json' -Body '{"visibility":"public"}'} 400
Assert-Rejected {Invoke-WebRequest "$base/assets/$($private.id)"} 404
Mode 'safe'
Write-Output '5 MB limit, immutable uploads, blocking, private review/failure handling, admin decisions, and withdrawal protection passed'