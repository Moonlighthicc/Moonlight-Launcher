param([string]$Root = (Split-Path -Parent $PSScriptRoot))

$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path -LiteralPath $Root).Path
$upstream = Join-Path $Root 'launcheroldcopy'
if (-not (Test-Path -LiteralPath $upstream -PathType Container)) {
    throw "Missing comparison directory: $upstream"
}

function Get-AuditFiles([string]$Base, [bool]$IsCurrent) {
    $excluded = @('.git', '.svelte-kit', 'node_modules', 'target', 'dist', 'build')
    if ($IsCurrent) { $excluded += @('launcheroldcopy', 'launcherdownloadsexample') }
    $pending = [System.Collections.Generic.Stack[string]]::new()
    $pending.Push($Base)
    while ($pending.Count) {
        foreach ($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
            if ($item.PSIsContainer) {
                if ($item.Name -notin $excluded) { $pending.Push($item.FullName) }
            } else {
                [pscustomobject]@{
                    Path = $item.FullName.Substring($Base.Length + 1).Replace('\', '/')
                    Hash = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash
                }
            }
        }
    }
}

$byPath = @{}
$byHash = @{}
foreach ($file in Get-AuditFiles $upstream $false) {
    $byPath[$file.Path] = $file.Hash
    if (-not $byHash.ContainsKey($file.Hash)) {
        $byHash[$file.Hash] = [System.Collections.Generic.List[string]]::new()
    }
    $byHash[$file.Hash].Add($file.Path)
}

Get-AuditFiles $Root $true | Sort-Object Path | ForEach-Object {
    $samePath = $byPath.ContainsKey($_.Path)
    $sameHash = $byHash.ContainsKey($_.Hash)
    $signal = if ($samePath -and $byPath[$_.Path] -eq $_.Hash) { 'ExactSamePath' }
              elseif ($sameHash) { 'ExactOtherPath' }
              elseif ($samePath) { 'DifferentSamePath' }
              else { 'NoExactOrPathMatch' }
    [pscustomobject]@{
        Path = $_.Path
        Signal = $signal
        SamePathInReference = $samePath
        ExactReferencePaths = if ($sameHash) { $byHash[$_.Hash] -join ' | ' } else { '' }
        SHA256 = $_.Hash
    }
}
