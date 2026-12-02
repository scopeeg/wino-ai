@echo off
setlocal
cd /d "%~dp0"
if not exist data mkdir data
if not defined WIMO_DB if not defined WIMO_ORIGIN if not defined WIMO_ADMIN_SLUG if exist "%LOCALAPPDATA%\Wimo\admin-slug.txt" set /p WIMO_ADMIN_SLUG=<"%LOCALAPPDATA%\Wimo\admin-slug.txt"
if defined WIMO_ADMIN_SLUG if not defined WIMO_GOOGLE_KEYS_SECRET if not defined WIMO_GOOGLE_KEYS_SECRET_FILE if exist "%LOCALAPPDATA%\Wimo\google-vault.key" set "WIMO_GOOGLE_KEYS_SECRET_FILE=%LOCALAPPDATA%\Wimo\google-vault.key"
echo.
echo   Wimo — منصة خدمة العملاء
echo   افتح المتصفح على: http://127.0.0.1:8000
echo   لإيقاف الخادم اضغط Ctrl+C
echo.
python server.py
if errorlevel 1 pause
