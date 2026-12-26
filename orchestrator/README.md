# AI Christian Worship Orchestration Studio

기존 성경 앱(`bible-app`)과 연동되는 **100% 무료·오픈소스 로컬 PC 기반 찬양 오케스트라 자동 편곡 스튜디오**입니다.
유료 AI 음악 구독 서비스나 외부 클라우드 API에 의존하지 않고, MusicXML · MIDI · 직접 입력 멜로디로부터 10개 오케스트라 악기 파트를 자동 편곡하고 44.1kHz/16-bit WAV · 320kbps MP3 · 개별 악기 스템 · MIDI · MusicXML 총보를 생성합니다.

---

## 1. 무료 오케스트라 음원 엔진 및 라이선스 검토 결과 (Phase 4)

| 도구 / 음원 라이브러리 | 설치 조건 | 라이선스 | 생성 음원 재배포 조건 | 본 프로젝트 적용 |
| :--- | :--- | :--- | :--- | :--- |
| **FluidSynth 2.3.4** | Linux/macOS/Windows 무료 CLI (`apt`/`brew`/바이너리) | **LGPL-2.1** | 렌더링된 WAV/MP3 오디오 파일 재배포 **자유 (제한 없음)** | **주력 렌더링 엔진 채택** |
| **MuseScore_General_Full.sf3 (HQ)**<br>*(VSCO 2.1.1 Chamber Orchestra Strings + Splendid Grand Piano + VCSL)* | 무료 (`apt install musescore-general-soundfont` 또는 MuseScore 공식 배포) | **MIT / CC0 / Public Domain** | 렌더링된 WAV/MP3 재배포 **자유 (상업·비상업 허용, 저작권 표기 권장)** | **기본 고음질 오케스트라 음원 채택** |
| **FluidR3_GM.sf2** | 무료 (`apt install fluid-soundfont-gm`) | **MIT License** | 렌더링된 오디오 재배포 **자유** | 자동 폴백 음원 지원 |
| **Sonatina Symphonic Orchestra (SFZ)** | 무료 다운로드 + `sfizz` 또는 `LinuxSampler` 필요 | **Creative Commons Sampling Plus 1.0** | 샘플 자체 재배포 제한, 연주된 최종 오디오는 허용 (출처 표기 필요) | 대안 SFZ 경로 문서화 (`--soundfont` 커스텀 지원) |
| **MuseScore Studio 4 + MuseSounds** | Windows/macOS/Linux 무료 데스크톱 앱 (Muse Hub 로그인 필요, 헤드리스 Linux 서버 미지원) | MuseScore 4 본체 **GPL-3.0**, **MuseSounds는 독점 무료 라이선스 (Proprietary Freeware)** | MuseSounds로 렌더링한 오디오는 개인/상업 사용 가능하나, **음원 라이브러리 자체의 재배포·앱 내장 금지** | 로컬 PC에서 생성된 `arrangement.musicxml`을 MuseScore 4로 열어 MuseSounds 최고급 렌더링으로 업그레이드 가능 |

> **핵심 결론**: 로컬 자동화 및 성경 앱 오프라인 내장 배포를 위해 **FluidSynth (LGPL-2.1) + MuseScore_General_Full.sf3 (VSCO 2.1.1 CC0 Strings + Splendid Grand PD, MIT)** 를 기본 엔진으로 채택했습니다. 또한 본 엔진이 출력하는 **MusicXML 4.0 총보(`arrangement.musicxml`)** 를 사용자의 PC에 설치된 **MuseScore Studio 4 (MuseSounds)** 로 열면 즉시 초고음질 영화음악급 연주로도 추가 렌더링할 수 있습니다.

---

## 2. 로컬 PC 설치 및 실행 방법

### 필수 패키지 설치 (Ubuntu / Debian 기준)
```bash
sudo apt-get update
sudo apt-get install -y fluidsynth musescore-general-soundfont fluid-soundfont-gm ffmpeg
cd orchestrator
pip install -r requirements.txt
```

### A. 웹 대시보드 실행 (Phase 6)
```bash
cd orchestrator
python3 cli.py serve --host 127.0.0.1 --port 8765
```
브라우저에서 `http://127.0.0.1:8765` 를 열면 다음 8단계 워크플로우를 사용할 수 있습니다:
1. MusicXML / MIDI 업로드 또는 직접 멜로디 입력 (또는 검증된 퍼블릭 도메인 *Amazing Grace* 1클릭 로드)
2. 원곡 악보 및 화성 분석 미리보기
3. 5가지 오케스트라 스타일 프리셋 선택 (`Cinematic Epic`, `Traditional Worship`, `Classical`, `Gentle Prayer`, `Emotional Strings`)
4. 10개 오케스트라 악기 구성 선택 (`Grand Piano`, `Violin I`, `Violin II`, `Viola`, `Cello`, `Double Bass`, `Flute`, `French Horn`, `Trumpet`, `Timpani`)
5. 자동 편곡 및 스템 렌더링 실행 (`Introduction → Verse → Development → Climax → Ending`)
6. 마스터링 결과 미리 듣기 및 구간별 점프
7. **악기별 실시간 볼륨 믹서** (Web Audio API 개별 스템 동기화 재생 + 조절한 볼륨으로 WAV/MP3 재마스터링)
8. **WAV (44.1kHz / 16-bit), MP3 (320kbps), MIDI, MusicXML, 개별 스템 저장 + 성경 앱 찬송가 라이브러리 내보내기**

### B. 커맨드라인(CLI) 자동 편곡 실행
```bash
cd orchestrator
python3 cli.py arrange inputs/amazing_grace_pd.musicxml \
  --style cinematic_epic \
  --target-minutes 4.4 \
  --output outputs/amazing_grace_orchestra
```

---

## 3. 자동 편곡 아키텍처
- **Phase 1 (`studio/parser.py`)**: `music21` 기반 MusicXML/MIDI/직접 멜로디 파싱, 원곡 멜로디·박자·못갖춘마디(Anacrusis)·화성 추출
- **Phase 2 (`studio/instruments.py`)**: 10개 악기 물리적 연주 음역·최적 음역(Sweet Spot)·무대 패닝·EQ·리버브 깊이 정의
- **Phase 3 (`studio/arranger.py`)**: 구간별 동적 편곡(Intro → Verse → Interlude → Development I/II → Build → Climax → Ending), 악기별 독립 보이싱(전체 유니즌 금지), `CC11` 활/호흡 다이나믹, `CC64` 피아노 서스테인 페달링, 엔딩 리타르단도, MIDI + MusicXML 4.0 출력
- **Phase 4–5 (`studio/renderer.py`)**: FluidSynth 악기별 개별 스테레오 스템 렌더링 → 무대 패닝 · 버터워스 EQ · 스테레오 콘서트홀 컨볼루션 리버브(초기 반사음 + 감쇠 잔향) → `ffmpeg` EBU R128 (`-14.5 LUFS`, `-1.0 dBTP`) 마스터링 → WAV (44.1kHz/16-bit) & MP3 (320kbps)
- **Phase 8 (`studio/verifier.py`)**: 멜로디 100% 보존, 음역 준수, 악기 충돌·유니즌 방지, 음표 겹침 0건, 오디오 클리핑 0건·LUFS·스테레오 폭 자동 검증
