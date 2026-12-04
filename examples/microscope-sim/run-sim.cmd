@echo off
rem Double-click to run the microscope simulation on this computer. Close this window to stop it.
cd /d "%~dp0..\.."
node examples\microscope-sim\serve.cjs
pause
