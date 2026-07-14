param(
    [string]$CMakeRoot = "$env:APPDATA\yt_config_tool\cmake-3.26.4-windows-x86_64",
    [string]$NinjaExe = "$env:APPDATA\yt_config_tool\ninja-win\ninja.exe",
    [string]$MinGwRoot = "C:\msys64\mingw64"
)

$ErrorActionPreference = "Stop"

$desktopRoot = Split-Path -Parent $PSScriptRoot
$payloadRoot = Join-Path $desktopRoot "src-tauri\toolchain"
$payloadRootPath = [System.IO.Path]::GetFullPath($payloadRoot)
$expectedRoot = [System.IO.Path]::GetFullPath((Join-Path $desktopRoot "src-tauri\toolchain"))
if ($payloadRootPath -ne $expectedRoot) {
    throw "Unexpected payload root: $payloadRootPath"
}

$requiredPaths = @(
    (Join-Path $CMakeRoot "bin\cmake.exe"),
    $NinjaExe,
    (Join-Path $MinGwRoot "bin\gcc.exe"),
    (Join-Path $MinGwRoot "bin\objdump.exe"),
    (Join-Path $MinGwRoot "lib\libcrypto.a"),
    (Join-Path $MinGwRoot "include\openssl")
)
foreach ($requiredPath in $requiredPaths) {
    if (-not (Test-Path -LiteralPath $requiredPath)) {
        throw "Required toolchain path not found: $requiredPath"
    }
}

foreach ($directory in @("cmake", "ninja", "mingw64", "openssl", "licenses")) {
    $target = Join-Path $payloadRoot $directory
    if (Test-Path -LiteralPath $target) {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
}

New-Item -ItemType Directory -Force -Path $payloadRoot | Out-Null
Copy-Item -LiteralPath $CMakeRoot -Destination (Join-Path $payloadRoot "cmake") -Recurse
New-Item -ItemType Directory -Force -Path (Join-Path $payloadRoot "ninja") | Out-Null
Copy-Item -LiteralPath $NinjaExe -Destination (Join-Path $payloadRoot "ninja\ninja.exe")

$stagedMinGw = Join-Path $payloadRoot "mingw64"
$stagedBin = Join-Path $stagedMinGw "bin"
New-Item -ItemType Directory -Force -Path $stagedBin | Out-Null

$toolNames = @(
    "gcc.exe", "as.exe", "ld.exe", "ar.exe", "ranlib.exe", "nm.exe",
    "objcopy.exe", "objdump.exe", "strip.exe", "windres.exe", "dlltool.exe"
)
foreach ($toolName in $toolNames) {
    Copy-Item -LiteralPath (Join-Path $MinGwRoot "bin\$toolName") -Destination $stagedBin
}

$gccVersionRoot = Get-ChildItem -LiteralPath (Join-Path $MinGwRoot "lib\gcc\x86_64-w64-mingw32") -Directory |
    Sort-Object Name -Descending |
    Select-Object -First 1
if (-not $gccVersionRoot) {
    throw "GCC version directory was not found."
}
$stagedGccRoot = Join-Path $stagedMinGw "lib\gcc\x86_64-w64-mingw32\$($gccVersionRoot.Name)"
New-Item -ItemType Directory -Force -Path $stagedGccRoot | Out-Null
foreach ($directory in @("include", "include-fixed")) {
    $source = Join-Path $gccVersionRoot.FullName $directory
    if (Test-Path -LiteralPath $source) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $stagedGccRoot $directory) -Recurse
    }
}
foreach ($pattern in @("cc1.exe", "collect2.exe", "crt*.o", "libgcc*.a", "libgcov.a", "liblto_plugin.dll")) {
    Get-ChildItem -LiteralPath $gccVersionRoot.FullName -Filter $pattern -File |
        Copy-Item -Destination $stagedGccRoot
}

