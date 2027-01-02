// =====================================================================
//  물건 잇기 벽 — 전시관(main.js)과 편집 화면(connect.html)이 함께 쓰는 자료
//  · 태그와 연결 내용은 assets/links.json 에 있습니다 (connect.html 에서 만들어 저장).
//  · 자리(네 모퉁이)는 아래 CORNERS, 물건 이름은 ITEMS 에서 바꿉니다.
// =====================================================================
export const CORNERS = { TL: '박민호', TR: '권은영', BL: '장태원', BR: '한유지' };   // 왼쪽 위 · 오른쪽 위 · 왼쪽 아래 · 오른쪽 아래

export const COLOR_NAMES = ['빨강', '주황', '노랑', '초록', '파랑', '남색', '보라', '분홍', '무채색'];
export const COLOR_HEX = ['#e5484d', '#f08c3a', '#ecc94b', '#4fae5a', '#4a94e6', '#4a5fd0', '#9a63d8', '#ee7fb4', '#b9bbc2'];
export const MEMBER_COLORS = { '권은영': '#ff5a5f', '박민호': '#4da3ff', '한유지': '#3ddc84', '장태원': '#ffd23f' };   // 팀원별 선 색
export const LINE_COLORS = Object.values(MEMBER_COLORS);   // 편집 화면의 선 색 고르기

// [파일 이름(= 고유 번호), 보이는 이름, 색 번호] — 사진 속 놓인 순서 그대로
const RAW = {
  '박민호': [['LushLove', '바디워시', 0], ['Keychain', '열쇠고리', 0], ['GelatoCard', '젤라토집 쿠폰', 2], ['ImVita', '비타민', 2], ['EvahPirazzi', '바이올린 현', 3], ['ATEX', '테이핑 테이프', 4], ['Benton', '선크림', 5], ['Florizine', '플로리진', 6]],
  '권은영': [['Coldaewon_Cold_Q_Syrup_3D', '감기약', 0], ['MiseEnScene_Perfect_Serum_3D', '헤어 세럼', 1], ['LactoFit_Gold_3D', '유산균', 2], ['BRINGGREEN_Oil_Control_Paper_3D', '기름종이', 3], ['OSULLOC_Honey_Pear_Tea_3D', '오설록 차', 4], ['The_Great_Gatsby_Book_3D', '책 〈위대한 개츠비〉', 5], ['Korean_Passport_3D', '여권', 5], ['Purple_Foam_Earplugs_3D', '귀마개', 6], ['CASIO_Calculator_Closed_Cover_3D', '계산기', 8]],
  '장태원': [['코카콜라제로라벨', '콜라 라벨', 0], ['이음카드', '이음카드', 2], ['리필심', '스테이플러 심', 2], ['카누스틱', '카누 스틱', 3], ['펜뚜껑_하늘', '하늘색 펜뚜껑', 4], ['하트책갈피', '하트 책갈피', 5], ['펜뚜껑_보라', '보라색 펜뚜껑', 6], ['펜뚜껑_분홍', '분홍색 펜뚜껑', 7], ['플래너', '플래너', 8]],
  '한유지': [['명상록', '책 〈명상록〉', 0], ['도둑맞은집중력', '책 〈도둑맞은 집중력〉', 1], ['단무지', '단무지', 2], ['보편타당한당신_팜플렛', '〈보편타당한 당신〉 팜플렛', 3], ['휴지', '휴지', 4], ['수첩', '수첩', 5], ['울장갑', '울장갑', 8], ['마우스', '마우스', 8]],
};

// 벽 좌표(m): 가운데가 (0,0), 위가 +y
export const WALL = { w: 19.4, h: 9.4, rowY: 3.05, nameY: 4.05, cx: 4.85, pitch: 0.98, size: 0.8 };
export const LABELS = [], ITEMS = {};
for (const [k, who] of Object.entries(CORNERS)) {
  const sx = k[1] === 'L' ? -1 : 1, sy = k[0] === 'T' ? 1 : -1, list = RAW[who];
  LABELS.push({ who, color: MEMBER_COLORS[who], x: sx * WALL.cx, y: sy * WALL.nameY });
  list.forEach(([id, name, c], i) => { ITEMS[id] = { id, name, c, who, x: sx * WALL.cx + (i - (list.length - 1) / 2) * WALL.pitch, y: sy * WALL.rowY, row: sy }; });
}

// 두 물건을 잇는 부드러운 곡선(베지어 점 4개)
export function curve(a, b) {
  const gap = WALL.size / 2 + 0.12, k = a.row === b.row ? 0.9 + Math.abs(a.x - b.x) * 0.2 : 2.7;
  const p = o => [o.x, o.y - o.row * gap], c = o => [o.x, o.y - o.row * (gap + k)];
  return [p(a), c(a), c(b), p(b)];
}

// ---- 태그·연결 자료: { tags: { 물건: {text, at} }, links: [{id, a, b, color, why, at, del}] }  (at = 고친 시각, 합칠 때 최근 것이 남음)
export function clean(d) {
  const out = { tags: {}, links: [] }; if (!d || typeof d !== 'object') return out;
  for (const [id, t] of Object.entries(d.tags || {})) if (ITEMS[id]) out.tags[id] = typeof t === 'string' ? { text: t, at: 0 } : { text: String(t?.text || ''), at: +t?.at || 0 };
  for (const l of Array.isArray(d.links) ? d.links : []) {
    if (!l || !ITEMS[l.a] || !ITEMS[l.b] || l.a === l.b) continue;
    out.links.push({ id: String(l.id || `${l.a}~${l.b}`), a: l.a, b: l.b, color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : LINE_COLORS[0], why: String(l.why || ''), at: +l.at || 0, ...(l.del ? { del: true } : {}) });
  }
  return out;
}
export function merge(x, y) {
  const a = clean(x), b = clean(y);
  for (const [id, t] of Object.entries(b.tags)) if (!a.tags[id] || t.at > a.tags[id].at || (!a.tags[id].text && t.text && t.at === a.tags[id].at)) a.tags[id] = t;
  const m = new Map(a.links.map(l => [l.id, l]));
  for (const l of b.links) if (!m.has(l.id) || l.at > m.get(l.id).at) m.set(l.id, l);
  a.links = [...m.values()]; return a;
}
export async function loadLinks(url) {
  try { const r = await fetch(url, { cache: 'no-store' }); return clean(r.ok ? await r.json() : null); } catch (e) { console.warn('연결 자료를 읽지 못함', url, e); return clean(null); }
}
