$env:Path = 'C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64;' + $env:Path
cd "D:\Koordinator Laboratorium ITG\SIOLIK\apps"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "php artisan serve --port=8000 --no-reload"
Start-Sleep -Seconds 3
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd 'D:\Koordinator Laboratorium ITG\SIOLIK\apps'; pnpm dev"
