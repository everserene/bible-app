/* Daily Guided Meditation (오늘의 묵상) Engine:
   - 20 curated multi-verse daily meditation passages (referenced by book/chapter/verses only;
     scripture text is read at runtime from the user's connected Bible source)
   - Hybrid Gemini AI + thoughtful offline Korean devotional interpretation, life-application
     guidance tailored to user's voice/text confession, and personalized application prayer
   - Profile-scoped meditation journal persistence in localStorage */

import { BOOKS_META } from '../data/booksMeta.js';

export const MEDITATION_PASSAGES = [
  {
    id: 'psalm-23',
    bookId: 18,
    chapter: 23,
    startVerse: 1,
    endVerse: 4,
    theme: '목자 되신 주님',
    title: '부족함 없는 인도하심 속에서 쉬기',
    context:
      '다윗은 평생 광야와 전쟁을 겪었지만, 하나님을 멀리 계신 통치자가 아니라 양 곁을 떠나지 않는 목자로 고백합니다. 푸른 풀밭과 쉴 만한 물가뿐 아니라 어두운 골짜기 한가운데서도 목자의 동행은 멈추지 않습니다.',
    godsWill:
      '하나님은 우리가 스스로 모든 문제를 해결하려 애쓰며 지치기를 원하지 않으십니다. 먼저 주님의 음성을 신뢰하고 주님 품 안에서 참된 쉼을 회복하며, 어두운 순간에도 두려움 대신 동행을 의지하기를 기뻐하십니다.',
    questions: [
      '요즘 내 삶에서 가장 부족하거나 불안하게 느껴지는 영역은 무엇인가요?',
      '내가 스스로 붙잡고 애쓰던 짐 중 오늘 목자 되신 주님께 맡겨드려야 할 한 가지는 무엇인가요?',
      '오늘 하루 잠시 멈추어 주님과 호흡을 맞출 수 있는 쉼의 시간은 언제인가요?',
    ],
    actionSteps: [
      '오늘 걱정되는 일 1가지를 종이나 메모에 적고 “주님이 나의 목자십니다”라고 짧게 고백하며 맡겨보세요.',
      '하루 중 가장 분주한 시간에 3분만 스마트폰을 내려놓고 깊게 숨을 쉬며 주님의 임재를 기억해 보세요.',
      '오늘 만나는 가족이나 동료 중 지쳐 보이는 한 사람에게 따뜻한 안부 한마디를 건네 보세요.',
    ],
    anchorSentence: '주님이 나의 목자이시니, 오늘 내 걸음은 혼자가 아닙니다.',
    prayer:
      '선한 목자 되신 하나님, 오늘도 제 걸음을 친히 인도해 주시니 감사합니다. 제 힘으로 모든 것을 해결하려 조급해하던 마음을 내려놓고, 주님께서 이끄시는 쉴 만한 물가에서 참된 평안을 누리게 하소서. 어두운 골짜기 같은 순간을 지나더라도 주님의 지팡이와 막대기가 저를 지키심을 믿고 담대히 오늘을 살아가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'john-10',
    bookId: 42,
    chapter: 10,
    startVerse: 1,
    endVerse: 5,
    theme: '목자의 음성',
    title: '수많은 소리 속에서 주님의 음성 분별하기',
    context:
      '예수님은 양의 이름을 하나하나 불러 인도하시는 참 목자의 모습을 보여 주십니다. 양이 목자를 따르는 이유는 강압이 아니라, 날마다 들어 익숙해진 사랑의 음성을 알기 때문입니다.',
    godsWill:
      '하나님은 세상의 조급한 평가나 비교의 소리가 아니라, 당신의 이름을 다정히 부르시는 주님의 음성에 귀 기울이기를 원하십니다. 우리를 억지로 몰아붙이지 않고 앞서 걸으며 길을 열어 주시는 것이 하나님의 마음입니다.',
    questions: [
      '최근 내 마음을 가장 크게 흔들었던 세상의 소리나 염려는 무엇이었나요?',
      '주님께서 내 이름을 부르시며 지금 건네고 계신 위로와 초대는 어떤 모습일까요?',
      '오늘 내가 따르고 싶은 주님의 인도하심 한 가지는 무엇인가요?',
    ],
    actionSteps: [
      '중요한 선택이나 말 한마디를 하기 전에 5초만 멈추어 “주님이라면 어떻게 하실까” 물어보세요.',
      '오늘 하루 비교나 불안을 부추기는 알림·미디어를 잠시 줄이고 말씀 한 구절을 마음에 되뇌어 보세요.',
      '내 이름을 아시는 주님께 감사하며 오늘 맡겨진 자리에서 정직하고 온유하게 반응해 보세요.',
    ],
    anchorSentence: '내 이름을 아시는 선한 목자의 음성을 따라 오늘 한 걸음을 내딛습니다.',
    prayer:
      '제 이름을 아시고 다정히 불러 주시는 예수님, 세상의 분주한 소리 속에 마음을 빼앗기지 않고 주님의 세미한 음성에 귀 기울이게 하소서. 앞서 가시며 길을 여시는 주님을 신뢰하여, 오늘의 작은 선택과 말과 행동마다 주님의 평안을 따르게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'phil-4',
    bookId: 49,
    chapter: 4,
    startVerse: 4,
    endVerse: 7,
    theme: '염려 대신 평강',
    title: '염려를 기도와 감사로 바꾸는 하루',
    context:
      '바울은 감옥 안에서도 기쁨과 관용을 권면하며, 염려를 억지로 참으라고 하지 않고 기도와 간구, 감사로 하나님께 아뢰라고 초대합니다. 그럴 때 사람의 이해를 뛰어넘는 하나님의 평강이 마음과 생각을 지켜 주십니다.',
    godsWill:
      '하나님은 우리가 염려를 혼자 끌어안고 밤을 지새우기보다, 작은 근심까지도 솔직하게 아뢰고 감사의 시선을 회복하기를 원하십니다. 주님의 평강은 상황이 완벽해서가 아니라 주님이 가까이 계시기 때문에 주어집니다.',
    questions: [
      '지금 내 머릿속을 떠나지 않고 맴도는 가장 큰 염려는 무엇인가요?',
      '그 염려 속에서도 오늘 하나님께 감사할 수 있는 작은 은혜 1~2가지는 무엇인가요?',
      '오늘 만나는 사람들에게 내가 흘려보낼 수 있는 ‘관용’과 부드러움은 어떤 모습일까요?',
    ],
    actionSteps: [
      '마음을 누르는 염려를 그대로 짧게 기도로 바꾸어 아뢰고, 끝에 “그럼에도 감사합니다”를 붙여 보세요.',
      '오늘 하루 동안 이미 받은 작은 감사 제목 3가지를 찾아 기록해 보세요.',
      '서두르거나 날카로워질 수 있는 순간에 한 박자 여유를 두고 부드러운 말로 응답해 보세요.',
    ],
    anchorSentence: '염려가 찾아올 때마다 기도와 감사로 바꾸면 주님의 평강이 내 마음을 지킵니다.',
    prayer:
      '평강의 하나님, 제 마음과 생각을 흔드는 모든 염려를 지금 주님 앞에 솔직히 내려놓습니다. 제 계산과 걱정을 뛰어넘는 하나님의 평강으로 제 마음을 지켜 주시고, 오늘 하루 감사의 눈으로 주님의 일하심을 바라보며 주변에 따뜻한 관용을 흘려보내는 삶이 되게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'matt-11',
    bookId: 39,
    chapter: 11,
    startVerse: 28,
    endVerse: 30,
    theme: '참된 쉼',
    title: '무거운 짐을 내려놓고 주님과 함께 걷기',
    context:
      '예수님은 완벽하게 해내야 한다는 율법과 삶의 무게에 눌린 이들을 부르십니다. 주님이 주시는 멍에는 혼자 지는 짐이 아니라 온유하고 겸손하신 예수님과 나란히 메고 걸어가는 동행의 멍에입니다.',
    godsWill:
      '하나님은 당신이 지친 모습을 숨기지 않고 있는 모습 그대로 주님께 나오기를 바라십니다. 더 많이 증명해서 사랑받으려 하기보다, 주님의 온유함을 배우며 영혼의 깊은 쉼을 누리기를 원하십니다.',
    questions: [
      '요즘 내 어깨를 가장 무겁게 짓누르고 있는 책임이나 기대는 무엇인가요?',
      '그 짐을 예수님과 함께 진다면 오늘 내 태도와 마음가짐은 어떻게 달라질까요?',
      '나 자신에게 너무 가혹하게 대하고 있던 부분은 없나요?',
    ],
    actionSteps: [
      '오늘 완벽하게 해내야 한다는 압박감 하나를 내려놓고, 주님께 결과를 맡기며 성실히 임해 보세요.',
      '지칠 때 스스로를 다그치기보다 “주님, 지금 제 마음이 무겁습니다”라고 짧게 숨 고르기 기도를 드려 보세요.',
      '오늘 저녁에는 마음을 쉬게 하는 조용한 시간(산책·차 한 잔·말씀 한 구절)을 선물해 보세요.',
    ],
    anchorSentence: '무거운 짐을 혼자 지지 않고 온유하신 예수님과 발맞추어 걷습니다.',
    prayer:
      '온유하고 겸손하신 예수님, 수고하고 무거운 짐을 진 채 애쓰던 제 마음을 주님께 가져옵니다. 주님의 품 안에서 제 영혼이 참된 쉼을 얻게 하시고, 오늘의 일과 관계 속에서도 조급함이 아닌 주님의 온유함으로 가볍고 평안하게 걸어가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'rom-8',
    bookId: 44,
    chapter: 8,
    startVerse: 28,
    endVerse: 31,
    theme: '합력하여 선',
    title: '이해되지 않는 순간에도 선을 이루시는 하나님',
    context:
      '사도 바울은 삶의 모든 일이 저절로 좋아진다고 말하지 않습니다. 하나님을 사랑하는 자의 삶 속에서, 심지어 아픔과 지연까지도 엮어 마침내 예수님을 닮아가는 선으로 빚어 가시는 하나님의 신실하심을 선포합니다.',
    godsWill:
      '하나님은 지금 눈에 보이는 막막한 조각만 보고 낙심하지 않기를 원하십니다. 하나님이 우리 편이 되어 주시고 끝까지 선한 그림을 완성해 가신다는 확신 속에서 오늘의 작은 순종을 이어 가기를 기뻐하십니다.',
    questions: [
      '지금 당장은 이해하기 어렵거나 뜻대로 풀리지 않아 답답한 일은 무엇인가요?',
      '그 상황 속에서도 하나님이 내 안의 믿음과 성품을 어떻게 빚고 계실까요?',
      '하나님이 내 편이시라는 사실을 기억할 때, 오늘 용기를 내어 한 걸음 내딛고 싶은 일은 무엇인가요?',
    ],
    actionSteps: [
      '답답한 상황을 원망 대신 “주님, 이 일을 통해서도 선을 이루어 주소서”라는 믿음의 고백으로 덮어 보세요.',
      '과거에 힘들었지만 지나고 보니 은혜였던 기억 하나를 떠올리며 주님의 신실하심을 기억해 보세요.',
      '오늘 미루고 있던 작은 선한 일(사과·격려·성실한 마무리) 하나를 담대히 실천해 보세요.',
    ],
    anchorSentence: '하나님이 내 편이시며, 오늘의 모든 조각을 엮어 선을 이루십니다.',
    prayer:
      '모든 것을 합력하여 선을 이루시는 하나님, 제 눈에는 다 보이지 않는 길 앞에서도 주님의 선하심을 신뢰합니다. 지금 겪는 어려움과 기다림 속에서도 저를 빚으시는 주님의 손길을 보게 하시고, 하나님이 제 편이심을 확신하며 오늘 하루 담대하고 따뜻하게 살아가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'isa-40',
    bookId: 22,
    chapter: 40,
    startVerse: 28,
    endVerse: 31,
    theme: '새 힘',
    title: '피곤한 영혼에 부어 주시는 독수리 같은 새 힘',
    context:
      '바벨론 포로기의 지친 백성에게 이사야는 영원하시고 피곤하지 않으신 창조주 하나님을 가리킵니다. 사람의 체력과 의지에는 한계가 있지만, 오직 여호와를 앙망하며 기다리는 자에게는 위로부터 새 힘이 공급됩니다.',
    godsWill:
      '하나님은 힘이 다 빠져 쓰러질 것 같은 순간에도 당신을 책망하지 않으시고 친히 능력을 부어 주시는 분입니다. 스스로 버텨 내는 힘을 넘어, 주님을 바라보며 호흡을 회복하는 은혜의 리듬을 살기를 원하십니다.',
    questions: [
      '최근 몸과 마음의 에너지가 가장 많이 소진된 부분은 어디인가요?',
      '내 힘으로 억지로 버티려던 자리에서 어떻게 주님을 앙망하는 자리로 옮겨갈 수 있을까요?',
      '오늘 주님이 새 힘을 주신다면 가장 먼저 회복하고 싶은 마음이나 일상은 무엇인가요?',
    ],
    actionSteps: [
      '오늘 피곤이 밀려올 때마다 “여호와를 앙망하는 자에게 새 힘을 주십니다”를 천천히 묵상해 보세요.',
      '무리한 일정 하나를 조정하거나 충분한 수면·휴식으로 주님이 주신 몸을 돌보세요.',
      '오늘 할 일 중 가장 중요한 1가지에 마음을 모아 주님과 동행하는 기쁨으로 감당해 보세요.',
    ],
    anchorSentence: '주님을 바라보는 오늘, 지친 내 영혼에 위로부터 새 힘이 부어집니다.',
    prayer:
      '피곤한 자에게 능력을 주시고 무능한 자에게 힘을 더하시는 하나님, 지치고 메마른 제 마음에 오늘 주님의 새 힘을 부어 주소서. 제 한계를 인정하고 오직 주님을 앙망할 때, 독수리가 날개 치며 올라감 같은 회복을 경험하고 오늘의 걸음을 기쁨으로 걷게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'prov-3',
    bookId: 19,
    chapter: 3,
    startVerse: 5,
    endVerse: 6,
    theme: '온전한 신뢰',
    title: '내 명철을 내려놓고 모든 길에서 주님을 인정하기',
    context:
      '잠언은 지혜의 핵심이 뛰어난 계산 능력이 아니라, 마음을 다해 여호와를 신뢰하고 삶의 크고 작은 모든 길에서 주님을 인정하는 태도에 있음을 가르쳐 줍니다.',
    godsWill:
      '하나님은 우리가 앞날을 다 계산해 두어야 안심하는 삶에서 벗어나, 매 순간 주님을 초대하며 동행할 때 가장 바른 길로 친히 지도하시는 하나님을 경험하기를 원하십니다.',
    questions: [
      '내 생각과 계산만 의지하다가 오히려 마음이 좁아졌던 최근의 일은 무엇인가요?',
      '오늘 하루의 일정과 만남 속에서 주님을 가장 먼저 인정해 드려야 할 순간은 언제인가요?',
      '내 계획보다 주님의 인도하심을 우선순위에 둔다면 무엇이 달라질까요?',
    ],
    actionSteps: [
      '오늘 시작하는 일이나 회의·약속 직전에 10초간 속으로 “주님, 이 시간을 맡깁니다”라고 고백해 보세요.',
      '고집하고 있던 내 방식 하나를 부드럽게 내려놓고 다른 사람의 의견과 주님의 지혜에 귀 열어 보세요.',
      '하루를 마칠 때 오늘 주님이 이끌어 주신 크고 작은 순간을 돌아보며 감사 기도를 드려 보세요.',
    ],
    anchorSentence: '내 계산보다 주님을 신뢰할 때, 주님이 나의 길을 곧게 인도하십니다.',
    prayer:
      '지혜의 근원이신 하나님, 제 짧은 생각과 계산만을 의지하던 교만을 내려놓고 마음을 다해 주님을 신뢰합니다. 오늘 제가 걷는 모든 길과 작은 결정마다 주님을 인정하게 하시고, 주님께서 친히 지도하시는 바르고 평안한 길로 나아가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'psalm-121',
    bookId: 18,
    chapter: 121,
    startVerse: 1,
    endVerse: 4,
    theme: '졸지 않으시는 보호',
    title: '눈을 들어 천지를 지으신 주님을 바라보기',
    context:
      '순례자들은 험한 산길을 걸으며 눈을 들어 산을 바라보고, 진정한 도움이 산 너머 천지를 지으신 여호와께로부터 온다고 노래합니다. 하나님은 졸지도 주무시지도 않으며 우리의 출입을 지키십니다.',
    godsWill:
      '하나님은 당신이 눈앞의 높은 장벽만 바라보며 위축되지 않고, 고개를 들어 창조주 하나님의 크심을 바라보기를 원하십니다. 보이지 않는 순간에도 한시도 눈을 떼지 않고 지키시는 사랑 안에 머물기를 바라십니다.',
    questions: [
      '지금 내 앞에서 가장 높고 버거워 보이는 ‘산’ 같은 문제는 무엇인가요?',
      '문제의 크기에서 눈을 떼어 천지를 지으신 하나님께 시선을 올릴 때 어떤 마음이 드나요?',
      '오늘 하루 주님의 보호하심을 신뢰하며 평안히 맡기고 싶은 사람이나 일은 무엇인가요?',
    ],
    actionSteps: [
      '오늘 하늘을 한 번 올려다보며 “나의 도움은 천지를 지으신 여호와에게서 온다”고 고백해 보세요.',
      '불안한 생각이 올라올 때마다 문제 대신 주님의 신실한 성품을 한 가지씩 떠올려 보세요.',
      '사랑하는 가족이나 지인의 안전과 평안을 위해 1분간 축복 기도를 드려 보세요.',
    ],
    anchorSentence: '졸지도 주무시지도 않는 창조주 하나님이 오늘 나의 출입을 지키십니다.',
    prayer:
      '천지를 지으신 하나님, 제 시선이 눈앞의 문제에 갇히지 않고 주님을 향해 들리게 하소서. 졸지도 주무시지도 않으며 제 발이 실족하지 않게 지키시는 주님을 의지합니다. 오늘 제가 나아가고 돌아오는 모든 걸음과 사랑하는 이들의 하루를 주님의 그늘 아래 안전히 품어 주소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'john-15',
    bookId: 42,
    chapter: 15,
    startVerse: 4,
    endVerse: 5,
    theme: '주 안에 거함',
    title: '열매를 억지로 만들기보다 주님께 붙어 있기',
    context:
      '예수님은 포도나무와 가지의 비유로 영적 삶의 비밀을 알려 주십니다. 가지는 스스로 힘을 써서 열매를 억지로 짜내지 않습니다. 그저 나무에 깊이 붙어 생명의 진액을 공급받을 때 자연스럽게 풍성한 열매가 맺힙니다.',
    godsWill:
      '하나님은 성과와 결과로 자신을 증명하려는 조급함보다, 날마다 예수님과 친밀하게 연결되어 그 사랑과 말씀 안에 머무는 관계를 가장 소중히 여기십니다.',
    questions: [
      '요즘 주님과의 연결보다 내 노력과 성과에만 집중하느라 메마름을 느낀 부분은 없나요?',
      '오늘 하루 주님 안에 ‘거하는’ 나만의 작은 습관은 무엇이 될 수 있을까요?',
      '주님께 붙어 있을 때 내 삶에 맺히기를 소망하는 성품의 열매는 무엇인가요?',
    ],
    actionSteps: [
      '오늘 일과를 시작하기 전 5분만이라도 말씀 한 절을 조용히 되새기며 주님과 연결되는 시간을 가져 보세요.',
      '성과에 집착해 마음이 조급해질 때 “주님 없이 나는 아무것도 할 수 없습니다”라고 겸손히 고백해 보세요.',
      '오늘의 말과 태도 속에 사랑·온유·인내 중 한 가지 열매를 의식적으로 실천해 보세요.',
    ],
    anchorSentence: '억지로 애쓰기보다 참 포도나무이신 예수님께 깊이 붙어 오늘을 삽니다.',
    prayer:
      '참 포도나무 되신 예수님, 제 힘으로 열매를 만들어 내느라 지치던 마음을 멈추고 주님 안에 깊이 머물기를 원합니다. 오늘 하루 주님의 말씀과 사랑이 제 안에 흘러넘쳐, 제가 만나는 모든 자리마다 주님을 닮은 따뜻한 열매가 자연스레 맺히게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'matt-6',
    bookId: 39,
    chapter: 6,
    startVerse: 31,
    endVerse: 34,
    theme: '오늘에 충실함',
    title: '내일 염려를 내려놓고 먼저 주님의 나라 구하기',
    context:
      '예수님은 먹고 마시고 입는 일상의 필요를 하늘 아버지께서 이미 다 아신다고 말씀하십니다. 내일의 불안을 미리 당겨와 오늘의 기쁨을 빼앗기지 말고, 오늘 하나님이 맡기신 사랑과 의에 집중하라고 초대하십니다.',
    godsWill:
      '하나님은 우리의 일상을 세심하게 돌보시는 아버지이십니다. 아직 오지 않은 내일을 두려워하기보다, 오늘 나에게 주어진 하루의 은혜와 사명을 감사함으로 충실히 살아내기를 기뻐하십니다.',
    questions: [
      '아직 오지 않은 내일의 걱정 때문에 오늘의 평안을 놓치고 있는 일은 무엇인가요?',
      '내 삶의 우선순위를 ‘하나님의 나라와 의’에 맞춘다면 오늘 가장 소중히 여겨야 할 것은 무엇인가요?',
      '하늘 아버지께서 내 필요를 이미 아신다는 말씀이 지금 내 마음에 어떤 위로를 주나요?',
    ],
    actionSteps: [
      '내일이나 다음 주의 걱정이 떠오를 때 “내일 일은 내일에게, 오늘은 주님과 함께”라고 선포해 보세요.',
      '오늘 내게 맡겨진 일 하나를 이익이나 체면이 아닌 하나님 앞에서의 정직함으로 감당해 보세요.',
      '오늘 하루 누리는 일용할 양식과 일상의 평범한 복에 진심으로 감사를 표현해 보세요.',
    ],
    anchorSentence: '내 필요를 다 아시는 아버지를 신뢰하며, 오늘 하루 주님의 나라를 먼저 구합니다.',
    prayer:
      '제 모든 필요를 이미 아시는 하늘 아버지, 아직 오지 않은 내일을 앞당겨 염려하던 마음을 주님께 맡깁니다. 오늘 하루 제 삶의 우선순위를 주님의 나라와 의에 두게 하시고, 지금 제 곁에 주신 사람과 일상에 온 마음을 다해 사랑하고 감사하며 살아가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'isa-41',
    bookId: 22,
    chapter: 41,
    startVerse: 10,
    endVerse: 13,
    theme: '붙드시는 오른손',
    title: '두려워 말라 내가 너와 함께 함이라',
    context:
      '이사야 41장은 두려움에 떨던 백성을 향해 하나님께서 직접 “내가 너와 함께 함이라, 내가 너를 굳세게 하리라, 참으로 너를 도와주리라, 나의 의로운 오른손으로 너를 붙들리라”고 네 번이나 거듭 약속하시는 말씀입니다.',
    godsWill:
      '하나님은 당신이 약하고 흔들리는 순간에 멀어지시는 분이 아니라, 오히려 오른손을 꼭 잡아 일으켜 세우시는 분입니다. 두려움이 마음을 지배하지 않도록 주님의 동행 약속을 굳게 붙잡기를 원하십니다.',
    questions: [
      '지금 내 마음 깊은 곳에 자리한 두려움이나 위축감은 무엇인가요?',
      '하나님께서 내 오른손을 직접 붙잡고 계신다고 상상할 때 어떤 용기가 생기나요?',
      '두려움 때문에 미루고 있던 일 중 오늘 주님과 함께 마주해 볼 한 가지는 무엇인가요?',
    ],
    actionSteps: [
      '불안이 밀려올 때 오른손을 가슴에 얹고 “주님이 지금 내 손을 붙들고 계신다”고 고백해 보세요.',
      '피하고 싶었던 대화나 업무가 있다면 완벽하지 않더라도 오늘 작은 첫걸음을 떼어 보세요.',
      '두려워하는 주변 이웃이나 가족에게 “잘 될 거야, 함께 기도할게”라고 힘의 말을 전해 보세요.',
    ],
    anchorSentence: '두려워하지 않습니다. 하나님의 의로운 오른손이 오늘 나를 굳게 붙드십니다.',
    prayer:
      '저의 하나님이 되셔서 제 오른손을 붙들어 주시는 주님, 제 안에 자리한 두려움과 놀라는 마음을 주님의 평안으로 덮어 주소서. 홀로 서려다 흔들리지 않고, 나와 함께하시며 참으로 도와주시는 주님을 의지하여 오늘 하루 담대하고 평안하게 나아가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
  {
    id: 'psalm-139',
    bookId: 18,
    chapter: 139,
    startVerse: 1,
    endVerse: 4,
    theme: '나를 아시는 주님',
    title: '말하지 못한 마음까지 다 아시는 사랑 안에 머물기',
    context:
      '다윗은 하나님께서 자신의 앉고 일어섬, 멀리서 품은 생각, 아직 혀에 올리지 못한 말까지 모두 아신다고 고백합니다. 이는 감시의 시선이 아니라 한 영혼을 깊이 이해하고 사랑하시는 아버지의 시선입니다.',
    godsWill:
      '하나님은 우리가 남들 앞에서 애써 괜찮은 척 연기하지 않고, 주님 앞에서 있는 모습 그대로 투명하고 솔직하게 서기를 기뻐하십니다. 아무도 몰라주는 외로움 속에서도 주님은 당신을 온전히 아십니다.',
    questions: [
      '다른 사람에게는 쉽게 말하지 못했지만 내 마음에 오래 머물러 있는 감정은 무엇인가요?',
      '그 모든 속마음을 이미 알고 계신 하나님 앞에서 지금 솔직히 꺼내놓고 싶은 이야기는 무엇인가요?',
      '나를 깊이 아시고 사랑하시는 주님 안에서 오늘 어떤 자유함을 누리고 싶나요?',
    ],
    actionSteps: [
      '오늘 누군가에게 인정받으려 애쓰기보다 나를 온전히 아시는 하나님 앞에서 진실하게 행동해 보세요.',
      '속마음을 숨기지 말고 1분만이라도 가장 솔직한 언어로 주님께 마음을 털어놓아 보세요.',
      '오늘 만나는 사람도 겉모습만으로 판단하지 않고 그 마음의 사정을 헤아려 보려 노력해 보세요.',
    ],
    anchorSentence: '말하지 못한 속마음까지 다 아시고 사랑하시는 주님 앞에서 나는 자유합니다.',
    prayer:
      '저의 앉고 일어섬과 마음의 깊은 생각까지 다 아시는 하나님, 애써 강한 척 숨기던 마음을 주님 앞에 내려놓습니다. 아무도 다 알지 못하는 제 속마음을 온전히 이해하시고 변함없이 사랑해 주시니 감사합니다. 오늘 하루 사람 눈치가 아닌 주님의 사랑 안에서 진실하고 자유롭게 살아가게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.',
  },
];

export function getTodayMeditationPassage(offset = 0) {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const diffDays = Math.floor((now - startOfYear) / (1000 * 60 * 60 * 24));
  const idx =
    (((diffDays + offset) % MEDITATION_PASSAGES.length) + MEDITATION_PASSAGES.length) %
    MEDITATION_PASSAGES.length;
  return MEDITATION_PASSAGES[idx];
}

export function formatPassageRef(passage) {
  if (!passage) return '';
  const meta = BOOKS_META[passage.bookId];
  if (!meta) return '';
  if (passage.startVerse === passage.endVerse) {
    return `${meta.name} ${passage.chapter}:${passage.startVerse}`;
  }
  return `${meta.name} ${passage.chapter}:${passage.startVerse}-${passage.endVerse}`;
}

export function extractPassageVerses(bibleData, passage) {
  if (!bibleData || !passage) return [];
  const chap = bibleData[passage.bookId]?.chapters?.[passage.chapter - 1];
  if (!Array.isArray(chap)) return [];
  const out = [];
  for (let v = passage.startVerse; v <= passage.endVerse; v += 1) {
    const text = chap[v - 1];
    if (text) {
      out.push({ verse: v, text });
    }
  }
  return out;
}

/**
 * Safely merges newly recognized voice transcript (including unfinalized interim text)
 * into the existing confession without dropping words or duplicating overlapping tails.
 */
export function mergeConfessionText(existing, incoming) {
  const base = String(existing || '').replace(/\s+/g, ' ').trim();
  const add = String(incoming || '').replace(/\s+/g, ' ').trim();
  if (!add) return base;
  if (!base) return add;
  if (base === add || base.endsWith(add)) return base;
  if (add.startsWith(base)) return add;

  // Deduplicate partial suffix/prefix overlap (common on Android SpeechRecognition restarts)
  const maxOverlap = Math.min(base.length, add.length, 48);
  for (let len = maxOverlap; len >= 4; len -= 1) {
    if (base.slice(-len) === add.slice(0, len)) {
      const tail = add.slice(len).trim();
      return tail ? `${base} ${tail}` : base;
    }
  }
  return `${base} ${add}`;
}

function summarizeConfessionSnippet(cleanConfession, maxLen = 110) {
  const normalized = cleanConfession.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const cut = normalized.slice(0, maxLen);
  const lastBreak = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('?'), cut.lastIndexOf('!'), cut.lastIndexOf(' '));
  return `${(lastBreak > maxLen * 0.6 ? cut.slice(0, lastBreak) : cut).trim()}…`;
}

