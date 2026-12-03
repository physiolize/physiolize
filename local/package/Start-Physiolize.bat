@echo off
chcp 65001 >nul
echo   This starts Physiolize. Keep the window open while the clinic works.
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
