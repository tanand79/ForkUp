@echo off
echo Removing empty legacy folders (close terminals/IDE tabs pointing at frontend/ or backend/ first)...
if exist frontend rmdir frontend 2>nul && echo Removed frontend || echo Could not remove frontend - close any open terminals
if exist backend rmdir backend 2>nul && echo Removed backend || echo Could not remove backend - close any open terminals
if exist backend.zip del backend.zip 2>nul
echo Done.
