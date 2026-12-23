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
    nameDesc: '9월부터 12월까지 전시를 관람하며 쌓아 올린 미적 감각을 미디어아트 영상으로 압축해 선보인다는 의미를 담았습니다.',
    title: '기획의도',
    lines: [
      '<TYME-lapse>는 인공지능응용학과, 경영학과, 스포츠과학과 등 서로 다른 전공의 대학생 4명이 9월부터 12월까지 함께 전시를 관람하며 보낸 시간을 압축해 보여주는 가상 미술관이다. 같은 전시를 마주하고도 저마다 다르게 감각한 감정과 기억, 관찰의 기록을 AI의 이미지·영상·음악 생성 기술과 결합했다.',
      '긴 시간을 짧은 장면에 응축하는 타임랩스 영상처럼, 지난 석 달간의 관람 경험과 사유를 네 개의 전시실에 담아냈다. 인간의 경험과 AI가 교차할 때 열리는 새로운 예술적 가능성을 이곳에서 직접 마주하길 바란다.',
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
  },

  // ---- 개인 전시실 ------------------------------------------------------
  // works: 영상/이미지 파일 (비어 있으면 회색 자리표시가 나옵니다)
  // 예) works: [{ src: 'assets/rooms/A/작품1.mp4', title: '작품 제목' }]
  rooms: {
    A: { label: 'ROOM A', title: '방 제목 미정', artist: '권은영', ratio: [16, 9], accent: 0xe0584d, light: 0xff6a5a, lightI: 110, works: [{ src: 'assets/rooms/A/media-art.mp4', title: '미디어아트' }],
      // 벽면에 흰 글씨로 적히는 작품 기획 의도
      statement: {
        title: '작품 기획 의도',
        lines: [
          '완벽함을 요구하는 현대 사회에서 불완전함은 극복해야 할 결점이자 도태의 이유로 여겨진다. 우리는 사회가 정한 완벽함의 기준에 도달하지 못할 때 불안을 느낀다. 그러나 인간은 본질적으로 불완전하며, 그로 인해 불안을 느끼는 것 또한 자연스러운 일이다.',
          '본 작품은 인간의 있는 그대로의 모습과 일상 속 질서가 무너지는 장면, 불협화음과 불규칙한 화면 전환을 통해 관객이 불안이라는 감정을 직접 경험하도록 한다. 나아가 불완전함을 제거하는 것이 아니라 있는 그대로 받아들임으로써 느낄 수 있는 평온함을 표현한다.',
          '불완전함은 잘못된 것이 아니며, 그로 인한 불안 역시 당신만이 느끼는 감정이 아니다. 우리는 완벽해졌을 때가 아니라, 불완전한 자신을 받아들일 때 비로소 편안해질 수 있다.',
        ],
      } },
    B: { label: 'ROOM B', title: '공명', custom: true, artist: '한유지', ratio: [4, 3],  accent: 0x3fb8b0, light: 0x4fd1c5, lightI: 110, works: [{ src: 'assets/rooms/B/final-v2.mp4', title: '공명' }] },
    C: { label: 'ROOM C', title: 'feel my rhythm', artist: '박민호', ratio: [16, 9], accent: 0x3d63ff, light: 0x5a7bff, lightI: 22,  works: [] },
    D: { label: 'ROOM D', title: '시선의 틈', custom: true, artist: '장태원', ratio: [16, 9], accent: 0xb4b6be, light: 0xdfe6ee, lightI: 14, music: 'assets/rooms/D/music.mp3', works: [{ src: 'assets/rooms/D/media-art.mp4', title: '미디어아트' }] },   // 검은 커튼 · 격자 천장 · 작품 양옆 스포트 · 바닥 문양(잔물결/블라인드 빛) · 방 안 배경음
  },

  // ---- 소리 -------------------------------------------------------------
  bgm: null,        // 예) 'assets/bgm.mp3'  (없으면 배경음악 없음)
  sfx: true,        // 발소리·커튼 소리(웹에서 합성) 켜기/끄기

  // ---- 조작 안내(시작 벽/입장 화면) -----------------------------------
  controls: [
    { keys: ['마우스'],               text: '시점 돌리기' },
    { keys: ['클릭'],                 text: '다음 사진 · 커튼 열기 · 작품 확대' },
    { wasd: true,                     text: '걷기' },
    { keys: ['Shift'],                text: '달리기' },
    { keys: ['M'],                    text: '지도 (클릭하면 그 자리로 이동)' },
    { keys: ['O'],                    text: '설정 (밝기 · 음량)' },
    { keys: ['Esc'],                  text: '일시정지' },
  ],

};