/**
 * Offline smart Korean pastoral personalization when user shares a confession without Gemini API / offline.
 * Reflects the user's actual spoken/written confession across empathy, action steps, anchor sentence, and prayer.
 */
export function buildOfflineGuidanceAndPrayer({ passage, highlightedText, confession }) {
  const cleanConfession = String(confession || '').replace(/\s+/g, ' ').trim();
  const cleanHighlight = String(highlightedText || '').replace(/\s+/g, ' ').trim();
  const ref = formatPassageRef(passage);

  if (!cleanConfession) {
    const highlightNote = cleanHighlight
      ? `오늘 손끝으로 마음에 새긴 “${cleanHighlight.slice(0, 60)}${cleanHighlight.length > 60 ? '…' : ''}” 말씀을 하루 동안 조용히 되새겨 보세요.`
      : `${ref} 말씀에 담긴 주님의 마음을 오늘 일상 속에서 작게라도 살아내 보세요.`;
    return {
      source: 'offline',
      appliedConfession: '',
      empathy: highlightNote,
      actionSteps: passage.actionSteps,
      anchorSentence: passage.anchorSentence,
      prayer: cleanHighlight
        ? `${passage.prayer.replace(/예수님의 이름으로 기도합니다\.\s*아멘\.?$/, '')}특별히 오늘 제 마음에 깊이 와닿은 “${cleanHighlight.slice(0, 48)}${cleanHighlight.length > 48 ? '…' : ''}” 말씀을 삶으로 살아내게 하옵소서. 예수님의 이름으로 기도합니다. 아멘.`
        : passage.prayer,
    };
  }

  // Detect emotional & life themes from user's spoken/written confession (can match up to 2 themes!)
  const themeMatchers = [
    {
      id: 'anxiety',
      re: /불안|걱정|염려|두렵|두려움|초조|무섭|긴장|막막|무서/,
      empathy:
        '마음 깊은 곳의 불안과 염려를 솔직하게 나눠 주셔서 감사합니다. 감정을 억누르지 않고 주님 앞에 그대로 꺼내놓은 것 자체가 이미 믿음의 귀한 첫걸음입니다.',
      step: '나누어 주신 염려가 다시 떠오를 때마다 10초만 멈추고, 오늘 묵상한 말씀 한 구절을 소리 내어 읽으며 그 걱정을 주님 손에 맡겨 보세요.',
      anchor: '불안이 찾아오는 순간마다 주님께 맡기며 오늘의 평안을 지켜냅니다.',
      prayerLine:
        '제 마음을 흔드는 불안과 염려를 주님의 평안으로 덮어 주시고, 두려움 대신 주님을 신뢰하며 오늘을 걷게 하옵소서.',
    },
    {
      id: 'fatigue',
      re: /피곤|지침|지쳤|힘들|버겁|지쳐|번아웃|쉬고|고단|지친|아프|건강|병|체력/,
      empathy:
        '그동안 참 많은 무게를 혼자 견디며 애써 오셨군요. 지친 마음을 숨기지 않고 솔직하게 고백한 당신을 주님은 책망하지 않고 따뜻한 품으로 안아 주십니다.',
      step: '오늘은 모든 것을 완벽하게 해내려 애쓰기보다, 꼭 필요한 일 외의 부담 하나를 내려놓고 15분이라도 몸과 영혼이 주님 안에서 쉬는 시간을 확보해 보세요.',
      anchor: '내 힘으로 버티지 않고 주님이 부어 주시는 새 힘으로 오늘을 살아갑니다.',
      prayerLine:
        '지치고 고단한 제 몸과 심령에 주님의 새 힘과 깊은 안식을 부어 주시고, 억지로 버티는 삶이 아닌 은혜로 숨 쉬는 하루가 되게 하옵소서.',
    },
    {
      id: 'relationship',
      re: /관계|가족|남편|아내|부모|어머니|아버지|자녀|아이|아들|딸|동료|친구|사람|갈등|화|짜증|서운|용서|미움|다툼|사랑/,
      empathy:
        '가까운 관계 속에서의 아픔과 마음의 짐은 우리를 가장 크게 흔들곤 합니다. 그 어려운 이야기를 주님 앞에서 정직하게 나누신 것만으로도 회복의 문이 열리고 있습니다.',
      step: '오늘 마음 쓰이는 그 사람을 떠올릴 때 판단이나 서운함보다 먼저 “주님, 저 사람과 제 마음을 긍휼히 여겨 주소서”라고 짧게 축복하며 부드러운 말 한마디를 선택해 보세요.',
      anchor: '내 힘으로 바꾸려 하기보다 주님의 온유함과 사랑으로 관계를 품겠습니다.',
      prayerLine:
        '제 마음 쓰이는 관계 속에 주님의 온유함과 화해의 은혜를 부어 주시고, 제가 먼저 주님의 사랑으로 반응하는 평화의 통로가 되게 하옵소서.',
    },
    {
      id: 'work',
      re: /일|직장|회사|업무|사업|돈|재정|경제|진로|결정|선택|미래|앞날|고민|계획|시험|공부|프로젝트/,
      empathy:
        '앞날과 맡겨진 일 앞에서 지혜를 구하며 고민하는 마음이 고스란히 전해집니다. 결과에 대한 부담을 안고서도 주님의 뜻을 구하는 그 태도를 하나님이 기뻐하십니다.',
      step: '오늘 맡겨진 일과 결정의 결과를 주님께 맡겨 드리고, 지금 당장 내 손에 주어진 가장 성실한 한 가지 일에 조급함 없이 집중해 보세요.',
      anchor: '결과에 매이지 않고 오늘 내 자리에서 주님과 동행하며 성실히 걸어갑니다.',
      prayerLine:
        '제가 고민하는 선택과 일터·앞날의 모든 걸음 위에 주님의 선명한 지혜를 부어 주시고, 제 계산을 넘어 주님께서 열어 주시는 바른 길로 인도해 주소서.',
    },
    {
      id: 'repentance',
      re: /죄|부족|연약|후회|미안|잘못|회개|게으|실수|넘어|유혹|고집|교만|욕심/,
      empathy:
        '자신의 연약함과 부족함을 정직하게 마주하고 고백하는 것은 큰 용기입니다. 주님은 정죄하려 하시는 분이 아니라, 회개하는 마음을 깨끗하게 씻으시고 다시 일으키시는 분입니다.',
      step: '죄책감 속에 머무르지 말고 주님의 용서를 믿음으로 받아들이며, 고백한 연약함이 찾아오는 순간에 바꿀 구체적인 작은 행동 1가지를 오늘 바로 실천해 보세요.',
      anchor: '정죄감이 아닌 주님의 용서와 새 은혜를 의지해 오늘 다시 일어섭니다.',
      prayerLine:
        '제가 솔직히 아뢴 연약함과 실수를 주님의 십자가 은혜로 씻어 주시고, 정죄감이 아닌 새로운 순종의 기쁨으로 다시 일어서게 하옵소서.',
    },
    {
      id: 'gratitude',
      re: /감사|기쁨|은혜|좋았|행복|축복|평안|기도|응답|찬양/,
      empathy:
        '일상 속에서 주님의 은혜와 감사를 발견하고 고백해 주셔서 참 아름답습니다. 감사는 우리 마음을 더 넓은 은혜의 자리로 열어 줍니다.',
      step: '오늘 고백한 감사와 은혜를 마음속에만 두지 말고, 가까운 한 사람에게 따뜻한 메시지나 작은 친절로 흘려보내 보세요.',
      anchor: '오늘 주신 은혜를 기억하며 감사와 기쁨을 이웃에게 흘려보냅니다.',
      prayerLine:
        '제 삶에 베푸신 크고 작은 은혜를 기억하며 감사하게 하시고, 오늘 제게 주신 기쁨이 주변 이웃에게도 따뜻한 축복으로 흘러가게 하옵소서.',
    },
  ];

  const matchedList = themeMatchers.filter((m) => m.re.test(cleanConfession)).slice(0, 2);
  const primary = matchedList[0] || null;
  const secondary = matchedList[1] || null;

  const snippet = summarizeConfessionSnippet(cleanConfession, 110);
  const shortSnippet = summarizeConfessionSnippet(cleanConfession, 54);

  const empathy = primary
    ? `${primary.empathy} 나누어 주신 고백(“${snippet}”) 위에 오늘 ${ref} 말씀이 주님의 따뜻한 응답으로 다가옵니다.`
    : `솔직한 삶의 고백(“${snippet}”)을 주님 앞에 나누어 주셔서 감사합니다. ${ref} 말씀처럼 하나님은 지금 당신이 지나고 있는 이 자리와 마음을 세심하게 살피고 계시며, 오늘도 가장 선한 길로 동행하십니다.`;

  const step1 = primary
    ? primary.step
    : `오늘 나눈 고백(“${shortSnippet}”)을 마음에 품고, 그 상황 속에서 주님이라면 어떻게 반응하실지 10초만 먼저 물어본 뒤 행동해 보세요.`;
  const step2 = secondary
    ? secondary.step
    : `고백하신 상황(“${shortSnippet}”)에 대해 ${passage.actionSteps[0]}`;
  const step3 = cleanHighlight
    ? `오늘 마음에 새긴 “${cleanHighlight.slice(0, 42)}${cleanHighlight.length > 42 ? '…' : ''}” 말씀을 하루 중 세 번 조용히 되뇌며 나눈 고백을 주님께 맡겨 보세요.`
    : passage.actionSteps[1] || passage.actionSteps[0];

  const anchorSentence = primary ? primary.anchor : passage.anchorSentence;

  const prayerParts = [
    `사랑의 하나님, 오늘 ${ref} 말씀을 통해 저에게 말씀해 주시니 감사합니다.`,
    `주님 앞에 오늘 제 삶의 솔직한 마음을 그대로 아룁니다.\n“${snippet}”`,
    primary
      ? primary.prayerLine
      : '제가 아뢴 이 상황과 마음 한가운데 주님께서 친히 찾아와 주셔서, 주님의 선하신 뜻과 평안으로 저를 붙들어 주소서.',
    secondary ? secondary.prayerLine : '',
    cleanHighlight
      ? `오늘 제 마음에 깊이 새겨진 “${cleanHighlight.slice(0, 44)}${cleanHighlight.length > 44 ? '…' : ''}” 말씀이 머리에만 머물지 않고, 제가 고백한 오늘의 현실과 말과 선택 속에 살아 움직이게 하옵소서.`
      : '오늘 묵상한 말씀이 생각에만 머물지 않고 제가 아뢴 삶의 자리와 오늘의 작은 생활 속에서 온전히 실천되게 하옵소서.',
    '예수님의 이름으로 기도합니다. 아멘.',
  ].filter(Boolean);

  return {
    source: 'offline',
    appliedConfession: cleanConfession,
    empathy,
    actionSteps: [step1, step2, step3],
    anchorSentence,
    prayer: prayerParts.join('\n\n'),
  };
}

