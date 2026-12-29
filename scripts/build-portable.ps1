param(
    [string]$Version,
    [string]$OutputRoot,
    [string]$LauncherPath
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$appSource = [System.IO.File]::ReadAllText((Join-Path $projectRoot "app.py"))
if ($appSource -notmatch '(?m)^APP_VERSION = "([0-9]+\.[0-9]+\.[0-9]+)"\s*$') {
    throw "无法从 app.py 读取 APP_VERSION"
}
$sourceVersion = $Matches[1]
if ([string]::IsNullOrWhiteSpace($Version)) {
    $Version = $sourceVersion
} elseif ($Version -ne $sourceVersion) {
    throw "便携包版本 '$Version' 与 app.py 版本 '$sourceVersion' 不一致"
}
if ([string]::IsNullOrWhiteSpace($OutputRoot)) {
    $OutputRoot = Join-Path $projectRoot "dist"
}
$OutputRoot = [System.IO.Path]::GetFullPath($OutputRoot)
$packageName = "AlgoArchive-$Version-Windows-x64"
$staging = Join-Path $OutputRoot $packageName
$archivePath = Join-Path $OutputRoot "$packageName.zip"
if ([string]::IsNullOrWhiteSpace($LauncherPath)) {
    $LauncherPath = Join-Path $projectRoot "AlgoArchive.exe"
} else {
    $LauncherPath = [System.IO.Path]::GetFullPath($LauncherPath)
}
if (-not (Test-Path -LiteralPath $LauncherPath -PathType Leaf)) {
    throw "启动器文件不存在: $LauncherPath"
}

$requiredFiles = @(
    "app.py",
    "archive_console.py",
    "cph_runner.py",
    "run.py",
    "AlgoArchive.exe",
    "start.bat",
    "自检.bat",
    "self_check.py",
    "README.md",
    "使用说明.txt",
    "CHANGELOG.md",
    "TEST_REPORT.md",
    "docs\PERFORMANCE.md",
    "docs\history\TEST_REPORT-through-2.4.0.md",
    "launcher\README.md",
    "THIRD_PARTY.txt",
    "LICENSE",
    "DISCLAIMER.md",
    "ACM-ICPC-Windows.ico"
)
foreach ($name in $requiredFiles) {
    $path = Join-Path $projectRoot $name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "缺少发布文件: $path"
    }
}
$launcherVersionInfo = (Get-Item -LiteralPath $LauncherPath).VersionInfo
foreach ($property in @("FileVersion", "ProductVersion")) {
    $actualVersion = ([string]$launcherVersionInfo.$property).Trim()
    if ($actualVersion -ne $Version) {
        throw "AlgoArchive.exe 的 $property 是 '$actualVersion'，与发布版本 '$Version' 不一致；请先重新生成启动器。"
    }
}
$launcherVerifier = Join-Path $projectRoot "scripts\verify-launcher.py"
if (-not (Test-Path -LiteralPath $launcherVerifier -PathType Leaf)) {
    throw "缺少启动器依赖检查脚本: $launcherVerifier"
}
$python = (Get-Command python.exe -ErrorAction Stop).Source
$launcherProbe = @(
    & $python `
        -X utf8 `
        $launcherVerifier `
        $LauncherPath `
        --version $Version `
        --icon (Join-Path $projectRoot "ACM-ICPC-Windows.ico") `
        --source (Join-Path $projectRoot "launcher\AlgoArchive.cpp") 2>&1
)
if ($LASTEXITCODE -ne 0) {
    throw (
        "原生启动器依赖检查失败；请重新生成静态链接启动器。" +
        (($launcherProbe -join "`n").Trim())
    )
}
foreach ($name in @("runtime", "web", "licenses")) {
    $path = Join-Path $projectRoot $name
    if (-not (Test-Path -LiteralPath $path -PathType Container)) {
        throw "缺少发布目录: $path"
    }
}
$runtimePth = Join-Path $projectRoot "runtime\python313._pth"
if (-not (Test-Path -LiteralPath $runtimePth -PathType Leaf)) {
    throw "缺少内置 Python 路径文件: $runtimePth"
}
$runtimePthLines = @(Get-Content -LiteralPath $runtimePth)
if (-not ($runtimePthLines | Where-Object { $_.Trim() -eq ".." })) {
    $runtimePthLines += ".."
    [System.IO.File]::WriteAllLines(
        $runtimePth,
        $runtimePthLines,
        (New-Object System.Text.ASCIIEncoding)
    )
}

New-Item -ItemType Directory -Path $OutputRoot -Force | Out-Null
if (Test-Path -LiteralPath $staging) {
    Remove-Item -LiteralPath $staging -Recurse -Force
}
if (Test-Path -LiteralPath $archivePath) {
    Remove-Item -LiteralPath $archivePath -Force
}
New-Item -ItemType Directory -Path $staging | Out-Null

