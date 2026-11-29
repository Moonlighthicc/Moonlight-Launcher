@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0.." || exit /b 1
if not exist "launcheroldcopy\LICENSE" (
    echo Reference snapshot not found. 1>&2
    popd
    exit /b 1
)
set "prefix=%CD%\"
set "exact=0"
set "changed=0"
set "missing=0"
set "errors=0"
for %%D in (.github crates examples src src-tauri\src src-tauri\icons static tests) do (
    if exist "%%D\" call :scan "%%D"
)
for %%F in (LICENSE README.md package.json bun.lock Cargo.toml Cargo.lock src-tauri\Cargo.toml src-tauri\LICENSE src-tauri\tauri.conf.json) do (
    if exist "%%F" call :compare "%%~fF"
)
echo Summary exact=%exact% different=%changed% missing_reference=%missing% errors=%errors%
popd
if not "%errors%"=="0" exit /b 1
exit /b 0

:scan
for /r "%~1" %%F in (*) do call :compare "%%~fF"
exit /b

:compare
set "path=%~1"
setlocal EnableDelayedExpansion
set "relative=!path:%prefix%=!"
if not exist "launcheroldcopy\!relative!" (
    echo MissingReference !relative!
    endlocal & set /a missing+=1 >nul
    exit /b
)
"%SystemRoot%\System32\fc.exe" /b "!relative!" "launcheroldcopy\!relative!" >nul
if errorlevel 2 (
    echo CompareError !relative!
    endlocal & set /a errors+=1 >nul
) else if errorlevel 1 (
    echo DifferentSamePath !relative!
    endlocal & set /a changed+=1 >nul
) else (
    echo ExactSamePath !relative!
    endlocal & set /a exact+=1 >nul
)
exit /b
