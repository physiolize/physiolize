@echo off
chcp 65001 >nul
title Physiolize - نظام العيادة
cd /d "%~dp0"
echo.
echo   جارٍ تشغيل Physiolize...
echo   سيبقى هذا الشريط مفتوحاً طوال عمل العيادة. لا تغلقه.
echo.
physiolize-server.exe
echo.
echo   توقف Physiolize. اضغط أي زر للإغلاق.
pause >nul
