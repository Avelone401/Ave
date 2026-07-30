@echo off
chcp 65001 >nul
title AVE - Gelistirme Sunucusu
cd /d "%~dp0"

echo.
echo   ============================================
echo      AVE baslatiliyor...
echo   ============================================
echo.
echo   Bilgisayarda acmak icin:
echo      http://localhost:5173
echo.
echo   iPad veya telefonda acmak icin:
echo      Asagida cikan "Network:" satirindaki adresi
echo      cihazin tarayicisina yaz.
echo      (Ayni Wi-Fi agina bagli olmalisin.)
echo.
echo   Kapatmak icin: bu pencereyi kapat
echo   ============================================
echo.

if not exist "node_modules" (
    echo   Ilk calistirma - paketler kuruluyor, biraz surebilir...
    echo.
    call npm install
    echo.
)

start "" http://localhost:5173
call npm run dev -- --host

echo.
echo   Sunucu durdu. Kapatmak icin bir tusa bas.
pause >nul
