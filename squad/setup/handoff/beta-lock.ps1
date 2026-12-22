# One phone beta at a time across all PCs (3z3): the lock is a ref on GitHub, refs/locks/beta. No branch, so nothing runs because of it.
# Making it only works when it is not there, and GitHub decides which of two PCs came first. Used by ship-beta.ps1, which holds the PC's own lock too.
# Whoever holds it renews it before every long step; one not renewed for $BetaLockStale minutes was left by a PC that went off, and may be taken over.
# So may one this PC left itself: $mark remembers it, and the PC's own lock says that run is gone.
$BetaLockRef = 'refs/locks/beta'; if (-not $BetaLockStale) { $BetaLockStale = 180 }
$script:betaLock = ''

function Get-BetaLock {   # its commit on GitHub, or '' when it is free
  $o = @(cmd /c "git ls-remote origin $BetaLockRef 2>nul"); if ($LASTEXITCODE -ne 0) { throw 'GitHub did not answer, so nobody can say if another beta is being released' }
  if ($o.Count -and $o[0] -match '^([0-9a-f]{40})') { $Matches[1] } else { '' }
}
# puts ours there, only if what is there now is exactly $old ('' = nothing)
function Set-BetaLock($text, $old, $mark) {
  $new = "$(git commit-tree 'HEAD^{tree}' -m "$text ($([guid]::NewGuid().ToString('N').Substring(0, 8)))")".Trim(); if ($new -notmatch '^[0-9a-f]{40}$') { throw 'the lock could not be made' }
  cmd /c "git push -q --no-verify --force-with-lease=$BetaLockRef`:$old origin $new`:$BetaLockRef >nul 2>nul"
  if ((Get-BetaLock) -ne $new) { return $false }   # (asked again: a push can arrive although its answer got lost)
  $script:betaLock = $new; [IO.File]::WriteAllText($mark, $new); $true
}
function Enter-BetaLock($text, $mark) {   # '' when it is ours now, else who has it
  $is = Get-BetaLock
  if ($is) {
    cmd /c "git fetch -q --no-write-fetch-head origin $BetaLockRef 2>nul"
    $info = "$(git log -1 --format='%ct %s' $is 2>$null)"; $what = 'another beta'; $age = 0
    if ($info -match '^(\d+) (.*?)( \(\w+\))?$') { $what = $Matches[2]; $age = [int](([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - [long]$Matches[1]) / 60) }
    $mine = (Test-Path -LiteralPath $mark) -and ([IO.File]::ReadAllText($mark).Trim() -eq $is)
    if (-not $mine -and $age -lt $BetaLockStale) { return "$what is being released by another PC (last sign of life $age min ago)" }
  }
  if (Set-BetaLock $text $is $mark) { '' } else { 'another PC was just quicker' }
}
function Update-BetaLock($text, $mark) { if (-not $script:betaLock) { return $false }; Set-BetaLock $text $script:betaLock $mark }   # $false: somebody else has it now
function Exit-BetaLock($mark) {
  if (-not $script:betaLock) { return }
  cmd /c "git push -q --no-verify --force-with-lease=$BetaLockRef`:$($script:betaLock) origin :$BetaLockRef >nul 2>nul"
  if ($LASTEXITCODE -eq 0) { Remove-Item -LiteralPath $mark -Force -ErrorAction SilentlyContinue }   # (offline: the mark stays, so the next beta here takes it over)
  $script:betaLock = ''
}