foreach ($name in $requiredFiles) {
    $sourcePath = Join-Path $projectRoot $name
    $destinationPath = Join-Path $staging $name
    if ($name -eq "AlgoArchive.exe") {
        $sourcePath = $LauncherPath
    }
    $destinationDirectory = Split-Path -Parent $destinationPath
    if (-not (Test-Path -LiteralPath $destinationDirectory -PathType Container)) {
        New-Item -ItemType Directory -Path $destinationDirectory -Force | Out-Null
    }
    Copy-Item -LiteralPath $sourcePath -Destination $destinationPath
}
foreach ($name in @("runtime", "web", "licenses")) {
    $source = Join-Path $projectRoot $name
    if (Test-Path -LiteralPath $source -PathType Container) {
        Copy-Item -LiteralPath $source -Destination $staging -Recurse
    }
}

$bundledPython = Join-Path $staging "runtime\python.exe"
$runtimeProbe = @(
    & $bundledPython -X utf8 -c "import app, cph_runner; print(app.APP_VERSION)" 2>&1
)
$runtimeProbeText = ($runtimeProbe -join "`n").Trim()
if ($LASTEXITCODE -ne 0 -or $runtimeProbeText -ne $Version) {
    throw "内置 Python 无法导入应用模块或版本不一致: $runtimeProbeText"
}
$packageSmoke = @(
    & $python -X utf8 (Join-Path $PSScriptRoot "smoke-release-package.py") `
        --root $staging 2>&1
)
if ($LASTEXITCODE -ne 0) {
    throw "便携包内 Python API 烟测失败:`n$(($packageSmoke -join "`n").Trim())"
}

$screenshots = Join-Path $projectRoot "docs\screenshots"
if (Test-Path -LiteralPath $screenshots -PathType Container) {
    New-Item -ItemType Directory -Path (Join-Path $staging "docs") -Force | Out-Null
    Copy-Item -LiteralPath $screenshots -Destination (Join-Path $staging "docs") -Recurse
}
$shortcutScript = Join-Path $projectRoot "scripts\create-desktop-shortcut.ps1"
if (-not (Test-Path -LiteralPath $shortcutScript -PathType Leaf)) {
    throw "缺少发布文件: $shortcutScript"
}
New-Item -ItemType Directory -Path (Join-Path $staging "scripts") | Out-Null
Copy-Item -LiteralPath $shortcutScript -Destination (Join-Path $staging "scripts")

$utf8 = New-Object System.Text.UTF8Encoding($false, $true)
$sourceRevision = (& git -C $projectRoot rev-parse HEAD 2>$null | Out-String).Trim()
$sourceDirty = [bool]((& git -C $projectRoot status --porcelain 2>$null | Out-String).Trim())
$indexText = [System.IO.File]::ReadAllText((Join-Path $staging "web\index.html"))
$assetVersion = [regex]::Match($indexText, 'app\.js\?v=([^"\s]+)').Groups[1].Value
$buildInfo = [ordered]@{
    version = $Version
    built_at_utc = [DateTime]::UtcNow.ToString("o")
    source_revision = $sourceRevision
    source_dirty = $sourceDirty
    asset_version = $assetVersion
}
[System.IO.File]::WriteAllText(
    (Join-Path $staging "build-info.json"),
    ($buildInfo | ConvertTo-Json),
    (New-Object System.Text.UTF8Encoding($false))
)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$lfExtensions = @(".py", ".js", ".cjs", ".mjs", ".css", ".html")
Get-ChildItem -LiteralPath $staging -Recurse -File |
    Where-Object { $_.Extension -in ($lfExtensions + @(".bat", ".ps1")) } |
    ForEach-Object {
        $text = $utf8.GetString([System.IO.File]::ReadAllBytes($_.FullName))
        $text = $text.Replace("`r`n", "`n").Replace("`r", "`n")
        if ($_.Extension -in @(".bat", ".ps1")) {
            $text = $text.Replace("`n", "`r`n")
        }
        [System.IO.File]::WriteAllText($_.FullName, $text, $utf8NoBom)
    }

Get-ChildItem -LiteralPath $staging -Recurse -Force -Directory |
    Where-Object { $_.Name -in @("__pycache__", ".qa-data", ".test-tmp", "backups") } |
    Remove-Item -Recurse -Force
Get-ChildItem -LiteralPath $staging -Recurse -Force -File |
    Where-Object { $_.Name -in @("archive.sqlite3", "runtime.lock") -or $_.Extension -eq ".lnk" } |
    Remove-Item -Force

$hashLines = Get-ChildItem -LiteralPath $staging -Recurse -File |
    Sort-Object FullName |
    ForEach-Object {
        $relative = [System.IO.Path]::GetRelativePath($staging, $_.FullName).Replace("\", "/")
        $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $relative"
    }
$hashLines | Set-Content -LiteralPath (Join-Path $staging "SHA256SUMS.txt") -Encoding utf8

Compress-Archive -Path (Join-Path $staging "*") -DestinationPath $archivePath -CompressionLevel Optimal
$archiveHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash
"$archiveHash  $([System.IO.Path]::GetFileName($archivePath))" |
    Set-Content -LiteralPath "$archivePath.sha256" -Encoding ascii

Write-Output $archivePath
