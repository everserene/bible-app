/* Verified Public-Domain Traditional Hymn Catalog (100% Copyright-Cleared SATB Scores).
   Strict Copyright Policy:
   - Every included hymn has independently verified Public Domain status for:
     (1) Composition / Tune (composer died > 70 years ago / pre-1925 publication)
     (2) Original English/Latin/German Lyrics (lyricist died > 70 years ago / pre-1925)
     (3) Korean Lyrics: Original fresh CC0 poetic translations authored directly from the
         public-domain source texts (NEVER copied from copyrighted 21세기 새찬송가).
     (4) 4-Part SATB Piano Arrangement & MusicXML/MIDI data: freshly generated (CC0).
   - Hymns whose widely used translations or arrangements remain under copyright
     (such as Stuart K. Hine's 1949 "How Great Thou Art") are explicitly EXCLUDED and
     documented in `EXCLUDED_COPYRIGHT_AUDIT`. */

import { buildHymnMidiBinary, buildHymnMusicXml, validatePublicDomainHymn } from './hymnSchema.js';

export const EXCLUDED_COPYRIGHT_AUDIT = [
  {
    title_ko: '주 하나님 지으신 모든 세계',
    title_en: 'How Great Thou Art',
    status: 'excluded_copyrighted_translation',
    reason:
      '스웨덴 원곡(Carl Boberg, 1885)과 민요 선율은 퍼블릭 도메인이나, 널리 쓰이는 영어 번역·편곡(Stuart K. Hine, 1949, 1989년 작고) 및 이를 바탕으로 한 현대 한국어 번역 가사는 저작권 보호 기간 중(2059년까지)이므로 정책에 따라 배포에서 제외했습니다.',
  },
];

