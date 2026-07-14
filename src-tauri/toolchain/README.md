# Offline Build Toolchain Payload

Run the staging script before packaging:

```powershell
.\scripts\stage-offline-toolchain.ps1
```

The script builds this fixed payload from a portable CMake/Ninja installation
and an MSYS2 MinGW64 C toolchain:

```text
toolchain/
├─ cmake/bin/cmake.exe
├─ cmake/share/cmake-*/
├─ ninja/ninja.exe
├─ mingw64/bin/gcc.exe
├─ mingw64/lib/gcc/.../cc1.exe
├─ mingw64/bin/as.exe
├─ mingw64/bin/ld.exe
├─ mingw64/bin/ar.exe
├─ mingw64/include/
├─ mingw64/lib/
└─ openssl/
   ├─ include/openssl/
   └─ lib/libcrypto.a
```

The staging script also creates `toolchain.zip`. The NSIS package carries that
archive for the Bundled selection and includes the OpenSSL subset directly for
System and Custom selections. The desktop app prepares the bundled archive once
and reuses the extracted directory on later selections.
The generated `manifest.json` records tool versions and payload size. Generated
toolchain binaries and the archive are ignored by Git and must be staged before
each release.