// Fast resilient Gemini JSON helper with strict wall-clock deadline covering BOTH fetch() AND res.json()
async function callGeminiMeditationJson({
  apiKey,
  model,
  prompt,
  perAttemptMs = 6000,
  totalBudgetMs = 9500,
  signal = null,
}) {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) throw new Error('NO_API_KEY');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('OFFLINE');
  }
  if (signal?.aborted) {
    throw new Error('ABORTED');
  }

  const preferred = String(model || '').trim() || 'gemini-3.5-flash-lite';
  const candidates = [
    ...new Set([
      preferred,
      'gemini-3.8-flash',
      'gemini-3.7-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
    ]),
  ].slice(0, 3);

  const deadline = Date.now() + totalBudgetMs;
  let lastErr = null;

  for (const m of candidates) {
    if (signal?.aborted) throw new Error('ABORTED');
    const remainMs = deadline - Date.now();
    if (remainMs <= 800) break;

    const attemptTimeout = Math.min(perAttemptMs, remainMs);
    const ctrl = new AbortController();
    const onExternalAbort = () => ctrl.abort();
    if (signal) signal.addEventListener('abort', onExternalAbort, { once: true });

    let timer = null;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
          ctrl.abort();
          reject(new Error('TIMEOUT'));
        }, attemptTimeout);
      });

      const payload = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 1100,
          responseMimeType: 'application/json',
        },
      };
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cleanKey)}`;

      const data = await Promise.race([
        (async () => {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ctrl.signal,
          });
          if (!res.ok) {
            const err = new Error(`HTTP ${res.status}`);
            err.httpStatus = res.status;
            throw err;
          }
          return res.json();
        })(),
        timeoutPromise,
      ]);

      const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      if (!raw) {
        lastErr = new Error('Empty response');
        continue;
      }
      const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      return { data: parsed, usedModel: m };
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) throw new Error('ABORTED');
      if (err?.httpStatus === 401 || err?.httpStatus === 403) {
        break;
      }
    } finally {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
  }
  throw lastErr || new Error('Gemini request failed');
}

/**
 * Step 2: Generate warm interpretation revealing God's will in today's passage.
 * Uses Gemini AI when online + API key present; falls back cleanly to curated offline commentary.
 */
export async function generateMeditationInterpretation({
  apiKey,
  model,
  passage,
  passageText,
  highlightedText,
  signal = null,
}) {
  const ref = formatPassageRef(passage);
  const fallback = {
    source: 'offline',
    context: passage.context,
    godsWill: passage.godsWill,
    highlightInsight: highlightedText
      ? `손가락으로 마음에 새긴 “${highlightedText.slice(0, 70)}${highlightedText.length > 70 ? '…' : ''}” 구절은 오늘 주님께서 특별히 당신의 마음을 어루만지며 건네시는 약속입니다.`
      : '',
    questions: passage.questions,
  };

  if (!apiKey || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return fallback;
  }

  const prompt = [
    '당신은 따뜻하고 성경적으로 깊은 한국어 큐티(QT)·묵상 인도자입니다.',
    `오늘의 묵상 말씀 (${ref}):`,
    passageText,
    highlightedText ? `사용자가 손가락 형광펜으로 특별히 표시한 구절/문구: "${highlightedText}"` : '',
    '',
    '다음 JSON 형식으로만 답해 주세요 (모든 값은 자연스럽고 따뜻한 한국어 존댓말):',
    '{',
    '  "context": "이 본문의 배경과 핵심 의미를 2~3문장으로 쉽게 설명",',
    '  "godsWill": "이 말씀에서 발견할 수 있는 하나님의 뜻과 우리를 향한 하나님의 마음을 3~4문장으로 따뜻하고 깊이 있게 설명",',
    '  "highlightInsight": "사용자가 형광펜으로 표시한 문구가 있다면 그 문구에 담긴 은혜를 1~2문장으로 짚어줌 (표시한 문구가 없으면 빈 문자열)",',
    '  "questions": ["내 삶에 직접 적용해 볼 수 있는 구체적이고 부드러운 묵상 질문 1", "질문 2", "질문 3"]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const { data, usedModel } = await callGeminiMeditationJson({ apiKey, model, prompt, signal });
    return {
      source: `gemini:${usedModel}`,
      context: data?.context || fallback.context,
      godsWill: data?.godsWill || fallback.godsWill,
      highlightInsight: data?.highlightInsight || fallback.highlightInsight,
      questions:
        Array.isArray(data?.questions) && data.questions.length >= 2
          ? data.questions.slice(0, 3)
          : fallback.questions,
    };
  } catch {
    return fallback;
  }
}

/**
 * Step 4 & 5: Generate personalized life-application guide + application prayer
 * grounded in today's scripture, highlighted phrases, and the user's spoken/written confession.
 */
export async function generateMeditationGuidanceAndPrayer({
  apiKey,
  model,
  passage,
  passageText,
  highlightedText,
  questions,
  confession,
  signal = null,
}) {
  const cleanConfession = String(confession || '').replace(/\s+/g, ' ').trim();
  const fallback = buildOfflineGuidanceAndPrayer({
    passage,
    highlightedText,
    confession: cleanConfession,
  });
  if (!apiKey || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return fallback;
  }

  const ref = formatPassageRef(passage);
  const prompt = [
    '당신은 따뜻하고 지혜로운 한국어 기독교 영성·묵상 동반자입니다.',
    `오늘의 묵상 말씀 (${ref}):`,
    passageText,
    highlightedText ? `마음에 와닿아 형광펜으로 칠한 부분: "${highlightedText}"` : '',
    questions?.length ? `묵상 질문:\n- ${questions.join('\n- ')}` : '',
    cleanConfession
      ? `사용자가 음성/글로 나눈 실제 삶의 고백과 상황:\n"${cleanConfession}"\n\n[필수 지침] 사용자가 나눈 구체적인 상황·감정·고민·기도 제목을 empathy, actionSteps 3가지, anchorSentence, prayer 모두에 구체적이고 자연스럽게 반드시 반영해 주세요.`
      : '사용자가 별도 고백을 적지 않고 조용히 말씀만 묵상했습니다. 오늘 본문 말씀 중심으로 따뜻하고 구체적인 삶 적용 가이드와 기도문을 작성해 주세요.',
    '',
    '위 말씀과 사용자의 상황을 진심으로 연결하여, 아래 JSON 형식으로만 답해 주세요:',
    '{',
    '  "empathy": "사용자가 나눈 고백에 깊이 공감하며 오늘 말씀이 건네는 따뜻한 위로와 응답 2~3문장",',
    '  "actionSteps": [',
    '    "사용자가 나눈 상황과 직접 연결되어 오늘 바로 실천할 수 있는 구체적 적용 1",',
    '    "적용 2",',
    '    "적용 3"',
    '  ],',
    '  "anchorSentence": "오늘 하루 마음에 품고 다닐 한 문장 고백",',
    '  "prayer": "사용자가 나눈 삶의 고백과 오늘 묵상 말씀이 자연스럽게 녹아들어 생활 속에서 말씀을 살아내게 하는 진심 어린 한국어 기도문 (4~6문장, 예수님의 이름으로 기도합니다. 아멘. 으로 마무리)"',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const { data, usedModel } = await callGeminiMeditationJson({ apiKey, model, prompt, signal });
    return {
      source: `gemini:${usedModel}`,
      appliedConfession: cleanConfession,
      empathy: data?.empathy || fallback.empathy,
      actionSteps:
        Array.isArray(data?.actionSteps) && data.actionSteps.length >= 2
          ? data.actionSteps.slice(0, 3)
          : fallback.actionSteps,
      anchorSentence: data?.anchorSentence || fallback.anchorSentence,
      prayer: data?.prayer || fallback.prayer,
    };
  } catch {
    return fallback;
  }
}

// Profile-scoped in-progress meditation draft persistence (survives back-nav, tab switch, background suspend)
function draftStorageKey(profileId) {
  return !profileId || profileId === 'default'
    ? 'bible_meditation_draft_v1'
    : `bible_meditation_draft_v1__${profileId}`;
}

export function loadMeditationDraft(profileId = 'default', todayDateKey = '') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(draftStorageKey(profileId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    // Keep same-day drafts (or drafts updated within the last 18 hours across midnight)
    const ageMs = Date.now() - (Number(parsed.updatedAt) || 0);
    if (todayDateKey && parsed.dateKey && parsed.dateKey !== todayDateKey && ageMs > 18 * 3600 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveMeditationDraft(profileId = 'default', draft) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!draft) {
      window.localStorage.removeItem(draftStorageKey(profileId));
      return;
    }
    window.localStorage.setItem(
      draftStorageKey(profileId),
      JSON.stringify({ ...draft, updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearMeditationDraft(profileId = 'default') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(draftStorageKey(profileId));
  } catch {
    // Ignore
  }
}

// Profile-scoped meditation journal storage
function journalStorageKey(profileId) {
  return !profileId || profileId === 'default'
    ? 'bible_meditation_journal_v1'
    : `bible_meditation_journal_v1__${profileId}`;
}

export function loadMeditationJournal(profileId = 'default') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(journalStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMeditationJournalEntry(profileId = 'default', entry) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !entry) return [];
    const prev = loadMeditationJournal(profileId);
    const next = [entry, ...prev.filter((item) => item.id !== entry.id)].slice(0, 60);
    window.localStorage.setItem(journalStorageKey(profileId), JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function deleteMeditationJournalEntry(profileId = 'default', entryId) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const prev = loadMeditationJournal(profileId);
    const next = prev.filter((item) => item.id !== entryId);
    window.localStorage.setItem(journalStorageKey(profileId), JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