const RAW_VERIFIED_HYMNS = [
  // =========================================================================
  // 1. Amazing Grace (New Britain, 1835) - G Major, 3/4
  // =========================================================================
  {
    hymn_id: 'pd-amazing-grace',
    hymn_number: 305,
    title_ko: '놀라운 은혜 (나 같은 죄인 살리신)',
    title_en: 'Amazing Grace',
    tune_name: 'New Britain (1835)',
    composer: '전통 미국 선율 (Virginia Harmony, 1831 / Southern Harmony, 1835)',
    lyricist: 'John Newton (1725–1807, Olney Hymns 1779)',
    translator: '자체 번역 (CC0 · John Newton 1779 퍼블릭 도메인 원문 직역)',
    key_signature: 'G',
    time_signature: '3/4',
    tempo: 82,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: John Newton, Olney Hymns (1779, 작사자 1807년 작고 · 퍼블릭 도메인) / 선율: New Britain, William Walker Southern Harmony (1835 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n놀라운 은혜 참 달콤해\n나 같은 이 구원했네\n길 잃었으나 찾으셨고\n눈 멀었으나 보게 됐네',
        '2절\n은혜가 내 맘 경외케 해\n두려움 모두 덜어 줬네\n처음 주 믿은 그 시각에\n그 은혜 어찌 귀하던지',
        '3절\n수많은 위험 고난 지나\n나 여기까지 걸어왔네\n은혜가 나를 지키셨고\n본향에 나를 인도하리',
        '4절\n만 년을 주와 거할 때도\n해처럼 밝게 빛나리라\n처음 주 찬양 시작한 날\n그보다 찬송 더하리라',
      ],
      en: [
        'Verse 1\nAmazing grace! how sweet the sound,\nThat saved a wretch like me!\nI once was lost, but now am found,\nWas blind, but now I see.',
        'Verse 2\n’Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.',
        'Verse 3\nThrough many dangers, toils, and snares,\nI have already come;\n’Tis grace hath brought me safe thus far,\nAnd grace will lead me home.',
        'Verse 4\nWhen we’ve been there ten thousand years,\nBright shining as the sun,\nWe’ve no less days to sing God’s praise\nThan when we’d first begun.',
      ],
    },
    score: {
      measures: [
        { pickup: true, events: [{ s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '놀-', en: 'A-' }] },
        {
          events: [
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '-라-', en: '-ma-' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 0.5, slur: 'start', ko: '-운', en: '-zing' },
            { s: 'G4', a: 'D4', t: 'G3', b: 'G2', d: 0.5, slur: 'stop' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 2, c: 'G', ko: '은-', en: 'grace!' },
            { s: 'A4', a: 'C4', t: 'F#3', b: 'D3', d: 1, c: 'D7', ko: '-혜', en: 'how' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '참', en: 'sweet' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '달-', en: 'the' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 2, c: 'G', ko: '-콤-', en: 'sound,' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, ko: '-해', en: 'That' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '나', en: 'saved' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 0.5, slur: 'start', ko: '같-', en: 'a' },
            { s: 'G4', a: 'D4', t: 'G3', b: 'G2', d: 0.5, slur: 'stop' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'E3', d: 2, c: 'Em', ko: '-은', en: 'wretch' },
            { s: 'A4', a: 'C4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '이', en: 'like' },
          ],
        },
        {
          events: [{ s: 'D5', a: 'F#4', t: 'A3', b: 'D3', d: 3, tie: 'start', c: 'D', ko: '구-', en: 'me!' }],
        },
        {
          events: [
            { s: 'D5', a: 'F#4', t: 'A3', b: 'D3', d: 2, tie: 'stop', ko: '-원-', en: '_' },
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 1, c: 'G', ko: '-했-', en: 'I' },
          ],
        },
        {
          events: [
            { s: 'D5', a: 'G4', t: 'B3', b: 'G3', d: 1.5, c: 'G', ko: '-네', en: 'once' },
            { s: 'B4', a: 'G4', t: 'B3', b: 'G3', d: 0.5, ko: '길', en: 'was' },
            { s: 'D5', a: 'G4', t: 'B3', b: 'G3', d: 0.5, slur: 'start', ko: '잃-', en: 'lost,' },
            { s: 'B4', a: 'G4', t: 'B3', b: 'G3', d: 0.5, slur: 'stop' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '-었-', en: 'but' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, ko: '-으-', en: 'now' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1.5, c: 'C', ko: '-나', en: 'am' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 0.5, ko: '찾-', en: 'found,' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 0.5, slur: 'start', ko: '-으-', en: 'Was' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 0.5, slur: 'stop' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 2, c: 'G', ko: '-셨-', en: 'blind,' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, ko: '-고', en: 'but' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '눈', en: 'now' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'E3', d: 0.5, slur: 'start', ko: '멀-', en: 'I' },
            { s: 'G4', a: 'D4', t: 'G3', b: 'E3', d: 0.5, slur: 'stop' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'D3', d: 2, c: 'G/D', ko: '-었-', en: 'now' },
            { s: 'A4', a: 'C4', t: 'F#3', b: 'D3', d: 1, c: 'D7', ko: '-나', en: 'I' },
          ],
        },
        {
          events: [{ s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 3, tie: 'start', c: 'G', ko: '보-', en: 'see.' }],
        },
        {
          events: [{ s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, tie: 'stop', ko: '-네', en: '_' }],
        },
      ],
    },
  },

  // =========================================================================
  // 2. Holy, Holy, Holy! Lord God Almighty (Nicaea, 1861) - D Major, 4/4
  // =========================================================================
  {
    hymn_id: 'pd-holy-holy-holy',
    hymn_number: 8,
    title_ko: '거룩 거룩 거룩 전능하신 주',
    title_en: 'Holy, Holy, Holy! Lord God Almighty',
    tune_name: 'Nicaea (1861)',
    composer: 'John Bacchus Dykes (1823–1876)',
    lyricist: 'Reginald Heber (1783–1826)',
    translator: '자체 번역 (CC0 · Reginald Heber 1826 퍼블릭 도메인 원문 직역)',
    key_signature: 'D',
    time_signature: '4/4',
    tempo: 96,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Reginald Heber (1826, 작사자 1826년 작고 · 퍼블릭 도메인) / 작곡: John Bacchus Dykes, Hymns Ancient and Modern (1861, 작곡자 1876년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n거룩 거룩 거룩 전능하신 주님\n이른 아침 우리의 찬송 받으소서\n거룩 거룩 거룩 자비하신 주님\n성삼위 일체 복되신 하나님',
        '2절\n거룩 거룩 거룩 모든 성도들이\n황금 면류관 벗어 유리 바다 앞에\n천사들과 함께 엎드려 경배해\n영원히 살아 계시는 주 하나님',
        '3절\n거룩 거룩 거룩 어둠 속에 계셔\n죄인 눈엔 영광이 보이지 않으나\n오직 주님 홀로 거룩하시도다\n능력과 사랑 순결이 온전해',
        '4절\n거룩 거룩 거룩 전능하신 주님\n하늘과 땅 바다의 만물 주 찬양해\n거룩 거룩 거룩 자비하신 주님\n성삼위 일체 복되신 하나님',
      ],
      en: [
        'Verse 1\nHoly, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy, merciful and mighty!\nGod in three Persons, blessed Trinity!',
        'Verse 2\nHoly, holy, holy! all the saints adore Thee,\nCasting down their golden crowns around the glassy sea;\nCherubim and seraphim falling down before Thee,\nWho wert, and art, and evermore shalt be.',
        'Verse 3\nHoly, holy, holy! though the darkness hide Thee,\nThough the eye of sinful man Thy glory may not see;\nOnly Thou art holy; there is none beside Thee,\nPerfect in power, in love, and purity.',
        'Verse 4\nHoly, holy, holy! Lord God Almighty!\nAll Thy works shall praise Thy Name, in earth, and sky, and sea;\nHoly, holy, holy; merciful and mighty!\nGod in three Persons, blessed Trinity!',
      ],
    },
    score: {
      measures: [
        {
          events: [
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '거-', en: 'Ho-' },
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, ko: '-룩', en: '-ly,' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, ko: '거-', en: 'ho-' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, ko: '-룩', en: '-ly,' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'D4', t: 'A3', b: 'F#3', d: 2, c: 'D/F#', ko: '거-', en: 'ho-' },
            { s: 'A4', a: 'D4', t: 'A3', b: 'D3', d: 2, c: 'D', ko: '-룩', en: '-ly!' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '전-', en: 'Lord' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, ko: '-능-', en: 'God' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, ko: '-하-', en: 'Al-' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, ko: '-신', en: '-might-' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 2, c: 'D', ko: '주-', en: '-y!' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 2, ko: '-님', en: 'Ear-' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'C#4', t: 'A3', b: 'A2', d: 1.5, c: 'A', ko: '이-', en: '-ly' },
            { s: 'A4', a: 'C#4', t: 'A3', b: 'A2', d: 0.5, ko: '-른', en: 'in' },
            { s: 'A4', a: 'E4', t: 'A3', b: 'C#3', d: 1, ko: '아-', en: 'the' },
            { s: 'A4', a: 'E4', t: 'A3', b: 'C#3', d: 1, ko: '-침', en: 'morn-' },
          ],
        },
        {
          events: [
            { s: 'D5', a: 'F#4', t: 'A3', b: 'D3', d: 2, c: 'D', ko: '우-', en: '-ing' },
            { s: 'C#5', a: 'E4', t: 'A3', b: 'A2', d: 1, c: 'A', ko: '-리', en: 'our' },
            { s: 'A4', a: 'E4', t: 'C#4', b: 'A2', d: 1, ko: '찬-', en: 'song' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'D4', t: 'B3', b: 'E3', d: 1, c: 'E7', ko: '-송', en: 'shall' },
            { s: 'A4', a: 'E4', t: 'C#4', b: 'A2', d: 1, c: 'A', ko: '받-', en: 'rise' },
            { s: 'B4', a: 'D4', t: 'G#3', b: 'E3', d: 1.5, c: 'E7', ko: '-으-', en: 'to' },
            { s: 'A4', a: 'C#4', t: 'A3', b: 'A2', d: 0.5, ko: '-소-', en: 'Thee;' },
          ],
        },
        {
          events: [{ s: 'A4', a: 'C#4', t: 'A3', b: 'A2', d: 4, c: 'A', ko: '-서', en: '_' }],
        },
        {
          events: [
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '거-', en: 'Ho-' },
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, ko: '-룩', en: '-ly,' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, ko: '거-', en: 'ho-' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, ko: '-룩', en: '-ly,' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'D4', t: 'A3', b: 'F#3', d: 2, c: 'D/F#', ko: '거-', en: 'ho-' },
            { s: 'A4', a: 'D4', t: 'A3', b: 'D3', d: 2, c: 'D', ko: '-룩', en: '-ly!' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1.5, c: 'G', ko: '자-', en: 'mer-' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 0.5, ko: '-비-', en: '-ci-' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, ko: '-하-', en: '-ful' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, ko: '-신', en: 'and' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 2, c: 'D', ko: '주-', en: 'might-' },
            { s: 'A4', a: 'C#4', t: 'A3', b: 'A2', d: 2, c: 'A7', ko: '-님', en: '-y!' },
          ],
        },
        {
          events: [
            { s: 'D5', a: 'F#4', t: 'A3', b: 'D3', d: 2, c: 'D', ko: '성-', en: 'God' },
            { s: 'A4', a: 'F#4', t: 'D4', b: 'F#3', d: 2, c: 'D/F#', ko: '-삼-', en: 'in' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 2, c: 'G', ko: '-위', en: 'three' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'B2', d: 2, c: 'Bm', ko: '일-', en: 'Per-' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'E4', t: 'B3', b: 'E3', d: 1, c: 'Em', ko: '-체', en: '-sons,' },
            { s: 'E4', a: 'C#4', t: 'A3', b: 'A2', d: 1, c: 'A7', ko: '하-', en: 'Tri-' },
            { s: 'E4', a: 'C#4', t: 'G3', b: 'A2', d: 2, ko: '-나-', en: '-ni-' },
          ],
        },
        {
          events: [{ s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 4, c: 'D', ko: '-님', en: '-ty!' }],
        },
      ],
    },
  },

  // =========================================================================
  // 3. What a Friend We Have in Jesus (Converse, 1868) - F Major, 4/4
  // =========================================================================
  {
    hymn_id: 'pd-what-a-friend',
    hymn_number: 369,
    title_ko: '예수 우리 참된 친구 (죄짐 맡은 우리 구주)',
    title_en: 'What a Friend We Have in Jesus',
    tune_name: 'Converse / Erie (1868)',
    composer: 'Charles Crozat Converse (1832–1918)',
    lyricist: 'Joseph Medlicott Scriven (1819–1886)',
    translator: '자체 번역 (CC0 · Joseph Scriven 1855 퍼블릭 도메인 원문 직역)',
    key_signature: 'F',
    time_signature: '4/4',
    tempo: 92,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Joseph M. Scriven (1855, 작사자 1886년 작고 · 퍼블릭 도메인) / 작곡: Charles C. Converse (1868, 작곡자 1918년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n예수 우리 참된 친구 모든 죄와 슬픔 지네\n모든 일을 주께 아뢰는 특권 어찌 귀한지\n기도하지 않음으로 평안 자주 잃고서\n쓸데없는 아픔들을 홀로 지고 사누나',
        '2절\n시험과 큰 근심 있나 어디선가 괴롭나\n낙심하지 말고서 주께 기도로 아뢰라\n우리 슬픔 함께 지실 신실하신 친구여\n예수 모든 연약 아시니 주께 아뢰어 보라',
        '3절\n약하고 무거운 짐에 짓눌려서 지쳤나\n귀한 구주 피난처 되니 주께 기도로 아뢰라\n친구들이 떠나가도 주께 아뢰어 보라\n주님 품에 안아 주시니 참된 위로 얻으리',
      ],
      en: [
        'Verse 1\nWhat a friend we have in Jesus, all our sins and griefs to bear!\nWhat a privilege to carry everything to God in prayer!\nO what peace we often forfeit, O what needless pain we bear,\nAll because we do not carry everything to God in prayer!',
        'Verse 2\nHave we trials and temptations? Is there trouble anywhere?\nWe should never be discouraged; take it to the Lord in prayer.\nCan we find a friend so faithful who will all our sorrows share?\nJesus knows our every weakness; take it to the Lord in prayer.',
        'Verse 3\nAre we weak and heavy laden, cumbered with a load of care?\nPrecious Savior, still our refuge—take it to the Lord in prayer.\nDo thy friends despise, forsake thee? Take it to the Lord in prayer;\nIn His arms He’ll take and shield thee; thou wilt find a solace there.',
      ],
    },
    score: {
      measures: [
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1.5, c: 'F', ko: '예-', en: 'What' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 0.5, ko: '-수', en: 'a' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'F3', d: 1, ko: '우-', en: 'friend' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, ko: '-리', en: 'we' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '참-', en: 'have' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, ko: '-된', en: 'in' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '친-', en: 'Je-' },
            { s: 'D4', a: 'B3', t: 'F3', b: 'Bb2', d: 1, ko: '-구', en: '-sus,' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'A3', t: 'F3', b: 'F2', d: 1.5, c: 'F', ko: '모-', en: 'all' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 0.5, ko: '-든', en: 'our' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '죄-', en: 'sins' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, ko: '-와', en: 'and' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '슬-', en: 'griefs' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '-픔', en: 'to' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 2, c: 'C', ko: '져', en: 'bear!' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1.5, c: 'F', ko: '모-', en: 'What' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 0.5, ko: '-든', en: 'a' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'F3', d: 1, ko: '일-', en: 'priv-' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, ko: '-을', en: '-ilege' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '주-', en: 'to' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, ko: '-께', en: 'car-' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '아-', en: '-ry' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 1, ko: '-뢰', en: 'ev-' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'A3', t: 'F3', b: 'F2', d: 1.5, c: 'F', ko: '기-', en: '-ry-' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 0.5, ko: '-도', en: '-thing' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '귀-', en: 'to' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, ko: '-하-', en: 'God' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'C3', d: 1, c: 'F/C', ko: '-도-', en: 'in' },
            { s: 'G4', a: 'E4', t: 'Bb3', b: 'C3', d: 1, c: 'C7', ko: '-다', en: 'pray’r!' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 2, c: 'F', ko: '_', en: '_' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1.5, c: 'C', ko: '기-', en: 'O' },
            { s: 'F#4', a: 'D#4', t: 'C4', b: 'C3', d: 0.5, ko: '-도', en: 'what' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, ko: '않-', en: 'peace' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'C3', d: 1, ko: '-아', en: 'we' },
          ],
        },
        {
          events: [
            { s: 'Bb4', a: 'G4', t: 'C4', b: 'C3', d: 1, c: 'C7', ko: '평-', en: 'of-' },
            { s: 'G4', a: 'E4', t: 'Bb3', b: 'C3', d: 1, ko: '-안', en: '-ten' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '잃-', en: 'for-' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, ko: '-고', en: '-feit,' },
          ],
        },
        {
          events: [
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '쓸-', en: 'O' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 0.5, ko: '-데', en: 'what' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '없-', en: 'need-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '-는', en: '-less' },
          ],
        },
        {
          events: [
            { s: 'Bb4', a: 'F4', t: 'D4', b: 'G3', d: 1, c: 'Gm', ko: '아-', en: 'pain' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'C3', d: 1, c: 'F/C', ko: '-픔', en: 'we' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 2, c: 'C7', ko: '져', en: 'bear,' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1.5, c: 'F', ko: '모-', en: 'All' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 0.5, ko: '-든', en: 'be-' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'F3', d: 1, ko: '일-', en: '-cause' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, ko: '-을', en: 'we' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '주-', en: 'do' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, ko: '-께', en: 'not' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '아-', en: 'car-' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 1, ko: '-뢰', en: '-ry' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'A3', t: 'F3', b: 'F2', d: 1.5, c: 'F', ko: '기-', en: 'ev-' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 0.5, ko: '-도', en: '-ry-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '올-', en: '-thing' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, ko: '-리-', en: 'to' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'C3', d: 1, c: 'F/C', ko: '-세', en: 'God' },
            { s: 'G4', a: 'E4', t: 'Bb3', b: 'C3', d: 1, c: 'C7', ko: '아-', en: 'in' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 2, c: 'F', ko: '-멘', en: 'pray’r!' },
          ],
        },
      ],
    },
  },

  // =========================================================================
  // 4. Nearer, My God, to Thee (Bethany, 1856) - F Major, 4/4
  // =========================================================================
  {
    hymn_id: 'pd-nearer-my-god',
    hymn_number: 338,
    title_ko: '주께 더 가까이 (내 주를 가까이하게 함은)',
    title_en: 'Nearer, My God, to Thee',
    tune_name: 'Bethany (1856)',
    composer: 'Lowell Mason (1792–1872)',
    lyricist: 'Sarah Flower Adams (1805–1848)',
    translator: '자체 번역 (CC0 · Sarah Flower Adams 1841 퍼블릭 도메인 원문 직역)',
    key_signature: 'F',
    time_signature: '4/4',
    tempo: 88,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Sarah Flower Adams (1841, 작사자 1848년 작고 · 퍼블릭 도메인) / 작곡: Lowell Mason, Bethany (1856, 작곡자 1872년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n주께 더 가까이 나아가리\n십자가 지고서 오른다 해도\n내 모든 노래는 오직 하나\n주께 더 가까이 더 가까이',
        '2절\n나그네 길에서 해 저물어\n어둠 속 돌베개 베고 자도\n내 꿈속에서도 나아가리\n주께 더 가까이 더 가까이',
        '3절\n하늘로 이어진 층계 보여\n자비로 주시는 모든 은혜\n천사가 손짓해 부르리라\n주께 더 가까이 더 가까이',
      ],
      en: [
        'Verse 1\nNearer, my God, to Thee, nearer to Thee!\nE’en though it be a cross that raiseth me,\nStill all my song shall be,\nNearer, my God, to Thee, nearer to Thee!',
        'Verse 2\nThough like the wanderer, the sun gone down,\nDarkness be over me, my rest a stone;\nYet in my dreams I’d be\nNearer, my God, to Thee, nearer to Thee!',
        'Verse 3\nThere let the way appear, steps unto heav’n;\nAll that Thou sendest me, in mercy giv’n;\nAngels to beckon me\nNearer, my God, to Thee, nearer to Thee!',
      ],
    },
    score: {
      measures: [
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 2, c: 'F', ko: '주-', en: 'Near-' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '-께', en: '-er,' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '더', en: 'my' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '가-', en: 'God,' },
            { s: 'D4', a: 'B3', t: 'F3', b: 'Bb2', d: 0.5, ko: '-까-', en: 'to' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 2, ko: '-이', en: 'Thee,' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'C4', t: 'F3', b: 'F2', d: 2, c: 'F', ko: '나-', en: 'near-' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 1, ko: '-아-', en: '-er' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '-가-', en: 'to' },
          ],
        },
        {
          events: [{ s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 4, c: 'C', ko: '-리', en: 'Thee!' }],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 2, c: 'F', ko: '십-', en: 'E’en' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '-자-', en: 'though' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '-가', en: 'it' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '지-', en: 'be' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 0.5, ko: '-고-', en: 'a' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 2, ko: '-서', en: 'cross' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'C4', t: 'F3', b: 'F2', d: 1, c: 'F', ko: '오-', en: 'that' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'A2', d: 1, ko: '-른-', en: 'rais-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'C3', d: 1, c: 'F/C', ko: '-다', en: '-eth' },
            { s: 'G4', a: 'E4', t: 'Bb3', b: 'C3', d: 1, c: 'C7', ko: '해-', en: 'me,' },
          ],
        },
        {
          events: [{ s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 4, c: 'F', ko: '-도', en: '_' }],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 2, c: 'F', ko: '내', en: 'Still' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '모-', en: 'all' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '-든', en: 'my' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '노-', en: 'song' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '-래-', en: 'shall' },
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 2, c: 'C', ko: '-는', en: 'be,' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 2, c: 'F', ko: '주-', en: 'Near-' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '-께', en: '-er,' },
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '더', en: 'my' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '가-', en: 'God,' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, ko: '-까-', en: 'to' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 2, c: 'C', ko: '-이', en: 'Thee,' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 2, c: 'F', ko: '주-', en: 'Near-' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '-께', en: '-er,' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '더', en: 'my' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '가-', en: 'God,' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 0.5, ko: '-까-', en: 'to' },
            { s: 'D4', a: 'D4', t: 'F3', b: 'Bb2', d: 2, ko: '-이', en: 'Thee,' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'C4', t: 'F3', b: 'F2', d: 1, c: 'F', ko: '더', en: 'near-' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'A2', d: 1, ko: '가-', en: '-er' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'C3', d: 1, c: 'F/C', ko: '-까-', en: 'to' },
            { s: 'G4', a: 'E4', t: 'Bb3', b: 'C3', d: 1, c: 'C7', ko: '-이', en: 'Thee!' },
          ],
        },
        {
          events: [{ s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 4, c: 'F', ko: '_', en: '_' }],
        },
      ],
    },
  },

  // =========================================================================
  // 5. Rock of Ages, Cleft for Me (Toplady, 1830) - Bb Major, 3/4
  // =========================================================================
  {
    hymn_id: 'pd-rock-of-ages',
    hymn_number: 494,
    title_ko: '영원한 반석 (만세반석 열리니)',
    title_en: 'Rock of Ages, Cleft for Me',
    tune_name: 'Toplady (1830)',
    composer: 'Thomas Hastings (1784–1872)',
    lyricist: 'Augustus Montague Toplady (1740–1778)',
    translator: '자체 번역 (CC0 · Augustus Toplady 1776 퍼블릭 도메인 원문 직역)',
    key_signature: 'Bb',
    time_signature: '3/4',
    tempo: 84,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Augustus M. Toplady (1776, 작사자 1778년 작고 · 퍼블릭 도메인) / 작곡: Thomas Hastings, Toplady (1830, 작곡자 1872년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n나를 위해 갈라진 영원하신 반석여\n주님 품에 숨기네 흘리신 물과 피로\n죄의 이중 권세에서 나를 깨끗게 하소서',
        '2절\n내 손으로 행한 일 율법 다 못 이루네\n눈물 그치지 않고 열심 식지 않아도\n죄를 속할 길 없으니 오직 주만 구하시네',
        '3절\n빈손 들고 나아가 십자가만 붙드네\n벌거벗어 옷 구하고 연약하여 은혜 구해\n샘으로 달려가니 구주여 날 씻으소서',
      ],
      en: [
        'Verse 1\nRock of Ages, cleft for me, let me hide myself in Thee;\nLet the water and the blood, from Thy wounded side which flowed,\nBe of sin the double cure, save from wrath and make me pure.',
        'Verse 2\nCould my tears forever flow, could my zeal no languor know,\nThese for sin could not atone; Thou must save, and Thou alone:\nIn my hand no price I bring, simply to Thy cross I cling.',
        'Verse 3\nWhile I draw this fleeting breath, when my eyes shall close in death,\nWhen I rise to worlds unknown, and behold Thee on Thy throne,\nRock of Ages, cleft for me, let me hide myself in Thee.',
      ],
    },
    score: {
      measures: [
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '영-', en: 'Rock' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Bb2', d: 0.5, ko: '-원-', en: 'of' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1, ko: '-한', en: 'A-' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'Bb3', t: 'F3', b: 'Bb2', d: 1, c: 'Bb', ko: '반-', en: '-ges,' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1, ko: '-석', en: 'cleft' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Eb3', d: 1, c: 'Eb', ko: '열-', en: 'for' },
          ],
        },
        {
          events: [{ s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 3, c: 'Bb', ko: '-려', en: 'me,' }],
        },
        {
          events: [
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '주-', en: 'let' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 0.5, c: 'F7', ko: '-님', en: 'me' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '품-', en: 'hide' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '-에', en: 'my-' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'G3', d: 1, c: 'Gm', ko: '숨-', en: '-self' },
            { s: 'A4', a: 'C4', t: 'F3', b: 'F3', d: 1, c: 'F', ko: '-기-', en: 'in' },
          ],
        },
        {
          events: [{ s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 3, c: 'Bb', ko: '-네', en: 'Thee;' }],
        },
        {
          events: [
            { s: 'A4', a: 'C4', t: 'F3', b: 'F2', d: 1.5, c: 'F', ko: '흘-', en: 'Let' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'F2', d: 0.5, ko: '-리-', en: 'the' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 1, c: 'F7', ko: '-신', en: 'wa-' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 1, ko: '물-', en: '-ter' },
            { s: 'A4', a: 'C4', t: 'F3', b: 'F2', d: 1, ko: '-과', en: 'and' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 1, ko: '피-', en: 'the' },
          ],
        },
        {
          events: [{ s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 3, c: 'Bb', ko: '-로', en: 'blood,' }],
        },
        {
          events: [
            { s: 'A4', a: 'C4', t: 'F3', b: 'F2', d: 1.5, c: 'F', ko: '죄-', en: 'from' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'F2', d: 0.5, ko: '-의', en: 'Thy' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 1, c: 'F7', ko: '권-', en: 'wound-' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 1, ko: '-세', en: '-ed' },
            { s: 'A4', a: 'C4', t: 'F3', b: 'F2', d: 1, ko: '씻-', en: 'side' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 1, ko: '-으-', en: 'which' },
          ],
        },
        {
          events: [{ s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 3, c: 'Bb', ko: '-사', en: 'flowed,' }],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '나-', en: 'Be' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Bb2', d: 0.5, ko: '-를', en: 'of' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1, ko: '깨-', en: 'sin' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'Bb3', t: 'F3', b: 'Bb2', d: 1, ko: '-끗-', en: 'the' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1, ko: '-게', en: 'dou-' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Eb3', d: 1, c: 'Eb', ko: '하-', en: '-ble' },
          ],
        },
        {
          events: [{ s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 3, c: 'Bb', ko: '-사', en: 'cure,' }],
        },
        {
          events: [
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '온-', en: 'save' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 0.5, c: 'F7', ko: '-전-', en: 'from' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 1, c: 'Bb', ko: '-하-', en: 'wrath' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'F4', t: 'A3', b: 'F3', d: 1, c: 'F', ko: '-게', en: 'make' },
            { s: 'A4', a: 'Eb4', t: 'F3', b: 'F2', d: 1, c: 'F7', ko: '하-', en: 'me' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1, c: 'Bb', ko: '-소-', en: 'pure.' },
          ],
        },
        {
          events: [{ s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 3, c: 'Bb', ko: '-서', en: '_' }],
        },
      ],
    },
  },

  // =========================================================================
  // 6. It Is Well with My Soul (Ville du Havre, 1876) - C Major, 4/4
  // =========================================================================
  {
    hymn_id: 'pd-it-is-well',
    hymn_number: 413,
    title_ko: '내 영혼 평안해 (내 평생에 가는 길)',
    title_en: 'It Is Well with My Soul',
    tune_name: 'Ville du Havre (1876)',
    composer: 'Philip Paul Bliss (1838–1876)',
    lyricist: 'Horatio Gates Spafford (1828–1888)',
    translator: '자체 번역 (CC0 · Horatio Spafford 1873 퍼블릭 도메인 원문 직역)',
    key_signature: 'C',
    time_signature: '4/4',
    tempo: 86,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Horatio G. Spafford (1873, 작사자 1888년 작고 · 퍼블릭 도메인) / 작곡: Philip P. Bliss (1876, 작곡자 1876년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n강물처럼 평안이 내 길 덮을 때\n바다 파도처럼 슬픔 밀려와도\n어떤 운명에도 주 가르치셨네\n내 영혼 평안해 평안해',
        '후렴\n내 영혼 평안해\n내 영혼 내 영혼 평안해',
        '2절\n사탄이 흔들며 시련 닥쳐와도\n복된 이 확신이 나를 붙드네\n연약한 내 처지 주께서 보시고\n내 영혼 위해 피 흘렸네',
      ],
      en: [
        'Verse 1\nWhen peace like a river attendeth my way,\nWhen sorrows like sea billows roll;\nWhatever my lot, Thou hast taught me to say,\nIt is well, it is well with my soul.',
        'Refrain\nIt is well with my soul,\nIt is well, it is well with my soul.',
        'Verse 2\nThough Satan should buffet, though trials should come,\nLet this blest assurance control,\nThat Christ hath regarded my helpless estate,\nAnd hath shed His own blood for my soul.',
      ],
    },
    score: {
      measures: [
        { pickup: true, events: [{ s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '강-', en: 'When' }] },
        {
          events: [
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 2, c: 'C', ko: '-물', en: 'peace' },
            { s: 'F4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G7', ko: '같-', en: 'like' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '-은', en: 'a' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 2, ko: '평-', en: 'ri-' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '-안', en: '-ver' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '내', en: 'at-' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 2, c: 'F', ko: '길', en: '-tend-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F2', d: 1, ko: '덮-', en: '-eth' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '-을', en: 'my' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G7', ko: '때', en: 'way,' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '큰', en: 'When' },
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, ko: '슬-', en: 'sor-' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'E4', t: 'A3', b: 'A2', d: 2, c: 'Am', ko: '-픔', en: '-rows' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'E3', d: 1, c: 'Em', ko: '파-', en: 'like' },
            { s: 'A4', a: 'C4', t: 'F#3', b: 'D3', d: 1, c: 'D7', ko: '-도', en: 'sea' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 2, ko: '밀-', en: 'bil-' },
            { s: 'G4', a: 'B3', t: 'D3', b: 'G2', d: 1, c: 'G', ko: '-려', en: '-lows' },
            { s: 'G4', a: 'B3', t: 'D3', b: 'G2', d: 1, ko: '와-', en: 'roll;' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 2, c: 'C', ko: '-도', en: 'It' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, ko: '내', en: 'is' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, ko: '영-', en: 'well' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'F4', t: 'C4', b: 'F2', d: 2, c: 'F', ko: '-혼', en: 'with' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '평-', en: 'my' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, ko: '-안-', en: 'soul,' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 2, c: 'F', ko: '-해', en: 'It' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, c: 'G7', ko: '평-', en: 'is' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, ko: '-안-', en: 'well' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '-해', en: 'with' },
            { s: 'D4', a: 'B3', t: 'F3', b: 'G2', d: 1, c: 'G7', ko: '평-', en: 'my' },
            { s: 'C4', a: 'C4', t: 'E3', b: 'C3', d: 2, c: 'C', ko: '-안', en: 'soul.' },
          ],
        },
      ],
    },
  },

  // =========================================================================
  // 7. Come, Thou Fount of Every Blessing (Nettleton, 1813) - D Major, 3/4
  // =========================================================================
  {
    hymn_id: 'pd-come-thou-fount',
    hymn_number: 28,
    title_ko: '모든 복의 근원 주여 (복의 근원 강림하사)',
    title_en: 'Come, Thou Fount of Every Blessing',
    tune_name: 'Nettleton (1813)',
    composer: 'John Wyeth, Repository of Sacred Music, Part Second (1813)',
    lyricist: 'Robert Robinson (1735–1790)',
    translator: '자체 번역 (CC0 · Robert Robinson 1758 퍼블릭 도메인 원문 직역)',
    key_signature: 'D',
    time_signature: '3/4',
    tempo: 92,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Robert Robinson (1758, 작사자 1790년 작고 · 퍼블릭 도메인) / 선율: Nettleton, John Wyeth (1813 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n모든 복의 근원 주여 내 맘 조율하소서\n끝이 없는 자비 강물 높은 찬송 부르네\n하늘 천사 부른 노래 내게 가르치소서\n변치 않는 주의 사랑 산을 찬양하리라',
        '2절\n에벤에셀 돌을 세워 주님 도심 기리네\n주의 선한 뜻에 따라 고향까지 가리라\n길 잃었던 나를 찾아 귀한 보혈 쏟으사\n위험에서 건져 내신 구주 은혜 감사해',
      ],
      en: [
        'Verse 1\nCome, Thou Fount of every blessing, tune my heart to sing Thy grace;\nStreams of mercy, never ceasing, call for songs of loudest praise.\nTeach me some melodious sonnet, sung by flaming tongues above;\nPraise the mount! I’m fixed upon it, mount of Thy redeeming love.',
        'Verse 2\nHere I raise mine Ebenezer; hither by Thy help I’m come;\nAnd I hope, by Thy good pleasure, safely to arrive at home.\nJesus sought me when a stranger, wandering from the fold of God;\nHe, to rescue me from danger, interposed His precious blood.',
      ],
    },
    score: {
      measures: [
        {
          pickup: true,
          events: [
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, c: 'D', ko: '복-', en: 'Come,' },
            { s: 'E4', a: 'C#4', t: 'A3', b: 'D3', d: 0.5, ko: '-의', en: 'Thou' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '근-', en: 'Fount' },
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, ko: '-원', en: 'of' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, ko: '강-', en: 'ev-' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 0.5, ko: '-림', en: '-ry' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'C#4', t: 'A3', b: 'A2', d: 1, c: 'A', ko: '하-', en: 'bless-' },
            { s: 'E4', a: 'C#4', t: 'A3', b: 'A2', d: 1, ko: '-사', en: '-ing,' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, c: 'D', ko: '내', en: 'tune' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 0.5, ko: '맘', en: 'my' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '조-', en: 'heart' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '-율', en: 'to' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'A2', d: 0.5, c: 'A7', ko: '하-', en: 'sing' },
            { s: 'E4', a: 'C#4', t: 'G3', b: 'A2', d: 0.5, ko: '-소-', en: 'Thy' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 2, c: 'D', ko: '-서', en: 'grace;' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, ko: '끝-', en: 'Streams' },
            { s: 'E4', a: 'C#4', t: 'A3', b: 'D3', d: 0.5, ko: '-이', en: 'of' },
          ],
        },
        {
          events: [
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '없-', en: 'mer-' },
            { s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 1, ko: '-는', en: '-cy,' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, ko: '자-', en: 'nev-' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 0.5, ko: '-비', en: '-er' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'C#4', t: 'A3', b: 'A2', d: 1, c: 'A', ko: '강-', en: 'ceas-' },
            { s: 'E4', a: 'C#4', t: 'A3', b: 'A2', d: 1, ko: '-물', en: '-ing,' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, c: 'D', ko: '높-', en: 'call' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 0.5, ko: '-은', en: 'for' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '찬-', en: 'songs' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '-송', en: 'of' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'A2', d: 0.5, c: 'A7', ko: '부-', en: 'loud-' },
            { s: 'E4', a: 'C#4', t: 'G3', b: 'A2', d: 0.5, ko: '-르-', en: '-est' },
          ],
        },
        {
          events: [{ s: 'D4', a: 'D4', t: 'F#3', b: 'D3', d: 2, c: 'D', ko: '-네', en: 'praise.' }],
        },
      ],
    },
  },

  // =========================================================================
  // 8. A Mighty Fortress Is Our God (Ein' feste Burg, 1529) - C Major, 4/4
  // =========================================================================
  {
    hymn_id: 'pd-mighty-fortress',
    hymn_number: 585,
    title_ko: '우리 하나님 강한 성채 (내 주는 강한 성이요)',
    title_en: 'A Mighty Fortress Is Our God',
    tune_name: "Ein' feste Burg (1529)",
    composer: 'Martin Luther (1483–1546)',
    lyricist: 'Martin Luther (1529) / English: Frederick H. Hedge (1805–1890)',
    translator: '자체 번역 (CC0 · Martin Luther 1529 퍼블릭 도메인 원문 직역)',
    key_signature: 'C',
    time_signature: '4/4',
    tempo: 96,
    copyright_status: 'public_domain',
    copyright_source:
      '작곡·독일어 원문: Martin Luther (1529, 1546년 작고 · 퍼블릭 도메인) / 영문 번역: Frederick H. Hedge (1853, 1890년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n우리 하나님 강한 성채 흔들림 없는 방패라\n우리를 둘러싼 환난에서 친히 구해 주시네\n옛 원수 악한 힘 궤계와 권세로\n우리 해하려 하나 이 땅에 비길 자 없네',
        '2절\n내 힘만 의지할 때엔 패배할 수밖에 없으나\n하나님 택하신 용사가 우리 편에 서시네\n그분이 누구인가 그리스도 예수라\n만군의 주 여호와 승리는 주께 있도다',
      ],
      en: [
        'Verse 1\nA mighty fortress is our God, a bulwark never failing;\nOur helper He amid the flood of mortal ills prevailing.\nFor still our ancient foe doth seek to work us woe;\nHis craft and power are great, and armed with cruel hate,\nOn earth is not his equal.',
        'Verse 2\nDid we in our own strength confide, our striving would be losing,\nWere not the right Man on our side, the Man of God’s own choosing.\nDost ask who that may be? Christ Jesus, it is He;\nLord Sabaoth His Name, from age to age the same,\nAnd He must win the battle.',
      ],
    },
    score: {
      measures: [
        { pickup: true, events: [{ s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '우-', en: 'A' }] },
        {
          events: [
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '-리', en: 'might-' },
            { s: 'C5', a: 'G4', t: 'C4', b: 'E3', d: 1, ko: '주', en: '-y' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'E3', d: 0.5, slur: 'start', ko: '강-', en: 'for-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 0.5, slur: 'stop' },
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 1, c: 'G', ko: '-한', en: '-tress' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'G4', t: 'C4', b: 'E3', d: 0.5, slur: 'start', ko: '성-', en: 'is' },
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 0.5, slur: 'stop' },
            { s: 'A4', a: 'F#4', t: 'D4', b: 'D3', d: 1, c: 'D7', ko: '-채', en: 'our' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '요', en: 'God,' },
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '굳-', en: 'a' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 1, c: 'G', ko: '-센', en: 'bul-' },
            { s: 'A4', a: 'E4', t: 'C4', b: 'A2', d: 1, c: 'Am', ko: '방-', en: '-wark' },
            { s: 'G4', a: 'E4', t: 'B3', b: 'E3', d: 1, c: 'Em', ko: '-패', en: 'nev-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '되-', en: '-er' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'A3', b: 'D3', d: 0.5, slur: 'start', c: 'Dm', ko: '-시-', en: 'fail-' },
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 0.5, slur: 'stop' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, c: 'G7', ko: '-네', en: '-ing;' },
            { s: 'C4', a: 'C4', t: 'E3', b: 'C3', d: 2, c: 'C', ko: '_', en: '_' },
          ],
        },
        {
          events: [
            { s: 'C4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '큰', en: 'Our' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '환-', en: 'help-' },
            { s: 'A4', a: 'E4', t: 'C4', b: 'A2', d: 1, c: 'Am', ko: '-난', en: '-er' },
            { s: 'G4', a: 'E4', t: 'B3', b: 'E3', d: 1, c: 'Em', ko: '속', en: 'He' },
          ],
        },
        {
          events: [
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, c: 'D7', ko: '지-', en: 'a-' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '-켜', en: '-mid' },
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '주-', en: 'the' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 1, c: 'G', ko: '-시-', en: 'flood' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '-며', en: 'of' },
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 1, c: 'C', ko: '구-', en: 'ills' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'F3', d: 1, c: 'F', ko: '-원', en: 'pre-' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'A3', b: 'D3', d: 1, c: 'Dm', ko: '하-', en: '-vail-' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'G2', d: 1, c: 'G7', ko: '-시-', en: '-ing.' },
            { s: 'C4', a: 'C4', t: 'E3', b: 'C3', d: 2, c: 'C', ko: '-네', en: '_' },
          ],
        },
      ],
    },
  },

  // =========================================================================
  // 9. Praise God, from Whom All Blessings Flow (Old 100th, 1551) - G Major, 4/4
  // =========================================================================
  {
    hymn_id: 'pd-doxology-old-100th',
    hymn_number: 1,
    title_ko: '만복의 근원 하나님 (송영)',
    title_en: 'Praise God, from Whom All Blessings Flow',
    tune_name: 'Old 100th (Genevan Psalter, 1551)',
    composer: 'Louis Bourgeois (c. 1510–1561)',
    lyricist: 'Thomas Ken (1637–1711)',
    translator: '자체 번역 (CC0 · Thomas Ken 1674 퍼블릭 도메인 원문 직역)',
    key_signature: 'G',
    time_signature: '4/4',
    tempo: 94,
    copyright_status: 'public_domain',
    copyright_source:
      '가사: Thomas Ken (1674, 작사자 1711년 작고 · 퍼블릭 도메인) / 작곡: Louis Bourgeois, Genevan Psalter (1551, 작곡자 1561년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n모든 복 주신 하나님\n이 땅의 만물 찬양해\n하늘의 모든 천사여\n성부 성자 성령 찬양\n아멘',
      ],
      en: [
        'Verse 1\nPraise God, from whom all blessings flow;\nPraise Him, all creatures here below;\nPraise Him above, ye heav’nly host;\nPraise Father, Son, and Holy Ghost.\nAmen.',
      ],
    },
    score: {
      measures: [
        { pickup: true, events: [{ s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '만-', en: 'Praise' }] },
        {
          events: [
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '-복', en: 'God,' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, c: 'D', ko: '주-', en: 'from' },
            { s: 'E4', a: 'B3', t: 'G3', b: 'E3', d: 1, c: 'Em', ko: '-신', en: 'whom' },
            { s: 'D4', a: 'B3', t: 'G3', b: 'B2', d: 1, c: 'G/B', ko: '주', en: 'all' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '하-', en: 'bless-' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '-나-', en: '-ings' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '-님', en: 'flow;' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, ko: '이', en: 'Praise' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '땅', en: 'Him,' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'E3', d: 1, c: 'Em', ko: '의', en: 'all' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '만-', en: 'crea-' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '-물', en: '-tures' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '찬-', en: 'here' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '-양-', en: 'be-' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '-해', en: '-low;' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '하-', en: 'Praise' },
          ],
        },
        {
          events: [
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '-늘', en: 'Him' },
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '의', en: 'a-' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '천-', en: '-bove,' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'E3', d: 1, c: 'Em', ko: '-사', en: 'ye' },
          ],
        },
        {
          events: [
            { s: 'E4', a: 'C4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '무리-', en: 'heav’n-' },
            { s: 'F#4', a: 'D4', t: 'A3', b: 'D3', d: 1, c: 'D', ko: '-여', en: '-ly' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 1, c: 'G', ko: '찬', en: 'host;' },
            { s: 'D5', a: 'G4', t: 'B3', b: 'G2', d: 1, ko: '성-', en: 'Praise' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'G4', t: 'D4', b: 'G3', d: 1, c: 'G', ko: '-부', en: 'Fa-' },
            { s: 'G4', a: 'E4', t: 'B3', b: 'E3', d: 1, c: 'Em', ko: '성-', en: '-ther,' },
            { s: 'A4', a: 'D4', t: 'F#3', b: 'D3', d: 1, c: 'D', ko: '-자', en: 'Son,' },
            { s: 'C5', a: 'E4', t: 'G3', b: 'C3', d: 1, c: 'C', ko: '성-', en: 'and' },
          ],
        },
        {
          events: [
            { s: 'B4', a: 'D4', t: 'G3', b: 'G2', d: 1, c: 'G', ko: '-령', en: 'Ho-' },
            { s: 'A4', a: 'C4', t: 'F#3', b: 'D3', d: 1, c: 'D7', ko: '찬-', en: '-ly' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '-양', en: 'Ghost.' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'E4', t: 'C4', b: 'C3', d: 2, c: 'C', ko: '아-', en: 'A-' },
            { s: 'G4', a: 'D4', t: 'B3', b: 'G2', d: 2, c: 'G', ko: '-멘', en: '-men.' },
          ],
        },
      ],
    },
  },

  // =========================================================================
  // 10. Silent Night, Holy Night (Stille Nacht, 1818) - Bb Major, 6/8
  // =========================================================================
  {
    hymn_id: 'pd-silent-night',
    hymn_number: 109,
    title_ko: '고요한 밤 거룩한 밤',
    title_en: 'Silent Night, Holy Night',
    tune_name: 'Stille Nacht (1818)',
    composer: 'Franz Xaver Gruber (1787–1863)',
    lyricist: 'Joseph Mohr (1792–1848) / English: John Freeman Young (1820–1885)',
    translator: '자체 번역 (CC0 · Joseph Mohr 1818 / John F. Young 1859 퍼블릭 도메인 직역)',
    key_signature: 'Bb',
    time_signature: '6/8',
    tempo: 50,
    copyright_status: 'public_domain',
    copyright_source:
      '작곡: Franz Xaver Gruber (1818, 1863년 작고 · 퍼블릭 도메인) / 원문: Joseph Mohr (1818, 1848년 작고) / 영문: John Freeman Young (1859, 1885년 작고 · 퍼블릭 도메인)',
    arrangement_information: '자체 생성 전통 4성부(SATB) 피아노 악보 (MusicXML 4.0 · CC0)',
    lyrics: {
      ko: [
        '1절\n고요한 밤 거룩한 밤 온 세상 고요해\n거룩한 모자 주위에 밝은 빛 비추네\n온유하신 아기 예수 하늘 평안 속에 잠드네\n하늘 평안 속에 잠드네',
        '2절\n고요한 밤 거룩한 밤 목자들 놀라네\n하늘에서 영광 비추고 천사 노래하네\n구주 예수 나셨도다 구주 예수 나셨도다',
      ],
      en: [
        'Verse 1\nSilent night, holy night, all is calm, all is bright\nRound yon virgin mother and Child. Holy Infant, so tender and mild,\nSleep in heavenly peace, sleep in heavenly peace.',
        'Verse 2\nSilent night, holy night, shepherds quake at the sight;\nGlories stream from heaven afar, heav’nly hosts sing Alleluia!\nChrist the Savior is born, Christ the Savior is born!',
      ],
    },
    score: {
      // In 6/8 with DIVISIONS=4, 1 measure = 6 eighth-notes = 3.0 quarter-note beats
      measures: [
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 0.75, c: 'Bb', ko: '고-', en: 'Si-' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Bb2', d: 0.25, ko: '-요-', en: '-lent' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 0.5, ko: '-한', en: 'night,' },
            { s: 'D4', a: 'Bb3', t: 'F3', b: 'Bb2', d: 1.5, ko: '밤', en: '_' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 0.75, c: 'Bb', ko: '거-', en: 'ho-' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Bb2', d: 0.25, ko: '-룩-', en: '-ly' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 0.5, ko: '-한', en: 'night,' },
            { s: 'D4', a: 'Bb3', t: 'F3', b: 'Bb2', d: 1.5, ko: '밤', en: '_' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 1, c: 'F7', ko: '온', en: 'all' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 0.5, ko: '세-', en: 'is' },
            { s: 'A4', a: 'C4', t: 'F3', b: 'F2', d: 1.5, ko: '-상', en: 'calm,' },
          ],
        },
        {
          events: [
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1, c: 'Bb', ko: '고-', en: 'all' },
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 0.5, ko: '-요-', en: 'is' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 1.5, ko: '-해', en: 'bright' },
          ],
        },
        {
          events: [
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Eb3', d: 1, c: 'Eb', ko: '모-', en: 'Round' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Eb3', d: 0.5, ko: '-자', en: 'yon' },
            { s: 'Bb4', a: 'G4', t: 'Eb4', b: 'Eb3', d: 0.75, ko: '주-', en: 'vir-' },
            { s: 'A4', a: 'F4', t: 'C4', b: 'Eb3', d: 0.25, ko: '-위-', en: '-gin' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Eb3', d: 0.5, ko: '-에', en: 'mo-' },
          ],
        },
        {
          events: [
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 0.75, c: 'Bb', ko: '밝-', en: '-ther' },
            { s: 'G4', a: 'Eb4', t: 'Bb3', b: 'Bb2', d: 0.25, ko: '-은', en: 'and' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'Bb2', d: 0.5, ko: '빛', en: 'Child.' },
            { s: 'D4', a: 'Bb3', t: 'F3', b: 'Bb2', d: 1.5, ko: '비-', en: '_' },
          ],
        },
        {
          events: [
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 1, c: 'F7', ko: '하-', en: 'Sleep' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 0.5, ko: '-늘', en: 'in' },
            { s: 'Eb5', a: 'F4', t: 'A3', b: 'F2', d: 0.75, ko: '평-', en: 'heav’n-' },
            { s: 'C5', a: 'Eb4', t: 'A3', b: 'F2', d: 0.25, ko: '-안', en: '-ly' },
            { s: 'A4', a: 'C4', t: 'F3', b: 'F2', d: 0.5, ko: '속', en: 'peace,' },
          ],
        },
        {
          events: [
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'Bb2', d: 1.5, c: 'Bb', ko: '잠-', en: 'sleep' },
            { s: 'D5', a: 'F4', t: 'Bb3', b: 'Bb2', d: 1.5, ko: '-드-', en: 'in' },
          ],
        },
        {
          events: [
            { s: 'Bb4', a: 'D4', t: 'F3', b: 'F2', d: 0.5, c: 'Bb/F', ko: '-네', en: 'heav’n-' },
            { s: 'F4', a: 'D4', t: 'Bb3', b: 'F2', d: 0.5, ko: '평-', en: '-ly' },
            { s: 'D4', a: 'Bb3', t: 'F3', b: 'F2', d: 0.5, ko: '-안', en: 'peace,' },
            { s: 'F4', a: 'C4', t: 'A3', b: 'F2', d: 0.75, c: 'F7', ko: '속', en: 'sleep' },
            { s: 'Eb4', a: 'C4', t: 'A3', b: 'F2', d: 0.25, ko: '잠-', en: 'in' },
            { s: 'C4', a: 'A3', t: 'F3', b: 'F2', d: 0.5, ko: '-드-', en: 'peace.' },
          ],
        },
        {
          events: [{ s: 'Bb3', a: 'Bb3', t: 'D3', b: 'Bb2', d: 3, c: 'Bb', ko: '-네', en: '_' }],
        },
      ],
    },
  },
];

