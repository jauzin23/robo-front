# Exercise the legacy single-EXE swap in an isolated profile without starting the game.
param([string]$Previous = "$env:LOCALAPPDATA\VaiVarrer")
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..\vaivarrer-desktop'
$release = Join-Path $root 'build\bin\vaivarrer.exe'
$updater = Join-Path $root 'backend\updater\build\bin\vaivarrer-updater.exe'
$original = $env:LOCALAPPDATA
$dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("vv-upgrade-" + [guid]::NewGuid()))
try {
    $env:LOCALAPPDATA = $dir.FullName
    $test = New-Item -ItemType Directory -Path "$dir\VaiVarrer"
    Copy-Item -LiteralPath "$Previous\vaivarrer.exe" -Destination $test
    Copy-Item -LiteralPath "$Previous\bin" -Destination $test -Recurse
    $legacy = (Get-FileHash "$test\bin\vaivarrer-bot.exe").Hash
    Copy-Item -LiteralPath $release -Destination "$test\new.exe"
    $swap = Start-Process -WindowStyle Hidden -FilePath $updater -ArgumentList @(
        '--source', "`"$test\new.exe`"", '--target', "`"$test\vaivarrer.exe`""
    ) -PassThru -Wait
    if ($swap.ExitCode -or (Get-FileHash "$test\vaivarrer.exe").Hash -ne (Get-FileHash $release).Hash) {
        throw 'Invalid desktop replacement'
    }
    foreach ($phase in @("upgrade", "reuse", "repair")) {
        $proc = Start-Process -WindowStyle Hidden -FilePath "$test\vaivarrer.exe" -ArgumentList '--engine-check' -PassThru -Wait
        if ($proc.ExitCode) { throw "$phase failed" }
        $engines = @(Get-ChildItem "$test\engines" -Recurse -Filter vaivarrer-bot.exe)
        if ($engines.Count -ne 1) { throw 'Expected one active engine' }
        $engine = $engines[0]
        if ((Get-FileHash $engine.FullName).Hash -ne (Get-FileHash "$root\backend\bot\bin\vaivarrer-bot\vaivarrer-bot.exe").Hash) {
            throw 'Wrong engine'
        }
        if ($phase -eq "reuse") {
            if (!$engine.FullName.StartsWith($dir.FullName + '\')) { throw 'Unexpected target' }
            Set-Content -LiteralPath $engine.FullName -Value 'damaged'
        }
        Write-Output "$phase OK"
    }
    if ((Get-FileHash "$test\bin\vaivarrer-bot.exe").Hash -ne $legacy) { throw 'Legacy engine changed' }
} finally {
    $env:LOCALAPPDATA = $original
    $temp = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')
    if ($dir.Parent.FullName -eq $temp -and $dir.Name -match '^vv-upgrade-[a-f0-9-]{36}$') {
        Remove-Item -LiteralPath $dir.FullName -Recurse -Force
    }
}
