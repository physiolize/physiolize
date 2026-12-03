@echo off
chcp 65001 >nul
echo   This shows your computer's Device Number for licensing.
cd /d "%~dp0"
echo.
echo   رقم هذا الجهاز (أرسله إلى Physiolize للحصول على مفتاح التفعيل):
echo.
physiolize-server.exe -fingerprint
echo.
pause >nul
