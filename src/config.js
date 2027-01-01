// =====================================================================
//  TYME 미술관 설정 파일 — 값만 바꾸면 공간/문구/작품이 바뀝니다.
//  (구조를 바꾸는 값은 아래 [구조] 항목, 나머지는 자유롭게 수정 가능)
// =====================================================================
export const CONFIG = {
  // ---- 문구 ----------------------------------------------------------
  title: 'TYME-lapse',           // 입장 화면·시작 벽에 표시되는 전시 제목 (미정 → 정해지면 교체)
  subtitle: '권은영 · 박민호 · 장태원 · 한유지',
  // 시작 벽(동굴 입구)에 표시: 팀 이름 · 전시 이름 · 팀원
  team: 'TYME',
  exhibition: '타임랩스(TYME-lapse)',
  members: ['권은영', '박민호', '장태원', '한유지'],

  // 기획의도 벽(동굴 끝 검은 벽)에 한 번에 표시되는 문장
  intent: {
    nameLabel: '전시명',
    name: '타임랩스(TYME-lapse)',
    nameDesc: '9월부터 12월까지 전시를 관람하며 쌓아 올린 미적 경험을 미디어아트 영상으로 압축해 선보인다는 의미를 담았습니다.',
    title: '기획의도',
    lines: [
      '<TYME-lapse>는 인공지능응용학과, 경영학과, 스포츠과학과 등 서로 다른 전공의 대학생 4명이 9월부터 12월까지 함께 전시를 관람하며 보낸 시간을 압축해 보여주는 가상 미술관이다. 같은 전시를 마주하고도 저마다 다르게 감각한 감정과 기억, 관찰의 기록을 담았으며, 이를 효과적으로 표현하기 위한 하나의 도구로 AI의 이미지·영상·음악 생성 기술을 활용했다.',
      '긴 시간을 짧은 장면에 응축하는 타임랩스 영상처럼, 지난 석 달간의 관람 경험과 사유를 네 개의 전시실에 담아냈다. AI를 도구 삼아 풀어낸 네 사람의 경험과 감정, 사유를 이곳에서 직접 마주하길 바란다.',
    ],
  },

  // ---- 동굴(복도) 활동사진 --------------------------------------------
  // assets/lobby-photos/1.jpg ~ N.jpg 를 번호 순서대로 사용합니다.
  // 한 줄 설명은 assets/captions.txt 에 "1 | 설명" 형식으로 적으면 됩니다.
  lobby: {
    dir: 'assets/lobby-photos',
    count: 6,
    captionsFile: 'assets/captions.txt',
  },

  // ---- 중앙 홀 ---------------------------------------------------------
  hall: {
    // 받침대는 정사각형을 45° 돌린 다이아몬드. 각 면이 전시실 쪽을 바라봄.
    // 면 N=방A(권은영) · E=방B(한유지) · W=방C(박민호) · S=방D(장태원)
    pedHalf: 3.6,    // [구조] 받침대 한 변의 절반(m)
    wallDist: 2.0,   // [구조] 받침대 중심에서 안쪽 검은 벽까지 거리(m)
    wallW: 3.2,      // [구조] 검은 벽 폭(m) — 벽끝과 이웃 벽 사이가 빛이 새는 틈
    wallT: 0.4,      // [구조] 벽 두께(m)
    wallH: 6,        // [구조] 검은 벽 높이(m)
    panels: [
      { face: 'N', name: '권은영', photo: 'assets/hall-photos/1.jpg' },
      { face: 'E', name: '한유지', photo: 'assets/hall-photos/4.jpg' },
      { face: 'S', name: '장태원', photo: 'assets/hall-photos/3.jpg' },
      { face: 'W', name: '박민호', photo: 'assets/hall-photos/2.jpg' },
    ],
    // 각자 기획의도: assets/hall-intents.txt 에 "1 | 내용" (1=권은영 2=한유지 3=장태원 4=박민호)
    intentsFile: 'assets/hall-intents.txt',
    // 받침대 위 3D 작품(.glb). 파일이 준비되면 추가하세요.
    // 예) { face: 'N', file: 'assets/hall-3d/권은영.glb', scale: 1 }
    models: [],
    // 로비 입구(남쪽) 벽에 흰 글씨로 적히는 설명문. [0]=출입구 왼편 벽부터(로비에서 입구를 바라볼 때)
    entryTexts: [
      { title: '무지개처럼, 우리는 하나가 아니기에 아름답지 않은가', sub: '오인환  ·  2023-2026  ·  사진, 오브제, 가변크기', w: 7.2, h: 4.5, size: 28, lines: [
        '오인환은 미술을 전공하지 않은 퀴어를 대상으로 미술사를 강연하고 함께 전시를 관람하는 이반미술모임을 16년째 지속해 오고 있다. <무지개처럼, 우리는 하나가 아니기에 아름답지 않은가>(2023-2026)는 모임의 15주년을 기념하여 진행한 프로젝트다. 참여자는 작가가 제시한 지시문에 따라 자신이 소유한 물건 중 무지개색에 해당하는 물건을 찾아 일정한 순서로 배열한 뒤 사진으로 기록한다.',
        '작가는 색상과 배열 방식, 촬영 방법을 구체적으로 제시함으로써 형식을 제한하지만, 참여자들이 선택한 물건과 구성 방식은 모두 다르다. 누군가는 책이나 복권과 같은 단일한 물건에서 무지개색을 발견하고, 또 다른 이는 자신의 옷차림을 활용하거나 물건을 적층하여 조각처럼 연출하기도 한다. 이 물건들은 대부분 동시대 소비문화를 반영하는 공산품임에도, 각자의 선택과 배열 방식을 통해 개별적인 삶의 궤적과 취향을 드러낸다.',
        '전시장에는 사진과 함께 실제 물건이 전시된다. 프로젝트가 처음 진행된 시점과 전시 시점 사이에 1년의 시차가 존재하기에, 사진 속 물건과 전시되는 물건에 차이를 보이기도 한다. 이 간극은 기록과 현재 사이의 거리를 드러내며, 변화하는 관계와 환경을 반영한다. 무지개색은 퀴어의 다양성을 긍정하는 기표로서, 서로 다른 삶과 경험이 모여 만든 집합체이자 차이를 긍정하며 공존하는 공동체의 가능성을 실현한다.',
      ] },
      { title: '우리의 무지개', sub: 'TYME', h: 3.8, size: 38, lines: [
        '우리는 서울시립 북서울미술관의 《휴먼 에러》 전시에서 이 작품을 만났다.',
        '작품의 지침을 따라, 네 사람이 각자의 일상에서 무지개색 물건을 찾아 나란히 놓았다.',
        '그 물건들을 3차원으로 옮겨 로비 가운데 받침대 네 면에 한 사람씩 올려 두고, 벽에는 각자의 사진과 생각을 함께 적었다.',
        '받침대의 물건을 클릭하면 위에서 내려다볼 수 있다.',
      ] },
    ],
    // 작품 지침 (서쪽 벽, 권은영·박민호 방 문 사이) — 북서울미술관에서 찍은 지침 벽의 글 그대로
    guide: {
      title: '무지개처럼, 우리는 하나가 아니기에 아름답지 않은가.',
      titleEn: "Isn't It Beautiful, Like a Rainbow, That We Are Not One.",
      colors: ['#e2433f', '#f28a3c', '#f4e04d', '#8fd08a', '#5fb8ea', '#5b7be0', '#9a78d6'],
      stepColors: ['#f0605c', '#f59a50', '#f4e04d', '#6cc07a', '#6cbcf0', '#ab8be6'],
      steps: [
        ['무지개 색에 해당하는 나의 물건들을 찾아봅니다.', 'Find your personal objects that correspond to the colors of the rainbow.'],
        ['찾은 물건들을 무지개 색의 순서대로, 간격 없이 배열합니다.', 'Arrange those objects in rainbow order, with no gaps between items.'],
        ['자연광이 들어오는 장소에서 진행할 것을 추천합니다.', "It's recommended to do this in a location with natural light."],
        ['배열을 다양하게 바꾸어 보며 사진을 찍습니다.', 'Try different arrangements as you photograph them.'],
        ['물건 주변에 여백이 충분히 보이도록 촬영합니다', 'When shooting, leave ample space around the objects in the frame.'],
        ['촬영된 사진을 기획자에게 보냅니다', 'Submit the photographs to the organizer.'],
      ],
    },
    // 뒤 벽(북쪽) = 물건 잇기 벽: 태그·연결 내용은 assets/links.json, 네 모퉁이 자리는 src/linkdata.js 의 CORNERS
    tymeOnCeiling: true,   // 기존 TYME 글자(물건 34개)를 천장에 둠. false = 숨김
  },

  // ---- 개인 전시실 ------------------------------------------------------
  // works: 영상/이미지 파일 (비어 있으면 회색 자리표시가 나옵니다)
  // 예) works: [{ src: 'assets/rooms/A/작품1.mp4', title: '작품 제목' }]
  rooms: {
    A: { label: 'ROOM A', title: '역설', artist: '권은영', ratio: [16, 9], accent: 0xe0584d, light: 0xff6a5a, lightI: 110, works: [{ src: 'assets/rooms/A/media-art.mp4', title: '불완전 =? 완전' }],
      // 벽면에 흰 글씨로 적히는 작품 기획 의도
      statement: {
        title: "《불완전 =? 완전》, 2026",
        sub: 'AI 생성 단채널 영상, 컬러, 사운드, 2분 7초',
        paragraphs: [
          "완벽함을 요구하는 현대 사회에서 불완전함은 극복해야 할 결점이자 도태의 이유로 여겨진다. 우리는 사회가 정한 완벽함의 기준에 도달하지 못할 때 불안을 느낀다. 그러나 인간은 본질적으로 불완전하며, 그로 인해 불안을 느끼는 것 또한 자연스러운 일이다.",
          "본 작품은 인간의 있는 그대로의 모습과 일상 속 질서가 무너지는 장면, 불협화음과 불규칙한 화면 전환을 통해 관객이 불안이라는 감정을 직접 경험하도록 한다. 나아가 불완전함을 제거하는 것이 아니라 있는 그대로 받아들임으로써 느낄 수 있는 평온함을 표현한다.",
          "불완전함은 잘못된 것이 아니며, 그로 인한 불안 역시 당신만이 느끼는 감정이 아니다. 우리는 완벽해졌을 때가 아니라, 불완전한 자신을 받아들일 때 비로소 편안해질 수 있다.",
        ],
      } },
    B: { label: 'ROOM B', title: '공명', custom: true, artist: '한유지', ratio: [4, 3],  accent: 0x3fb8b0, light: 0x4fd1c5, lightI: 110, works: [{ src: 'assets/rooms/B/final-v2.mp4', title: '공명' }],
      // 나무 왼쪽 벽에 흰 글씨로 적히는 작품 설명 (문단별 줄 목록)
      statement: {
        title: "《공명》, 2026",
        sub: 'AI 생성 단채널 영상, 컬러, 사운드, 1분 27초',
        paragraphs: [
          "〈공명〉은 자연과 동물을 떠올릴 때 함께 생각나는 동심에서 출발해, 동화책을 펼쳐 보듯 구성한 작품이다. 투명한 유리병은 동심을 지닌 우리의 투명한 마음을 뜻한다. 새소리와 빗소리, 바람 소리가 마음에 닿으면 마을과 숲, 동물들이 깨어난다.",
          "그러나 커다란 소음이 다가오는 순간 화면은 흑백으로 변한다. 이는 사랑과 존중이 사라진 세상을 보여 준다. 고요 속에서 작은 변화가 일고, 서서히 자연과 동물, 사람이 다시 어우러진다.",
          "'공명'은 자연과 인간, 사랑과 존중의 가치가 함께하는 환경에서 하나의 울림이 다른 울림을 깨운다는 뜻이다. 전시실의 배경음은 작가 한유지가 직접 채집한 소리이다. 세상을 더 크게 보았으면 하는 마음에, 하늘과 땅을 넉넉히 담는 4:3 비율로 제작했다. 같은 마음으로 전시실의 천장도 열어 두었다.",
          "관람객은 자연의 소리에 집중하며 잊고 있던 동심을 떠올리고, 곁에 있는 존재를 다시 바라보기를 바란다.",
        ],
      } },
    C: { label: 'ROOM C', title: 'Feel My Rhythm', custom: true, artist: '박민호', ratio: [16, 9], accent: 0x3d63ff, light: 0x5a7bff, lightI: 22,
      // 첫 번째: 정면 벽(모션 그래픽, 들어오면 자동 재생·반복), 두 번째: 오른쪽 벽(본편, 클릭 재생. 재생 중엔 정면 소리를 끔)
      works: [{ src: 'assets/rooms/C/motion-loop.mp4', title: '色空 모션 그래픽 루프' }, { src: 'assets/rooms/C/film.mp4', title: '色空' }],
      statementScale: 0.65,   // 기획의도 글 크기 (1 = 처음 크기)
      curtain: true,          // 입구 반투명 커튼
      // 왼쪽 벽 설명문: 왼쪽 단 한글, 오른쪽 단 영어
      statement: {
        title: '《色空》, 2026',
        ko: { sub: 'AI 생성 단채널 영상, 컬러, 사운드, 1분 26초', paragraphs: [
          "《色空》은 색을 눈으로 바라보는 대상이 아니라 온몸으로 느끼는 경험으로 옮겨 보려는 시도에서 시작했다. 무용수의 입에서 흘러나오는 IKB(인터내셔널 클랭 블루) 색 모래는 바깥에서 주어진 색이 아니라, 몸 안을 관통해 나온 색이다. 몸 안에 있던 것이 바닥이 되고, 그 위에서 춤춘 몸은 다시 모래를 쥐어 흘려보낸다. 색은 몸을 지나 바닥으로, 바닥에서 다시 몸으로 이어진다.",
          "이 순환의 출발점은 구정아의 〈모비우스 MOBIOUSSS〉(2026)와 이브 클랭의 〈공허 Le Vide〉(1958)다. 구정아의 무한대(∞) 고리는 시작과 끝, 안과 밖을 가를 수 없는 하나의 흐름이다. 클랭은 평생 보이지 않는 비물질적인 것을 감각하게 하려 했고, 그 길을 두 방향에서 찾았다. 순수한 색 IKB로 화면을 가득 채우는 것, 그리고 〈공허〉에서처럼 갤러리를 하얗게 비우는 것이다. 정반대처럼 보이는 두 방식은 모두, 비어 있음이 곧 충만이라는 같은 생각에서 나왔다.",
          "제목 「色空」은 이 두 생각을 묶는 「반야심경」의 \"색즉시공 공즉시색(色卽是空 空卽是色)\"에서 왔다. 형상(色)은 곧 비어 있음(空)이고, 비어 있음은 곧 형상이다. 이 문장은 한쪽을 따라가면 어느새 다른 쪽에 닿는다는 점에서 구정아의 고리를 닮았고, 비어 있음을 충만으로 본다는 점에서 클랭의 공허와 맞닿는다. 어둠에서 시작해 어둠으로 끝나는 이 영상에서, 몸이라는 형상은 모래를 내보내며 비워지고 그 빈자리는 다시 IKB 색 모래로 채워진다.",
        ] },
        en: { sub: 'AI-generated single-channel video, colour, sound, 1 min 26 sec', paragraphs: [
          "《色空》 began as an attempt to transform colour from something perceived by the eyes into an experience felt through the entire body. The International Klein Blue (IKB) sand flowing from the dancer’s mouth is not a colour imposed from outside, but one that has passed through the body itself. What once resided within the body becomes the ground, and the body dancing upon it gathers the sand in its hands before releasing it once more. Colour passes through the body onto the ground, and from the ground back into the body.",
          "This cycle takes its starting point from Koo Jeong A’s MOBIOUSSS (2026) and Yves Klein’s Le Vide (1958). Koo’s infinity loop (∞) constitutes a continuous flow in which beginning and end, inside and outside, cannot be separated. Throughout his life, Klein sought to make the invisible and the immaterial perceptible through two approaches: filling the pictorial surface with pure IKB and emptying the gallery into a space of whiteness, as in Le Vide. Though seemingly opposite, both approaches emerged from the same idea: emptiness is itself fullness.",
          "The title 《色空》 derives from a phrase in the Heart Sutra that brings these two ideas together: “Form is emptiness; emptiness is form” (色卽是空 空卽是色). Form is emptiness, and emptiness is form. This verse echoes Koo’s loop, in which following one side inevitably leads to the other, and resonates with Klein’s notion of the void in its understanding of emptiness as fullness. In this video, which begins and ends in darkness, the body as form empties itself by releasing sand, and the resulting void is filled once again with International Klein Blue sand.",
        ] },
      } },
    D: { label: 'ROOM D', title: '시선의 틈', custom: true, artist: '장태원', ratio: [16, 9], accent: 0xb4b6be, light: 0xdfe6ee, lightI: 14, music: 'assets/rooms/D/music.mp3', works: [{ src: 'assets/rooms/D/media-art.mp4', title: '미디어아트' }],
      // 왼쪽 벽에 흰 글씨로 적히는 작품의도
      statement: {
        title: "《시선의 틈》, 2026",
        sub: 'AI 생성 단채널 영상, 컬러, 사운드, 1분 29초',
        paragraphs: [
          "평범한 일상도 시선을 조금 옮겨 오래 머물면 전혀 다른 풍경을 드러낸다.",
          "이 작품은 유리컵에 매달린 물방울에서 출발해 블라인드 틈의 빛을 떠도는 먼지, 보도블록 틈의 이끼, 웅덩이에 비친 하늘로 이어진다.",
          "카메라가 다가서고, 옆으로 미끄러지며, 발밑까지 낮아지는 여정 속에서 관객 역시 무심코 지나쳤던 일상의 결을 다시 마주하길 바란다.",
        ],
      } },   // 검은 커튼 · 격자 천장 · 작품 양옆 스포트 · 바닥 문양(잔물결/블라인드 빛) · 방 안 배경음
  },

  // ---- 소리 -------------------------------------------------------------
  // 배경음악: 복도(시작 벽~기획의도)와 로비(중앙 홀). 전시실에 들어가면 서서히 꺼짐
  bgm: { corridor: 'assets/bgm/corridor.mp3', lobby: 'assets/bgm/lobby.mp3', volume: 0.4, lobbyScale: 0.5 },   // volume: 설정 음량 50일 때 크기(0~1), lobbyScale: 로비 음악만 더 작게(복도 대비 비율)
  sfx: true,        // 발소리·커튼 소리(웹에서 합성) 켜기/끄기

  // ---- 조작 안내(시작 벽/입장 화면) -----------------------------------
  controls: [
    { keys: ['마우스'],               text: '시점 돌리기' },
    { keys: ['클릭'],                 text: '다음 사진 · 작품 확대' },
    { wasd: true,                     text: '걷기' },
    { keys: ['Shift'],                text: '달리기' },
    { keys: ['M'],                    text: '지도 (클릭하면 그 자리로 이동)' },
    { keys: ['O'],                    text: '설정 (밝기 · 음량)' },
    { keys: ['Esc'],                  text: '일시정지' },
  ],

};
