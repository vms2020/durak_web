@echo off
setlocal
set VERSION=9.9.3
set ROOT=%USERPROFILE%\.gradle\durak-bootstrap
set DIST=%ROOT%\gradle-%VERSION%
if not exist "%DIST%\bin\gradle.bat" (
  if not exist "%ROOT%" mkdir "%ROOT%"
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$zip=Join-Path $env:TEMP 'gradle-%VERSION%-bin.zip'; Invoke-WebRequest 'https://services.gradle.org/distributions/gradle-%VERSION%-bin.zip' -OutFile $zip; Expand-Archive -Force $zip '%ROOT%'; Remove-Item $zip"
)
call "%DIST%\bin\gradle.bat" %*
endlocal
