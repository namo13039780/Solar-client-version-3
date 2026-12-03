#!/usr/bin/env bash
# macOS / Linux: ./start-server.sh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "ยังไม่ได้ติดตั้ง Node.js — ดาวน์โหลดรุ่น LTS ที่ https://nodejs.org"; exit 1; }
[ -d node_modules ] || npm install
[ -d client/dist ] || npm run build
NODE_ENV=production npm start