Copy-Item -LiteralPath (Join-Path $MinGwRoot "x86_64-w64-mingw32") -Destination $stagedMinGw -Recurse
Copy-Item -LiteralPath (Join-Path $MinGwRoot "include") -Destination $stagedMinGw -Recurse
foreach ($excludedDirectory in @("clang", "clang-tidy", "c++", "llvm", "python3.12", "tcl8.6", "tk8.6")) {
    $target = Join-Path $stagedMinGw "include\$excludedDirectory"
    if (Test-Path -LiteralPath $target) {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
}

$stagedLib = Join-Path $stagedMinGw "lib"
New-Item -ItemType Directory -Force -Path $stagedLib | Out-Null
$runtimeLibraries = @(
    "crt2.o", "dllcrt2.o", "default-manifest.o",
    "libmingw32.a", "libmingwex.a", "libmsvcrt.a", "libkernel32.a",
    "libpthread.a", "libadvapi32.a", "libshell32.a", "libuser32.a",
    "libws2_32.a", "libcrypt32.a", "libbcrypt.a", "libgdi32.a",
    "libwinspool.a", "libole32.a", "liboleaut32.a", "libuuid.a", "libcomdlg32.a"
)
foreach ($library in $runtimeLibraries) {
    $source = Join-Path $MinGwRoot "lib\$library"
    if (-not (Test-Path -LiteralPath $source)) {
        throw "Required MinGW runtime library not found: $source"
    }
    Copy-Item -LiteralPath $source -Destination $stagedLib
}

$objdump = Join-Path $MinGwRoot "bin\objdump.exe"
$dependencyQueue = [System.Collections.Generic.Queue[string]]::new()
$visited = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($toolName in $toolNames) {
    $dependencyQueue.Enqueue((Join-Path $MinGwRoot "bin\$toolName"))
}
$dependencyQueue.Enqueue((Join-Path $gccVersionRoot.FullName "cc1.exe"))
$dependencyQueue.Enqueue((Join-Path $gccVersionRoot.FullName "collect2.exe"))

while ($dependencyQueue.Count -gt 0) {
    $binary = $dependencyQueue.Dequeue()
    if (-not $visited.Add($binary)) {
        continue
    }
    $dependencyLines = & $objdump -p $binary 2>$null | Select-String "DLL Name:"
    foreach ($line in $dependencyLines) {
        if ($line.Line -notmatch "DLL Name:\s+(\S+)") {
            continue
        }
        $dependencyName = $Matches[1]
        $dependencySource = Join-Path $MinGwRoot "bin\$dependencyName"
        if (-not (Test-Path -LiteralPath $dependencySource)) {
            continue
        }
        $dependencyTarget = Join-Path $stagedBin $dependencyName
        if (-not (Test-Path -LiteralPath $dependencyTarget)) {
            Copy-Item -LiteralPath $dependencySource -Destination $dependencyTarget
        }
        $dependencyQueue.Enqueue($dependencySource)
    }
}

New-Item -ItemType Directory -Force -Path (Join-Path $payloadRoot "openssl\include") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $payloadRoot "openssl\lib") | Out-Null
Copy-Item -LiteralPath (Join-Path $MinGwRoot "include\openssl") -Destination (Join-Path $payloadRoot "openssl\include") -Recurse
Copy-Item -LiteralPath (Join-Path $MinGwRoot "lib\libcrypto.a") -Destination (Join-Path $payloadRoot "openssl\lib\libcrypto.a")

$licenseRoot = Join-Path $MinGwRoot "share\licenses"
$licensePackages = @(
    "binutils", "gcc-libs", "gettext-runtime", "libiconv", "libwinpthread",
    "mingw-w64-libraries", "mingw-w64-tools", "openssl", "winpthreads", "zlib", "zstd"
)
New-Item -ItemType Directory -Force -Path (Join-Path $payloadRoot "licenses") | Out-Null
foreach ($package in $licensePackages) {
    $source = Join-Path $licenseRoot $package
    if (Test-Path -LiteralPath $source) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $payloadRoot "licenses") -Recurse
    }
}

$payloadFiles = Get-ChildItem -LiteralPath $payloadRoot -Recurse -File
$manifest = [ordered]@{
    generatedAt = (Get-Date).ToString("o")
    cmake = (& (Join-Path $payloadRoot "cmake\bin\cmake.exe") --version | Select-Object -First 1)
    ninja = (& (Join-Path $payloadRoot "ninja\ninja.exe") --version)
    gcc = (& (Join-Path $payloadRoot "mingw64\bin\gcc.exe") --version | Select-Object -First 1)
    openssl = (& (Join-Path $MinGwRoot "bin\openssl.exe") version)
    fileCount = $payloadFiles.Count
    sizeBytes = ($payloadFiles | Measure-Object Length -Sum).Sum
}
$archivePath = Join-Path $payloadRoot "toolchain.zip"
if (Test-Path -LiteralPath $archivePath) {
    Remove-Item -LiteralPath $archivePath -Force
}
$archiveInputs = @("cmake", "ninja", "mingw64", "openssl", "licenses") |
    ForEach-Object { Join-Path $payloadRoot $_ }
Compress-Archive -LiteralPath $archiveInputs -DestinationPath $archivePath -CompressionLevel Optimal
$manifest.archiveBytes = (Get-Item -LiteralPath $archivePath).Length
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $payloadRoot "manifest.json") -Encoding utf8
$manifest
