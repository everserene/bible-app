# Google Play 스토어 출시 가이드 — 「함께하는 오늘의 묵상」 (`meditation-public`)

이 문서는 `meditation-public` 브랜치를 Google Play 스토어에 정식 등록·출시하기 위한 **모든 준비물과 단계별 절차**를 정리한 안내서입니다.

---

## 1. 이미 완료된 Play 스토어 필수 준비물

- **저작권·정책 100% 정화 완료**
  - 외부 음원 핫링크(`incompetech.com`)·외부 다운로드 링크(Pixabay)·개역개정·특정 교회 콘텐츠 완전 제거
  - 100% 퍼블릭 도메인 성경(개역한글·BSB CC0·WEB·KJV) + 오프라인 내장 퍼블릭 도메인 찬송 반주 6종 + 내장 Web Audio 빗소리/예배 패드
  - 앱 내 **「정보·저작권」** 모달에 모든 퍼블릭 도메인 및 오픈소스 라이선스 전문 표기
- **개인정보처리방침 URL (Play Console 필수 입력)**
  - `https://everserene.github.io/bible-app/meditation/privacy.html`
- **스토어 등록 그래픽 (`playstore-assets/`)**
  - 앱 아이콘 (512×512 PNG): `playstore-assets/app-icon-512x512.png`
  - 그래픽 이미지 / Feature Graphic (1024×500 PNG): `playstore-assets/feature-graphic-1024x500.png`
- **독립 실행형 Android 앱 프로젝트 (`android/`)**
  - 패키지 ID: `com.everserene.meditation` (`minSdk 24`, `targetSdk 35` — Google Play 최신 API 35 정책 충족)
  - `WebViewAssetLoader` 기반 100% 오프라인 번들(주소창 없음, `assetlinks.json` 불필요)
  - 안드로이드 네이티브 `SpeechRecognizer`(음성 고백), 네이티브 공유 시트, 갤러리 말씀 카드 저장, 루트 뒤로가기 `moveTaskToBack(true)` 백그라운드 전환 내장

---

## 2. 서명 키스토어(Keystore) 만들기 (최초 1회)

Play 스토어에 올릴 `.aab` 파일은 개발자 서명 키로 서명해야 합니다. 키스토어 파일은 **절대 GitHub에 커밋하지 말고 안전한 곳(Google Drive/외장하드)에 백업**하세요.

```bash
keytool -genkeypair -v \
  -keystore meditation-release.keystore \
  -alias meditation \
  -keyalg RSA -keysize 2048 -validity 10000
```

### 방법 A) 로컬 PC에서 `.aab` 빌드
`android/keystore.properties` 파일을 만들고 아래 내용을 입력한 뒤 `npm run android:aab`를 실행합니다.
```properties
storeFile=/절대경로/meditation-release.keystore
storePassword=설정한_키스토어_비밀번호
keyAlias=meditation
keyPassword=설정한_키_비밀번호
```
빌드 결과물: `android/app/build/outputs/bundle/release/app-release.aab`

### 방법 B) GitHub Actions에서 1클릭으로 `.aab` 빌드
1. 키스토어를 base64로 인코딩: `base64 -w 0 meditation-release.keystore`
2. GitHub 저장소 **Settings → Secrets and variables → Actions**에 4개 Secret 등록:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS` (`meditation`)
   - `ANDROID_KEY_PASSWORD`
3. GitHub **Actions → Build Google Play Store AAB (Meditation Public) → Run workflow** 실행 후 `meditation-playstore-aab` 아티팩트(`.aab`) 다운로드!

---

## 3. Google Play Console 등록 문구 (복사해서 바로 사용)

- **앱 이름 (30자 이내)**: `함께하는 오늘의 묵상`
- **간단한 설명 (80자 이내)**:
  `저작권 걱정 없는 무료 성경과 잔잔한 찬송 반주로 매일 함께하는 5단계 말씀 묵상`
- **자세한 설명**:
  ```text
  바쁜 일상 속 5분, 잔잔한 피아노·스트링 찬송 반주와 함께 말씀을 깊이 묵상하고 가족·소그룹과 은혜를 나누어 보세요.

  [주요 기능]
  1. 5단계 가이드 말씀 묵상
     - 1단계: 손가락·S펜으로 마음에 와닿는 구절을 직접 칠하는 전체 화면 형광펜 읽기 (두 손가락 스크롤 지원)
     - 2단계: 말씀의 배경과 하나님의 뜻 묵상
     - 3단계: 내 삶에 적용하는 질문과 음성·글 고백
     - 4단계: 나눈 고백을 바탕으로 한 오늘의 삶 적용 가이드
     - 5단계: 오늘의 적용 기도문 작성, 묵상 노트 저장 및 모임 나눔 공유

  2. 가족·목장·소그룹과 함께 묵상하기
     - 모임 이름과 오늘 본문을 담은 초대 링크를 공유하면 누구나 같은 본문으로 함께 묵상할 수 있습니다.
     - 묵상 후 마음에 새긴 구절, 한 문장 고백, 기도문을 간편하게 공유하세요(개인적인 고백 포함 여부 선택 가능).

  3. 100% 퍼블릭 도메인 성경 & 오프라인 내장 배경음악
     - 한국어 개역한글(저작권 만료) 및 영문 병기(BSB CC0, WEB, KJV) 지원
     - 오프라인 내장 전통 찬송 기악 반주 6종 + 빗소리·예배 패드 제공
     - 고화질 말씀 카드(PNG) 제작 및 갤러리 저장

  4. 로그인·광고·개인정보 수집 없음
     - 회원가입 없이 바로 시작하며, 모든 형광펜·음성 고백·묵상 노트는 외부 서버로 전송되지 않고 내 기기에만 안전하게 저장됩니다.
  ```
- **카테고리**: 라이프스타일 (또는 도서/참고자료)
- **개인정보처리방침 URL**: `https://everserene.github.io/bible-app/meditation/privacy.html`

---

## 4. Play Console 심사 설문 답변 가이드

1. **데이터 보안 (Data Safety)**:
   - 사용자 데이터 수집 또는 공유 여부: **아니요 (수집하지 않음)**
2. **광고**:
   - 앱에 광고 포함 여부: **아니요**
3. **앱 액세스**:
   - 모든 기능을 제한 없이 이용 가능 (로그인 불필요)
4. **콘텐츠 등급 (IARC)**:
   - 폭력/선정성/도박/사용자 생성 공개 게시판 모두 **아니요** → **전체 이용가 (Everyone / 3+)**
5. **대상 연령층**:
   - 만 13세 이상 권장 (또는 전체 연령 선택 시 가족 정책 확인)
6. **개인 개발자 계정 비공개 테스트 (Closed Testing)**:
   - Play Console에서 **비공개 테스트** 트랙에 `.aab` 업로드 → 가족·지인 이메일 최소 **12명** 등록 → 14일간 연속 테스트 유지 후 프로덕션(정식 출시) 신청!
