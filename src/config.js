// =====================================================================
//  TYME 미술관 설정 파일 — 값만 바꾸면 공간/문구/작품이 바뀝니다.
//  (구조를 바꾸는 값은 아래 [구조] 항목, 나머지는 자유롭게 수정 가능)
// =====================================================================
export const CONFIG = {
  // ---- 문구 ----------------------------------------------------------
  title: 'TYME 미술관',            // 입장 화면·시작 벽에 표시되는 전시 제목 (미정 → 정해지면 교체)
  subtitle: '전시 제목 · 참여자 크레딧 (미정)',
  // 시작 벽(동굴 입구)에 표시: 팀 이름 · 전시 이름 · 팀원
  team: 'TYME',
  exhibition: '전시 이름 (미정)',
  members: ['권은영', '한유지', '박민호', '장태원'],

  // 기획의도 벽(동굴 끝 검은 벽)에 한 번에 표시되는 문장
  intent: {
    title: '기획의도',
    lines: ['무지개처럼, 우리는 하나가 아니기에', '아름답지 않은가.'],
  },

  // ---- 동굴(복도) 활동사진 --------------------------------------------
  // assets/lobby-photos/1.jpg ~ N.jpg 를 번호 순서대로 사용합니다.
  // 한 줄 설명은 assets/captions.txt 에 "1 | 설명" 형식으로 적으면 됩니다.
  lobby: {
    dir: 'assets/lobby-photos',
    count: 7,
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
    A: { label: 'ROOM A', title: '방 제목 미정', artist: '권은영', ratio: [16, 9], accent: 0xe0584d, light: 0xff6a5a, lightI: 110, works: [] },
    B: { label: 'ROOM B', title: '방 제목 미정', artist: '한유지', ratio: [4, 3],  accent: 0x3fb8b0, light: 0x4fd1c5, lightI: 110, works: [] },
    C: { label: 'ROOM C', title: '방 제목 미정', artist: '박민호', ratio: [16, 9], accent: 0x9a9ca4, light: 0xffffff, lightI: 60,  works: [] },
    D: { label: 'ROOM D', title: '와유(臥遊)의 방', custom: true, artist: '장태원', ratio: [16, 9], accent: 0x8a6a45, light: 0xd2a24a, lightI: 60,  works: [] },   // 어두운 벽 · 황토색 조명 · 갈색 테두리/소품 (작가 요청)
  },

  // ---- 소리 -------------------------------------------------------------
  bgm: null,        // 예) 'assets/bgm.mp3'  (없으면 배경음악 없음)
  sfx: true,        // 발소리·커튼 소리(웹에서 합성) 켜기/끄기

  // ---- 조작 안내(시작 벽/입장 화면) -----------------------------------
  controls: [
    { keys: ['마우스'],               text: '시점 돌리기' },
    { keys: ['클릭'],                 text: '다음 사진 · 커튼 열기 · 작품 확대' },
    { keys: ['W', 'A', 'S', 'D'],     text: '걷기 (동굴에서는 W = 다음 사진)' },
    { keys: ['Shift'],                text: '달리기' },
    { keys: ['Enter', 'Space'],       text: '다음으로 (동굴 · 커튼)' },
    { keys: ['I'],                    text: '기획의도 바로 보러가기' },
    { keys: ['Tab', '우클릭'],        text: '지도 열기 (클릭하면 그 자리로 이동)' },
    { keys: ['M'],                    text: '소리 켜기 / 끄기' },
    { keys: ['Esc'],                  text: '일시정지' },
  ],
};
