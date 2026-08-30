@echo off
REM Instala o driver Interception em modo silencioso
REM Corre como SYSTEM durante o setup do Inno Setup
"%~dp0install-interception.exe" /install 2>nul
exit /b 0
