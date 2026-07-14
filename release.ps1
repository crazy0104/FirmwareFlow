#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Build Tauri desktop app and copy release artifacts to the project release directory.

.DESCRIPTION
    1. Reads the version from src-tauri/Cargo.toml.
    2. Runs `tauri build` to produce the Windows NSIS installer and portable exe.
    3. Creates a versioned folder under <repo>/release/v<version>/ and copies the
       NSIS installer (.exe), portable exe, and any other bundle artifacts into it.

.PARAMETER SkipBuild
    Skip the tauri build step (use existing build output).

.EXAMPLE
    .\release.ps1
    .\release.ps1 -SkipBuild
#>
param(
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot  = Split-Path -Parent $ScriptDir
$TauriDir  = Join-Path $ScriptDir "src-tauri"
$CargoToml = Join-Path $TauriDir "Cargo.toml"
$BundleDir = Join-Path $TauriDir "target\release\bundle"
$ReleaseRoot = Join-Path $ScriptDir "release"

# ---------------------------------------------------------------------------
# 1. Parse version from Cargo.toml
# ---------------------------------------------------------------------------
if (!(Test-Path $CargoToml)) {
    Write-Error "Cargo.toml not found at $CargoToml"
    exit 1
}

$version = (Select-String -Path $CargoToml -Pattern '^version\s*=\s*"(.+)"' |
            Select-Object -First 1).Matches[0].Groups[1].Value

if (!$version) {
    Write-Error "Unable to parse version from Cargo.toml"
    exit 1
}

$destDir = Join-Path $ReleaseRoot "v$version"
Write-Host "Version: $version" -ForegroundColor Cyan
Write-Host "Release folder: $destDir" -ForegroundColor Cyan

# ---------------------------------------------------------------------------
# 2. Build
# ---------------------------------------------------------------------------
if (!$SkipBuild) {
    Write-Host "`n==> Running tauri build ..." -ForegroundColor Yellow
    Push-Location $ScriptDir
    try {
        npm run tauri:bundle
        if ($LASTEXITCODE -ne 0) { throw "tauri build failed (exit $LASTEXITCODE)" }
    } finally {
        Pop-Location
    }
} else {
    Write-Host "`n==> Skipping build (using existing output)" -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# 3. Collect artifacts
# ---------------------------------------------------------------------------
# Tauri NSIS output lives under target/release/bundle/nsis/
# Portable exe lives at target/release/<binary-name>.exe
$nsisDir   = Join-Path $BundleDir "nsis"
$portable  = Join-Path (Join-Path $TauriDir "target\release") "tool-firmware-editor-desktop.exe"

$artifacts = @()

# NSIS installer(s) for the current version only (the bundle dir keeps older builds)
if (Test-Path $nsisDir) {
    $artifacts += Get-ChildItem -Path $nsisDir -Filter "*_${version}_*.exe" -File |
                  Select-Object -ExpandProperty FullName
}

# Portable exe
if (Test-Path $portable) {
    $artifacts += $portable
}

if ($artifacts.Count -eq 0) {
    Write-Error "No build artifacts found under $BundleDir"
    exit 1
}

# ---------------------------------------------------------------------------
# 4. Copy to release directory
# ---------------------------------------------------------------------------
if (!(Test-Path $destDir)) {
    New-Item -ItemType Directory -Path $destDir -Force | Out-Null
    Write-Host "Created $destDir" -ForegroundColor Green
}

foreach ($src in $artifacts) {
    $fileName = Split-Path -Leaf $src
    $dest     = Join-Path $destDir $fileName
    Copy-Item -Path $src -Destination $dest -Force
    Write-Host "  Copied: $fileName" -ForegroundColor Green
}

Write-Host "`nRelease v$version ready at: $destDir" -ForegroundColor Cyan