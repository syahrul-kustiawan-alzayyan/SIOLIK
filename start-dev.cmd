@echo off
set PATH=C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64;%PATH%
cd /d D:\Koordinator Laboratorium ITG\SIOLIK\apps
start "PHP Server" cmd /k "php artisan serve --port=8000 --no-reload"
timeout /t 3 >nul
start "Vite Dev" cmd /k "pnpm dev"
