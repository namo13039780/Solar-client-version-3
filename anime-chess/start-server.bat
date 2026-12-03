@echo off
chcp 65001 >nul
title ANIME CHESS server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo ยังไม่ได้ติดตั้ง Node.js — ดาวน์โหลดรุ่น LTS ได้ที่ https://nodejs.org แล้วเปิดไฟล์นี้ใหม่
  pause
  exit /b 1
)
if not exist node_modules (
  echo กำลังติดตั้งครั้งแรก รอสักครู่...
  call npm install || (pause & exit /b 1)
)
if not exist client\dist (
  call npm run build || (pause & exit /b 1)
)
set NODE_ENV=production
call npm start
pause
