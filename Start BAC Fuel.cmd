@echo off
rem Double-click to start BAC Fuel and open it in your browser.
start "" http://localhost:8767/
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
