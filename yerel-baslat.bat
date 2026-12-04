@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=8000"

echo ============================================================
echo  PatiDeneyim - Izmir Veteriner Klinik Rehberi (Yerel Sunucu)
echo ============================================================
echo.
echo  Ana Sayfa        : http://127.0.0.1:%PORT%/index.html
echo  Veteriner Arama  : http://127.0.0.1:%PORT%/klinikler.html
echo  Moderator Paneli : http://127.0.0.1:%PORT%/admin.html
echo.
echo  Kapatmak icin bu pencerede Ctrl + C tuslarina basin
echo  veya pencereyi kapatin.
echo ============================================================
echo.

where python >nul 2>&1
if %errorlevel%==0 (
  start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:%PORT%/index.html"
  python -m http.server %PORT% --bind 127.0.0.1
  goto :end
)

where py >nul 2>&1
if %errorlevel%==0 (
  start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:%PORT%/index.html"
  py -m http.server %PORT% --bind 127.0.0.1
  goto :end
)

where node >nul 2>&1
if %errorlevel%==0 (
  start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:%PORT%/index.html"
  node -e "const http=require('http'),fs=require('fs'),path=require('path');const m={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8'};http.createServer((q,r)=>{const u=decodeURIComponent((q.url||'/').split('?')[0]);const rel=u==='/'?'index.html':u.replace(/^\/+/,'');const p=path.resolve(process.cwd(),rel);if(!p.startsWith(process.cwd()+path.sep)){r.writeHead(403);return r.end();}fs.readFile(p,(e,d)=>{if(e){r.writeHead(404);return r.end('Bulunamadi');}r.writeHead(200,{'Content-Type':m[path.extname(p).toLowerCase()]||'application/octet-stream'});r.end(d);});}).listen(%PORT%,'127.0.0.1');"
  goto :end
)

echo [HATA] Yerel sunucu baslatmak icin Python veya Node.js bulunamadi.
echo Lutfen Python veya Node.js yukleyip tekrar deneyin.
pause

:end
endlocal