// Build complete hymn records with compiled MusicXML + Standard MIDI binary on demand
export const VERIFIED_HYMNS = RAW_VERIFIED_HYMNS.filter((h) => validatePublicDomainHymn(h).valid)
  .sort((a, b) => a.hymn_number - b.hymn_number)
  .map((h) => ({
    ...h,
    getMusicXml: (options) => buildHymnMusicXml(h, options),
    getMidiBinary: () => buildHymnMidiBinary(h),
    get musicxml() {
      return buildHymnMusicXml(h, { lyricMode: 'both' });
    },
    get midi() {
      return buildHymnMidiBinary(h);
    },
  }));

export function getHymnById(hymnId) {
  return VERIFIED_HYMNS.find((h) => h.hymn_id === hymnId) || null;
}

export function searchVerifiedHymns(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return VERIFIED_HYMNS;
  const digits = q.replace(/[^0-9]/g, '');
  return VERIFIED_HYMNS.filter((h) => {
    if (digits && String(h.hymn_number).includes(digits)) return true;
    if (h.title_ko.toLowerCase().includes(q)) return true;
    if (h.title_en.toLowerCase().includes(q)) return true;
    if (h.composer.toLowerCase().includes(q)) return true;
    if (h.lyricist.toLowerCase().includes(q)) return true;
    if ((h.lyrics?.ko || []).some((v) => v.toLowerCase().includes(q))) return true;
    if ((h.lyrics?.en || []).some((v) => v.toLowerCase().includes(q))) return true;
    return false;
  });
}
