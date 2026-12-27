@echo off
REM One-click Windows script to render generated MusicXML with MuseScore Studio 4 + MuseSounds
REM Drag and drop a .musicxml file onto this .bat or run from orchestrator folder!

set INPUT_XML=%~1
if "%INPUT_XML%"=="" set INPUT_XML=orchestrator\outputs\abc_benchmark\amazing_grace_musescore4.musicxml

set MS4="C:\Program Files\MuseScore 4\bin\MuseScore4.exe"
if not exist %MS4% (
  echo [ERROR] MuseScore Studio 4 not found at %MS4%.
  echo Download free MuseScore Studio 4 + MuseSounds from https://musescore.org
  pause
  exit /b 1
)

echo [1/2] Rendering with MuseScore Studio 4 + MuseSounds...
%MS4% -o "%~dpn1_musesounds_raw.wav" "%INPUT_XML%"
if errorlevel 1 (
  echo [ERROR] MuseScore 4 render failed.
  pause
  exit /b 1
)

echo [2/2] Mastering to 44.1kHz/16-bit WAV + 320kbps MP3...
python -c "import sys; sys.path.insert(0,'orchestrator'); from studio.external_engines import master_external_wav; print(master_external_wav(r'%~dpn1_musesounds_raw.wav', r'%~dpn1_musesounds_master.wav', r'%~dpn1_musesounds_master.mp3'))"
echo Done! Upload the resulting .mp3 directly into the Bible App Hymn Library or Meditation BGM!
pause
