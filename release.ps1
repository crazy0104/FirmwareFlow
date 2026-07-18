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

.PARAMETER ReleaseNotes
    Notes written to latest.json for the in-app updater.

.EXAMPLE
    .\release.ps1
    .\release.ps1 -SkipBuild
#>
param(
    [switch]$SkipBuild,
    [string]$ReleaseNotes = "See the GitHub release notes for details."
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot  = Split-Path -Parent $ScriptDir
$TauriDir  = Join-Path $ScriptDir "src-tauri"
$CargoToml = Join-Path $TauriDir "Cargo.toml"
$BundleDir = Join-Path $TauriDir "target\release\bundle"
$ReleaseRoot = Join-Path $ScriptDir "release"
$UpdaterPrivateKey = Join-Path $TauriDir "updater.key"
$ReleaseBaseUrl = "https://oss.peng1028.cn/Application/FirmwareFlow"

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
# 2. Configure updater signing
# ---------------------------------------------------------------------------
if (!$SkipBuild -and !$env:TAURI_SIGNING_PRIVATE_KEY) {
    if (Test-Path $UpdaterPrivateKey) {
        $env:TAURI_SIGNING_PRIVATE_KEY = (Resolve-Path $UpdaterPrivateKey).Path
        Write-Host "Updater signing key: $UpdaterPrivateKey" -ForegroundColor Cyan
    } else {
        throw @"
Updater signing is enabled, but no private key was found.

Restore the private key that matches:
  src-tauri\updater.key.pub

Then either:
  1. Save it as src-tauri\updater.key (recommended; this path is gitignored), or
  2. Set TAURI_SIGNING_PRIVATE_KEY to the private-key file path or key content.

If the original private key is permanently lost, generate a new key pair and
replace the updater public key before publishing. Existing installed versions
will not trust releases signed by a replacement key.
"@
    }
}

# ---------------------------------------------------------------------------
# 3. Build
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
# 4. Collect artifacts
# ---------------------------------------------------------------------------
# Tauri NSIS output lives under target/release/bundle/nsis/
# Portable exe lives at target/release/<binary-name>.exe
$nsisDir   = Join-Path $BundleDir "nsis"
$portable  = Join-Path (Join-Path $TauriDir "target\release") "firmwareflow-desktop.exe"

$artifacts = @()
$installer = $null
$signature = $null

# NSIS installer(s) for the current version only (the bundle dir keeps older builds)
if (Test-Path $nsisDir) {
    $installers = @(Get-ChildItem -Path $nsisDir -Filter "*_${version}_*.exe" -File)
    if ($installers.Count -ne 1) {
        throw "Expected exactly one NSIS installer for version $version, found $($installers.Count)."
    }
    $installer = $installers[0]
    $signature = Get-Item -LiteralPath "$($installer.FullName).sig" -ErrorAction SilentlyContinue
    if (!$signature) {
        throw "Updater signature not found: $($installer.FullName).sig"
    }
    $artifacts += $installer.FullName
    $artifacts += $signature.FullName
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
# 5. Copy to release directory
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

# ---------------------------------------------------------------------------
# 6. Generate static updater manifest
# ---------------------------------------------------------------------------
$signatureText = (Get-Content -LiteralPath $signature.FullName -Raw).Trim()
$downloadUrl = "$ReleaseBaseUrl/v$version/$($installer.Name)"
$latestJson = [ordered]@{
    version = $version
    notes = $ReleaseNotes
    pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    platforms = [ordered]@{
        "windows-x86_64" = [ordered]@{
            signature = $signatureText
            url = $downloadUrl
        }
    }
} | ConvertTo-Json -Depth 5

$latestJsonPath = Join-Path $destDir "latest.json"
Set-Content -LiteralPath $latestJsonPath -Value $latestJson -Encoding utf8
$rootLatestJsonPath = Join-Path $ReleaseRoot "latest.json"
Set-Content -LiteralPath $rootLatestJsonPath -Value $latestJson -Encoding utf8
Write-Host "  Generated: v$version/latest.json" -ForegroundColor Green
Write-Host "  Generated: latest.json" -ForegroundColor Green

Write-Host "`nRelease v$version ready at: $destDir" -ForegroundColor Cyan
