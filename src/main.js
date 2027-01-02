import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config.js?v=20270102c';
import { WALL, ITEMS, LABELS, COLOR_NAMES, COLOR_HEX, curve, loadLinks } from './linkdata.js?v=20270102a';


const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const DEBUG_CAM = qs.get('cam');            // ?cam=x,z,yawDeg,pitchDeg&mode=free  (화면 확인용)

// ---------------------------------------------------------------- 기본 설정
const IS_MOBILE = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 520;
if (IS_MOBILE) document.body.classList.add('is-mobile');

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: devicePixelRatio < 1.5, powerPreference: 'high-performance' });
const pr = Math.min(devicePixelRatio, IS_MOBILE ? 1.5 : 2);   // 해상도 고정 (자동 조절은 화면 깜빡임을 만들어 제거)
renderer.setPixelRatio(pr);
renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
scene.fog = new THREE.Fog(0x050506, 40, 140);
const fovNow = () => IS_MOBILE && innerWidth > innerHeight ? 57 : 70;   // 가로로 든 휴대폰은 화면이 낮으므로 조금 당겨서 크게 보여줌
let FOV = fovNow();
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
const controls = new PointerLockControls(camera, document.body);
if (IS_MOBILE) {   // 휴대폰에는 마우스 잠금이 없으므로 '관람 중' 표시로만 사용
  controls.lock = () => { if (!controls.isLocked) { controls.isLocked = true; controls.dispatchEvent({ type: 'lock' }); } };
  controls.unlock = () => { if (controls.isLocked) { controls.isLocked = false; queueMicrotask(() => controls.dispatchEvent({ type: 'unlock' })); } };
}
const LOOK_X = 1.0, LOOK_Y = 0.45;   // 마우스 감도 (좌우 / 상하)
controls.pointerSpeed = 0;           // 기본 회전은 끄고 아래에서 상하·좌우 감도를 따로 적용
document.addEventListener('mousemove', e => {
  if (IS_MOBILE || !controls.isLocked || aerial?.board || Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;   // 브라우저가 가끔 주는 튀는 값은 버림
  camera.rotation.y -= e.movementX * 0.002 * LOOK_X;
  camera.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, camera.rotation.x - e.movementY * 0.002 * LOOK_Y));
});
const MAXANISO = renderer.capabilities.getMaxAnisotropy();

function fitView() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); FOV = fovNow();
  if (!window.__museum) { camera.fov = FOV; camera.updateProjectionMatrix(); return; }   // 아직 불러오는 중
  if (busy()) { setTimeout(fitView, 250); return; }   // 이동 중이면 끝난 뒤에 맞춤
  if (aerial?.board === 'link') fitBoard(); else if (aerial?.screen) { const s = screenPose(aerial.screen, aerial.room); camera.position.copy(s.p); setFov(s.fov); } else setFov(FOV);
}
addEventListener('resize', fitView);

// ---------------------------------------------------------------- 치수(m)
const T = 0.3;                         // 벽 두께
const ROOM_H = 5.5, HUB_H = 10, TUN_H = 4.5, DOOR_H = 3.6;
const N = CONFIG.lobby.count;          // 동굴 사진 수
const SP = 3.6;                        // 사진 간격
const VIEW_D = 2.9;                    // 사진 앞 관람 거리
const PHOTO_Z0 = 16 + SP * N;          // 1번 사진 z
const TUN_END = PHOTO_Z0 + 9.6;        // 터널 끝(시작 쪽)
const START_WALL_Z = PHOTO_Z0 + 4.4;   // 시작 검은 벽
const START_Z = PHOTO_Z0 + 9;          // 시작 위치 (벽 앞 4.6m)
const standZ = k => PHOTO_Z0 + VIEW_D - SP * k;   // k번째 사진 앞 서는 자리 (k=N 이면 마지막 사진 뒤)
const EYE = 1.65;
const HUB_ROT = Math.PI / 4;           // 홀 중앙 구조물을 45° 돌려 다이아몬드 배치
const L2W = (x, z) => [x * Math.cos(HUB_ROT) + z * Math.sin(HUB_ROT), -x * Math.sin(HUB_ROT) + z * Math.cos(HUB_ROT)];

// ---------------------------------------------------------------- 유틸
const matCache = new Map();
const std = (c, rough = 0.9) => {
  const k = c + '_' + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 }));
  return matCache.get(k);
};
const wallMeshes = [];            // 시야 가림(클릭 차단)용
const colliders = [];             // 이동 충돌용 AABB
const pickables = [];             // 클릭 대상
const floorMeshes = [];           // 클릭 순간이동 대상(바닥)
const world = new THREE.Group(); scene.add(world);

function box(x, y, z, w, h, d, mat, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); world.add(m);
  if (opts.block !== false) wallMeshes.push(m);
  return m;
}
function addOBB(cx, cz, hw, hd, ang) { colliders.push({ obb: true, cx, cz, hw, hd, c: Math.cos(ang), s: Math.sin(ang) }); }
function addCollider(minX, maxX, minZ, maxZ) { colliders.push({ minX, maxX, minZ, maxZ }); return colliders[colliders.length - 1]; }

// ---- 콘크리트 질감 (캔버스로 생성: 거친 알갱이 + 얼룩 + 작은 구멍)
const CONC_TILE = 3;   // 질감 한 장이 덮는 크기(m)
const CONC_MAP = (() => {
  const S = 512;
  const mkCanvas = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cc = mkCanvas(), cg = cc.getContext('2d'), bc = mkCanvas(), bg = bc.getContext('2d');
  for (const [g, amp, base] of [[cg, 14, 226], [bg, 60, 160]]) {                 // 색: 거의 균일한 은은한 결 / 요철: 거친 알갱이
    const im = g.createImageData(S, S);
    for (let i = 0; i < S * S; i++) { const v = base + (Math.random() - 0.5) * amp; im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
  }
  for (let i = 0; i < 70; i++) {                                                  // 요철: 넓은 굴곡
    const x = Math.random() * S, y = Math.random() * S, r = 30 + Math.random() * 110, d = Math.random() < 0.5;
    const gr = bg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, d ? 'rgba(40,40,40,.35)' : 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(128,128,128,0)');
    bg.fillStyle = gr; bg.fillRect(0, 0, S, S);
  }
  for (let i = 0; i < 380; i++) {                                                 // 요철: 작은 기공(색에는 반영 안 함)
    const x = Math.random() * S, y = Math.random() * S, r = 0.6 + Math.random() * 2;
    bg.fillStyle = `rgba(20,20,20,${0.4 + Math.random() * 0.4})`; bg.beginPath(); bg.arc(x, y, r, 0, 6.3); bg.fill();
  }
  const mk = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAXANISO; return t; };
  const m = mk(cc); m.colorSpace = THREE.SRGBColorSpace; return { map: m, bump: mk(bc) };
})();
const concMats = new Map();
function concMat(col, vc = false) {
  const k = col + '_' + vc;
  if (!concMats.has(k)) concMats.set(k, new THREE.MeshStandardMaterial({ color: vc ? 0xffffff : col, vertexColors: vc, map: CONC_MAP.map, bumpMap: CONC_MAP.bump, bumpScale: 2.2, roughness: 1, metalness: 0 }));
  return concMats.get(k);
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 색 상자: c 는 숫자(단색) 또는 {lo, up, split, blend} (아래→위 부드럽게 섞이는 그라데이션)
const VOID = -1, voidMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false });   // 박민호 방: 빛을 받지 않는 완전한 검정 (면과 면의 경계가 보이지 않음)
function colorBox(cx, cy, cz, w, h, d, c) {
  if (c === VOID) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), voidMat); m.position.set(cx, cy, cz); world.add(m); wallMeshes.push(m); return m; }
  const two = typeof c !== 'number';
  const geo = new THREE.BoxGeometry(w, h, d, 1, two ? 32 : 1, 1);
  const uv = geo.attributes.uv, nr = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {                       // 면 크기에 맞춰 질감 크기를 일정하게
    const ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i));
    const [su, sv] = ax > 0.5 ? [d, h] : ay > 0.5 ? [w, d] : [w, h];
    uv.setXY(i, uv.getX(i) * su / CONC_TILE, uv.getY(i) * sv / CONC_TILE);
  }
  if (two) {
    const lo = new THREE.Color(c.lo), up = new THREE.Color(c.up), pos = geo.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color();
    const bl = c.blend ?? 1.5;
    for (let i = 0; i < pos.count; i++) { tmp.copy(lo).lerp(up, smooth(c.split - bl, c.split + bl, pos.getY(i) + cy)); col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const m = new THREE.Mesh(geo, two ? concMat(0, true) : concMat(c));
  m.position.set(cx, cy, cz); world.add(m); wallMeshes.push(m); return m;
}
// 축 정렬 벽. 가로(z1==z2): cA=북쪽(-z)면, cB=남쪽(+z)면 / 세로(x1==x2): cA=서쪽(-x)면, cB=동쪽(+x)면
function wall(x1, z1, x2, z2, h, y0, cA, cB) {
  const horiz = z1 === z2, t4 = T / 4, t2 = T / 2, cy = y0 + h / 2;
  for (const [sgn, c] of [[-1, cA], [1, cB]]) {
    if (horiz) colorBox((x1 + x2) / 2, cy, z1 + sgn * t4, Math.abs(x2 - x1), h, t2, c);
    else colorBox(x1 + sgn * t4, cy, (z1 + z2) / 2, t2, h, Math.abs(z2 - z1) + T, c);
  }
  if (y0 === 0) {
    if (horiz) addCollider(Math.min(x1, x2) - T / 2, Math.max(x1, x2) + T / 2, z1 - T / 2, z1 + T / 2);
    else addCollider(x1 - T / 2, x1 + T / 2, Math.min(z1, z2) - T / 2, Math.max(z1, z2) + T / 2);
  }
}

const FONT = '"Nanum Myeongjo","NanumMyeongjo","Noto Serif KR","Batang",serif';   // 모든 글씨 공통 글꼴
function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) {
      if (g.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
    }
    out.push(line);
  }
  return out;
}
// 글자 카드 텍스처. paras: [{text,size,color,gap,weight}]
// 띄어쓰기 단위로 줄바꿈하고, 줄 수는 그대로 두면서 줄 길이가 비슷해지도록 폭을 줄여 다시 나눔
function wordLines(g, text, w) {
  const out = []; let cur = '';
  for (const word of text.split(' ')) { const t = cur ? cur + ' ' + word : word; if (cur && g.measureText(t).width > w) { out.push(cur); cur = word; } else cur = t; }
  if (cur) out.push(cur); return out;
}
function balancedLines(g, text, maxW) {
  if (text.includes('\n')) return text.split('\n').flatMap(t => balancedLines(g, t, maxW));
  const n = wordLines(g, text, maxW).length; let lo = maxW * 0.4, hi = maxW;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (wordLines(g, text, mid).length <= n) hi = mid; else lo = mid; }
  return wordLines(g, text, hi);
}
function cardTexture(wm, hm, paras, o = {}) {
  const ppm = o.ppm || 300;
  const c = document.createElement('canvas'); c.width = Math.round(wm * ppm); c.height = Math.round(hm * ppm);
  const g = c.getContext('2d');
  g.fillStyle = o.bg || 'rgba(8,8,10,1)'; g.fillRect(0, 0, c.width, c.height);
  if (o.border) { g.strokeStyle = o.border; g.lineWidth = 3; g.strokeRect(5, 5, c.width - 10, c.height - 10); }
  g.textBaseline = 'top'; g.textAlign = o.align || 'center';
  const padX = o.padX ?? 40; let y = o.pad ?? 28; const maxW = c.width - padX * 2;
  if (o.vcenter) {   // 내용 전체 높이를 먼저 재서 위·아래 여백을 똑같이
    let tot = 0;
    for (const p of paras) { g.font = `${(p.weight || 400) >= 500 ? 700 : 400} ${p.size}px ${FONT}`; tot += (p.balance ? balancedLines(g, p.text, maxW) : wrapLines(g, p.text, maxW)).length * p.size * 1.38 + (p.gap ?? 6); }
    tot -= paras[paras.length - 1].gap ?? 6; y = (c.height - tot) / 2;
  }
  for (const p of paras) {
    g.font = `${(p.weight || 400) >= 500 ? 700 : 400} ${p.size}px ${FONT}`;
    g.fillStyle = p.color || '#e8e6e1';
    for (const ln of (p.balance ? balancedLines(g, p.text, maxW) : wrapLines(g, p.text, maxW))) {
      g.fillText(ln, g.textAlign === 'center' ? c.width / 2 : padX, y); y += p.size * 1.38;
    }
    y += p.gap ?? 6;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t;
}
const basicPlane = (w, h, map, extra = {}) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false, ...extra }));

async function loadMap(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) return {};
    const out = {};
    for (const line of (await r.text()).split(/\r?\n/)) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const m = line.match(/^\s*(\d+)\s*\|\s*(.*)$/); if (m && m[2].trim()) out[+m[1]] = m[2].trim();
    }
    return out;
  } catch { return {}; }
}
const captions = await loadMap(CONFIG.lobby.captionsFile);
const intents = await loadMap(CONFIG.hall.intentsFile);
{ // 나눔명조: 이 사이트에 쓰이는 모든 글자를 미리 받아 둠 (캔버스 글씨가 같은 글꼴로 나오도록, 최대 5초)
  let sample = JSON.stringify(CONFIG) + JSON.stringify(captions) + JSON.stringify(intents) + '0123456789 ·ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  try { sample += await (await fetch(import.meta.url)).text(); } catch (e) {}
  const uniq = [...new Set(sample)].join('');
  await Promise.race([Promise.all([400, 700, 800].map(w => document.fonts.load(`${w} 20px "Nanum Myeongjo"`, uniq))).catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
}

const texLoader = new THREE.TextureLoader();
function loadTex(url, cb) {
  texLoader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; cb(t); }, undefined, () => cb(null));
}

// ---------------------------------------------------------------- 대리석 바닥 텍스처
function marbleTexture() {
  const s = 512, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.fillStyle = '#25262a'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 40 + Math.random() * 120;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(74,76,84,.16)'); gr.addColorStop(1, 'rgba(74,76,84,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }
  for (let i = 0; i < 16; i++) {
    let x = Math.random() * s, y = Math.random() * s, a = Math.random() * 6.28;
    g.strokeStyle = `rgba(190,194,204,${0.06 + Math.random() * 0.12})`; g.lineWidth = 0.5 + Math.random() * 1.2;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 45; k++) { a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * 10; y += Math.sin(a) * 10; g.lineTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t;
}
const MARBLE = marbleTexture();
function floor(x, z, w, d, kind = 'marble') {
  let mat;
  if (kind === 'marble') {
    const t = MARBLE.clone(); t.needsUpdate = true; t.repeat.set(w / 5, d / 5);
    mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.38, metalness: 0.12 });
  } else if (kind === 'brown') {          // 한유지 방: 어두운 갈색 바닥
    const bt = CONC_MAP.bump.clone(); bt.needsUpdate = true; bt.repeat.set(w / CONC_TILE, d / CONC_TILE);
    mat = new THREE.MeshStandardMaterial({ color: 0x2e1d13, bumpMap: bt, bumpScale: 1.4, roughness: 0.8, metalness: 0 });
  } else if (kind === 'dark') {           // 장태원 방: 어둡고 은은히 반사되는 콘크리트
    const bt = CONC_MAP.bump.clone(); bt.needsUpdate = true; bt.repeat.set(w / CONC_TILE, d / CONC_TILE);
    mat = new THREE.MeshStandardMaterial({ color: 0x25262b, bumpMap: bt, bumpScale: 0.8, roughness: 0.3, metalness: 0.18 });
  } else mat = std(0x191a1d, 0.95);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0, z); world.add(m); m.userData.kind = 'floor'; floorMeshes.push(m);
}
function ceiling(x, z, w, d, y, mat = std(0x0c0d0f)) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = Math.PI / 2; m.position.set(x, y, z); world.add(m);
}

// ---------------------------------------------------------------- 색
const OUT = 0x17181c, HUB = 0x26272c, CAVE = 0x26282b, BLACK = 0x15161a, TEAL = { lo: 0x1f5f5c, up: 0x0d2a46, split: 3.2, blend: 2.2 };   // B방: 아래 청록 → 위 짙은 남색
// A방: 마크 로스코풍. 위는 붉은 기가 도는 검정, 아래는 로스코 중간 붉은 갈색을 회색 쪽으로 밝힌 색. 경계는 넓게 번짐
const RED = { lo: 0x602a2c, up: 0x100607, split: 2.5, blend: 1.5 };

// ---------------------------------------------------------------- 전시실 4개 + 중앙 홀 벽
const RB = {
  A: { x1: -22, x2: -10, z1: -10, z2: 0, far: 'W', inner: RED },
  C: { x1: -22, x2: -10, z1: 0, z2: 10, far: 'W', inner: VOID },
  B: { x1: 10, x2: 25, z1: -12, z2: 0, far: 'E', inner: TEAL, h: 9 },
  D: { x1: 10, x2: 22, z1: 0, z2: 10, far: 'E', inner: BLACK },
};
// 왼쪽
wall(-22, -10, -22, 0, ROOM_H, 0, OUT, RED);   wall(-22, 0, -22, 10, ROOM_H, 0, OUT, VOID);
wall(-22, -10, -10, -10, ROOM_H, 0, OUT, RED); wall(-22, 0, -10, 0, ROOM_H, 0, RED, VOID); wall(-22, 10, -10, 10, ROOM_H, 0, VOID, OUT);
// 오른쪽
const BH = RB.B.h;   // 한유지 방은 더 크고 천장이 높음 (x 10~28, z -14~0)
wall(25, -12, 25, 0, BH, 0, TEAL, OUT);        wall(22, 0.2, 22, 10, ROOM_H, 0, BLACK, OUT);
const FWIN = { x1: 12.0, x2: 20.8, y1: 0.7, y2: 4.7 };   // 한유지 방 정면(강아지·고양이 뒤) 숲 창
for (const [zz, c] of [[-12 - T / 4, OUT], [-12 + T / 4, TEAL]]) {
  const bx_ = (a, b, y1, y2) => colorBox((a + b) / 2, (y1 + y2) / 2, zz, b - a, y2 - y1, T / 2, c);
  bx_(10, FWIN.x1, 0, BH); bx_(FWIN.x2, 25, 0, BH); bx_(FWIN.x1, FWIN.x2, 0, FWIN.y1); bx_(FWIN.x1, FWIN.x2, FWIN.y2, BH);
}
addCollider(10 - T / 2, 25 + T / 2, -12 - T / 2, -12 + T / 2);
colorBox(9.9, BH / 2, -11.2, 0.2, BH, 2.0, OUT); colorBox(10.11, BH / 2, -11.15, 0.22, BH, 2.1, TEAL); addCollider(9.8, 10.2, -12.2, -10.2);
colorBox(16, BH / 2, T / 4, 12, BH, T / 2, BLACK); addCollider(10 - T / 2, 22 + T / 2, -T / 2, T / 2);   // 벽 (장태원 방 쪽 반쪽은 통벽)
const WIN = { x1: 10 + T / 2, x2: 10 + T / 2 + 12, y1: 0, y2: BH };   // 한유지 방 영상: 바닥~천장, 마주 볼 때 벽 오른쪽 끝에 붙임 (4:3 = 12 × 9m)
colorBox(16, BH / 2, -T / 4, 12, BH, T / 2, TEAL);
wall(22, 0, 25, 0, BH, 0, TEAL, OUT);     wall(10, 10, 22, 10, ROOM_H, 0, BLACK, OUT);
// 홀 북쪽
wall(-10, -10, 10, -10, HUB_H, 0, OUT, HUB);
// 홀 서쪽(왼쪽): 서면=전시실, 동면=홀
wall(-10, -10, -10, -7, HUB_H, 0, RED, HUB); wall(-10, -3, -10, 0, HUB_H, 0, RED, HUB);
wall(-10, 0, -10, 3, HUB_H, 0, VOID, HUB);  wall(-10, 7, -10, 10, HUB_H, 0, VOID, HUB);
wall(-10, -7, -10, -3, HUB_H - DOOR_H, DOOR_H, RED, HUB); wall(-10, 3, -10, 7, HUB_H - DOOR_H, DOOR_H, VOID, HUB);
// 홀 동쪽(오른쪽): 서면=홀, 동면=전시실
wall(10, -10, 10, -7, HUB_H, 0, HUB, TEAL); wall(10, -3, 10, 0, HUB_H, 0, HUB, TEAL);
wall(10, 0, 10, 3, HUB_H, 0, HUB, BLACK);   wall(10, 7, 10, 10, HUB_H, 0, HUB, BLACK);
wall(10, -7, 10, -3, HUB_H - DOOR_H, DOOR_H, HUB, TEAL); wall(10, 3, 10, 7, HUB_H - DOOR_H, DOOR_H, HUB, BLACK);
// 홀 남쪽(동굴 쪽 출입구 폭 4m)
wall(-10, 10, -2, 10, HUB_H, 0, HUB, OUT); wall(2, 10, 10, 10, HUB_H, 0, HUB, OUT);
wall(-2, 10, 2, 10, HUB_H - DOOR_H, DOOR_H, HUB, CAVE);

// ---------------------------------------------------------------- 기획의도 공간 + 터널
wall(-4, 10, -4, 16, ROOM_H, 0, OUT, CAVE); wall(4, 10, 4, 16, ROOM_H, 0, CAVE, OUT);
wall(-4, 16, -2.5, 16, ROOM_H, 0, CAVE, OUT); wall(2.5, 16, 4, 16, ROOM_H, 0, CAVE, OUT);
wall(-2.5, 16, -2.5, TUN_END, TUN_H, 0, OUT, CAVE); wall(2.5, 16, 2.5, TUN_END, TUN_H, 0, CAVE, OUT);
wall(-2.5, TUN_END, 2.5, TUN_END, TUN_H, 0, CAVE, OUT);

// 기획의도 검은 벽 (폭 4m) — 터널 쪽(+z) 면에 문장 표시
const PART_Z = 13.2;
const partMats = [];
const intentMeshes = [];   // 클릭을 막는 기획의도 벽 (너머의 홀 전시가 눌리지 않게)
const INTENT_Z = PART_Z + T / 2 + 2.9;   // 기획의도를 읽는 자리
{ const pm = new THREE.MeshStandardMaterial({ color: 0, roughness: 1, transparent: true }); partMats.push(pm);
  const m = new THREE.Mesh(new THREE.BoxGeometry(4.8, 4, T), pm); m.position.set(0, 2.0, PART_Z); world.add(m); m.userData.kind = 'intent'; intentMeshes.push(m); }   // 충돌 없음: 걸어서 통과
{
  const I = CONFIG.intent, paras = [{ text: I.nameLabel, size: 34, color: '#ffffff', gap: 4 }, { text: I.name, size: 72, color: '#ffffff', weight: 700, gap: 10 }, { text: I.nameDesc, size: 38, color: '#ffffff', weight: 700, gap: 34, balance: true },
    { text: I.title, size: 34, color: '#ffffff', gap: 8 }, ...I.lines.map(t => ({ text: t, size: 42, color: '#d9d0b8', weight: 700, gap: 22, balance: true }))];
  const p = basicPlane(4.6, 3.8, cardTexture(4.6, 3.8, paras, { bg: '#000', ppm: 300, padX: 56, align: 'left', vcenter: true }), { transparent: true, fog: false }); partMats.push(p.material);
  p.position.set(0, 1.85, PART_Z + T / 2 + 0.01); world.add(p); p.userData.kind = 'intent'; intentMeshes.push(p);
}

// ---------------------------------------------------------------- 바닥·천장
floor(0, 0, 20, 20);
for (const [k, r] of Object.entries(RB)) floor((r.x1 + r.x2) / 2, (r.z1 + r.z2) / 2, r.x2 - r.x1, r.z2 - r.z1, k === 'B' ? 'brown' : k === 'D' ? 'dark' : 'marble');
floor(0, 13, 8, 6, 'rock');
floor(0, (16 + TUN_END) / 2, 5, TUN_END - 16, 'rock');
ceiling(0, 0, 20, 20, HUB_H);
const SKYREF = {};   // 한유지 방 하늘(날씨 연동용 참조)
function skyWindow(x, z, w, d, y) {   // 어두운 천장에 큰 창이 뚫려 있고, 그 너머로 밤하늘 + 달빛이 들어옴
  const HW = 6.3, HD = 4.8, OX = 0.6;               // 창 반폭, 반깊이, 중심 x 오프셋
  const shape = new THREE.Shape(); shape.moveTo(-w / 2, -d / 2); shape.lineTo(w / 2, -d / 2); shape.lineTo(w / 2, d / 2); shape.lineTo(-w / 2, d / 2); shape.closePath();
  const hole = new THREE.Path(); hole.moveTo(OX - HW, -HD); hole.lineTo(OX + HW, -HD); hole.lineTo(OX + HW, HD); hole.lineTo(OX - HW, HD); hole.closePath(); shape.holes.push(hole);
  const slab = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 1, side: THREE.DoubleSide }));
  slab.rotation.x = Math.PI / 2; slab.position.set(x, y, z); world.add(slab);
  const wx = x + OX;
  // 창틀 안쪽 벽 (두께감)
  const wallM = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 1, side: THREE.DoubleSide });
  for (const [px, pz, sx, sz] of [[wx, z - HD, HW * 2, 0.02], [wx, z + HD, HW * 2, 0.02], [wx - HW, z, 0.02, HD * 2], [wx + HW, z, 0.02, HD * 2]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.7, sz), wallM); m.position.set(px, y + 0.35, pz); world.add(m); }
  // 하늘 그림: 달밤 (남색 하늘 + 별 + 옅은 구름 + 보름달)
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 2048); gr.addColorStop(0, '#060d24'); gr.addColorStop(0.55, '#10234a'); gr.addColorStop(1, '#1f3a66'); g.fillStyle = gr; g.fillRect(0, 0, 2048, 2048);
  let sd = 21; const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(235,242,255,${0.3 + rn() * 0.7})`; g.beginPath(); g.arc(rn() * 2048, rn() * 2048, 0.8 + rn() * rn() * 3.2, 0, 6.3); g.fill(); }
  const puff = (cx, cy, r, a) => { const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, `rgba(150,175,215,${a})`); rg.addColorStop(1, 'rgba(150,175,215,0)'); g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, r, 0, 6.3); g.fill(); };
  for (let b = 0; b < 7; b++) { const bx = 150 + rn() * 1750, by = 250 + rn() * 1500; for (let i = 0; i < 18; i++) puff(bx + (rn() - 0.5) * 460, by + (rn() - 0.5) * 100, 60 + rn() * 100, 0.07 + rn() * 0.09); }
  // 보름달 (천장 창 안에서 보이는 자리) + 달무리
  const MX = 1120, MY = 960, halo = g.createRadialGradient(MX, MY, 40, MX, MY, 420); halo.addColorStop(0, 'rgba(215,230,255,.55)'); halo.addColorStop(0.3, 'rgba(180,205,255,.18)'); halo.addColorStop(1, 'rgba(180,205,255,0)'); g.fillStyle = halo; g.fillRect(0, 0, 2048, 2048);
  g.fillStyle = '#f4f1de'; g.beginPath(); g.arc(MX, MY, 62, 0, 6.3); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshBasicMaterial({ map: t, fog: false, side: THREE.DoubleSide }));
  sky.rotation.x = Math.PI / 2; sky.position.set(wx - 4, y + 14, z); world.add(sky);
  // 달빛: 창에서 비스듬히 내려오는 조명 + 은은한 빛줄기
  const skyL1 = spot(wx - 5.5, y + 6.0, z - 2.0, wx + 3.0, 0, z + 0.6, 0xaac4ff, 300, Math.PI / 5, 0.75);
  const skyL2 = spot(wx - 2.0, y + 4.0, z + 1.0, wx + 1.0, 0, z, 0x9db8f0, 110, Math.PI / 3.2, 0.95);   // 창 전체에서 번지는 하늘빛
  const ac = document.createElement('canvas'); ac.width = 4; ac.height = 128; const ag = ac.getContext('2d'); const agr = ag.createLinearGradient(0, 0, 0, 128); agr.addColorStop(0, '#000000'); agr.addColorStop(0.4, '#cccccc'); agr.addColorStop(1, '#000000'); ag.fillStyle = agr; ag.fillRect(0, 0, 4, 128);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.2, y, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fbcff, alphaMap: new THREE.CanvasTexture(ac), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.set(wx + 0.6, y / 2, z + 0.2); beam.rotation.z = 0.12; beam.rotation.x = -0.1; world.add(beam);
  Object.assign(SKYREF, { skyMat: sky.material, lights: [skyL1, skyL2], I: [skyL1.intensity, skyL2.intensity], beamMat: beam.material, beamOp: beam.material.opacity });
}
function skyCeiling(x, z, w, d, y) {   // 그림 속 하늘: 푸른 바탕 + 붓터치 흰 구름(분홍빛 섞임)
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * d / w); const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, c.height); gr.addColorStop(0, '#4f9ad6'); gr.addColorStop(1, '#8fc6ea'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
  const blob = (bx, by, rx, ry, rgb, a) => { g.save(); g.translate(bx, by); g.scale(rx / ry, 1); const rg = g.createRadialGradient(0, 0, 0, 0, 0, ry); rg.addColorStop(0, `rgba(${rgb},${a})`); rg.addColorStop(0.6, `rgba(${rgb},${a * 0.55})`); rg.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = rg; g.beginPath(); g.arc(0, 0, ry, 0, 6.3); g.fill(); g.restore(); };
  for (let i = 0; i < 30; i++) blob(Math.random() * c.width, Math.random() * c.height, 140 + Math.random() * 140, 40 + Math.random() * 40, '255,255,255', 0.75);
  for (let i = 0; i < 14; i++) blob(Math.random() * c.width, Math.random() * c.height, 120 + Math.random() * 100, 30 + Math.random() * 30, '240,200,215', 0.45);
  for (let i = 0; i < 8; i++) blob(Math.random() * c.width, Math.random() * c.height, 150 + Math.random() * 90, 40 + Math.random() * 30, '70,130,200', 0.4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: t, color: 0xb4bcc0 }));
  m.rotation.x = Math.PI / 2; m.position.set(x, y, z); world.add(m);
}
for (const [k, r] of Object.entries(RB)) (k === 'B' ? skyWindow : ceiling)((r.x1 + r.x2) / 2, (r.z1 + r.z2) / 2, r.x2 - r.x1, r.z2 - r.z1, r.h || ROOM_H, k === 'C' ? voidMat : undefined);
ceiling(0, 13, 8, 6, ROOM_H);
ceiling(0, (16 + TUN_END) / 2, 5, TUN_END - 16, TUN_H);
{ // 홀 바닥 링 (관람 영역 표시, 은은히 발광)
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.0, 6.1, 96), new THREE.MeshBasicMaterial({ color: 0x8a8d98, transparent: true, opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; world.add(ring);
}

// ---------------------------------------------------------------- 조명
scene.add(new THREE.AmbientLight(0xffffff, 0.42));
scene.add(new THREE.HemisphereLight(0x9aa4b8, 0x15151a, 0.16));
function point(x, y, z, color, intensity, dist) {
  const l = new THREE.PointLight(color, intensity, dist, 2); l.position.set(x, y, z); scene.add(l); return l;
}
function spot(x, y, z, tx, ty, tz, color, intensity, angle, pen = 0.6, dist = 0) {
  const l = new THREE.SpotLight(color, intensity, dist, angle, pen, 2); l.position.set(x, y, z);
  l.target.position.set(tx, ty, tz); scene.add(l, l.target); return l;
}
// 중앙 홀: 받침대에 모이는 극장형 조명
const hallMain = spot(0, 9.6, 0, 0, 0.9, 0, 0xfff3e0, 1100, Math.PI / 6, 0.85);
const roomName = rc => `<${rc.title || '제목 미정'}>`;
const FACES = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
// 전시실 입구 위: 테마 색이 홀로 새어 나옴
point(-8.8, 3.4, -5, CONFIG.rooms.A.light, 40, 4.6);   // 문 앞 빛: 도달 거리를 줄여 옆방(박민호)으로 새지 않게
point(8.8, 3.4, -5, CONFIG.rooms.B.light, 40, 4.6);   // (한유지 문빛이 장태원 방으로 새지 않게)
const animCbs = [];   // 매 프레임 호출되는 연출 함수들
const flickerA = [];   // 권은영 방(A) 조명: 불안하게 깜빡이고 흔들림
// 전시실 안: 약한 테마색 + 작품마다 좁은 스포트(빛이 작품 쪽으로 모임)
for (const [k, r] of Object.entries(RB)) {
  const rc = CONFIG.rooms[k], east = r.far === 'E', cz = (r.z1 + r.z2) / 2, n = Math.max(1, rc.works.length);
  { const rp = point((r.x1 + r.x2) / 2, (r.h || ROOM_H) - 0.9, cz, k === 'B' ? 0x6f8fd6 : rc.light, rc.lightI * (k === 'A' ? 0.3 : 0.6), (r.z2 - r.z1) / 2 + 0.3); if (k === 'A') flickerA.push({ l: rp, I: rp.intensity, home: rp.position.clone(), sway: 0.3 }); }
  const wx = east ? r.x2 - T / 2 : r.x1 + T / 2;
  if (k === 'C' || k === 'D') continue;   // 박민호·장태원 방은 전용 연출을 따로 설치
  if (k === 'A') {   // 권은영 방: 천장의 붉은 조명 3개(빛기둥) → 작품을 비추고, 작품 앞 바닥에 빛이 모임
    const dir_ = east ? -1 : 1, lx = wx + dir_ * 1.5, hy = ROOM_H - 0.3, RED_L = 0xff1a1a;
    const can = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.6 });
    // 빛기둥: 가장자리와 끝이 부드럽게 흐려지는 재질
    const beamMat = () => new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(RED_L) }, op: { value: 0.4 } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec2 vU; varying vec3 vN, vV; void main(){ vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 col; uniform float op; varying vec2 vU; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(col, op * e * pow(vU.y, 1.3)); }',
    });
    const beams = [];
    const SX = Math.min(4.4, (rc.screenW || 6) / 2 + 0.85);
    for (const dz of [-SX, 0, SX]) {   // 빛기둥은 작품 양옆에만: 화면 폭에 맞춰 바깥으로 물러나 화면 앞을 지나가지 않게
      const side = dz !== 0, fx = side ? wx + dir_ * 1.1 : lx;
      const org = new THREE.Vector3(fx, hy, cz + dz), tgt = new THREE.Vector3(side ? wx + dir_ * 0.45 : wx, side ? 0 : 5.2, cz + dz), d = tgt.clone().sub(org), L = d.length();
      const l = spot(fx, hy, cz + dz, tgt.x, tgt.y, tgt.z, RED_L, 120, 0.34, 0.8, 8); flickerA.push({ l, I: l.intensity, home: l.position.clone(), sway: 0 });
      if (side) {
        const cg = new THREE.CylinderGeometry(0.07, 0.42, L, 48, 1, true); cg.translate(0, -L / 2, 0);
        const beam = new THREE.Mesh(cg, beamMat());
        beam.position.copy(org); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize()); world.add(beam); beams.push(beam);
      }
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 20), can); body.position.set(fx, ROOM_H - 0.15, cz + dz); world.add(body);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), new THREE.MeshBasicMaterial({ color: 0xff6a5a, side: THREE.DoubleSide, fog: false })); lens.rotation.x = Math.PI / 2; lens.position.set(fx, ROOM_H - 0.29, cz + dz); world.add(lens);
    }
    // 작품 앞 바닥에 모이는 붉은 빛
    const px = wx + dir_ * 1.7;
    const pl = spot(wx + dir_ * 3.0, hy, cz, px, 0, cz, RED_L, 230, 0.36, 0.9, 9); flickerA.push({ l: pl, I: pl.intensity, home: pl.position.clone(), sway: 0 });
    const pc = document.createElement('canvas'); pc.width = pc.height = 256; const pg = pc.getContext('2d'), rg = pg.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,40,30,.85)'); rg.addColorStop(0.4, 'rgba(220,10,10,.35)'); rg.addColorStop(1, 'rgba(160,0,0,0)'); pg.fillStyle = rg; pg.fillRect(0, 0, 256, 256);
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.4), new THREE.MeshBasicMaterial({ map: pt, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(px, 0.016, cz); world.add(pool);
    animCbs.push(() => {   // 조명이 깜빡이면 빛기둥도 함께, 영상 재생 중에는 화면이 잘 보이게 옅어짐
      const playing = videos.some(x => x.room === r && !x.v.paused);
      for (const b of beams) b.material.uniforms.op.value = (playing ? 0.13 : 0.4) * fl.m;
      pool.material.opacity = 0.75 * fl.m;
    });
    continue;
  }
  for (let i = 0; i < n; i++) {
    const zc = n === 1 ? cz : cz + (i === 0 ? -2.5 : 2.5);
    const sp = k === 'B' ? spot(16, BH - 1.0, -7.5, 16, 3.5, 0, 0xc9d9ff, 190, Math.PI / 5, 0.95)   // 한유지 방: 창(영상) 쪽 벽을 은은히 비춤 (영상 화면은 조명 영향을 받지 않아 훼손 없음)
      : spot(wx + (east ? -5.2 : 5.2), 5.2, zc, wx, 2.3, zc, k === 'D' ? rc.light : 0xfff1de, k === 'D' ? 520 : 330, k === 'D' ? Math.PI / 4 : Math.PI / 8, 0.9); if (k === 'A') flickerA.push({ l: sp, I: sp.intensity, home: sp.position.clone(), sway: 0.9 });
  }
}
// 동굴: 어둡고 따뜻하게
point(0, 3.6, 13, 0xc2c5cc, 12, 9);
for (let z = 20; z < TUN_END - 2; z += 8) point(0, 3.7, z, 0xb4b8c0, 10, 10);

// ---------------------------------------------------------------- 홀: 다이아몬드 받침대 + 가운데 검은 기둥 벽 4장
// 받침대(정사각형)를 45° 돌려 각 면이 전시실 A·B·C·D 쪽을 바라보게 함.
//  N면=A(권은영, 북서) · E면=B(한유지, 북동) · W면=C(박민호, 남서) · S면=D(장태원, 남동)
const HB = CONFIG.hall, PED = HB.pedHalf, PED_H = 0.9;
const hubG = new THREE.Group(); hubG.rotation.y = HUB_ROT; world.add(hubG);
{
  const pm = new THREE.Mesh(new THREE.BoxGeometry(PED * 2, PED_H, PED * 2), std(0x3b3c44, 0.6)); pm.position.y = PED_H / 2; hubG.add(pm); wallMeshes.push(pm);
  const t = new THREE.Mesh(new THREE.BoxGeometry(PED * 2 + 0.1, 0.04, PED * 2 + 0.1), new THREE.MeshStandardMaterial({ color: 0x55565f, roughness: 0.3, metalness: 0.2 }));
  t.position.set(0, PED_H + 0.02, 0); hubG.add(t);
  colliders.push({ round: true, cx: 0, cz: 0, r: PED + 0.45 });   // 둥근 충돌 영역: 네 모서리는 걸리지 않고 지나가며, 면 쪽은 받침대 바로 앞에서 부드럽게 미끄러짐
}
const RAINBOW = [0xe53935, 0xfb8c00, 0xfdd835, 0x43a047, 0x1e88e5, 0x3949ab, 0x6d4326, 0x141416];   // 빨주노초파남 + 갈색 + 검정
const TAG_WORD = { '한유지': '단순함', '장태원': '소확행', '권은영': '일상의 아름다움', '박민호': '성분표 (Ingredients)' };   // 이름표에 이름 대신 작품을 설명하는 단어
// 브러시드 메탈 명판 (검은 각인 글씨)
function metalTagTexture(word) {
  const W = 1400, H = 300, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#b9bcc1'); gr.addColorStop(0.3, '#e3e5e8'); gr.addColorStop(0.55, '#c6c9ce'); gr.addColorStop(0.8, '#e8eaed'); gr.addColorStop(1, '#b2b5ba');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  let sd = 5; const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  for (let i = 0; i < 1400; i++) { const y = rn() * H; g.strokeStyle = rn() < 0.5 ? `rgba(255,255,255,${0.05 + rn() * 0.12})` : `rgba(60,64,72,${0.04 + rn() * 0.08})`; g.lineWidth = 1; g.beginPath(); g.moveTo(rn() * W * 0.3, y); g.lineTo(W * (0.6 + rn() * 0.4), y + (rn() - 0.5) * 2); g.stroke(); }
  g.fillStyle = '#1b1c1f'; g.fillRect(0, H - 8, W, 8); g.fillRect(0, 0, W, 5);
  g.textBaseline = 'alphabetic'; g.fillStyle = '#34363b'; g.font = `400 34px ${FONT}`; g.textAlign = 'left'; g.fillText('TYME-lapse', 40, 64);
  g.textAlign = 'right'; let fs = 150; g.font = `700 ${fs}px ${FONT}`; while (g.measureText(word).width > W - 130 && fs > 60) { fs -= 6; g.font = `700 ${fs}px ${FONT}`; }   // 긴 단어는 명패 폭에 맞춰 줄임
  g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(word, W - 52 + 3, 244 + 3); g.fillStyle = '#16171a'; g.fillText(word, W - 52, 244);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t;
}
const placeholders = {};       // 면별 자리표시 상자(모델이 들어오면 제거)
const modalData = {};          // 클릭 확대용 데이터
let pickId = 0;
function registerPick(mesh, kind, data) {
  mesh.userData.kind = kind; mesh.userData.pid = ++pickId; modalData[pickId] = data; pickables.push(mesh);
}
const OBJ_D = (HB.wallDist + HB.wallT / 2 + PED) / 2;   // 3D 작품이 놓이는 거리(벽 바깥면 ~ 받침대 가장자리 가운데)

CONFIG.hall.panels.forEach((p, i) => {
  const [nx, nz] = FACES[p.face];
  const D = HB.wallDist, W = HB.wallW, H = HB.wallH, PT = HB.wallT;
  const yaw = Math.atan2(nx, nz);
  // 받침대 한가운데에 세운 높은 검은 벽 (벽과 벽 사이는 열려 있어 모서리 틈으로 빛이 새어 나옴)
  const wm = new THREE.Mesh(new THREE.BoxGeometry(W, H, PT), new THREE.MeshStandardMaterial({ color: 0x2c2d32, roughness: 0.85, metalness: 0 }));   // 콘크리트 아님: 짙은 회색 일반 벽
  wm.position.set(nx * D, H / 2, nz * D); wm.rotation.y = yaw; hubG.add(wm); wallMeshes.push(wm);
  // 벽 바깥면(작품 쪽)에 사진·기획의도 카드
  const off = D + PT / 2 + 0.03;
  const px = nx * off, pz = nz * off;
  const intent = (intents[i + 1] || '기획의도 작성 예정').replace(/\s*\\n\s*/g, '\n');   // 글 안의 \n 은 강제 줄바꿈
  const photo = basicPlane(3.0, 1.9, null, { color: 0x202024, transparent: true });
  photo.position.set(px, 4.0, pz); photo.rotation.y = yaw; hubG.add(photo);
  loadTex(p.photo, tex => {
    if (!tex) return;
    photo.material.map = tex; photo.material.color.set(0xffffff); photo.material.needsUpdate = true;
    const r = tex.image.width / tex.image.height, maxW = 3.0, maxH = 1.9;
    let w = maxH * r, h = maxH; if (w > maxW) { w = maxW; h = maxW / r; }
    photo.scale.set(w / 3.0, h / 1.9, 1);
  });
  registerPick(photo, 'hall', { img: p.photo, title: p.name, text: intent.split(/(?<=[.!?。][\"”’']?)\s+/).join('\n\n') });
  const cardW = 3.0, cardH = intent.length > 200 ? 1.85 : 1.5;
  const sents = (intent.includes('\n\n') ? intent.split('\n\n') : intent.split(/(?<=[.!?。][\"”’']?)\s+/)).filter(Boolean), long_ = intent.length > 60;   // 긴 소개글은 문장마다 끊어 작게·읽기 좋게
  const card = basicPlane(cardW, cardH, cardTexture(cardW, cardH, [
    { text: p.name, size: long_ ? 44 : 54, gap: long_ ? 14 : 10, weight: 700 },
    ...(long_ ? sents.map(t => ({ text: t, size: intent.length > 200 ? 20 : 21, color: '#d6d2c8', gap: 14, balance: true })) : [{ text: intent, size: 34, color: '#d6d2c8' }])], { bg: '#121216', border: '#3a3a40', ppm: 260, pad: long_ ? 40 : 28, padX: 44 }));
  card.position.set(px, 3.0 - cardH / 2 - (cardH > 1.6 ? 0 : -0.0), pz); card.rotation.y = yaw; hubG.add(card);
  { const [wx_, wz_] = L2W(nx * (off + 5.5), nz * (off + 5.5)), [tx_, tz_] = L2W(px, pz);   // 벽의 사진·카드를 비추는 스포트
    spot(wx_, 8.6, wz_, tx_, 3.0, tz_, 0xfff2e0, 260, Math.PI / 11, 0.9); }
  registerPick(card, 'hall', { img: p.photo, title: p.name, text: sents.join('\n\n') });
  // 받침대 위 자리표시(무지개 순서 상자) — 벽 앞, 받침대 가장자리 쪽. 3D 모델이 들어오면 대체
  const tx = nz, tz = -nx;   // 관람객 기준 왼쪽→오른쪽 방향(바깥에서 벽을 마주 볼 때)
  const grp = new THREE.Group();
  for (let k = 0; k < RAINBOW.length; k++) {
    const o = -1.4 + k * 0.4;   // k=0(빨강)이 왼쪽
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: RAINBOW[k], roughness: 0.5, emissive: RAINBOW[k], emissiveIntensity: 0.25 }));
    m.position.set(nx * OBJ_D + tx * o, PED_H + 0.18, nz * OBJ_D + tz * o); grp.add(m);
  }
  hubG.add(grp); placeholders[p.face] = grp;
  grp.traverse(m => { if (m.isMesh) { m.userData.kind = 'shelf'; m.userData.shelf = { nx, nz }; pickables.push(m); } });
  // 받침대 가장자리 이름표
  const tagG = new THREE.Group(); tagG.rotation.y = yaw; tagG.position.set(0, PED_H + 0.055, 0); hubG.add(tagG);
  const tag = basicPlane(0.7, 0.15, metalTagTexture(TAG_WORD[p.name] || p.name));
  tag.rotation.x = -Math.PI / 2; tag.position.set(0, 0, PED - 0.25); tagG.add(tag);   // 글씨 윗부분이 중앙을 향함 = 바깥에서 바르게 읽힘
});
// 모서리 틈: 벽 사이로 새어 나오는 간접조명
{
  const gm = HB.wallDist + 0.0;
  const cvs = document.createElement('canvas'); cvs.width = 64; cvs.height = 256; const g = cvs.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,236,205,0)'); gr.addColorStop(0.12, 'rgba(255,236,205,.55)'); gr.addColorStop(0.5, 'rgba(255,230,195,.9)'); gr.addColorStop(0.88, 'rgba(255,236,205,.55)'); gr.addColorStop(1, 'rgba(255,236,205,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  const glowMap = new THREE.CanvasTexture(cvs);
  const gh = HB.wallH - 0.4;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, gh), new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(sx * (gm - 0.1), gh / 2 + 0.2, sz * (gm - 0.1)); m.rotation.y = rot; hubG.add(m);
    }
    const [px, pz] = L2W(sx * (gm + 0.3), sz * (gm + 0.3)), [qx, qz] = L2W(sx * 7, sz * 7);
    point(px, 2.2, pz, 0xffe2b8, 40, 10);                                            // 틈 주변으로 번지는 빛
  }
}
// 3D 작품(.glb)
{
  const gl = new GLTFLoader();
  for (const m of CONFIG.hall.models) {
    gl.load(m.file, g => {
      const obj = g.scene; const bb = new THREE.Box3().setFromObject(obj); const c = bb.getCenter(new THREE.Vector3());
      obj.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z));
      const wrap = new THREE.Group(); wrap.add(obj); wrap.scale.setScalar(m.scale || 1);
      const [nx, nz] = FACES[m.face]; wrap.position.set(nx * OBJ_D, PED_H + 0.04, nz * OBJ_D); wrap.rotation.y = Math.atan2(nx, nz); hubG.add(wrap);
      if (placeholders[m.face]) { hubG.remove(placeholders[m.face]); delete placeholders[m.face]; }
    }, undefined, e => console.warn('GLB 로드 실패', m.file, e));
  }
}
// 받침대 위 3D 물건: 해당 작가 쪽 받침대에 색 순서대로 간격 없이 한 줄로 (flat=true면 얇은 스캔은 눕혀서 놓음)
const SHRINK = { '플래너': 0.7, 'The_Great_Gatsby_Book_3D': 0.7 };   // 물건별 크기 보정
const calmFrame = async () => { do await new Promise(r => requestAnimationFrame(r)); while ($('enter').classList.contains('tear')); };   // 다음 장면까지 기다림 (티켓이 찢어지는 동안은 쉼)
const shelfQueue = [];   // 받침대 물건은 입장 버튼이 열린 뒤 한 사람씩 불러옴 (prepareRest)
const boardItems = {}; let shelvesDone = 0;   // 뒤 벽 TYME 보드에 쓸 물건 모음 (네 받침대가 다 차면 만듦)
function placeShelf(person, dir, ORDER, K, flat, upright = [], lie = []) {
  const face = CONFIG.hall.panels.find(p => p.name === person); const f = face && face.face;
  if (f) {
    const OBJ_K = K, shelfInfo = { nx: FACES[f][0], nz: FACES[f][1] }, [nx, nz] = FACES[f], tx = nz, tz = -nx, gl2 = new GLTFLoader(), grp = new THREE.Group(); hubG.add(grp);
    return Promise.all(ORDER.map(n => new Promise(res => gl2.load(encodeURI(`${dir}/${n}.glb`), g => res(g.scene), undefined, e => { console.warn('물건 로드 실패', n, e); res(null); })))).then(async objs => {
      for (const o of objs) { const ts = new Set(); o && o.traverse(m => { for (const t of [].concat(m.material || [])) for (const q of ['map', 'emissiveMap', 'normalMap']) if (t[q]) ts.add(t[q]); }); for (const t of ts) { await calmFrame(); renderer.initTexture(t); } }   // 그림을 한 장씩 나눠 올려 끊김을 줄임
      const list = objs.map((o_, i_) => o_ && { o_, nm: ORDER[i_], up: upright.includes(ORDER[i_]) ? (['코카콜라제로라벨', 'GelatoCard'].includes(ORDER[i_]) ? -1 : 1) : 0, lay: lie.includes(ORDER[i_]) }).filter(Boolean).map(({ o_: obj, nm, up, lay }) => { if (SHRINK[nm]) obj.scale.multiplyScalar(SHRINK[nm]); if (flat || lay) { const b0 = new THREE.Box3().setFromObject(obj), sz = b0.getSize(new THREE.Vector3()); if (lay || sz.z < 0.5 * Math.min(sz.x, sz.y)) { const pv = new THREE.Group(); pv.add(obj); obj.rotation.x = -Math.PI / 2; obj = pv; } }
        if (up) { const rg = new THREE.Group(); rg.add(obj); obj.rotation.y += up * Math.PI / 2; obj = rg; }   // 세로로 세워 배치(길이 방향이 앞뒤)
        const bb = new THREE.Box3().setFromObject(obj), c = bb.getCenter(new THREE.Vector3()); obj.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z)); return { obj, nm, w: (bb.max.x - bb.min.x) * OBJ_K }; });
      list.forEach(({ obj }) => obj.traverse(m => {
        if (!m.isMesh) return;
        const conv = t => {
          if (t.emissiveMap) { t.toneMapped = false; t.color.setScalar(0.55); t.emissive.setScalar(0.62); return t; }   // 수첩·장갑: 진짜 3D라 음영이 보이도록 조명 유지
          if (t.map) { const b = new THREE.MeshBasicMaterial({ map: t.map, color: 0xffffff, transparent: t.transparent, opacity: t.opacity, side: t.side, toneMapped: false }); return b; }
          if (t.color.r + t.color.g + t.color.b < 0.12) { t.emissive = new THREE.Color(0x1a1a1d); t.emissiveIntensity = 1; t.toneMapped = false; return t; }   // 검정은 입체감이 남도록
          return new THREE.MeshBasicMaterial({ color: t.color, transparent: t.transparent, opacity: t.opacity, side: t.side, toneMapped: false });   // 단색 물건도 조명에 하얗게 날아가지 않게
        };
        m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
        m.userData.kind = 'shelf'; m.userData.shelf = shelfInfo; pickables.push(m);
      }));   // 받침대 조명에 색이 바래지 않게
      const total = list.reduce((a, b) => a + b.w, 0); let x = -total / 2;   // 간격 없이 딱 붙여서 한 줄로
      for (const { obj, w, nm } of list) {
        const o = x + w / 2; x += w;
        const wrap = new THREE.Group(); wrap.add(obj); wrap.scale.setScalar(OBJ_K);
        wrap.position.set(nx * OBJ_D + tx * o, PED_H + 0.04, nz * OBJ_D + tz * o); wrap.rotation.y = Math.atan2(nx, nz); grp.add(wrap);
        boardItems[nm] = wrap;
      }
      if (placeholders[f]) { hubG.remove(placeholders[f]); delete placeholders[f]; }
      if (++shelvesDone === 4) { buildLinkWall(); if (CONFIG.hall.tymeOnCeiling) buildBoard(); }
    });
  }
}
shelfQueue.push(() => placeShelf('한유지', '한유지 물건', ['명상록', '도둑맞은집중력', '단무지', '보편타당한당신_팜플렛', '휴지', '수첩', '울장갑', '마우스'], 3.2, false));
shelfQueue.push(() => placeShelf('장태원', '장태원 물건', ['코카콜라제로라벨', '이음카드', '리필심', '카누스틱', '펜뚜껑_하늘', '하트책갈피', '펜뚜껑_보라', '펜뚜껑_분홍', '플래너'], 5.5, true, ['코카콜라제로라벨', '리필심'], ['펜뚜껑_하늘', '펜뚜껑_보라', '펜뚜껑_분홍']));   // 원본 사진 순서·자세 그대로(모두 눕힘)
shelfQueue.push(() => placeShelf('박민호', '박민호 물건', ['LushLove', 'Keychain', 'GelatoCard', 'ImVita', 'EvahPirazzi', 'ATEX', 'Benton', 'Florizine'], 5, false, ['Keychain', 'GelatoCard'], ['LushLove', 'ImVita', 'Benton', 'Florizine']));   // 원본 사진 순서(왼쪽→오른쪽)
shelfQueue.push(() => placeShelf('권은영', '권은영 물건', ['Coldaewon_Cold_Q_Syrup_3D', 'MiseEnScene_Perfect_Serum_3D', 'LactoFit_Gold_3D', 'BRINGGREEN_Oil_Control_Paper_3D', 'OSULLOC_Honey_Pear_Tea_3D', 'The_Great_Gatsby_Book_3D', 'Korean_Passport_3D', 'Purple_Foam_Earplugs_3D', 'CASIO_Calculator_Closed_Cover_3D'], 5, true, ['Coldaewon_Cold_Q_Syrup_3D', 'LactoFit_Gold_3D', 'Purple_Foam_Earplugs_3D'], ['MiseEnScene_Perfect_Serum_3D', 'Purple_Foam_Earplugs_3D']));   // 원본 사진 순서, 얇은 물건은 눕힘
// 중앙홀 천장: 네 사람의 물건 34개를 TYME 글자로 놓고 실로 획을 이음. 왼쪽→오른쪽 무지개색, 물건마다 같은 색 조명
function buildBoard() {
  const C = ['255,70,60', '255,145,40', '255,214,60', '80,205,110', '70,170,255', '80,95,255', '170,100,255', '255,110,185', '205,205,205'];
  const ITEMS = [   // [파일 이름, 색 번호] — 색 순서대로 (8 = 무채색)
    ['명상록', 0], ['코카콜라제로라벨', 0], ['LushLove', 0], ['Keychain', 0], ['Coldaewon_Cold_Q_Syrup_3D', 0],
    ['도둑맞은집중력', 1], ['MiseEnScene_Perfect_Serum_3D', 1],
    ['단무지', 2], ['이음카드', 2], ['GelatoCard', 2], ['ImVita', 2], ['LactoFit_Gold_3D', 2],
    ['보편타당한당신_팜플렛', 3], ['리필심', 3], ['카누스틱', 3], ['EvahPirazzi', 3], ['BRINGGREEN_Oil_Control_Paper_3D', 3],
    ['휴지', 4], ['펜뚜껑_하늘', 4], ['ATEX', 4], ['OSULLOC_Honey_Pear_Tea_3D', 4],
    ['수첩', 5], ['하트책갈피', 5], ['The_Great_Gatsby_Book_3D', 5], ['Korean_Passport_3D', 5],
    ['펜뚜껑_보라', 6], ['Florizine', 6], ['Purple_Foam_Earplugs_3D', 6], ['펜뚜껑_분홍', 7],
    ['울장갑', 8], ['마우스', 8], ['플래너', 8], ['Benton', 8], ['CASIO_Calculator_Closed_Cover_3D', 8]];
  const LETTERS = [   // p: 글자 안 위치(가로 0~1, 세로 0~1), s: 실로 잇는 순서
    { p: [[0, 1], [.25, 1], [.5, 1], [.75, 1], [1, 1], [.5, .67], [.5, .33], [.5, 0]], s: [[0, 1, 2, 3, 4], [2, 5, 6, 7]] },
    { p: [[0, 1], [.22, .76], [1, 1], [.78, .76], [.5, .52], [.5, .26], [.5, 0]], s: [[0, 1, 4], [2, 3, 4], [4, 5, 6]] },
    { p: [[0, 0], [0, .33], [0, .67], [0, 1], [.25, .71], [.5, .42], [.75, .71], [1, 1], [1, .67], [1, .33], [1, 0]], s: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]] },
    { p: [[0, 0], [0, .5], [0, 1], [.5, 1], [1, 1], [.66, .5], [.5, 0], [1, 0]], s: [[4, 3, 2, 1, 0, 6, 7], [1, 5]] }];
  const BW = 19.4, BH_ = 9.4, BY = 5, Z = 0, LW = 3.35, LH = 5.0, GAP = 1.35, x0 = -(4 * LW + 3 * GAP) / 2, y0 = 2.5;
  const cv = document.createElement('canvas'); cv.width = 1940; cv.height = 940; const g = cv.getContext('2d');
  const X = x => (x + BW / 2) * 100, Y = y => (BY + BH_ / 2 - y) * 100;
  g.fillStyle = '#000'; g.fillRect(0, 0, 1940, 940);   // 빛만 더해지므로 검정 = 천장 그대로
  const G = new THREE.Group(); G.rotation.x = Math.PI / 2; G.position.set(0, HUB_H - 0.03, 0); world.add(G);   // 북쪽을 보며 올려다보면 바로 읽힘
  let k = 0; const placed = [];
  const spots = LETTERS.map((l, li) => {
    const pts = l.p.map(([u, v]) => [x0 + li * (LW + GAP) + u * LW, y0 + v * LH]);
    for (const i of pts.map((_, i) => i).sort((a, b) => pts[a][0] - pts[b][0] || pts[b][1] - pts[a][1])) { const [name, c] = ITEMS[k++]; placed.push({ name, c, p: pts[i] }); }
    return { pts, s: l.s };
  });
  for (const { c, p } of placed) {   // 색 조명
    g.save(); g.globalCompositeOperation = 'screen'; g.translate(X(p[0]), Y(p[1]) - 8); g.scale(125, 135);
    const r = g.createRadialGradient(0, -0.12, 0, 0, 0, 1); r.addColorStop(0, `rgba(${C[c]},.20)`); r.addColorStop(0.4, `rgba(${C[c]},.11)`); r.addColorStop(0.72, `rgba(${C[c]},.035)`); r.addColorStop(1, `rgba(${C[c]},0)`);
    g.fillStyle = r; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  }
  for (const { pts, s } of spots) for (const path of s) {   // 실
    const line = (dx, dy, style, w) => { g.save(); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = style; g.lineWidth = w; g.beginPath(); path.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](X(pts[i][0]) + dx, Y(pts[i][1]) + dy)); g.stroke(); g.restore(); };
    line(6, 11, 'rgba(0,0,0,.45)', 5); line(0, 0, 'rgba(225,215,198,.55)', 2);
  }
  for (const { p } of placed) {   // 물건 그림자
    const x = X(p[0]) + 11, y = Y(p[1]) + 24, r = g.createRadialGradient(x, y, 0, x, y, 46);
    r.addColorStop(0, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(x - 46, y - 46, 92, 92);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
  const back = basicPlane(BW, BH_, tex); Object.assign(back.material, { fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); G.add(back);
  back.userData.kind = 'board'; back.userData.board = 'tyme'; pickables.push(back);   // 클릭하면 글자 전체를 한눈에
  for (const { name, p } of placed) {
    const hold = hangItem(name, 0.78); if (!hold) continue;
    hold.position.set(p[0], p[1] - BY, Z + 0.3); G.add(hold);
  }
}
// 받침대의 물건을 복제해 벽에 걸 수 있게 앞면을 보이도록 세움
function hangItem(name, size_) {
  const src = boardItems[name]; if (!src) return null;
  const c = src.clone(true); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.setScalar(1);
  c.traverse(m => { if (m.isMesh) m.userData = {}; });
  const bb = new THREE.Box3().setFromObject(c), size = bb.getSize(new THREE.Vector3()); c.position.copy(bb.getCenter(new THREE.Vector3()).negate());
  const inner = new THREE.Group(); inner.add(c); if (size.y < Math.max(size.x, size.z) * 0.3 || size.z > Math.max(size.x, size.y) * 1.4) inner.rotation.x = Math.PI / 2;   // 눕혀 둔 얇은 물건은 앞면이 보이게 세움
  const hold = new THREE.Group(); hold.add(inner); hold.rotation.y = -0.3; hold.scale.setScalar(size_ / Math.max(size.x, size.y, size.z)); return hold;
}

// 중앙홀 뒤(북쪽) 벽 = 하나의 큰 캔버스: 네 모퉁이에 한 사람씩 물건을 한 줄로.
//   선은 평소 회색으로 항상 보이고, 가리키면 그 선만 팀원 색으로 진해지며 가운데에 이은 이유가 나타남. 물건을 눌러도 짝과 이유가 나타남
//   내용: assets/links.json (connect.html 에서 만들어 저장). 주소 뒤에 ?links=sample 을 붙이면 예시 자료로 미리보기
const LW = { data: { tags: {}, links: [] }, items: {}, marks: {}, lines: [], hover: null, line: null, shown: null, pin: null, cur: { x: 0, y: 0 } };
async function buildLinkWall() {
  const d = LW.data = await loadLinks(qs.get('links') === 'sample' ? 'assets/links.sample.json' : 'assets/links.json');
  d.links = d.links.filter(l => !l.del);
  const G = new THREE.Group(); G.position.set(0, 5, -10 + T / 2 + 0.01); world.add(G);
  const S = 140, cv = document.createElement('canvas'); cv.width = Math.round(WALL.w * S); cv.height = Math.round(WALL.h * S); const g = cv.getContext('2d');
  const X = x => (x + WALL.w / 2) * S, Y = y => (WALL.h / 2 - y) * S;
  g.fillStyle = '#111115'; g.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 40000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.015)' : 'rgba(0,0,0,.08)'; g.fillRect(Math.random() * cv.width, Math.random() * cv.height, 1 + Math.random() * 3, 1 + Math.random() * 3); }
  for (const it of Object.values(ITEMS)) {   // 물건 뒤로 은은하게 번지는 같은 색 빛 + 그림자
    const x = X(it.x), y = Y(it.y), r = g.createRadialGradient(x, y, 0, x, y, 150); r.addColorStop(0, COLOR_HEX[it.c] + '66'); r.addColorStop(0.5, COLOR_HEX[it.c] + '24'); r.addColorStop(1, COLOR_HEX[it.c] + '00');
    g.globalCompositeOperation = 'screen'; g.fillStyle = r; g.fillRect(x - 150, y - 150, 300, 300); g.globalCompositeOperation = 'source-over';
    const sh = g.createRadialGradient(x + 12, y + 26, 0, x + 12, y + 26, 62); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(x - 60, y - 46, 144, 144);
  }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8e6e1'; g.font = `700 46px ${FONT}`;
  for (const l of LABELS) { g.fillStyle = '#e8e6e1'; g.fillText(l.who, X(l.x) + 34, Y(l.y)); g.fillStyle = l.color; g.fillRect(X(l.x) - g.measureText(l.who).width / 2 - 40, Y(l.y) - 5, 52, 9); }   // 이름 앞 줄 = 그 사람의 선 색
  g.fillStyle = '#b9b5aa'; g.font = `400 40px ${FONT}`; g.fillText(IS_MOBILE ? '물건이나 선을 터치해 보세요' : '물건이나 선에 마우스를 올려 보세요', X(0), Y(-WALL.nameY - 0.1));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
  const back = basicPlane(WALL.w, WALL.h, tex, { fog: false }); G.add(back);
  back.userData = { kind: 'board', board: 'link' }; pickables.push(back);
  const hit = (geo, z, link) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false })); m.position.z = z; m.userData = { kind: 'link', link }; G.add(m); pickables.push(m); return m; };
  const veil = LW.veil = new THREE.Mesh(new THREE.PlaneGeometry(WALL.w, WALL.h), new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0, fog: false, depthWrite: false })); veil.position.z = 1; veil.visible = false; veil.renderOrder = 5; G.add(veil);   // 짝을 고르면 나머지를 어둡게 덮는 막
  const fc = document.createElement('canvas'); fc.width = fc.height = 256; const fg = fc.getContext('2d'); fg.strokeStyle = '#4a94e6'; fg.lineWidth = 9; fg.beginPath(); fg.roundRect(8, 8, 240, 240, 26); fg.stroke();
  const frameTex = new THREE.CanvasTexture(fc); frameTex.colorSpace = THREE.SRGBColorSpace;   // 고른 물건 테두리
  for (const l of d.links) {   // 연결선: 평소에는 가는 회색, 가리키면 굵은 팀원 색
    const path = new THREE.CubicBezierCurve3(...curve(ITEMS[l.a], ITEMS[l.b]).map(([x, y]) => new THREE.Vector3(x, y, 0.3)));
    const tube = (r, color, o) => { const m = new THREE.Mesh(new THREE.TubeGeometry(path, 64, r, 6), new THREE.MeshBasicMaterial({ color, transparent: true, fog: false, depthWrite: false, toneMapped: false, ...o })); G.add(m); return m; };
    const thin = tube(IS_MOBILE ? 0.024 : 0.016, '#8e919b', { opacity: 0.55 }), bold = tube(IS_MOBILE ? 0.05 : 0.038, l.color, { opacity: 0, depthTest: false }); bold.visible = false; bold.renderOrder = 6;
    LW.lines.push({ l, ids: [l.a, l.b], thin, bold, pts: path.getPoints(48) });
  }
  for (const it of Object.values(ITEMS)) {
    const h = hangItem(it.id, WALL.size); if (h) { h.position.set(it.x, it.y, 0.3); G.add(h); LW.items[it.id] = h; }
    const mk = basicPlane(WALL.pitch, WALL.pitch * 1.06, frameTex, { transparent: true, fog: false, depthWrite: false }); mk.position.set(it.x, it.y, 0.3); mk.visible = false; G.add(mk); LW.marks[it.id] = mk;
    const hb = hit(new THREE.BoxGeometry(WALL.pitch * 0.96, WALL.pitch, 0.5), 0.3, { item: it.id }); hb.position.x = it.x; hb.position.y = it.y;
  }
}
const wallWhy = document.createElement('div'); wallWhy.id = 'wall-why'; wallWhy.setAttribute('role', 'status'); document.body.appendChild(wallWhy);
const wallCur = document.createElement('div'); wallCur.id = 'wall-cursor'; document.body.appendChild(wallCur);
const linksOf = id => LW.data.links.filter(l => l.a === id || l.b === id);
const wallTag = document.createElement('div'); wallTag.id = 'wall-tag'; document.body.appendChild(wallTag);   // 물건 이름표
function pinLink(id) {        // 물건 고르기 (null = 고르기 취소). 짝이 여럿이면 누를 때마다 다음 짝
  if (!id) { LW.pin = null; updateStatus(); return; }
  const ls = linksOf(id), cur = LW.pin?.l ? ls.indexOf(LW.pin.l) : -1, l = ls[(cur + 1) % ls.length];
  LW.pin = { l, ids: l ? [l.a, l.b] : [id], note: ls.length > 1 ? `${ls.indexOf(l) + 1} / ${ls.length} · 한 번 더 누르면 다음 짝` : '' };
  updateStatus();
}
function showWhy(sel) {       // 가운데 설명 칸 (고른 짝 또는 가리킨 선)
  if (sel === LW.shown) return; LW.shown = sel; if (!sel) return;
  wallWhy.textContent = ''; wallWhy.style.borderColor = sel.l?.color || '#5a5b63';
  const add = (cls, t) => { const e = document.createElement('div'); e.className = cls; e.textContent = t; wallWhy.appendChild(e); };
  add('t', sel.ids.map(i => `${ITEMS[i].who}의 ${ITEMS[i].name}`).join('  ×  '));
  add('d', sel.l ? sel.l.why || '이유 작성 예정' : '아직 엮인 물건이 없습니다');
  if (sel.note) add('n', sel.note);
}
function clickWall() {        // 물건·선 → 짝과 이유, 빈 곳 → 고르기 취소, 아무것도 안 고른 채 빈 곳 → 돌아가기 (휴대폰은 돌아가기 버튼)
  if (LW.hover) pinLink(LW.hover); else if (LW.line) { LW.pin = { l: LW.line.l, ids: LW.line.ids }; updateStatus(); } else if (LW.pin) pinLink(null); else if (!IS_MOBILE) exitAerial();
}
// 벽을 한눈에 볼 때: 마우스 움직임으로 화면 안의 커서를 움직임
document.addEventListener('mousemove', e => {
  if (IS_MOBILE || !controls.isLocked || aerial?.board !== 'link' || busy() || Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
  LW.cur.x = Math.max(0, Math.min(innerWidth, LW.cur.x + e.movementX)); LW.cur.y = Math.max(0, Math.min(innerHeight, LW.cur.y + e.movementY));
});
function wallPoint() {        // 화면 좌표 → 벽 좌표(m)
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * LW.D;
  return { x: (LW.cur.x / innerWidth * 2 - 1) * t * camera.aspect, y: (1 - LW.cur.y / innerHeight * 2) * t, t };
}
function nearItem({ x, y }) { // 커서에서 가장 가까운 물건. 정확히 맞추지 않아도 근처면 잡히고, 잡힌 물건은 조금 벗어나도 유지
  let best = null, bd = 1e9;
  if (Math.abs(y) > WALL.h / 2 + 0.5) return null;
  for (const it of Object.values(ITEMS)) {
    const dx = Math.abs(x - it.x), dy = (y - it.y) * it.row; if (dx > WALL.pitch * 0.8 || dy > 1.5 || dy < -0.6) continue;   // 가운데 쪽은 선이 시작되므로 좁게
    const q = dx - (it.id === LW.hover ? 0.12 : 0); if (q < bd) { bd = q; best = it.id; }
  }
  return best;
}
function nearLine({ x, y }) { // 커서에서 가장 가까운 선. 잡힌 선은 조금 벗어나도 유지
  let best = null, bd = IS_MOBILE ? 0.5 : 0.22;
  for (const s of LW.lines) {
    let m = 1e9;
    for (let i = 1; i < s.pts.length; i++) {
      const a = s.pts[i - 1], b = s.pts[i], ex = b.x - a.x, ey = b.y - a.y, k = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)));
      m = Math.min(m, Math.hypot(x - a.x - ex * k, y - a.y - ey * k));
    }
    if (s === LW.line) m -= 0.06; if (m < bd) { bd = m; best = s; }
  }
  return best;
}
function updateLinkWall() {   // 매 프레임: 커서 근처 물건·선 찾기 + 고른 짝을 앞으로
  const inBoard = aerial?.board === 'link', over = inBoard && !busy() && controls.isLocked, pt = over ? wallPoint() : null;
  wallCur.style.display = over && !IS_MOBILE ? 'block' : 'none'; $('cross').style.visibility = aerial?.board ? 'hidden' : '';
  LW.hover = over ? nearItem(pt) : null; LW.line = over && !LW.hover ? nearLine(pt) : null;
  if (over) wallCur.style.transform = `translate(${LW.cur.x}px,${LW.cur.y}px)`;
  wallCur.classList.toggle('on', !!(LW.hover || LW.line));
  const pin = inBoard ? LW.pin || (IS_MOBILE ? null : LW.line) : null; showWhy(pin); wallWhy.style.display = pin && !busy() ? 'block' : 'none';
  const tag = over && !pin && !IS_MOBILE ? ITEMS[LW.hover] : null; wallTag.style.display = tag ? 'block' : 'none';
  if (tag) { wallTag.textContent = tag.name; wallTag.style.left = (tag.x / (pt.t * camera.aspect) + 1) * innerWidth / 2 + 'px'; wallTag.style.top = (1 - (tag.y - tag.row * 0.85) / pt.t) * innerHeight / 2 + 'px'; }
  for (const s of LW.lines) { const m = s.bold.material; m.opacity += ((pin && s.l === pin.l ? 1 : 0) - m.opacity) * 0.22; s.bold.visible = m.opacity > 0.01; }
  if (!LW.veil) return;
  const vm = LW.veil.material; vm.opacity += ((pin ? 0.8 : 0) - vm.opacity) * 0.16; LW.veil.visible = vm.opacity > 0.01;
  for (const id in LW.items) {   // 앞으로 나와도 화면에서 같은 자리에 보이도록 거리만큼 좌표를 줄임
    const h = LW.items[id], it = ITEMS[id], z = pin?.ids.includes(id) ? 1.8 : 0.3; if (Math.abs(h.position.z - z) > 0.002) h.position.z += (z - h.position.z) * 0.16; else h.position.z = z;
    const k = LW.D ? 1 - (h.position.z - 0.3) / LW.D : 1; h.position.x = it.x * k; h.position.y = it.y * k;
    LW.marks[id].visible = id === LW.hover && !pin?.ids.includes(id); LW.marks[id].renderOrder = 6; LW.marks[id].material.depthTest = false;
  }
}
// 받침대 위 물건 클릭 → 항공(위에서 내려다보기) 시점. 눈에 안 보이는 큰 클릭 영역을 줄 전체에 둠
for (const p of CONFIG.hall.panels) {
  const [nx, nz] = FACES[p.face];
  const hb = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.5, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
  hb.position.set(nx * OBJ_D, PED_H + 0.2, nz * OBJ_D); hb.rotation.y = Math.atan2(nx, nz); hubG.add(hb);
  hb.userData.kind = 'shelf'; hb.userData.shelf = { nx, nz }; pickables.push(hb);
}
let aerial = null;
function enterAerial(sh) {
  if (aerial || busy()) return;
  hubG.updateMatrixWorld(true);
  const c = hubG.localToWorld(new THREE.Vector3(sh.nx * OBJ_D, PED_H + 1.35 * Math.tan(THREE.MathUtils.degToRad(35)) / Math.tan(THREE.MathUtils.degToRad(FOV / 2)), sh.nz * OBJ_D)), o = hubG.localToWorld(new THREE.Vector3(sh.nx * OBJ_D + sh.nx, PED_H, sh.nz * OBJ_D + sh.nz));
  const ty = Math.atan2(o.x - c.x, o.z - c.z), from = { p: camera.position.clone(), rx: camera.rotation.x, ry: camera.rotation.y };
  let dy = ty - from.ry; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  aerial = { from };
  tween(0.9, q => { const e = q * q * (3 - 2 * q); camera.position.lerpVectors(from.p, c, e); camera.rotation.set(from.rx + (-Math.PI / 2 - from.rx) * e, from.ry + dy * e, 0); });
}
// 뒤 벽(잇기 벽) · 천장(TYME 글자) 조망: 가운데 받침대·검은 벽은 잠시 숨기고, 글자 전체가 화면에 들어오는 거리까지 물러남
function boardView(up) {       // 가로 19.2m 와 위아래가 다 보이는 거리. 세로 화면처럼 좁으면 홀 안에서 물러날 수 있는 만큼만 가고 시야각을 넓힘
  let t = Math.tan(THREE.MathUtils.degToRad(35)), d = Math.max(9.6 / (t * camera.aspect), (up ? 3.6 : 4.6) / t) + 0.4;
  if (!up && d > 18.6) { d = 18.6; t = Math.max(9.6 / camera.aspect, 4.6) / (d - 0.4); }
  return { d, fov: THREE.MathUtils.radToDeg(Math.atan(t)) * 2 };
}
const setFov = v => { camera.fov = v; camera.updateProjectionMatrix(); };
function fitBoard() { const { d, fov } = boardView(false); LW.D = d; camera.position.z = -10 + T / 2 + d; setFov(fov); }   // 벽을 보는 중에 화면 크기·방향이 바뀌면 다시 맞춤
function enterBoard(which, item) {
  if (aerial || busy()) return;
  const up = which === 'tyme', { d, fov } = boardView(up), f0 = camera.fov;
  const c = up ? new THREE.Vector3(0, Math.max(0.3, HUB_H - d), 0) : new THREE.Vector3(0, 5, -10 + T / 2 + d), from = { p: camera.position.clone(), rx: camera.rotation.x, ry: camera.rotation.y };
  const dy = Math.atan2(Math.sin(-from.ry), Math.cos(-from.ry)), rx = up ? Math.PI / 2 : 0;
  aerial = { from, board: which }; LW.D = d; pinLink(item || null); hubG.visible = false; LW.cur.x = innerWidth / 2; LW.cur.y = IS_MOBILE ? -9999 : innerHeight * 0.84;   // 처음부터 선을 가리키지 않게
  tween(0.9, q => { const e = q * q * (3 - 2 * q); camera.position.lerpVectors(from.p, c, e); camera.rotation.set(from.rx + (rx - from.rx) * e, from.ry + dy * e, 0); setFov(f0 + (fov - f0) * e); }, () => { if (!up) fitBoard(); });
}
function exitAerial() {
  if (!aerial || busy()) return; if (LW.pin) pinLink(null); const { from } = aerial; const f0 = camera.fov, a0 = camera.position.clone(), rx0 = camera.rotation.x, ry0 = camera.rotation.y;
  let dy = from.ry - ry0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  tween(0.8, q => { const e = q * q * (3 - 2 * q); camera.position.lerpVectors(a0, from.p, e); camera.rotation.set(rx0 + (from.rx - rx0) * e, ry0 + dy * e, 0); setFov(f0 + (FOV - f0) * e); }, () => { hubG.visible = true; aerial = null; updateStatus(); });
}
const TREE_B = { x: 23.8, z: -2.1 };   // 나무 위치 (물웅덩이·새가 앉는 자리도 따라감)
// 한유지 방 안쪽 오른편: 검은색·검회색 종이를 오려 겹쳐 붙인 2D 나무 (종이 질감, 3겹)
{
  const rb = RB.B, cx = (rb.x1 + rb.x2) / 2, cz = (rb.z1 + rb.z2) / 2;
  let seed = 7; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const SZ = 1400, mk = () => { const c = document.createElement('canvas'); c.width = c.height = SZ; return c; };
  const cBack = mk(), cMid = mk(), cFront = mk(), gB = cBack.getContext('2d'), gM = cMid.getContext('2d'), gF = cFront.getContext('2d');
  const anchors = [];
  function limb(x, y, ang, len, w, depth) {                 // 가지: 점점 가늘어지며 갈라짐
    const segs = 6; let px = x, py = y, a = ang, ww = w;
    for (let i = 0; i < segs; i++) {
      a += (rnd() - 0.5) * 0.35; const nx = px + Math.cos(a) * len / segs, ny = py + Math.sin(a) * len / segs, nw = ww * 0.84;
      gM.strokeStyle = '#0c0c0e'; gM.lineCap = 'round'; gM.lineWidth = ww; gM.beginPath(); gM.moveTo(px, py); gM.lineTo(nx, ny); gM.stroke();
      px = nx; py = ny; ww = nw;
      if (depth < 4 && i > 1 && rnd() < 0.55) limb(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * (0.5 + rnd() * 0.25), ww * 0.8, depth + 1);
    }
    if (depth >= 2) anchors.push([px, py]);
  }
  // 줄기: 아래에서 왼쪽 위로 기울어 올라가는 굵은 곡선
  const trunk = [[760, 1390], [740, 1150], [690, 930], [610, 740], [560, 600]];
  for (let i = 0; i < trunk.length - 1; i++) { gM.strokeStyle = '#0c0c0e'; gM.lineCap = 'round'; gM.lineWidth = 150 - i * 28; gM.beginPath(); gM.moveTo(...trunk[i]); gM.lineTo(...trunk[i + 1]); gM.stroke(); }
  const [tx, ty] = trunk[4];
  limb(tx, ty, -2.3, 330, 40, 0); limb(tx, ty, -1.2, 360, 42, 0); limb(tx, ty, -0.45, 340, 36, 0); limb(tx, ty, -1.75, 300, 34, 0);
  for (const [t, ang] of [[0.55, -2.7], [0.7, -0.2], [0.35, -0.5]]) { const [px, py] = [trunk[1][0] + (trunk[3][0] - trunk[1][0]) * t, trunk[1][1] + (trunk[3][1] - trunk[1][1]) * t]; limb(px, py, ang, 240, 26, 1); }
  // 잎: 뒤 겹(진한 회색 큰 덩어리) · 앞 겹(검은색 작은 잎)
  const leaf = (g, x, y, r, col) => { g.fillStyle = col; g.save(); g.translate(x, y); g.rotate(rnd() * 6.28); g.beginPath(); g.ellipse(0, 0, r, r * 0.42, 0, 0, 6.3); g.fill(); g.restore(); };
  for (const [ax, ay] of anchors) {
    for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, d = rnd() * 95; leaf(gB, ax + Math.cos(a) * d, ay + Math.sin(a) * d * 0.85, 22 + rnd() * 18, rnd() < 0.5 ? '#3b3e44' : '#2b2d32'); }
    for (let i = 0; i < 10; i++) { const a = rnd() * 6.28, d = rnd() * 80; leaf(gF, ax + Math.cos(a) * d, ay + Math.sin(a) * d * 0.85, 14 + rnd() * 10, '#121316'); }
  }
  // 종이 결(거친 섬유 느낌의 요철)
  const bc = document.createElement('canvas'); bc.width = bc.height = 512; const bg = bc.getContext('2d'), bd = bg.createImageData(512, 512);
  for (let i = 0; i < 512 * 512; i++) { const v = 90 + Math.random() * 110; bd.data[i * 4] = bd.data[i * 4 + 1] = bd.data[i * 4 + 2] = v; bd.data[i * 4 + 3] = 255; } bg.putImageData(bd, 0, 0);
  const bump = new THREE.CanvasTexture(bc); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(3, 3);
  const W = 8.6, group = new THREE.Group();
  [[cBack, -0.07, 0x1a1a1c], [cMid, 0, 0x070708], [cFront, 0.07, 0x0a0a0b]].forEach(([c, dz, em]) => {
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, W), new THREE.MeshStandardMaterial({ map: t, bumpMap: bump, bumpScale: 2.2, alphaTest: 0.5, roughness: 1, metalness: 0, emissive: em, emissiveMap: t, emissiveIntensity: 0.9, side: THREE.DoubleSide }));
    m.position.set(0, W / 2, dz); group.add(m);
  });
  group.rotation.y = -Math.PI / 2; group.position.set(TREE_B.x, 0, TREE_B.z); world.add(group);
  addCollider(group.position.x - 0.5, group.position.x + 0.5, group.position.z + 0.15 - 0.5, group.position.z + 0.15 + 0.5);
  spot(TREE_B.x - 7.1, rb.h - 0.6, TREE_B.z, TREE_B.x - 2.6, 3.2, TREE_B.z, 0xc2d4ff, 300, Math.PI / 4, 0.8);      // 나무를 비추는 빛 (종이 결이 보이게)
}

// 방 왼쪽(북쪽 벽 쪽): 종이로 오린 강아지와 고양이 (그림 그대로 잘라낸 얇은 종이 + 겹쳐 붙인 두께 + 그림자)
{
  const rb = RB.B;
  function paperCut(url, wd, ht, x, z, faceX, faceZ) {
    loadTex(url, t => {
      if (!t) return;
      const grp = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 1.2, alphaTest: 0.5, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.32, side: THREE.DoubleSide });   // 뒤·옆에서도 보이도록 자체 밝기
      for (const dz of [-0.025, 0, 0.025]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(wd, ht), mat); m.position.set(0, ht / 2 + 0.02, dz); grp.add(m); }   // 종이 3장 겹침 = 옆에서 봐도 두께가 보임
      const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * ht / wd); const g = c.getContext('2d');
      g.filter = 'blur(6px) brightness(0)'; g.drawImage(t.image, 10, 10, c.width - 20, c.height - 20);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(wd * 1.04, ht * 1.04), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.FrontSide }));
      sh.position.set(0.05, ht / 2 - 0.02, -0.07); grp.add(sh);
      grp.position.set(x, 0, z); grp.rotation.y = Math.atan2(faceX - x, faceZ - z); world.add(grp); animCbs.push(() => { grp.visible = !aerial?.screen; });   // 휴대폰에서 영상을 크게 볼 때는 가리지 않게 숨김
      addCollider(x - wd * 0.3, x + wd * 0.3, z - wd * 0.3, z + wd * 0.3);
    });
  }
  paperCut('./assets/objects/dog.png?v=4', 2.1, 1.81, rb.x1 + 5.1, rb.z1 + 3.6, rb.x1 - 1.1, rb.z1 + 9.4);
  paperCut('./assets/objects/cat.png?v=4', 1.25, 1.32, rb.x1 + 2.3, rb.z1 + 3.2, rb.x1 + 0.2, rb.z1 + 9.2);
  spot(rb.x1 + 4.1, 6.2, rb.z1 + 6.2, rb.x1 + 4.1, 0.9, rb.z1 + 2.1, 0xfff1dc, 260, Math.PI / 5, 0.7);
}

// 문 위 표지판 + 문턱 빛
function sign(room, color, x, y, z, yaw) {
  const rc = CONFIG.rooms[room];
  const p = basicPlane(4.8, 1.55, cardTexture(4.8, 1.55, [{ text: roomName(rc), size: (rc.title || '').length > 12 ? 66 : 92, color, weight: 700, gap: 6 }, { text: rc.artist, size: 54, color: '#e4e1d8' }], { bg: 'rgba(0,0,0,0)', ppm: 200, pad: 10, vcenter: true }), { transparent: true });
  p.position.set(x, y - 0.2, z); p.rotation.y = yaw; p.scale.setScalar(0.65); world.add(p);
}
sign('A', '#e0584d', -9.78, 4.45, -5, Math.PI / 2);
sign('C', '#8fa8ff', -9.78, 4.45, 5, Math.PI / 2);
sign('B', '#3fb8b0', 9.78, 4.45, -5, -Math.PI / 2);
sign('D', '#b4b6be', 9.78, 4.45, 5, -Math.PI / 2);

// 로비 입구 벽(남쪽) 설명문: 출입구 오른편에 흰 글씨 (클릭하면 크게)
(CONFIG.hall.entryTexts || []).forEach(t => {
  const W = t.w || 6.4, Hh = t.h || 3.4, fs = t.size || 40;
  const p = basicPlane(W, Hh, cardTexture(W, Hh, [
    { text: t.title, size: 50, color: '#ffffff', weight: 700, gap: 8 }, { text: t.sub, size: fs < 36 ? 30 : 36, color: '#ffffff', gap: 36 },
    ...t.lines.map(x => ({ text: x, size: fs, color: '#f1efe9', gap: fs * 0.6, balance: true }))], { bg: 'rgba(0,0,0,0)', ppm: 220, padX: 20, align: 'left', vcenter: true }), { transparent: true, side: THREE.FrontSide });
  p.position.set(-6, 0.7 + Hh / 2, 10 - T / 2 - 0.02); p.rotation.y = Math.PI; world.add(p);
  registerPick(p, 'work', { img: '', title: t.title, text: [t.sub, ...t.lines].join('\n\n') });
});

// 작품 지침 벽: 로비 입구 왼편(남쪽 벽). 북서울미술관에서 본 지침 벽처럼 무지개색 글씨 (배경판 없이 벽에 바로)
if (CONFIG.hall.guide) {
  const G = CONFIG.hall.guide, W = 5.4, H = 4.0, PPM = 260, c = document.createElement('canvas'); c.width = W * PPM; c.height = H * PPM; const g = c.getContext('2d');
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  let fs = 66; g.font = `700 ${fs}px ${FONT}`; while (g.measureText(G.title).width > c.width - 120) g.font = `700 ${--fs}px ${FONT}`;
  const tw = g.measureText(G.title).width, x0 = (c.width - tw) / 2, gr = g.createLinearGradient(x0, 0, x0 + tw, 0); G.colors.forEach((q, i) => gr.addColorStop(i / (G.colors.length - 1), q));
  g.fillStyle = gr; g.fillText(G.title, x0, 150);
  g.textAlign = 'center'; g.fillStyle = '#f1efe9'; g.font = `400 36px ${FONT}`; g.fillText(G.titleEn, c.width / 2, 208);
  g.textAlign = 'left'; let y = 325;
  G.steps.forEach(([ko, en], i) => {
    g.fillStyle = G.stepColors[i % G.stepColors.length]; g.fillRect(170, y - 20, 11, 11); g.font = `700 37px ${FONT}`; g.fillText(ko, 200, y);
    g.fillStyle = '#e4e1d8'; g.font = `400 27px ${FONT}`; g.fillText(en, 200, y + 40); y += 112;
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
  const z = 10 - T / 2, GX = 5.2;   // 입구(폭 4m) 바로 옆
  const p = basicPlane(W, H, tex, { transparent: true, side: THREE.FrontSide }); p.position.set(GX, 0.55 + H / 2, z - 0.02); p.rotation.y = Math.PI; world.add(p);
  registerPick(p, 'work', { img: '', title: G.title, text: [G.titleEn, ...G.steps.map(q => q.join('\n'))].join('\n\n') });
}

// ---------------------------------------------------------------- 전시실 작품(영상/이미지)
const videos = [];
let roomBVideo = null;
// 영상 미리 받기: 접속하자마자 파일을 통째로 받아 메모리에서 재생 (재생 중에는 인터넷이 느려도 끊기지 않음)
// 받는 순서 = order. 아직 차례가 안 온 방에 먼저 들어가면 그 방 영상을 바로 받기 시작
const clips = new Map();
function preloadVideo(v, src, order) { clips.set(v, { v, src, order, started: false, ready: false, want: false, pct: 0 }); }
async function fetchClip(c) {
  if (c.started) return; c.started = true;
  if (IS_MOBILE) { c.v.preload = 'metadata'; c.v.src = c.src; c.v.load(); c.ready = true; return; }   // 휴대폰: 통째로 받지 않고 바로 스트리밍 (메모리·데이터 절약)
  let url = c.src;   // 받기에 실패하면 바로 스트리밍
  try {
    const r = await fetch(c.src); if (!r.ok) throw 0;
    const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) c.pct = Math.min(99, Math.floor(got / total * 100)); }
    url = URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
  } catch { }
  c.v.src = url; c.v.load(); c.ready = true;
  if (c.want) { c.want = false; c.play ? c.play() : c.v.play().catch(() => { }); }
}
let restDone; const restReady = new Promise(r => { restDone = r; });
setTimeout(async () => {
  if (IS_MOBILE) return;   // 휴대폰은 입장할 때 연결만 해 두고 볼 때 스트리밍
  await restReady;   // 첫 화면과 물건이 먼저, 영상은 그다음 (방에 먼저 들어가면 그 방 영상은 바로 받음)
  for (const c of [...clips.values()].sort((a, b) => a.order - b.order)) await fetchClip(c);
}, 0);
const loadNote = document.createElement('div');
loadNote.style.cssText = 'position:fixed;left:50%;bottom:14vh;transform:translateX(-50%);z-index:10;padding:8px 18px;background:rgba(12,12,14,.8);color:#fff;font-size:15px;pointer-events:none;display:none';
document.body.appendChild(loadNote);
// 화면을 빛기둥보다 나중에 그려, 어느 각도에서 봐도 영상 위에 빛이 겹쳐 보이지 않게 함
function overBeams(...ms) { ms.forEach((m, i) => { m.material.transparent = true; m.renderOrder = 3 + i; }); }
function playIcon(size) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = 'rgba(12,12,14,.65)'; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(104, 78); g.lineTo(104, 178); g.lineTo(188, 128); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return basicPlane(size, size, t, { transparent: true, depthWrite: false });
}
for (const [k, r] of Object.entries(RB)) {
  const rc = CONFIG.rooms[k];
  const east = r.far === 'E';
  const wx = east ? r.x2 - T / 2 - 0.02 : r.x1 + T / 2 + 0.02;
  const yaw = east ? -Math.PI / 2 : Math.PI / 2;
  const cz = (r.z1 + r.z2) / 2;
  const n = Math.max(1, rc.works.length);
  const w = k === 'A' ? rc.screenW || 6.0 : (n === 1 ? 4.8 : 3.9) * (rc.ratio[0] / rc.ratio[1] > 1.5 ? 1 : 0.78);
  const h = w * rc.ratio[1] / rc.ratio[0], by = Math.max(0.7, 2.66 - h / 2);   // 화면 아랫변 높이: 커져도 가운데가 눈높이 근처에 오게
  for (let i = 0; i < n; i++) {
    const wk = rc.works[i];
    const zc = n === 1 ? cz : cz + (i === 0 ? -2.5 : 2.5);
    if (rc.custom) continue;
    const label = `${rc.title || '제목 미정'}${n > 1 ? ' ' + (i + 1) : ''} · ${rc.ratio[0]}:${rc.ratio[1]}\n작품 자리`;
    const ph = cardTexture(w, h, [{ text: label, size: Math.round(h * 36), color: '#9aa3b4', weight: 300 }], { bg: '#1b1f27', border: '#3b4252', ppm: 200, pad: h * 200 * 0.28 });
    const m = basicPlane(w, h, ph); m.position.set(wx, by + h / 2, zc); m.rotation.y = yaw; world.add(m);
    if (k === 'A') { const bz = basicPlane(w + 0.16, h + 0.16, null, { color: 0x050505 }); bz.position.set(wx + (east ? 0.008 : -0.008), by + h / 2, zc); bz.rotation.y = yaw; world.add(bz); }
    if (wk && wk.src) {
      if (/\.(mp4|webm|mov)$/i.test(wk.src)) {
        const v = document.createElement('video'); v.loop = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; preloadVideo(v, wk.src, 4);
        const vt = new THREE.VideoTexture(v); vt.colorSpace = THREE.SRGBColorSpace;
        m.material.map = vt; m.material.needsUpdate = true;
        if (k === 'A') {   // 권은영 방: 클릭해야 재생, 끝나면 멈춤
          v.loop = false;
          loadTex('./assets/rooms/A/poster.jpg', t => {   // 영상 첫 장면이 검어서, 멈춰 있을 땐 대표 장면을 보여 줌
            if (!t) return; const show = map => { m.material.map = map; m.material.needsUpdate = true; };
            v.addEventListener('playing', () => show(vt)); v.addEventListener('ended', () => show(t)); if (v.paused) show(t);
          });
          const ui = playIcon(1.0); ui.position.set(wx + (east ? -0.02 : 0.02), by + h / 2, zc); ui.rotation.y = yaw; world.add(ui); overBeams(m, ui);
          m.userData.kind = 'video'; m.userData.video = v; pickables.push(m); videos.push({ v, room: r, manual: true, ui });
        } else videos.push({ v, room: r });
      } else {
        loadTex(wk.src, t => { if (!t) return; m.material.map = t; m.material.needsUpdate = true; registerPick(m, 'work', { img: wk.src, title: wk.title || '', text: '' }); });
      }
    }
  }
}

// 권은영·한유지·장태원 방 설명문: 《제목》, 연도 / 매체·길이 / 본문 (흰 글씨, 위에 띠 조명, 클릭하면 크게)
function statementPanel(st, W, fs, x, cy, z, yaw, top = 10, gap = 76) {   // top: 띠 조명과 제목 사이, gap: 매체 줄과 본문 사이
  const PPM = 220, c = document.createElement('canvas'); c.width = Math.round(W * PPM);
  let g = c.getContext('2d'); g.font = `400 ${fs}px ${FONT}`;
  const paras = st.paragraphs.map(p => wordLines(g, p, c.width - 40));
  const textH = top + 82 + gap + paras.reduce((a, l) => a + l.length * fs * 1.4 + fs * 0.8, 0);
  c.height = Math.ceil(textH + 10); g = c.getContext('2d'); g.textBaseline = 'top'; g.fillStyle = '#ffffff';
  let y = top;
  g.font = `700 60px ${FONT}`; g.fillText(st.title, 20, y); y += 82;
  g.font = `400 30px ${FONT}`; g.fillText(st.sub, 20, y); y += gap;
  g.font = `400 ${fs}px ${FONT}`;
  for (const lines of paras) { for (const ln of lines) { g.fillText(ln, 20, y); y += fs * 1.4; } y += fs * 0.8; }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANISO;
  const H = c.height / PPM, grp = new THREE.Group(); grp.position.set(x, cy, z); grp.rotation.y = yaw; world.add(grp);
  const m = basicPlane(W, H, tex, { transparent: true, depthWrite: false, side: THREE.FrontSide }); grp.add(m);
  registerPick(m, 'work', { img: '', title: st.title, text: [st.sub, ...st.paragraphs].join('\n\n') });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(W, 0.09, 0.14), std(0x14151a, 0.5)); bar.position.set(0, H / 2 + 0.22, 0.05); grp.add(bar);
  const lit = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.02, 0.05), new THREE.MeshBasicMaterial({ color: 0xfff6e6, toneMapped: false })); lit.position.set(0, H / 2 + 0.17, 0.08); grp.add(lit);
}
{ const rm = RB.A; statementPanel(CONFIG.rooms.A.statement, 7.0, 34, (rm.x1 + rm.x2) / 2, 2.5, rm.z1 + T / 2 + 0.02, 0, 70, 140); }      // 권은영: 옆 벽
statementPanel(CONFIG.rooms.B.statement, 5.4, 38, RB.B.x2 - T / 2 - 0.03, 3.5, -9.0, -Math.PI / 2, 70, 140);                         // 한유지: 나무 왼쪽 벽
{ const rm = RB.D; statementPanel(CONFIG.rooms.D.statement, 5.8, 36, (rm.x1 + rm.x2) / 2 - 1.2, 2.5, rm.z1 + T / 2 + 0.27, 0); }   // 장태원: 왼쪽 커튼 앞

// 한유지 방: 천장에 매달린 종이질감 회색 구름 (조금만)
{
  const rb = RB.B, H = rb.h;
  let seed = 5; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const bc = document.createElement('canvas'); bc.width = bc.height = 256; const bg = bc.getContext('2d'), bd = bg.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const v = 90 + Math.random() * 110; bd.data[i * 4] = bd.data[i * 4 + 1] = bd.data[i * 4 + 2] = v; bd.data[i * 4 + 3] = 255; } bg.putImageData(bd, 0, 0);
  const bump = new THREE.CanvasTexture(bc); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(2, 2);
  function cloudTex(col) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = col;
    g.beginPath(); g.moveTo(40, 190);
    const bumps = [[90, 150, 60], [170, 105, 78], [260, 85, 84], [350, 110, 72], [430, 150, 56]];
    for (const [x, y, r] of bumps) g.arc(x, y, r, 0, 6.3);
    g.fill(); g.fillRect(40, 140, 430, 52);                    // 평평한 바닥
    g.beginPath(); for (const [x, y, r] of bumps) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.3); } g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const tones = ['#9a9da3', '#7d8086', '#63666c'];
  const spots = [[6.7, -2.4, 3.0, 0.4], [6.6, 2.5, 2.6, -0.6]];   // x, z(방 중심 기준), 폭, 회전
  const cx = (rb.x1 + rb.x2) / 2, cz = (rb.z1 + rb.z2) / 2;
  spots.forEach(([dx, dz, w, rot], k) => {
    tones.forEach((col, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w * (1 - i * 0.12), w * 0.5 * (1 - i * 0.12)), new THREE.MeshStandardMaterial({ map: cloudTex(col), bumpMap: bump, bumpScale: 2, alphaTest: 0.5, roughness: 1, emissive: 0x2a2c30, emissiveMap: cloudTex(col), emissiveIntensity: 0.7, side: THREE.DoubleSide }));
      m.rotation.x = Math.PI / 2; m.rotation.z = rot; m.position.set(cx + dx + i * 0.1, H - 0.35 - i * 0.14, cz + dz + i * 0.08); world.add(m);
    });
  });
}

// 장태원 방 <시선의 틈>: 검은 커튼(정면·양옆) · 격자 천장 프레임 · 작품 양옆 스포트(빛기둥) ·
//   왼쪽 바닥 = 웅덩이의 잔물결, 오른쪽 바닥 = 블라인드 틈으로 들어온 빛 · 정면 벽 가운데 미디어아트
{
  const rd = RB.D, zc = (rd.z1 + rd.z2) / 2;
  const NX = rd.x1 + 0.2, FX = rd.x2 - T / 2 - 0.12;            // 서쪽(입구) 쪽 시작 / 정면(동쪽) 커튼 위치
  const NZ = rd.z1 + T / 2 + 0.12, SZ = rd.z2 - T / 2 - 0.12;    // 북쪽·남쪽 커튼 위치
  const CH = ROOM_H - 0.12;
  // ---- 검은 커튼 (주름): 정면 + 양옆
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.9, side: THREE.DoubleSide });
  const mkCurtain = (len, folds, amp, phase) => {
    const g = new THREE.PlaneGeometry(len, CH, Math.round(folds * 8), 4), pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i); pa.setZ(i, Math.sin(x / len * folds * Math.PI * 2 + phase) * amp + Math.sin(x * 7.3 + phase * 2) * amp * 0.25); }
    g.computeVertexNormals(); return new THREE.Mesh(g, cloth);
  };
  { const len = NZ < SZ ? (rd.x2 - T / 2) - NX : 0;
    const n = mkCurtain(len, len / 0.38, 0.09, 0.3); n.position.set(NX + len / 2, CH / 2, NZ); world.add(n);                         // 북쪽 (면이 +z 쪽을 봄)
    const s = mkCurtain(len, len / 0.38, 0.09, 1.9); s.rotation.y = Math.PI; s.position.set(NX + len / 2, CH / 2, SZ); world.add(s);   // 남쪽
    const lz = SZ - NZ, f = mkCurtain(lz, lz / 0.38, 0.09, 0.9); f.rotation.y = -Math.PI / 2; f.position.set(FX, CH / 2, zc); world.add(f); }   // 정면(동쪽)
  // ---- 천장: 격자 프레임
  { const bm = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.85 }), BY = ROOM_H - 0.17, W = rd.x2 - rd.x1, D = rd.z2 - rd.z1;
    for (let i = 0; i <= 8; i++) { const x = rd.x1 + 0.2 + i * (W - 0.4) / 8; const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, D), bm); b.position.set(x, BY, zc); world.add(b); }
    for (let j = 0; j <= 7; j++) { const z = rd.z1 + 0.2 + j * (D - 0.4) / 7; const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, 0.14), bm); b.position.set((rd.x1 + rd.x2) / 2, BY - 0.02, z); world.add(b); } }
  // ---- 입구 주변 간접조명: 문틀 뒤에서 빛이 벽으로 번짐
  for (const side of [1, -1]) {   // 1 = 방 안쪽 면, -1 = 홀 쪽 면
    const IX = rd.x1 + side * (T / 2 + 0.012), DZ1 = 3, DZ2 = 7, H = DOOR_H, col = 0xffe2bd;
    const gc = document.createElement('canvas'); gc.width = 4; gc.height = 128; const gg = gc.getContext('2d'), gl = gg.createLinearGradient(0, 0, 0, 128);
    gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(0.6, 'rgba(255,255,255,.28)'); gl.addColorStop(1, 'rgba(255,255,255,1)'); gg.fillStyle = gl; gg.fillRect(0, 0, 4, 128);
    const gm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const sm = new THREE.MeshBasicMaterial({ color: 0x7d7060, fog: false });
    const glow = (len, wd, z, y, roll) => { const g = new THREE.Group(); g.position.set(IX, y, z); g.rotation.y = Math.PI / 2; const m = new THREE.Mesh(new THREE.PlaneGeometry(len, wd), gm); m.rotation.z = roll; g.add(m); world.add(g); };
    const strip = (y, z, h, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, w), sm); m.position.set(IX + side * 0.02, y, z); world.add(m); };
    // 띠 바깥쪽으로 옅어지는 빛 (위, 왼쪽, 오른쪽)
    const TG = side > 0 ? 1.1 : 0.55;
    glow(DZ2 - DZ1 + 0.3, TG, (DZ1 + DZ2) / 2, H + 0.15 + TG / 2, 0);
    glow(H + 0.15, 1.0, DZ1 - 0.65, (H + 0.15) / 2, -Math.PI / 2);
    glow(H + 0.15, 1.0, DZ2 + 0.65, (H + 0.15) / 2, Math.PI / 2);
    strip(H + 0.12, (DZ1 + DZ2) / 2, 0.05, DZ2 - DZ1 + 0.34);
    strip((H + 0.12) / 2, DZ1 - 0.12, H + 0.12, 0.05); strip((H + 0.12) / 2, DZ2 + 0.12, H + 0.12, 0.05);
    point(rd.x1 + side * 1.2, 3.4, (DZ1 + DZ2) / 2, col, side > 0 ? 10 : 3, side > 0 ? 5.5 : 4);
  }
  // ---- 작품 양옆 조명: 스포트 + 보이는 빛기둥
  const SZ_ = Math.min(4.45, (CONFIG.rooms.D.screenW || 6.4) / 2 + 0.95), FIX = [[19.4, 5.3, zc - SZ_], [19.4, 5.3, zc + SZ_]];   // 조명 위치(작품 양옆, 화면 폭에 맞춰 바깥으로)
  const ac = document.createElement('canvas'); ac.width = 4; ac.height = 128; const ag = ac.getContext('2d'); const agr = ag.createLinearGradient(0, 0, 0, 128); agr.addColorStop(0, '#ffffff'); agr.addColorStop(0.7, '#555555'); agr.addColorStop(1, '#000000'); ag.fillStyle = agr; ag.fillRect(0, 0, 4, 128);
  const aMap = new THREE.CanvasTexture(ac);
  for (const [fx, fy, fz] of FIX) {
    const tgt = new THREE.Vector3(FX - 0.2, 0.0, fz), org = new THREE.Vector3(fx, fy, fz), dir = tgt.clone().sub(org), L = dir.length();
    spot(fx, fy, fz, tgt.x, 1.2, tgt.z, 0xe6ecf4, 330, 0.14, 0.75);
    const bg = new THREE.CylinderGeometry(0.04, L * 0.12, L, 40, 1, true); bg.translate(0, -L / 2, 0);
    const beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xdfe8f2, alphaMap: aMap, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.copy(org); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize()); world.add(beam);
    const fxm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 20), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.6 })); fxm.position.set(fx, ROOM_H - 0.32, fz); world.add(fxm);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); lens.rotation.x = Math.PI / 2; lens.position.set(fx, ROOM_H - 0.395, fz); world.add(lens);
  }
  // ---- 바닥 문양 (왼쪽 = 북쪽): 웅덩이의 잔물결
  const RX = 16.6, RZ = zc - 2.95, add = (map, op) => new THREE.MeshBasicMaterial({ map: map || null, color: 0xdfe6ee, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const rings = [];
  for (const r of [0.38, 0.85, 1.4]) { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 96), add(null, 0.75)); m.rotation.x = -Math.PI / 2; m.position.set(RX, 0.016, RZ); world.add(m); }
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 96), add(null, 0)); m.rotation.x = -Math.PI / 2; m.position.set(RX, 0.018, RZ); world.add(m); rings.push(m); }   // 퍼져 나가는 물결
  { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 60); rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(0.25, 'rgba(255,255,255,.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(64, 38); g.bezierCurveTo(68, 52, 78, 60, 78, 70); g.arc(64, 70, 14, 0, Math.PI); g.bezierCurveTo(50, 60, 60, 52, 64, 38); g.fill();   // 물방울
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), add(new THREE.CanvasTexture(c), 0.95)); d.rotation.x = -Math.PI / 2; d.position.set(RX, 0.02, RZ); world.add(d); }
  // ---- 바닥 문양 (오른쪽 = 남쪽): 블라인드 틈으로 들어온 빛
  const BX = 16.9, BZ = zc + 3.05;
  const blindTex = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 384; const g = c.getContext('2d'); g.filter = 'blur(7px)'; g.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) { const y = 50 + i * 85; g.beginPath(); g.moveTo(40, y + 34); g.lineTo(470, y - 34); g.lineTo(470, y + 4); g.lineTo(40, y + 62); g.closePath(); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const blind = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 3.0), add(blindTex, 0.5)); blind.rotation.x = -Math.PI / 2; blind.rotation.z = -0.25; blind.position.set(BX, 0.017, BZ); world.add(blind);
  // ---- 바닥 문양을 비추는 천장 조명: 조명기 + 빛기둥이 문양 위로 내려옴
  for (const [px, pz, rad] of [[RX, RZ, 1.55], [BX, BZ, 1.75]]) {
    const hy = ROOM_H - 0.4;
    spot(px, hy, pz, px, 0, pz, 0xe6ecf4, 120, Math.atan(rad / hy), 0.55);
    const cg = new THREE.CylinderGeometry(0.07, rad * 0.85, hy, 48, 1, true); cg.translate(0, -hy / 2, 0);
    const beam = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xdfe8f2, alphaMap: aMap, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.set(px, hy, pz); world.add(beam);
    const fxm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 20), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.6 })); fxm.position.set(px, ROOM_H - 0.32, pz); world.add(fxm);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); lens.rotation.x = Math.PI / 2; lens.position.set(px, ROOM_H - 0.395, pz); world.add(lens);
  }
  animCbs.push((dt, tt) => {
    rings.forEach((m, i) => { const p = ((tt / 4.5) + i / 3) % 1, s = 0.3 + p * 1.5; m.scale.set(s, s, 1); m.material.opacity = 0.85 * Math.sin(Math.PI * Math.min(1, p * 1.25)) * (1 - p); });
    blind.material.opacity = 0.62 + Math.sin(tt * 0.5) * 0.09;
  });
}


// 한유지 방: 오른쪽 벽의 창 — 영상이 창 밖 풍경처럼 보임 (클릭해야 재생, 반복 없음, 나갔다 들어오면 처음부터)
{
  const wk = CONFIG.rooms.B.works[0];
  if (wk && wk.src) {
    const rb = RB.B, ww = WIN.x2 - WIN.x1, wh = WIN.y2 - WIN.y1, cx = (WIN.x1 + WIN.x2) / 2, cy = (WIN.y1 + WIN.y2) / 2;
    const v = document.createElement('video'); v.loop = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    const vt = new THREE.VideoTexture(v); vt.colorSpace = THREE.SRGBColorSpace; vt.minFilter = THREE.LinearFilter; vt.generateMipmaps = false;
    const scr = basicPlane(ww, wh, vt, { side: THREE.FrontSide }); scr.rotation.y = Math.PI; scr.position.set(cx, cy, -T / 2 - 0.012); world.add(scr);   // 벽면에 바로 붙임
    const START = 0;   // 미리보기·재생 모두 영상 0초 장면부터
    v.loop = false; v.addEventListener('ended', () => { v.currentTime = START; if (roomBVideo) roomBVideo.shown = false; });   // 반복 없음: 대표 장면 + ▶ 로 돌아감
    v.addEventListener('loadedmetadata', () => { if (v.paused) v.currentTime = START; });
    // 클릭해서 재생: 멈춰 있을 때 창 위에 ▶ 아이콘
    const ui = new THREE.Group(); ui.position.set(cx, cy, -T / 2 - 0.03); ui.rotation.y = Math.PI; world.add(ui);
    const ic = document.createElement('canvas'); ic.width = ic.height = 256; const g = ic.getContext('2d');
    g.fillStyle = 'rgba(12,12,14,.68)'; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(104, 78); g.lineTo(104, 178); g.lineTo(188, 128); g.closePath(); g.fill();
    const it = new THREE.CanvasTexture(ic); it.colorSpace = THREE.SRGBColorSpace;
    ui.add(basicPlane(1.3, 1.3, it, { transparent: true, depthWrite: false }));
    scr.userData.kind = 'video'; scr.userData.video = v; pickables.push(scr);
    const VB = { v, room: rb, restart: true, start: START, ui }; roomBVideo = VB; videos.push(VB);
    // 영상이 실제로 움직이기 전까지는 대표 장면을 보여줌 (흰 종이 화면·로딩 중 빈 화면 방지)
    const poster = basicPlane(ww, wh, null, { color: 0x222222, side: THREE.FrontSide }); poster.rotation.y = Math.PI; poster.position.set(cx, cy, -T / 2 - 0.02); world.add(poster);
    loadTex('./assets/rooms/B/poster.jpg?v=2', t => { if (t) { poster.material.map = t; poster.material.color.set(0xffffff); poster.material.needsUpdate = true; } });
    const lc = document.createElement('canvas'); lc.width = 512; lc.height = 96; const lg = lc.getContext('2d');
    const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace;
    let shownText = '';
    const say = t => { if (t === shownText) return; shownText = t; lg.clearRect(0, 0, 512, 96); lg.fillStyle = 'rgba(12,12,14,.75)'; lg.fillRect(0, 0, 512, 96); lg.fillStyle = '#fff'; lg.font = `700 40px ${FONT}`; lg.textAlign = 'center'; lg.textBaseline = 'middle'; lg.fillText(t, 256, 50); lt.needsUpdate = true; };
    const loading = basicPlane(2.4, 0.45, lt, { transparent: true, depthWrite: false }); loading.rotation.y = Math.PI; loading.position.set(cx, cy - 1.3, -T / 2 - 0.04); world.add(loading);
    const play = () => { v.volume = soundOn ? Math.min(1, SET.vol / 50) : 0; v.play().catch(e => { VB.fail = e.name; }); };
    preloadVideo(v, wk.src, 3); const clip = clips.get(v); clip.play = play;
    // 클릭: 다 받았으면 바로 재생, 받는 중이면 진행률을 보여주고 끝나는 즉시 재생
    VB.toggle = () => { VB.fail = ''; v.muted = false; stuck = 0; if (!clip.ready) clip.want = true; else if (v.paused) play(); else v.pause(); };
    let last = -1, still = 0, stuck = 0;
    animCbs.push(dt => {
      if (!VB.in) { VB.shown = false; } else if (!v.paused && !v.seeking && v.currentTime > START + 0.15) VB.shown = true;
      poster.visible = !VB.shown; ui.visible = v.paused && !clip.want;
      // 재생 중인데 시간이 3초 넘게 그대로면: ① 소리 장치 문제일 수 있어 소리 없이 다시 재생 ② 그래도 멈추면 상태를 화면에 표시
      still = !v.paused && v.currentTime === last ? still + dt : 0; last = v.currentTime;
      if (still > 3 && stuck === 0) { stuck = 1; still = 0; v.muted = true; v.pause(); play(); }
      else if (still > 3) stuck = 2;
      if (!v.paused && still === 0 && stuck === 2) stuck = 1;
      const err = VB.fail || (v.error && `오류 ${v.error.code}`);
      const note = clip.want ? `불러오는 중… ${clip.pct}%` : err ? `재생 실패: ${err}` : stuck === 2 ? `멈춤 ${v.readyState}-${v.networkState}-${v.currentTime.toFixed(1)}` : !v.paused && (!VB.shown || v.readyState < 3) ? '불러오는 중…' : !v.paused && v.muted ? '소리 없이 재생 중' : '';
      loading.visible = !!note; if (note) say(note);
    });
  }
}

// 한유지 방 숲 창: 창 너머에 종이를 겹쳐 오린 숲(달·먼 산·숲·호수·사슴·개구리)
{
  const { x1, x2, y1, y2 } = FWIN, cx = (x1 + x2) / 2;
  let sd = 77; const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t; };
  const flatM = (t, o = {}) => new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.04, fog: false, side: THREE.DoubleSide, ...o });
  const layer = (t, wd, ht, px, py, pz, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(wd, ht), flatM(t, o)); m.position.set(px, py, pz); world.add(m); return m; };
  // 창 뒤 상자(어느 각도에서 봐도 바깥 허공이 보이지 않게)
  const boxM = new THREE.MeshBasicMaterial({ color: 0x16283a, side: THREE.BackSide, fog: false });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1 + 4, 7.4, 4.3), boxM); shell.position.set(cx, 3.2, -14.32); world.add(shell);
  // 저녁 하늘 + 달
  layer(tex(1024, 576, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#24466e'); gr.addColorStop(0.55, '#5d7fa2'); gr.addColorStop(0.8, '#d0a58c'); gr.addColorStop(1, '#e8c39a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const mg = g.createRadialGradient(760, 120, 10, 760, 120, 110); mg.addColorStop(0, 'rgba(255,246,214,.7)'); mg.addColorStop(1, 'rgba(255,246,214,0)'); g.fillStyle = mg; g.fillRect(640, 0, 240, 240);
    g.fillStyle = '#f6ecc9'; g.beginPath(); g.arc(760, 120, 38, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 60; i++) g.fillRect(rn() * w, rn() * h * 0.35, 2.5, 2.5);
  }), x2 - x1 + 4, 6.6, cx, 3.4, -16.35);
  // 먼 산 두 겹
  const ridge = (col, base, amp) => tex(1024, 512, (g, w, h) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); let y = base; for (let px = 0; px <= w; px += 64) { y = base + (rn() - 0.5) * amp; g.lineTo(px, y); } g.lineTo(w, h); g.fill(); });
  layer(ridge('#51708c', 190, 150), x2 - x1 + 3.6, 4.6, cx, 2.3, -16.0);
  layer(ridge('#38586c', 270, 110), x2 - x1 + 3.4, 4.6, cx, 2.1, -15.65);
  // 호숫가 건너 침엽수 띠
  const pine = (g, px, by, s, col) => { g.fillStyle = col; for (let k = 0; k < 4; k++) { const yy = by - s * 0.25 * k, ww = s * (0.34 - k * 0.055); g.beginPath(); g.moveTo(px - ww, yy); g.lineTo(px, yy - s * 0.42); g.lineTo(px + ww, yy); g.fill(); } g.fillRect(px - s * 0.03, by, s * 0.06, s * 0.14); };
  layer(tex(2048, 512, (g, w, h) => { for (let i = 0; i < 90; i++) pine(g, rn() * w, 400 + rn() * 40, 110 + rn() * 130, rn() < 0.5 ? '#24463f' : '#2d5348'); g.fillStyle = '#24463f'; g.fillRect(0, 420, w, 92); }), x2 - x1 + 3.2, 2.8, cx, 2.35, -15.25);
  // 호수: 뒤로 갈수록 올라가게 기울여 창에서 잘 보이게
  const LZ0 = -12.2, LZ1 = -15.2, LY0 = 0.45, LY1 = 1.55;
  const lakeY = z => LY0 + (LY1 - LY0) * (LZ0 - z) / (LZ0 - LZ1);
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1 + 3, Math.hypot(LZ0 - LZ1, LY1 - LY0)), flatM(tex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#8ea9b9'); gr.addColorStop(0.4, '#4d7f98'); gr.addColorStop(1, '#2b5670'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(248,232,190,.55)'; for (let i = 0; i < 26; i++) { const ww = 90 - i * 2.4 + rn() * 30; g.fillRect(730 - ww / 2 + (rn() - 0.5) * 30, 14 + i * 15, ww, 4); }
    g.fillStyle = 'rgba(210,232,244,.35)'; for (let i = 0; i < 90; i++) g.fillRect(rn() * w, rn() * h, 20 + rn() * 70, 3);
  })));
  lake.rotation.x = -Math.PI / 2 + Math.atan2(LY1 - LY0, LZ0 - LZ1); lake.position.set(cx, (LY0 + LY1) / 2, (LZ0 + LZ1) / 2); world.add(lake);
  // 사슴 (몸 + 천천히 고개 숙이는 머리)
  const poly = (g, pts) => { g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); g.fill(); };
  const deer = new THREE.Group(); deer.position.set(cx - 1.6, lakeY(-13.7), -13.7); world.add(deer);
  layer(tex(512, 512, g => {
    g.fillStyle = '#a9714a'; g.beginPath(); g.ellipse(230, 270, 140, 78, 0, 0, 6.3); g.fill();
    for (const [lx, bend] of [[120, -10], [165, 8], [300, -6], [340, 12]]) poly(g, [[lx - 16, 290], [lx + 18, 290], [lx + bend + 7, 500], [lx + bend - 8, 500]]);
    poly(g, [[94, 240], [62, 214], [100, 280]]);
    g.fillStyle = '#e9d5b8'; g.beginPath(); g.ellipse(240, 310, 100, 30, 0, 0, 6.3); g.fill(); for (const [a, b] of [[170, 236], [212, 222], [190, 262], [250, 246]]) { g.beginPath(); g.arc(a, b, 7, 0, 6.3); g.fill(); }
  }), 1.7, 1.7, 0, 0.83, 0, undefined);
  const body = world.children[world.children.length - 1]; deer.add(body);
  const neck = new THREE.Group(); neck.position.set(0.3, 0.83, 0.02); deer.add(neck);
  const head = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), flatM(tex(384, 384, g => {
    g.fillStyle = '#a9714a'; poly(g, [[40, 330], [150, 130], [215, 160], [130, 350]]);
    g.beginPath(); g.ellipse(215, 135, 68, 45, 0.35, 0, 6.3); g.fill(); poly(g, [[180, 105], [135, 55], [205, 88]]);
    g.strokeStyle = '#d9c4a0'; g.lineWidth = 11; g.lineCap = 'round'; for (const p of [[[205, 95], [200, 35], [165, 12]], [[200, 55], [235, 22]], [[225, 98], [255, 50], [295, 40]], [[250, 58], [258, 18]]]) { g.beginPath(); p.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); }
    g.fillStyle = '#1d1712'; g.beginPath(); g.arc(230, 128, 7, 0, 6.3); g.fill(); g.beginPath(); g.arc(276, 162, 11, 0, 6.3); g.fill();
  })));
  head.position.set(0.33, 0.36, 0); neck.add(head);
  // 양옆 큰 나무(가장 앞 겹) + 물가 갈대
  const leafy = (g, px, py, r, cols) => { for (let i = 0; i < 70; i++) { g.fillStyle = cols[i % cols.length]; const a = rn() * 6.3, d = Math.sqrt(rn()) * r; g.beginPath(); g.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.8, 26, 15, rn() * 3, 0, 6.3); g.fill(); } };
  const bigTree = tex(512, 1024, (g, w, h) => { g.fillStyle = '#17241f'; poly(g, [[190, h], [225, 300], [262, 300], [300, h]]); g.strokeStyle = '#17241f'; g.lineWidth = 18; for (const [a, b] of [[90, 330], [400, 260], [130, 180], [350, 130]]) { g.beginPath(); g.moveTo(245, 520 - rn() * 120); g.lineTo(a, b); g.stroke(); } for (const [a, b, r] of [[120, 270, 120], [380, 220, 130], [240, 130, 150], [150, 130, 90], [330, 360, 80]]) leafy(g, a, b, r, ['#1d3b30', '#27493a', '#163027']); });
  layer(bigTree, 2.4, 4.8, x1 + 0.15, 2.7, -13.0); layer(bigTree, 2.2, 4.4, x2 - 0.25, 2.4, -13.35).scale.x = -1;
  const reeds = tex(512, 256, (g, w, h) => { g.lineCap = 'round'; for (let i = 0; i < 90; i++) { const px = rn() * w, tl = 70 + rn() * 160; g.strokeStyle = rn() < 0.5 ? '#1f3d30' : '#2f5540'; g.lineWidth = 5; g.beginPath(); g.moveTo(px, h); g.quadraticCurveTo(px + (rn() - 0.5) * 30, h - tl * 0.6, px + (rn() - 0.5) * 70, h - tl); g.stroke(); if (rn() < 0.14) { g.fillStyle = '#6b4a2f'; g.beginPath(); g.ellipse(px, h - tl, 7, 24, 0, 0, 6.3); g.fill(); } } });
  layer(reeds, 3.0, 1.3, x1 + 1.3, 1.05, -12.45); layer(reeds, 2.6, 1.1, x2 - 1.2, 0.95, -12.5);
  // 연잎 위 개구리 (가끔 폴짝)
  const padT = tex(256, 128, g => { g.fillStyle = '#3f7a4a'; g.beginPath(); g.moveTo(128, 64); g.ellipse(128, 64, 120, 56, 0, 0.35, 6.05); g.closePath(); g.fill(); });
  const frogT = tex(256, 192, g => {
    g.fillStyle = '#6fae4e'; g.beginPath(); g.ellipse(128, 130, 82, 52, 0, 0, 6.3); g.fill(); for (const a of [86, 170]) { g.beginPath(); g.arc(a, 76, 30, 0, 6.3); g.fill(); } for (const a of [58, 198]) { g.beginPath(); g.ellipse(a, 164, 44, 20, 0, 0, 6.3); g.fill(); }
    g.fillStyle = '#d8e8a8'; g.beginPath(); g.ellipse(128, 148, 48, 28, 0, 0, 6.3); g.fill();
    for (const a of [86, 170]) { g.fillStyle = '#f7f5e8'; g.beginPath(); g.arc(a, 72, 18, 0, 6.3); g.fill(); g.fillStyle = '#14180f'; g.beginPath(); g.arc(a + 3, 74, 9, 0, 6.3); g.fill(); }
    g.strokeStyle = '#2f5a24'; g.lineWidth = 6; g.beginPath(); g.arc(128, 102, 34, 0.35, 2.8); g.stroke();
  });
  const frogs = [[cx + 0.5, -12.75, 0.58], [cx + 2.5, -13.3, 0.46], [cx - 3.0, -12.85, 0.42]].map(([px, pz, s], i) => {
    const y = lakeY(pz) + 0.03, pad = layer(padT, s * 1.6, s * 0.8, px, y, pz); pad.rotation.x = lake.rotation.x;
    const f = layer(frogT, s, s * 0.75, px, y + s * 0.34, pz + 0.04); return { f, base: f.position.y, ph: i * 2.1 };
  });
  // 비 올 때: 호수 물결과 빗방울
  const rings = Array.from({ length: 14 }, (_, i) => { const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 32), new THREE.MeshBasicMaterial({ color: 0xe6f1fa, transparent: true, opacity: 0, depthWrite: false, fog: false })); m.rotation.x = lake.rotation.x; world.add(m); return { m, px: x1 + 0.6 + rn() * (x2 - x1 - 1.2), pz: -12.6 - rn() * 2.2, ph: i / 14 }; });
  const NR = 160, rp = new Float32Array(NR * 3);
  for (let i = 0; i < NR; i++) { rp[i * 3] = x1 + rn() * (x2 - x1); rp[i * 3 + 1] = 0.5 + rn() * 5; rp[i * 3 + 2] = -12.35 - rn() * 2.6; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.Points(rg, new THREE.PointsMaterial({ color: 0xcfe3f5, size: 0.055, transparent: true, opacity: 0.8, fog: false })); rain.visible = false; rain.frustumCulled = false; world.add(rain);
  // 얇은 나무 창틀 + 창살
  const fm = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.8 }), FW = 0.12;
  const fb = (px, py, sx, sy) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.34), fm); b.position.set(px, py, -11.98); world.add(b); };
  fb(cx, y1 - FW / 2, x2 - x1 + FW * 2, FW); fb(cx, y2 + FW / 2, x2 - x1 + FW * 2, FW); fb(x1 - FW / 2, (y1 + y2) / 2, FW, y2 - y1); fb(x2 + FW / 2, (y1 + y2) / 2, FW, y2 - y1);
  for (const k of [1, 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, y2 - y1, 0.06), fm); b.position.set(x1 + (x2 - x1) * k / 3, (y1 + y2) / 2, -12.05); world.add(b); }
  animCbs.push((dt, tt) => {
    neck.rotation.z = -1.05 * smooth(0.55, 0.75, (tt % 11) / 11) * (1 - smooth(0.88, 1, (tt % 11) / 11));
    for (const fr of frogs) { const p = (tt + fr.ph) % 6.5; fr.f.position.y = fr.base + (p < 0.55 ? Math.sin(p / 0.55 * Math.PI) * 0.32 : 0); }
    const wet = SKYREF.rain || 0; rain.visible = wet > 0.05;
    if (rain.visible) { for (let i = 0; i < NR; i++) { rp[i * 3 + 1] -= 4.5 * dt; if (rp[i * 3 + 1] < lakeY(rp[i * 3 + 2])) rp[i * 3 + 1] = 5.2; } rg.attributes.position.needsUpdate = true; }
    for (const r of rings) { const a = (tt * 0.8 + r.ph) % 1; r.m.visible = wet > 0.05; r.m.position.set(r.px, lakeY(r.pz) + 0.02, r.pz); r.m.scale.setScalar(0.05 + a * 0.28); r.m.material.opacity = 0.7 * wet * (1 - a); }
  });
}

// 한유지 방 배경음(직접 채집한 새소리·자연 소리): 방에 있고 영상이 멈춰 있을 때만, 재생하면 바로 끔
{
  const bg_ = new Audio('assets/rooms/B/ambient.mp3'); bg_.loop = true; bg_.preload = 'auto';
  animCbs.push(() => {
    const VB = roomBVideo; if (!VB) return;
    const want = VB.in && VB.v.paused && soundOn && !paused;
    if (want) { bg_.volume = Math.min(1, SET.vol / 50); if (bg_.paused) bg_.play().catch(() => { }); }
    else if (!bg_.paused) bg_.pause();
  });
}

// 한유지 방: 영상과 같은 날씨(맑음 → 비 → 맑음) + 하늘을 나는 종이 새
{
  const rb = RB.B, VBv = () => roomBVideo;
  const TOP = (rb.h || 9) + 0.2;
  const AREAS = [[11.4, 19.6, -11.7, -8.6], [21.3, 24.4, -10.4, -1.8]];   // [x1, x2, z1, z2] 강아지·고양이 쪽 / 나무 쪽 (창(영상) 앞은 비가 안 내림)
  // 종이 오려붙인 빗방울
  const dc = document.createElement('canvas'); dc.width = dc.height = 64; const dg = dc.getContext('2d');
  dg.fillStyle = '#86aed6'; dg.strokeStyle = '#4b79ab'; dg.lineWidth = 3; dg.beginPath(); dg.moveTo(32, 5); dg.bezierCurveTo(36, 22, 50, 32, 50, 44); dg.arc(32, 44, 18, 0, Math.PI); dg.bezierCurveTo(14, 32, 28, 22, 32, 5); dg.fill(); dg.stroke();
  const dropTex = new THREE.CanvasTexture(dc); dropTex.colorSpace = THREE.SRGBColorSpace;
  const NR = 640, rp = new Float32Array(NR * 3), rv = new Float32Array(NR);
  const rst = (i, top) => { const [ax, bx, az, bz] = AREAS[i % 2]; rp[i * 3] = ax + Math.random() * (bx - ax); rp[i * 3 + 1] = top ? TOP : Math.random() * TOP; rp[i * 3 + 2] = az + Math.random() * (bz - az); rv[i] = 5 + Math.random() * 2.5; };
  for (let i = 0; i < NR; i++) rst(i, false);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.Points(rg, new THREE.PointsMaterial({ map: dropTex, size: 0.2, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, alphaTest: 0.05, fog: false }));
  rain.frustumCulled = false; rain.visible = false; world.add(rain);
  // 나무 밑 물웅덩이 하나: 불규칙한 가장자리 + 어두운 수면 + 비친 빛 + 잔물결
  const PW = 3.3, PL = 5.2, px0 = TREE_B.x - 0.7, pz0 = TREE_B.z - 0.5;
  const puddleTex = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 800; const g = c.getContext('2d');
    const shape = k => {   // 크고 작은 굴곡을 섞은 물가 선
      g.beginPath();
      for (let i = 0; i <= 180; i++) {
        const a = i / 180 * Math.PI * 2, n = 1 + 0.13 * Math.sin(a * 2 + 0.7) + 0.09 * Math.sin(a * 3 + 2.1) + 0.05 * Math.sin(a * 7 + 1.3) + 0.025 * Math.sin(a * 13);
        const x = 256 + Math.cos(a) * 190 * n * k, y = 400 + Math.sin(a) * 300 * n * k;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
    };
    g.filter = 'blur(14px)'; shape(1.04); g.fillStyle = 'rgba(5,14,22,.55)'; g.fill();   // 젖은 바닥 번짐
    g.filter = 'blur(2px)'; shape(0.95);
    const water = g.createLinearGradient(0, 100, 512, 700); water.addColorStop(0, '#3f6a85'); water.addColorStop(0.5, '#1d3a52'); water.addColorStop(1, '#2c536c');
    g.fillStyle = water; g.fill();
    g.save(); shape(0.95); g.clip();
    g.filter = 'blur(16px)';   // 수면에 비친 하늘빛
    for (const [x, y, rx, ry, al] of [[180, 270, 120, 34, 0.55], [330, 470, 90, 22, 0.35], [210, 590, 70, 16, 0.3]]) { g.fillStyle = `rgba(190,220,240,${al})`; g.beginPath(); g.ellipse(x, y, rx, ry, -0.5, 0, 6.3); g.fill(); }
    g.restore();
    g.filter = 'blur(2px)'; shape(0.945); g.strokeStyle = 'rgba(200,228,245,.45)'; g.lineWidth = 4; g.stroke();   // 물가에 맺힌 빛
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t;
  })();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL), new THREE.MeshBasicMaterial({ map: puddleTex, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  water.rotation.x = -Math.PI / 2; water.position.set(px0, 0.025, pz0); world.add(water);
  const ripples = [[-0.4, -1.1], [0.35, 0.2], [-0.25, 1.2], [0.2, -0.3]].map(([dx, dz], i) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 48), new THREE.MeshBasicMaterial({ color: 0xe9f3fb, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(px0 + dx, 0.03, pz0 + dz); world.add(ring); return { ring, ph: i * 0.27 };
  });
  let wRain = 0, wCloud = 0, wPud = 0;
  animCbs.push((dt, tt) => {
    const VB = VBv(); if (!VB) return;
    const inside = !!VB.in, vt = inside ? VB.v.currentTime : -1;
    const tRain = inside ? smooth(31.5, 33.0, vt) * (1 - smooth(36.8, 38.2, vt)) : 0;      // 영상 속 비 장면(약 32~38초)
    const tCloud = inside ? smooth(29.5, 32.5, vt) * (1 - smooth(37.0, 40.5, vt)) : 0;
    const tPud = inside ? smooth(31, 34, vt) * (1 - smooth(52, 54, vt)) : 0;
    const k = 1 - Math.exp(-dt * 3);
    SKYREF.rain = wRain; wRain += (tRain - wRain) * k; wCloud += (tCloud - wCloud) * k; wPud += (tPud - wPud) * k * 0.5;
    const S = SKYREF;
    if (S.skyMat) {   // 흐린 하늘: 푸른 하늘이 회청색으로, 햇빛은 약하게
      S.skyMat.color.setRGB(1 - 0.46 * wCloud, 1 - 0.38 * wCloud, 1 - 0.24 * wCloud);
      S.lights.forEach((l, i) => { l.intensity = S.I[i] * (1 - 0.6 * wCloud); });
      S.beamMat.opacity = S.beamOp * (1 - 0.85 * wCloud);
    }
    rain.visible = wRain > 0.01; rain.material.opacity = Math.min(1, wRain * 1.1);
    if (rain.visible) { for (let i = 0; i < NR; i++) { rp[i * 3 + 1] -= rv[i] * dt; if (rp[i * 3 + 1] < 0) rst(i, true); } rg.attributes.position.needsUpdate = true; }
    water.material.opacity = 0.92 * wPud; water.visible = wPud > 0.01;
    for (const p of ripples) {
      const a = (tt * 0.9 + p.ph) % 1; p.ring.visible = wRain > 0.05; p.ring.scale.setScalar(0.06 + a * 0.5); p.ring.material.opacity = 0.55 * wRain * (1 - a);
    }
  });
  // 종이 새: 나뭇가지에 앉아 있다가 하늘로 날아올라 천장 창 위를 돌고, 비가 오면 나무로 돌아와 앉음
  const bTex = (body, belly, dark) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
    g.fillStyle = dark; g.beginPath(); g.moveTo(58, 86); g.lineTo(6, 112); g.lineTo(16, 80); g.lineTo(60, 74); g.fill();
    g.fillStyle = body; g.beginPath(); g.ellipse(108, 92, 66, 40, 0, 0, 6.3); g.fill(); g.beginPath(); g.arc(172, 66, 30, 0, 6.3); g.fill();
    g.fillStyle = belly; g.beginPath(); g.ellipse(120, 108, 46, 22, 0, 0, 6.3); g.fill();
    g.fillStyle = '#e8a23a'; g.beginPath(); g.moveTo(198, 58); g.lineTo(242, 72); g.lineTo(198, 82); g.fill();
    g.fillStyle = '#16181c'; g.beginPath(); g.arc(183, 58, 5.5, 0, 6.3); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(185, 56, 1.9, 0, 6.3); g.fill();
    g.strokeStyle = '#5a4a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(98, 128); g.lineTo(98, 148); g.moveTo(120, 130); g.lineTo(120, 148); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const wTex = col => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96; const g = c.getContext('2d');
    g.fillStyle = col; g.beginPath(); g.moveTo(120, 28); g.quadraticCurveTo(60, 0, 6, 62); g.quadraticCurveTo(70, 92, 120, 56); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2.5; for (const yy of [38, 48]) { g.beginPath(); g.moveTo(112, yy); g.lineTo(34, yy + 14); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const pm_ = t => new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 1, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, side: THREE.DoubleSide });
  const PERCH = [[-8.2, 6.3], [-6.8, 7.7], [-4.3, 7.3], [-3.0, 5.9], [-5.7, 5.3], [-7.6, 4.8]].map(([pz, py]) => new THREE.Vector3(TREE_B.x - 0.2, py, TREE_B.z + pz + 5.4));
  const occ = new Set();
  const birds = [['#4f8fc7', '#cfe3f4', '#2d6aa3'], ['#d9573f', '#f3c9b8', '#a63a28'], ['#e9b13c', '#fbe6b0', '#b9831a']].map(([bc, bl, dk], i) => {
    const root = new THREE.Group(), flip = new THREE.Group(); root.add(flip);
    const body = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.275), pm_(bTex(bc, bl, dk))); flip.add(body);
    const piv = new THREE.Group(); piv.position.set(-0.022, 0.007, 0.012); flip.add(piv);
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.195), pm_(wTex(dk))); wing.position.set(-0.114, -0.012, 0.002); piv.add(wing);
    root.scale.setScalar(1.9); world.add(root);   // 멀리서도 보이게 크게
    const b = { root, flip, piv, pos: new THREE.Vector3(), vel: new THREE.Vector3(), state: 'perch', idx: i, timer: 2 + i * 2.5, wps: [], sx: 1, face: 1, ph: Math.random() * 6 };
    occ.add(i); b.pos.copy(PERCH[i]); return b;
  });
  const near = () => camera.position.x > 9.5 && camera.position.z < 2;
  animCbs.push((dt, tt) => {
    if (!near()) return;
    const cam = camera.position;
    for (const b of birds) {
      b.timer -= dt;
      const rainy = wRain > 0.2;
      if (b.state === 'perch') {
        b.pos.copy(PERCH[b.idx]); b.pos.y += Math.abs(Math.sin(tt * 1.7 + b.ph)) * (b.timer % 4 < 0.6 ? 0.05 : 0);   // 가끔 콩콩
        if (b.timer <= 0 && !rainy) {   // 날아오름: 천장 창 안쪽 하늘 위의 지점들을 거쳐 돌아옴
          occ.delete(b.idx); b.state = 'fly'; b.wps = [];
          const n = 2 + Math.floor(Math.random() * 2);
          for (let q = 0; q < n; q++) b.wps.push(new THREE.Vector3(13.5 + Math.random() * 10, 10.8 + Math.random() * 4.2, -9.5 + Math.random() * 7.5));
          b.timer = 14 + Math.random() * 8;
        }
      } else if (b.state === 'fly') {
        if (rainy || b.timer <= 0) {
          if (b.idx === undefined || occ.has(b.idx)) { const free = PERCH.map((_, j) => j).filter(j => !occ.has(j)); b.idx = free[Math.floor(Math.random() * free.length)]; }
          occ.add(b.idx); b.state = 'land'; b.wps = [];
        } else {
          let tg = b.wps[0]; if (!tg) { b.wps.push(new THREE.Vector3(13.5 + Math.random() * 10, 10.8 + Math.random() * 4.2, -9.5 + Math.random() * 7.5)); tg = b.wps[0]; }
          if (b.pos.distanceTo(tg) < 1.0) b.wps.shift();
          const d = tg.clone().sub(b.pos).normalize().multiplyScalar(3.3); b.vel.lerp(d, 1 - Math.exp(-dt * 1.6)); b.pos.addScaledVector(b.vel, dt);
          b.pos.y += Math.sin(tt * 2 + b.ph) * 0.004;
        }
      } else if (b.state === 'land') {
        const tg = PERCH[b.idx]; const above = tg.clone(); above.y = Math.max(above.y, 8.0);
        // 천장 창 구간을 통과해 내려오도록 먼저 창 위쪽 → 가지로
        const goal = b.pos.y > 9.2 && Math.abs(b.pos.x - tg.x) > 1.2 ? new THREE.Vector3(tg.x - 0.5, 9.6, tg.z) : tg;
        const dist = b.pos.distanceTo(goal), sp = Math.min(3.3, 0.8 + dist * 1.1);
        b.vel.lerp(goal.clone().sub(b.pos).normalize().multiplyScalar(sp), 1 - Math.exp(-dt * 3)); b.pos.addScaledVector(b.vel, dt);
        if (goal === tg && dist < 0.1) { b.state = 'perch'; b.timer = 4 + Math.random() * 7; b.vel.set(0, 0, 0); b.face = Math.random() < 0.5 ? 1 : -1; }
      }
      // 화면 표시: 카메라를 향한 종이판, 이동 방향으로 좌우 반전, 날갯짓
      const flying = b.state !== 'perch', yaw = Math.atan2(cam.x - b.pos.x, cam.z - b.pos.z);
      b.root.position.copy(b.pos); b.root.rotation.y = yaw;
      const fx = flying ? b.vel.x : 0, fz = flying ? b.vel.z : b.face;
      const dot = fx * Math.cos(yaw) - fz * Math.sin(yaw);
      if (Math.abs(dot) > 0.05) b.sx += ((dot >= 0 ? 1 : -1) - b.sx) * Math.min(1, dt * 9);
      b.flip.scale.x = b.sx;
      b.piv.rotation.z = flying ? Math.sin(tt * 17 + b.ph) * 0.8 : 0.12 + Math.sin(tt * 2 + b.ph) * 0.03;
      b.root.rotation.z = flying ? Math.max(-0.4, Math.min(0.4, b.vel.y * 0.12)) * b.sx : 0;
    }
  });
}

// 장태원 방 <시선의 틈>: 미디어아트 영상 화면 (정면 = 입구 반대편 동쪽 벽 가운데, 소리 포함, 클릭하면 재생)
{
  const wk = CONFIG.rooms.D.works[0];
  if (wk && wk.src) {
    const rd = RB.D, VW = CONFIG.rooms.D.screenW || 6.4, VH = VW * 9 / 16, cy = Math.max(0.75 + VH / 2, 2.8);
    const g0 = new THREE.Group(); g0.position.set(rd.x2 - T / 2 - 0.32, 0, (rd.z1 + rd.z2) / 2); g0.rotation.y = -Math.PI / 2; world.add(g0);   // 서쪽(입구)을 바라봄
    const v = document.createElement('video'); v.loop = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; preloadVideo(v, wk.src, 2);
    const vt = new THREE.VideoTexture(v); vt.colorSpace = THREE.SRGBColorSpace; vt.minFilter = THREE.LinearFilter; vt.generateMipmaps = false;
    const scr = basicPlane(VW, VH, vt); scr.position.set(0, cy, 0.012); g0.add(scr);   // 조명 영향 없는 화면 = 영상 색 그대로
    const bz = basicPlane(VW + 0.24, VH + 0.24, null, { color: 0x050505 }); bz.position.set(0, cy, 0.004); g0.add(bz);
    v.addEventListener('loadedmetadata', () => { if (v.paused && v.currentTime < 0.5) v.currentTime = 1.0; });   // 멈춘 화면에 보일 대표 장면
    const ui = new THREE.Group(); ui.position.set(0, cy, 0.03); g0.add(ui);
    const dim = basicPlane(VW, VH, null, { color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }); ui.add(dim);
    const ic = document.createElement('canvas'); ic.width = ic.height = 256; const g = ic.getContext('2d');
    g.fillStyle = 'rgba(12,12,14,.62)'; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(104, 78); g.lineTo(104, 178); g.lineTo(188, 128); g.closePath(); g.fill();
    const it = new THREE.CanvasTexture(ic); it.colorSpace = THREE.SRGBColorSpace;
    const icon = basicPlane(1.15, 1.15, it, { transparent: true, depthWrite: false }); icon.position.z = 0.004; ui.add(icon); overBeams(bz, scr, dim, icon);
    scr.userData.kind = 'video'; scr.userData.video = v; pickables.push(scr);
    videos.push({ v, room: rd, manual: true, ui });
  }
}

// 박민호 방 [Feel My Rhythm]: 파란 카펫 · 양옆 바닥의 파란 띠 조명 · 정면/오른쪽 벽 영상 · 스피커 2대 · 왼쪽 벽 설명문(한/영)
{
  const rc_ = RB.C, cfg = CONFIG.rooms.C, X0 = rc_.x1 + T / 2, X1 = rc_.x2 - T / 2, Z0 = rc_.z1 + T / 2, Z1 = rc_.z2 - T / 2;
  const XC = (X0 + X1) / 2, ZC = (Z0 + Z1) / 2, LEN = X1 - X0;
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t; };
  // 카펫
  const carpet = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#06129a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 24000; i++) { g.fillStyle = Math.random() < 0.5 ? `rgba(40,70,255,${0.15 + Math.random() * 0.4})` : `rgba(0,3,60,${0.2 + Math.random() * 0.45})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 2); }
  });
  carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping; carpet.repeat.set(4, 3.4);
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(LEN, Z1 - Z0), new THREE.MeshBasicMaterial({ map: carpet, color: 0xc4c8d8, toneMapped: false }));
  fm.rotation.x = -Math.PI / 2; fm.position.set(XC, 0.012, ZC); world.add(fm);
  // 양옆 벽 아래 파란 띠 조명 + 바닥으로 번지는 빛
  const glow = canvasTex(8, 128, g => { const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(60,110,255,0)'); gr.addColorStop(1, 'rgba(90,140,255,.9)'); g.fillStyle = gr; g.fillRect(0, 0, 8, 128); });
  const addM = map => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  for (const [z, s] of [[Z0, -1], [Z1, 1]]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(LEN, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: 0x3d7bff, toneMapped: false })); st.position.set(XC, 0.04, z - s * 0.02); world.add(st);
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 0.9), addM(glow)); gp.rotation.x = -Math.PI / 2; gp.rotation.z = s > 0 ? 0 : Math.PI; gp.position.set(XC, 0.02, z - s * 0.45); world.add(gp);
  }
  // 영상: 정면(서쪽) = 모션 그래픽 루프, 오른쪽(북쪽, z=0) = 본편
  const playTex = playIcon;
  function screen(src, order, w, x, y, z, yaw) {
    const h = w * 9 / 16, v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; preloadVideo(v, src, order);
    const vt = new THREE.VideoTexture(v); vt.colorSpace = THREE.SRGBColorSpace;
    const g0 = new THREE.Group(); g0.position.set(x, y, z); g0.rotation.y = yaw; world.add(g0);
    g0.add(basicPlane(w + 0.08, h + 0.08, null, { color: 0x000000, fog: false }));
    const scr = basicPlane(w, h, vt); scr.position.z = 0.01; g0.add(scr);
    return { v, scr, g0 };
  }
  const loop_ = screen(cfg.works[0].src, 0, 8.2, X0 + 0.03, 2.75, ZC, Math.PI / 2);
  const main_ = screen(cfg.works[1].src, 1, 9.0, XC, 2.8, Z0 + 0.03, 0);
  loop_.v.loop = true;
  if (IS_MOBILE) { loop_.scr.userData.kind = 'video'; loop_.scr.userData.video = loop_.v; pickables.push(loop_.scr); }
  videos.push({ v: loop_.v, room: rc_, auto: true, muteWhile: main_.v });              // 방에 들어오면 자동 재생
  const ui = new THREE.Group(); ui.position.z = 0.02; main_.g0.add(ui); ui.add(playTex(1.2));
  main_.scr.userData.kind = 'video'; main_.scr.userData.video = main_.v; pickables.push(main_.scr);
  videos.push({ v: main_.v, room: rc_, manual: true, ui });               // 클릭해야 재생
  main_.v.addEventListener('loadedmetadata', () => { if (main_.v.paused && main_.v.currentTime === 0) main_.v.currentTime = 0.05; });
  // 스피커 (짙은 남색 유광 몸통 · 은색 테 우퍼 2개 · 위에 얹은 고음부)
  const navy = new THREE.MeshPhongMaterial({ color: 0x0c1c55, specular: 0x9fb4ff, shininess: 90, emissive: 0x030820 });
  const black = new THREE.MeshPhongMaterial({ color: 0x14151a, specular: 0x444a55, shininess: 30 });
  const silver = new THREE.MeshPhongMaterial({ color: 0xb8bcc4, specular: 0xffffff, shininess: 80, emissive: 0x2a2c30 });
  const cone = new THREE.MeshPhongMaterial({ color: 0x26272c, shininess: 8 });
  function speaker(x, z, yaw) {
    const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = yaw; s.scale.setScalar(1.5); world.add(s);
    const add = (geo, mat, px, py, pz, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.x = rx; s.add(m); return m; };
    add(new THREE.CylinderGeometry(0.34, 0.36, 0.08, 40), black, 0, 0.09, 0);
    for (const [a, b] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 12), black, a, 0.025, b);
    add(new THREE.CylinderGeometry(0.26, 0.26, 1.15, 40), navy, 0, 0.705, -0.02);
    add(new THREE.CylinderGeometry(0.265, 0.265, 0.035, 40), black, 0, 1.297, -0.02);
    for (const y of [0.98, 0.49]) {
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 40), navy, 0, y, 0.22, Math.PI / 2);
      add(new THREE.TorusGeometry(0.185, 0.028, 14, 44), silver, 0, y, 0.268);
      add(new THREE.CircleGeometry(0.16, 40), cone, 0, y, 0.267);
      add(new THREE.SphereGeometry(0.052, 20, 14), black, 0, y, 0.255);
    }
    add(new THREE.SphereGeometry(0.155, 32, 24), navy, 0, 1.46, -0.03).scale.set(1, 1, 1.35);
    add(new THREE.CircleGeometry(0.105, 36), silver, 0, 1.46, 0.183);
    add(new THREE.TorusGeometry(0.11, 0.016, 12, 36), black, 0, 1.46, 0.183);
    add(new THREE.SphereGeometry(0.018, 12, 10), black, 0, 1.46, 0.19);
    add(new THREE.CylinderGeometry(0.04, 0.045, 0.24, 20), black, 0, 1.655, -0.02, Math.PI / 2);
    addCollider(x - 0.5, x + 0.5, z - 0.5, z + 0.5);
  }
  speaker(X0 + 0.65, Z0 + 0.55, 0.35);
  speaker(X1 - 0.7, Z0 + 0.6, -0.35);
  for (const x of [X0 + 1.4, X1 - 1.5]) point(x, 2.6, Z0 + 2.0, 0xbfd0ff, 14, 4.5);
  // 왼쪽(남쪽, z=10) 벽: 설명문(왼쪽 한글 · 오른쪽 영어) + 위의 띠 조명
  const S = cfg.statement, W = 10.2, H = 4.4, PPM = 240;
  const draw = (g, w) => {
    const colW = w / 2 - 70; g.textBaseline = 'top'; g.textAlign = 'left';
    [[S.ko, 30, 28], [S.en, w / 2 + 40, 26]].forEach(([col, x, fs]) => {
      let y = 80;
      g.fillStyle = '#ffffff'; g.font = `700 60px ${FONT}`; g.fillText(S.title, x, y); y += 82;
      g.font = `400 30px ${FONT}`; g.fillText(col.sub, x, y); y += 130;
      g.font = `400 ${fs}px ${FONT}`; g.fillStyle = '#e8e6e1';
      for (const p of col.paragraphs) { for (const ln of wordLines(g, p, colW)) { g.fillText(ln, x, y); y += fs * 1.4; } y += fs * 0.8; }
    });
  };
  const tx = canvasTex(Math.round(W * PPM), Math.round(H * PPM), draw);
  const tm = basicPlane(W, H, tx, { transparent: true, side: THREE.FrontSide }); tm.scale.setScalar(cfg.statementScale); const TOP = cfg.statementTop; tm.position.set(XC, TOP - H * cfg.statementScale / 2, Z1 - 0.02);   // 글의 가운데가 눈높이에 오게, 띠 조명도 함께 내림
  tm.rotation.y = Math.PI; world.add(tm);
  registerPick(tm, 'work', { img: '', title: S.title, text: [S.ko.sub, ...S.ko.paragraphs, S.en.sub, ...S.en.paragraphs].join('\n\n') });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.1, 0.18), black); bar.position.set(XC, TOP + 0.27, Z1 - 0.1); world.add(bar);
  const lit = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.02, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff6e6, toneMapped: false })); lit.position.set(XC, TOP + 0.21, Z1 - 0.1); world.add(lit);
  const wash = canvasTex(8, 128, g => { const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,238,214,.22)'); gr.addColorStop(1, 'rgba(255,238,214,0)'); g.fillStyle = gr; g.fillRect(0, 0, 8, 128); });
  const wm = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, 1.2), addM(wash)); wm.position.set(XC, TOP - 0.4, Z1 - 0.012); wm.rotation.y = Math.PI; world.add(wm);
  // 입구: 살짝 비치는 반투명 커튼 한 장 (걸어서 통과, 지나갈 때 흔들림)
  if (cfg.curtain) {
    const CW = 4.0, CH = DOOR_H - 0.03, SEG = 240, FOLDS = 19, geo = new THREE.PlaneGeometry(CW, CH, SEG, 8), pos = geo.attributes.position, n = pos.count;
    const col = new Float32Array(n * 4), bx = new Float32Array(n), dn = new Float32Array(n), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = pos.getX(i) / CW + 0.5, d = 0.5 - pos.getY(i) / CH; bx[i] = pos.getX(i); dn[i] = d;   // d: 0=위, 1=아래
      ph[i] = u * FOLDS * Math.PI * 2 + Math.sin(u * 17) * 0.9 + Math.sin(u * 41) * 0.35;
      const f = Math.pow(0.5 + 0.5 * Math.sin(ph[i]), 1.6), l = 0.22 + 0.78 * f;                       // 주름의 밝은 능선과 어두운 골
      col[i * 4] = 0.010 * l; col[i * 4 + 1] = 0.016 * l; col[i * 4 + 2] = 0.034 * l; col[i * 4 + 3] = 0.90 - 0.28 * f;   // 능선 쪽이 더 비침
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const cur = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    cur.rotation.y = Math.PI / 2; cur.position.set(-10, CH / 2 + 0.01, 5); cur.renderOrder = 5; world.add(cur);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, CW), black); rod.position.set(-10, DOOR_H - 0.025, 5); world.add(rod);
    let push = 0, side = 0;
    animCbs.push((dt, tt) => {
      const px = camera.position.x + 10, pz = camera.position.z - 5; if (Math.abs(px) > 14 || camera.position.z > 12) return;
      const s = Math.sign(px), at = Math.abs(pz) < 2;
      if (at && side && s && s !== side) { push = s; swishSound(0.9, 350, 1500, 0.22); } if (s) side = at ? s : 0;   // 통과하는 순간 스치는 소리와 함께 밀림
      push *= Math.exp(-dt * 1.5);
      for (let i = 0; i < n; i++) { const d = dn[i], near = Math.exp(-((bx[i] + pz) ** 2) / 0.5);
        pos.setZ(i, Math.sin(ph[i]) * (0.012 + 0.045 * d) + Math.sin(tt * 0.8 + bx[i] * 1.7) * 0.02 * d + push * near * d * 0.55); }
      pos.needsUpdate = true;
    });
  }
}

// ---------------------------------------------------------------- 동굴: 시작 벽 · 사진
const startWall = new THREE.Group(); world.add(startWall);
const startMats = [];
// 키캡 그리기 (캔버스)
function drawKey(g, x, y, label, h) {
  g.font = `700 ${Math.round(h * 0.46)}px ${FONT}`;
  const w = Math.max(h, g.measureText(label).width + h * 0.62);
  g.fillStyle = '#4a4b52'; g.beginPath(); g.roundRect(x, y + 5, w, h, 10); g.fill();            // 아래 두께
  g.fillStyle = '#2a2b31'; g.beginPath(); g.roundRect(x, y, w, h - 4, 10); g.fill();
  g.strokeStyle = '#8d8e98'; g.lineWidth = 2.5; g.beginPath(); g.roundRect(x + 1, y + 1, w - 2, h - 6, 10); g.stroke();
  g.fillStyle = '#f1efe9'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x + w / 2, y + (h - 4) / 2 + 1);
  return w;
}
function startTexture(wm, hm) {
  const ppm = 240, c = document.createElement('canvas'); c.width = Math.round(wm * ppm); c.height = Math.round(hm * ppm);
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center'; g.textBaseline = 'middle'; const cx = c.width / 2;
  g.fillStyle = '#8d8b84'; g.font = `700 36px ${FONT}`; g.fillText('26.9.-12.', cx, 295);
  g.fillStyle = '#f1efe9'; g.font = `700 70px ${FONT}`; g.fillText('타임랩스', cx, 375);
  g.fillStyle = '#4a4a50'; g.fillRect(cx - 120, 470, 240, 3);
  g.fillStyle = '#e4e1d8'; g.font = `700 56px ${FONT}`; g.fillText('TYME-lapse', cx, 560);
  g.fillStyle = '#b9b5aa'; g.font = `400 42px ${FONT}`;
  g.fillText(CONFIG.members.join('  ·  '), cx, 720);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANISO; return t;
}
{
  const bm = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true }); startMats.push(bm);
  const b = new THREE.Mesh(new THREE.BoxGeometry(5, TUN_H, T), bm); b.position.set(0, TUN_H / 2, START_WALL_Z); startWall.add(b);
  const p = basicPlane(4.6, 4.0, startTexture(4.6, 4.0), { transparent: true }); startMats.push(p.material);
  p.position.set(0, 2.3, START_WALL_Z + T / 2 + 0.01); startWall.add(p);
}

const cavePhotos = [];
for (let i = 0; i < N; i++) {
  const z = PHOTO_Z0 - SP * i;
  const ph = basicPlane(2.53, 1.9, null, { color: 0x222226, transparent: true });
  ph.position.set(0, 2.15, z); world.add(ph);
  const cap = captions[i + 1] || '활동 설명 준비 중';
  const parts = captions[i + 1] ? captions[i + 1].split(' / ').map(t => t.trim()) : null;   // 날짜 / 제목 / 장소
  const cardW = 2.9, cardH = parts ? 0.88 : 0.34;
  const paras = parts
    ? [{ text: parts[0], size: 25, color: '#b9b5aa', gap: 16 }, ...(parts[1] ? [{ text: parts[1], size: 42, color: '#f1efe9', weight: 700, gap: 16 }] : []), ...(parts[2] ? [{ text: parts[2], size: 24, color: '#8f8c84', gap: 0 }] : [])]
    : [{ text: `${String(i + 1).padStart(2, '0')}  ${cap}`, size: 38, color: '#77756f' }];
  const card = basicPlane(cardW, cardH, cardTexture(cardW, cardH, paras, { bg: '#0d0d10', border: '#44444a', ppm: 300, pad: parts ? 20 : 22, align: 'center', vcenter: !!parts }), { transparent: true });
  card.position.set(0, parts ? 0.63 : 0.9, z); world.add(card);
  const imgPath = `${CONFIG.lobby.dir}/${i + 1}.jpg`;
  loadTex(imgPath, tex => {
    if (!tex) return;
    ph.material.map = tex; ph.material.color.set(0xffffff); ph.material.needsUpdate = true;
    const r = tex.image.width / tex.image.height; ph.scale.set(1.9 * r / 2.53, 1, 1);
  });
  cavePhotos.push({ ph, card, z });
}

// 복도 사진 위: 간접조명 (실제 조명 개수는 늘리지 않고 빛나는 면으로 표현)
{
  const mkTex = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); return t; };
  const radial = mkTex(g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,214,150,1)'); gr.addColorStop(0.45, 'rgba(255,190,120,.35)'); gr.addColorStop(1, 'rgba(255,170,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const wash = mkTex(g => { const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,224,176,.9)'); gr.addColorStop(1, 'rgba(255,224,176,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const add = (map, op) => new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
  const strip = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  for (let i = 0; i < N; i++) {
    const z = PHOTO_Z0 - SP * i;
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.06), strip); bar.position.set(0, 3.2, z + 0.012); world.add(bar);        // 사진 위 얇은 빛 띠
    const w = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.95), add(wash, 0.5)); w.scale.y = -1; w.position.set(0, 3.2 + 0.475, z + 0.02); world.add(w);   // 사진 '위쪽 벽'에만 번지는 빛 (사진은 가리지 않음)
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), add(radial, 0.55)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, TUN_H - 0.03, z); world.add(ceil);   // 천장에 퍼지는 빛
    for (const sx of [-1, 1]) { const wl = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), add(radial, 0.42)); wl.rotation.y = -sx * Math.PI / 2; wl.position.set(sx * 2.47, 2.9, z); world.add(wl); }   // 양옆 벽에 번지는 빛
  }
}

// ---------------------------------------------------------------- 안개 (크고 부드러운 연기 덩어리가 천천히 떠다님)
function haze(count, x0, x1, y0, y1, z0, z1, size, opacity, color) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { pos[i * 3] = x0 + Math.random() * (x1 - x0); pos[i * 3 + 1] = y0 + Math.random() * (y1 - y0); pos[i * 3 + 2] = z0 + Math.random() * (z1 - z0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d');
  const gr = sg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: new THREE.CanvasTexture(sc), color, transparent: true, opacity, depthWrite: false }));
  p.userData.box = [x0, x1, y0, y1, z0, z1]; scene.add(p); return p;
}
const dusts = [
  haze(60, -2.3, 2.3, 0.3, 3.6, 16.5, TUN_END - 0.5, 3.2, 0.10, 0xbabdc4),
  haze(40, -8, 8, 0.5, 6, -8, 8, 5.0, 0.06, 0xc8d0e0),
];

// ---------------------------------------------------------------- 소리 (웹에서 합성)
let actx = null, masterGain = null, soundOn = CONFIG.sfx;
let roomMusic = null, roomMusicVol = 0, paused = false;
const bgm = [];              // 복도·로비 배경음악 { zone, el, vol }
const heldVideos = new Set();   // 일시정지 때 멈춘 영상 (계속하면 이어서 재생)
let audioReady = false;
function warmAudio() {   // 소리 장치를 켜는 데 1초 가까이 걸릴 수 있어, 첫 화면이 뜰 때 미리 켜 둠 (소리는 클릭해야 남)
  if (actx) return;
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); masterGain = actx.createGain(); masterGain.gain.value = soundOn ? SET.vol / 100 : 0; masterGain.connect(actx.destination); makeTear(); } catch { }
}
function initAudio() {
  warmAudio(); if (audioReady) return; audioReady = true;
  if (CONFIG.rooms.D.music) { roomMusic = new Audio(CONFIG.rooms.D.music); roomMusic.loop = true; roomMusic.volume = 0; roomMusic.preload = 'auto'; }
  for (const zone of ['corridor', 'lobby']) {
    const src = CONFIG.bgm && CONFIG.bgm[zone]; if (!src) continue;
    const el = new Audio(src); el.loop = true; el.volume = 0; el.preload = 'auto'; bgm.push({ zone, el, vol: 0 });
  }
  if (!IS_MOBILE) return;
  // 휴대폰: 터치한 순간에 한 번씩 재생해 두어야 나중에 소리가 나옴. 아이폰은 음량 조절이 안 되므로 소리 장치를 거쳐 조절
  for (const el of [roomMusic, ...bgm.map(t => t.el)]) {
    if (!el) continue;
    if (actx) { const g = actx.createGain(); g.gain.value = 0; actx.createMediaElementSource(el).connect(g); g.connect(actx.destination); el.gainNode = g; el.volume = 1; }
    el.play().catch(() => { });
  }
  for (const c of clips.values()) fetchClip(c);
  for (const vr of videos) if (!vr.manual && !vr.restart) vr.v.play().catch(() => { });
}
function setVol(el, v) { if (el.gainNode) el.gainNode.gain.value = v; else el.volume = v; }
function noiseBuf(sec) {
  const b = actx.createBuffer(1, Math.floor(actx.sampleRate * sec), actx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b;
}
function stepSound() {
  if (!actx || !soundOn) return;
  const s = actx.createBufferSource(); s.buffer = noiseBuf(0.14);
  const f = actx.createBiquadFilter(); const inCorridor = camera.position.z > 10.5; f.type = 'lowpass'; f.frequency.value = inCorridor ? 520 : 380;   // 복도 발소리는 배경음악에 묻히지 않게 더 크게
  const g = actx.createGain(); g.gain.setValueAtTime(0.0001, actx.currentTime); g.gain.exponentialRampToValueAtTime(inCorridor ? 2.6 : 0.9, actx.currentTime + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.14);
  s.connect(f); f.connect(g); g.connect(masterGain); s.start();
}
function swishSound(dur = 1.6, low = 300, high = 2200, vol = 0.5) {
  if (!actx || !soundOn) return;
  const s = actx.createBufferSource(); s.buffer = noiseBuf(dur);
  const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(low, actx.currentTime); f.frequency.exponentialRampToValueAtTime(high, actx.currentTime + dur * 0.5); f.frequency.exponentialRampToValueAtTime(low, actx.currentTime + dur);
  const g = actx.createGain(); g.gain.setValueAtTime(0.0001, actx.currentTime); g.gain.exponentialRampToValueAtTime(vol, actx.currentTime + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
  s.connect(f); f.connect(g); g.connect(masterGain); s.start();
}
// 티켓 절취선 뜯는 소리 (미리 만들어 두어 지연이 없음)
// 절취선: 구멍 사이 종이가 하나씩 '톡' 끊어지는 짧은 울림이 10~20ms 간격으로, 세기와 음높이를 조금씩 달리하며 이어짐.
// 바탕 잡음은 쓰지 않음(지지직거리지 않음). R() 은 간격·세기·음높이를 흔드는 데만 쓰고, 씨앗이 고정이라 항상 같은 소리
function perfSamples(sr, o) {
  let seed = o.seed; const R = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gaps = []; let sum = 0; for (let k = 1; k < o.n; k++) { const g = 0.7 + 0.75 * R(); gaps.push(g); sum += g; }
  const n = Math.floor(sr * (o.dur + 0.09)), d = new Float32Array(n); let peak = 0, at = 0.001;
  for (let k = 0; k < o.n; k++) {
    const u = k / (o.n - 1), s0 = Math.floor(at * sr), a = (0.5 + 0.5 * R()) * Math.min(1, 0.6 + 3 * u) * (u > 0.75 ? 1 - 0.55 * (u - 0.75) / 0.25 : 1);
    if (k < gaps.length) at += gaps[k] / sum * o.dur;
    const j = 0.88 + 0.24 * R(), M = [[850, 0.0036, 0.75], [1180, 0.0032, 1], [1560, 0.0026, 0.9], [2050, 0.0019, 0.5], [3300, 0.0010, 0.28], [4900, 0.0007, o.air]];   // [Hz, 여운(초), 세기]
    const modes = M.map(([f, t, g]) => [f * j * (0.95 + 0.1 * R()) * o.pitch, t, g * (0.7 + 0.6 * R()), R() * 1.2]);
    for (let i = 0; i < sr * 0.03 && s0 + i < n; i++) { const t = i / sr, up = 1 - Math.exp(-t / 0.0004); let y = 0; for (const [f, dc, g, ph] of modes) y += g * Math.sin(2 * Math.PI * f * t + ph) * Math.exp(-t / dc); d[s0 + i] += a * up * y; }
  }
  for (let i = 0; i < n; i++) { d[i] = Math.tanh(d[i] * 0.7); peak = Math.max(peak, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= o.vol / peak; return d;
}
let tearBuf = null;
const TEAR_SOUND = { seed: 3, dur: 0.32, n: 20, pitch: 0.86, air: 0.04, vol: 0.2 };   // 길이(초) · 끊어지는 구멍 수 · 음높이 배율 · 바삭함 · 크기(0~1)
function makeTear() {
  if (!actx || tearBuf) return; const d = perfSamples(actx.sampleRate, TEAR_SOUND);
  tearBuf = actx.createBuffer(1, d.length, actx.sampleRate); tearBuf.copyToChannel(d, 0);
}
function tearSound() {
  if (!actx || !soundOn) return; makeTear();
  const s = actx.createBufferSource(), g = actx.createGain(); s.buffer = tearBuf; g.gain.value = 1; s.connect(g); g.connect(masterGain); s.start();
}
function toggleSound() {
  soundOn = !soundOn;
  if (masterGain) masterGain.gain.value = soundOn ? 0.5 : 0;
  setStatus(soundOn ? '소리 켜짐' : '소리 꺼짐'); setTimeout(updateStatus, 1200);
}

// ---------------------------------------------------------------- 상태 · 애니메이션
let mode = 'idle';      // idle → wall → cave → last → intent → free
let caveK = 0;
const anims = [];
const ease = p => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
function tween(dur, fn, done) { anims.push({ t: 0, dur, fn, done }); }
const busy = () => anims.length > 0;

function moveTo(z, dur, cb) {
  const z0 = camera.position.z, ry0 = camera.rotation.y, rx0 = camera.rotation.x; const marks = [0, 0.33, 0.66]; let mi = 0;
  tween(dur, p => {
    camera.rotation.y = ry0 * (1 - ease(p)); camera.rotation.x = rx0 * (1 - ease(p));   // 둘러본 시점은 천천히 정면으로
    camera.position.z = z0 + (z - z0) * ease(p);
    camera.position.y = EYE + Math.sin(p * Math.PI * 6) * 0.04 * Math.sin(p * Math.PI);
    camera.fov = FOV + 3.5 * Math.sin(p * Math.PI); camera.updateProjectionMatrix();
    while (mi < marks.length && p >= marks[mi]) { stepSound(); mi++; }
  }, () => { camera.position.y = EYE; camera.fov = FOV; camera.updateProjectionMatrix(); cb && cb(); });
}
function openStartWall() {
  swishSound(1.0, 200, 700, 0.25);
  tween(1.0, p => { for (const m of startMats) m.opacity = 1 - ease(p); }, () => {
    world.remove(startWall);
    moveTo(standZ(0), 1.4, () => { mode = 'cave'; caveK = 0; updateStatus(); });
  });
  mode = 'busy'; updateStatus();
}
function toIntent() {          // 마지막 사진 다음: 기획의도 벽 앞까지 걸어감
  mode = 'busy'; updateStatus();
  moveTo(INTENT_Z, 2.2, () => { mode = 'intent'; updateStatus(); });
}
function enterHall() {           // 기획의도 공간을 지나 홀(본 전시장)로 천천히 이동
  mode = 'busy'; try { controls.lock(); } catch (e) { }
  moveTo(5.85, 3.8, () => {       // 받침대 앞까지 들어온 뒤 천천히 뒤돌아, 입구 양옆 벽의 글(작품 지침 · 우리의 무지개)을 마주 봄
    tween(1.7, p => { camera.rotation.set(0.05 * ease(p), Math.PI * ease(p), 0); }, () => {
      mode = 'free'; setStatus('양옆 벽의 글을 읽은 뒤, 뒤로 돌면 중앙홀 전시가 이어집니다'); setTimeout(() => { if (!aerial) updateStatus(); }, 8000);
    });
  }); updateStatus();
}
function retreat() {            // 복도에서 한 장 뒤로
  if (busy()) return;
  if ((mode === 'cave' && caveK > 0) || mode === 'last') {
    const k = mode === 'last' ? N - 1 : caveK - 1; mode = 'busy';
    moveTo(standZ(k), 1.25, () => { caveK = k; mode = 'cave'; updateStatus(); }); updateStatus();
  }
}
function advance() {
  if (busy()) return;
  if (mode === 'wall') return openStartWall();
  if (mode === 'cave') {
    if (caveK >= N) return;
    mode = 'busy';
    moveTo(standZ(caveK + 1), 1.25, () => { caveK++; mode = caveK >= N ? 'last' : 'cave'; updateStatus(); });
    updateStatus();
  } else if (mode === 'last') toIntent();
  else if (mode === 'intent') enterHall();
}

// ---------------------------------------------------------------- 입력 · 안내
const cursorPhase = () => started && mode !== 'free' && mode !== 'idle';   // 복도: 시점 고정 + 마우스 커서로 클릭
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyM' && !e.repeat && started && !settingsOpen) { toggleMenu(); return; }
  if (e.code === 'KeyO' && !e.repeat && started && (settingsOpen || mode === 'free')) { toggleSettings(); return; }
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat && started) toggleMenu(); return; }
  if (e.code === 'Escape' && settingsOpen) { closeSettings(false); $('overlay').style.display = 'flex'; return; }
  if (e.code === 'Escape' && menuOpen) { closeMenu(false); $('overlay').style.display = 'flex'; return; }
  if (!(controls.isLocked || cursorPhase())) return;
  if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
    e.preventDefault();
    if (modalOpen) return closeModal();
    if (mode === 'wall' || mode === 'cave' || mode === 'last' || mode === 'intent') advance();
    return;
  }
  if (e.code === 'KeyI' && !e.repeat && !modalOpen && started && camera.position.z > 16.2) { goIntent(); return;
  }
  if ((e.code === 'KeyW' || e.code === 'ArrowUp') && !e.repeat && !modalOpen && (mode === 'wall' || mode === 'cave' || mode === 'last' || mode === 'intent')) advance();
  if ((e.code === 'KeyS' || e.code === 'ArrowDown') && !e.repeat && !modalOpen && aerial?.board === 'link') return exitAerial();
  if ((e.code === 'KeyS' || e.code === 'ArrowDown') && !e.repeat && !modalOpen && cursorPhase()) retreat();
});
addEventListener('keyup', e => { keys[e.code] = false; });
// 복도: 마우스를 누른 채 끌면 좌우·상하로 둘러보기, 클릭은 다음으로, 휠은 앞/뒤
let drag = null, dragMoved = false, lastWheel = 0;
document.addEventListener('mousedown', e => { if (!IS_MOBILE && cursorPhase() && e.button === 0 && !(e.target.closest && e.target.closest('button, #map, #ctx, #overlay, #modal'))) { drag = { x: e.clientX, y: e.clientY }; dragMoved = false; } });
addEventListener('mouseup', () => { drag = null; });
addEventListener('mousemove', e => {
  if (!drag || !cursorPhase() || busy()) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (Math.abs(dx) + Math.abs(dy) > 0) dragMoved = dragMoved || Math.abs(e.movementX) + Math.abs(e.movementY) > 1;
  camera.rotation.order = 'YXZ';
  camera.rotation.y = Math.max(-1.3, Math.min(1.3, camera.rotation.y + dx * 0.004));
  camera.rotation.x = Math.max(-0.55, Math.min(0.55, camera.rotation.x + dy * 0.004));
});
addEventListener('wheel', e => {
  if (!cursorPhase() || menuOpen || modalOpen || performance.now() - lastWheel < 700) return;
  lastWheel = performance.now(); if (e.deltaY > 0) advance(); else retreat();
}, { passive: true });

// 휴대폰: 밀면 둘러보기 (옆으로 밀기 시작하면 위아래는 흔들리지 않음), 짧게 터치하면 이동·감상
let swipe = null, swiped = false;
if (IS_MOBILE) {
  const UI = 'button, #map, #ctx, #overlay, #modal, #settings, #bar-tip';
  document.addEventListener('pointerdown', e => {
    if (!e.isPrimary) { swiped = true; return; }   // 두 손가락은 터치로 치지 않음
    swiped = false; swipe = e.target.closest?.(UI) ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, tilt: false };
    for (const vr of videos) if (vr.forced && !vr.v.paused) { vr.forced = false; vr.v.muted = false; }   // 소리 없이 시작된 영상은 터치하면 소리를 켬
  });
  document.addEventListener('pointermove', e => {
    if (!swipe || e.pointerId !== swipe.id) return;
    if (!swiped && Math.hypot(e.clientX - swipe.x0, e.clientY - swipe.y0) < 10) return;
    if (!swiped) swipe.tilt = Math.abs(e.clientY - swipe.y0) > Math.abs(e.clientX - swipe.x0);
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y; swipe.x = e.clientX; swipe.y = e.clientY; swiped = true;
    if (!started || modalOpen || menuOpen || settingsOpen || aerial || busy()) return;
    if (mode === 'free') camera.rotation.y += dx * 0.0045;   // 복도에서는 좌우를 고정
    if (swipe.tilt) camera.rotation.x = Math.max(-0.6, Math.min(mode === 'free' ? 1.05 : 0.55, camera.rotation.x + dy * 0.0015));   // 위아래는 좌우(0.0045)의 1/3 민감도
  });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { swipe = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) for (const el of [roomMusic, ...bgm.map(t => t.el), ...videos.map(q => q.v)]) if (el) el.pause(); });   // 다른 앱으로 나가면 소리도 멈춤
  $('back-btn').addEventListener('click', e => { e.stopPropagation(); if (aerial) exitAerial(); else retreat(); });
}

let modalOpen = false;
function openModal(d) {
  if (!d) return;
  $('modal-img').src = d.img || ''; $('modal-img').style.display = d.img ? '' : 'none';
  $('modal-title').textContent = d.title || ''; $('modal-text').textContent = d.text || '';
  $('modal').classList.add('on'); $('modal-box').scrollTop = 0; modalOpen = true;
  fitModal();
}
// 확대창: 사진과 글 전체가 스크롤 없이 화면에 들어오도록 글자·사진 크기를 맞춤
function fitModal() {
  if (IS_MOBILE) return;   // 휴대폰은 글자를 줄이지 않고 위아래로 넘겨 읽음
  const box = $('modal-box'), img = $('modal-img'), tx = $('modal-text');
  let font = 17, pic = 42;
  const apply = () => { tx.style.fontSize = font + 'px'; img.style.maxHeight = pic + 'vh'; };
  tx.classList.toggle('two', tx.textContent.length > 900); apply();
  const over = () => box.offsetHeight > innerHeight * 0.95;
  while (over() && font > 14) { font -= 0.5; apply(); }
  while (over() && pic > 24) { pic -= 2; apply(); }
  if (over()) tx.classList.add('two');   // 그래도 넘치면 두 단으로
  while (over() && font > 9) { font -= 0.5; apply(); }
}
$('modal-img').addEventListener('load', () => { if (modalOpen) fitModal(); });
addEventListener('resize', () => { if (modalOpen) fitModal(); });
function closeModal() { $('modal').classList.remove('on'); modalOpen = false; }

const ray = new THREE.Raycaster(); ray.far = 16;
function pick(x = 0, y = 0) {   // 화면 가운데(PC) 또는 터치한 곳(휴대폰)
  ray.setFromCamera(new THREE.Vector2(x, y), camera);
  const hits = ray.intersectObjects([...pickables, ...intentMeshes, ...wallMeshes, ...(mode === 'free' ? floorMeshes : [])], false);
  const h = hits.length ? hits[0] : null;
  if (h && camera.position.z > PART_Z && ['hall', 'work', 'shelf', 'board', 'link'].includes(h.object.userData.kind)) return null;   // 기획의도 공간에서는 홀 전시를 누를 수 없음
  return h;
}
function toggleVideo(vv) {
  if (roomBVideo && vv === roomBVideo.v) return roomBVideo.toggle(); const c = clips.get(vv); if (c && !c.ready) { c.want = !c.want; return; } if (vv.paused) { vv.volume = soundOn ? Math.min(1, SET.vol / 50) : 0; vv.play().catch(() => { }); } else vv.pause();
}
document.addEventListener('click', e => {
  if (e.target.closest && e.target.closest('#go-intent, #map, #map-btn, #ctx, #overlay, #modal, #settings, #back-btn, #full-btn, #bar-tip')) return;   // 버튼류는 각자 처리
  if (IS_MOBILE && swiped) { swiped = false; return; }
  if (cursorPhase()) {                         // 복도: 어디를 눌러도 다음으로
    if (dragMoved) { dragMoved = false; return; }
    if (modalOpen) return closeModal();
    if (busy()) return;
    advance();
    return;
  }
  if (!controls.isLocked) return;
  if (IS_MOBILE && aerial?.board === 'link' && !busy()) { LW.cur.x = e.clientX; LW.cur.y = e.clientY; updateLinkWall(); }
  if (aerial?.screen) { const v = aerial.screen.userData.video; if (!busy() && !videos.find(q => q.v === v)?.auto) toggleVideo(v); return; }   // 크게 보는 중: 터치하면 멈춤·재생
  if (aerial) return aerial.board === 'link' ? busy() ? undefined : clickWall() : exitAerial();
  if (modalOpen) return closeModal();
  if (busy()) return;
  const h = IS_MOBILE ? pick(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2) : pick(); const kind = h && h.object.userData.kind;
  if (IS_MOBILE && h && mode === 'free') {   // 벽을 터치하거나 방 밖에서 영상을 터치하면 그쪽으로 걸어감
    const rm = kind === 'video' && videos.find(q => q.v === h.object.userData.video)?.room, p = camera.position;
    if (!kind || (rm && !(p.x > rm.x1 && p.x < rm.x2 && p.z > rm.z1 && p.z < rm.z2))) return dashTo(h.point, 1.8);
    if (rm) { const v = h.object.userData.video, stay = !v.paused || videos.find(q => q.v === v).auto; enterScreen(h.object, rm); if (stay) return; }   // 영상: 크게 보면서 재생
  }
  if (mode === 'wall' || mode === 'last') return advance();
  if (kind === 'intent') return camera.position.z > PART_Z ? enterHall() : undefined;   // 기획의도 벽: 넘어가서 중앙홀로
  if (kind === 'shelf') return enterAerial(h.object.userData.shelf);
  if (kind === 'board') return enterBoard(h.object.userData.board);
  if (kind === 'link') return enterBoard('link', h.object.userData.link.item);
  if (kind === 'video') return toggleVideo(h.object.userData.video);
  if (kind === 'hall' || kind === 'work') return openModal(modalData[h.object.userData.pid]);
  if (kind === 'floor' && mode === 'free') return dashTo(h.point);
  if (mode === 'cave') return advance();
});
$('modal').addEventListener('click', closeModal);

function setStatus(t) { $('status').textContent = t; }
function updateStatus() {
  if (IS_MOBILE) return setStatus({ wall: '터치하면 시작합니다', cave: '터치 : 다음 사진', last: '터치 : 기획의도 보러 가기', intent: '터치 : 본 전시장으로',
    free: aerial?.board === 'link' ? LW.pin ? '빈 곳 터치 : 전체 보기' : '' : '바닥 터치 : 이동 · 밀기 : 둘러보기 · 작품 터치 : 감상' }[mode] || '');
  const t = { wall: '클릭하면 시작합니다', cave: '클릭 · W · 휠↓ : 앞으로 · S · 휠↑ : 뒤로 · 마우스 끌기 : 둘러보기 · 왼쪽 위 버튼 : 기획의도',
    last: '클릭 · W : 기획의도 보러 가기', intent: '클릭 · W : 앞으로 걸어 들어가 본 전시장으로', free: aerial?.board === 'link' ? LW.pin ? '다른 물건이나 선 클릭 : 다른 짝 보기 · 빈 곳 클릭 : 전체 보기 · S : 돌아가기' : '선에 마우스 올리기 : 이은 이유 · 물건 클릭 : 짝 보기 · 빈 곳 클릭 또는 S : 돌아가기' : 'W A S D 이동 · Shift 달리기 · M 지도 · O 설정 · 클릭 : 확대 · ESC 일시정지' }[mode] || '';
  setStatus(t);
}
let hintTick = 0, mapTick = 0;
const HINT_STAY = 2.5;   // 영상 재생 중 화면을 가만히 두면 안내 문구가 사라지기까지의 시간(초)
let hintStill = 0, hintTxt = ''; const hintQ = new THREE.Quaternion(), hintP = new THREE.Vector3();
function updateHint(dt) {
  if (IS_MOBILE) return; hintTick += dt; if (hintTick < 0.1) return; const gap = hintTick; hintTick = 0;
  let txt = '';
  if (aerial && !busy() && controls.isLocked) txt = aerial.board === 'link' ? '' : '클릭: 돌아가기';
  else if (!busy() && !modalOpen && controls.isLocked) {
    const h = pick(); const k = h && h.object.userData.kind;
    if (k === 'hall' || k === 'work') txt = '클릭: 확대';
    else if (k === 'intent') txt = camera.position.z > PART_Z ? '클릭: 중앙홀로' : '';
    else if (k === 'board') txt = '클릭: 한눈에 보기';
    else if (k === 'link') txt = '클릭: 엮인 이유 보기';
    else if (k === 'video') txt = h.object.userData.video.paused ? '클릭: 재생' : '클릭: 일시정지';
    else if (k === 'shelf') txt = '클릭: 위에서 내려다보기';
    else if (k === 'floor' && mode === 'free') txt = '클릭: 여기로 이동';
  }
  // 영상을 보는 중: 시점·위치가 그대로면 문구를 숨기고, 움직이거나 멈추면 다시 보임
  const still = camera.quaternion.angleTo(hintQ) < 0.003 && camera.position.distanceTo(hintP) < 0.01;
  hintQ.copy(camera.quaternion); hintP.copy(camera.position);
  hintStill = still && txt === hintTxt ? hintStill + gap : 0; hintTxt = txt;
  const hide = hintStill >= HINT_STAY && txt !== '클릭: 재생' && controls.isLocked && videos.some(q => !q.v.paused);
  if (txt) $('hint').textContent = txt; $('hint').style.opacity = txt && !hide ? 1 : 0; $('status').style.opacity = hide ? 0 : 1;
}

// 입장 화면
$('ov-title').textContent = CONFIG.title; $('ov-sub').textContent = CONFIG.subtitle;
$('ov-controls').innerHTML = (IS_MOBILE ? CONFIG.mobileControls : CONFIG.controls).map(r => `<li>${r.wasd ? '<span class="keys"><span class="cl"><span class="r w"><kbd>W<i>↑</i></kbd></span><span class="r"><kbd>A<i>←</i></kbd><kbd>S<i>↓</i></kbd><kbd>D<i>→</i></kbd></span></span></span>' : `<span class="keys">${r.keys.map(k => `<kbd>${k}</kbd>`).join('')}</span>`}<span class="kt">${r.text}</span></li>`).join('');
if (IS_MOBILE) { $('ov-note').textContent = '소리가 나옵니다 · 가로 화면을 권장합니다'; $('ov-tap').textContent = '화면을 터치하면 시작합니다'; $('modal').querySelector('.small').textContent = '터치하면 닫힙니다'; $('ctx').querySelector('.small').textContent = '바깥을 터치하면 닫힙니다'; $('map-hint').textContent = '지도를 터치하면 그 위치로 이동'; $('settings').querySelector('p').textContent = '바깥을 터치하면 닫힙니다'; }
let started = false;
function startGame() {
  started = true; mode = 'wall'; camera.position.set(0, EYE, START_Z); camera.rotation.set(0, 0, 0);
  $('overlay').style.display = 'none'; $('status').style.display = 'block'; $('map-btn').style.display = 'flex'; updateStatus(); setTimeout(checkBar, 300);
}
// 일시정지(계속하기) 화면: 어떤 마우스 버튼·키를 눌러도 바로 이어서 관람
const pauseShown = () => started && $('overlay').style.display === 'flex';
function resume() {   // 클릭·키 입력 순간에 바로 마우스를 잠가야 브라우저가 허용함
  if (mode === 'free') controls.lock(); else $('overlay').style.display = 'none';
}
let lockRetry = 0;
document.addEventListener('pointerlockerror', () => {   // ESC 직후에는 브라우저가 잠깐 거절함 → 1.3초 뒤 한 번 더 시도
  if (!pauseShown() || lockRetry) return;
  $('ov-note').textContent = '잠시만 기다려 주세요…';
  lockRetry = setTimeout(() => { lockRetry = 0; if (pauseShown()) controls.lock(); $('ov-note').textContent = RESUME_NOTE; }, 1300);
});
const RESUME_NOTE = '아무 곳이나 클릭하거나 아무 키나 누르면 계속합니다';
$('overlay').addEventListener('click', e => { if (pauseShown() && !e.target.closest('#enter')) resume(); });
addEventListener('contextmenu', e => { if (!pauseShown()) return; e.preventDefault(); e.stopImmediatePropagation(); resume(); }, true);
addEventListener('auxclick', e => { if (pauseShown() && e.button === 1) { e.preventDefault(); resume(); } });
addEventListener('keydown', e => {
  if (!pauseShown() || e.repeat || e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
  e.preventDefault(); e.stopImmediatePropagation(); resume();
}, true);
// 입장 티켓: 버튼을 떼는 순간이 아니라 누르는 순간 바로 찢어지고, 소리도 같은 순간에 시작
const TEAR_MS = 620;   // style.css 의 찢기 시간(.62s)과 같게
let tearHold = false;
function ticketReady() { const b = $('enter'); if (!b.classList.contains('wait')) return; b.classList.remove('wait'); if (!started) $('enter-t').textContent = '입장하기'; }   // 준비 중 → 입장하기
function tearTicket() {
  const b = $('enter'), ov = $('overlay'); if (started || b.classList.contains('wait') || b.classList.contains('tear') || ov.classList.contains('help')) return;
  initAudio(); if (actx && actx.state === 'suspended') actx.resume();
  tearSound(); b.classList.add('tear');
  setTimeout(() => { b.classList.remove('tear'); if (!started) ov.classList.add('help'); }, TEAR_MS);   // 조작 안내 화면으로
}
// 휴대폰: 입장할 때 주소창을 숨기고 가로 전체 화면으로 (아이폰은 아래 barTip)
const canFull = IS_MOBILE && !!document.documentElement.requestFullscreen;
function goFull() {
  if (!canFull || document.fullscreenElement) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => { });
}
$('full-btn').addEventListener('click', e => { e.stopPropagation(); goFull(); });
addEventListener('click', () => { if (started) goFull(); }, true);   // 전체 화면이 풀렸으면 다음 터치 때 다시 켬
// 아이폰: 웹페이지가 주소창을 직접 숨길 수 없으므로, 화면을 위로 한 번 밀면 사파리가 스스로 접는 동작을 이용
const barTip = { on: false, skip: !IS_MOBILE || canFull || navigator.standalone === true || !/iPhone|iPod/.test(navigator.userAgent), probe: null };
const barShown = () => barTip.probe.offsetHeight - innerHeight > 8;   // 주소창이 접혔을 때의 높이(100lvh)와 비교
function showBarTip(on) { barTip.on = on; document.documentElement.classList.toggle('bar-tip', on); }
function checkBar() {
  if (barTip.skip || !started) return;
  if (barTip.on ? !barShown() : barShown() && !modalOpen && !menuOpen && !settingsOpen) showBarTip(!barTip.on);
}
if (!barTip.skip) {
  document.documentElement.classList.add('ios-bar');
  barTip.probe = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'bar-probe' }));
  const skip = () => { barTip.skip = true; showBarTip(false); };
  $('bar-skip').addEventListener('click', e => { e.stopPropagation(); skip(); });
  let late = 0;
  addEventListener('scroll', () => { checkBar(); clearTimeout(late); if (barTip.on && scrollY > 40) late = setTimeout(() => { checkBar(); if (barTip.on) skip(); }, 1500); });   // 밀었는데도 접히지 않는 기기에서는 안내를 거둠
  addEventListener('resize', () => setTimeout(checkBar, 400));   // 가로·세로로 돌리면 주소창이 다시 나올 수 있음
}
setTimeout(warmAudio, 0);
$('enter').addEventListener('pointerdown', e => { if (e.button === 0 && e.pointerType === 'mouse' && !started && !$('enter').classList.contains('wait')) { tearHold = true; tearTicket(); } });
addEventListener('pointerup', () => setTimeout(() => { tearHold = false; }, 50));
addEventListener('click', e => { if (tearHold && !started) { tearHold = false; e.stopImmediatePropagation(); } }, true);   // 누른 채 오래 있다 떼어도 안내 화면을 건너뛰지 않게
$('enter').addEventListener('click', () => {   // 키보드(Enter)·펜, 그리고 일시정지 화면의 계속하기
  initAudio(); if (actx && actx.state === 'suspended') actx.resume();
  if (pauseShown()) return resume();
  if (!$('enter').classList.contains('wait')) goFull();
  tearTicket();
});
const helpOpen = () => !started && $('overlay').classList.contains('help');
function leaveHelp() { $('overlay').classList.remove('help'); startGame(); }
$('overlay').addEventListener('click', e => { if (helpOpen() && !e.target.closest('#enter')) leaveHelp(); });   // 조작 안내 화면: 아무 곳이나 클릭
addEventListener('keydown', e => {   // … 또는 아무 키 (새로고침 같은 단축키는 제외)
  if (!helpOpen() || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
  e.preventDefault(); e.stopImmediatePropagation(); leaveHelp();
}, true);
controls.addEventListener('lock', () => {
  $('overlay').style.display = 'none'; $('cross').style.display = 'block'; $('status').style.display = 'block'; $('map-btn').style.display = 'flex';
  if (!started) startGame();
  updateStatus(); setTimeout(checkBar, 300);
});
controls.addEventListener('unlock', () => {
  if (aerial) { LW.pin = null; anims.length = 0; setFov(FOV); camera.position.copy(aerial.from.p); camera.rotation.set(aerial.from.rx, aerial.from.ry, 0); hubG.visible = true; aerial = null; }
  if (menuOpen || settingsOpen) return;
  $('cross').style.display = 'none';
  if (mode !== 'free') return;
  if (modalOpen) closeModal();
  $('cross').style.display = 'none'; $('status').style.display = 'none'; $('hint').style.opacity = 0;
  $('enter-t').textContent = '계속하기'; $('ov-note').textContent = RESUME_NOTE;
  $('overlay').style.display = 'flex';
});

// ---------------------------------------------------------------- 우클릭 메뉴 (홈 / 전시실 바로가기)
const SPOTS = {
  home: { x: 0, z: 7.6, yaw: 0, label: '중앙홀' },
  A: { x: -11.4, z: -5, yaw: Math.PI / 2 },  B: { x: 11.4, z: -5, yaw: -Math.PI / 2 },
  C: { x: -11.4, z: 5, yaw: Math.PI / 2 },   D: { x: 11.4, z: 5, yaw: -Math.PI / 2 },
};
let menuOpen = false;
function skipIntro() {          // 시작 벽을 즉시 치우고 자유 이동 상태로
  if (startWall.parent) world.remove(startWall);
  anims.length = 0; camera.fov = FOV; camera.updateProjectionMatrix(); mode = 'free'; updateStatus();
}
function teleport(sp) { skipIntro(); camera.position.set(sp.x, EYE, sp.z); camera.rotation.set(0, sp.yaw, 0); vel.set(0, 0, 0); stepSound(); }
function goIntent() {            // 기획의도 벽 앞으로 바로 이동 (클릭하면 본 전시장으로)
  if (modalOpen) closeModal();
  if (menuOpen) closeMenu(false);
  if (startWall.parent) world.remove(startWall);
  anims.length = 0; camera.fov = FOV; camera.updateProjectionMatrix();
  camera.position.set(0, EYE, INTENT_Z); camera.rotation.set(0, 0, 0); vel.set(0, 0, 0); stepSound();
  caveK = N;
  if (controls.isLocked) controls.unlock();
  mode = 'intent'; updateStatus();
}
$('go-intent').addEventListener('click', e => { e.stopPropagation(); goIntent(); });
{
  const items = [['home', SPOTS.home.label], ...['A', 'C', 'D', 'B'].map(k => [k, `${roomName(CONFIG.rooms[k])} ${CONFIG.rooms[k].artist}`.replace(/</g, '&lt;')])];
  $('ctx-list').innerHTML = items.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('');
  $('ctx-list').addEventListener('click', e => {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return;
    teleport(SPOTS[k]); closeMenu(true);
  });
}
function closeMenu(relock) { menuOpen = false; $('ctx').classList.remove('on'); $('map').classList.remove('big'); if (relock && mode === 'free') controls.lock(); }
function toggleMenu() {
  if (mode === 'idle' || !started || settingsOpen) return;
  if (menuOpen) return closeMenu(true);
  if (modalOpen || !(controls.isLocked || cursorPhase())) return;
  menuOpen = true; if (controls.isLocked) controls.unlock(); $('ctx').classList.add('on'); $('map').classList.add('big');
}
addEventListener('contextmenu', e => { e.preventDefault(); if (!IS_MOBILE) toggleMenu(); });   // 휴대폰에서 길게 누르기는 무시
$('ctx').addEventListener('click', e => { if (e.target.id === 'ctx') closeMenu(true); });
$('map-btn').addEventListener('click', e => { e.stopPropagation(); toggleMenu(); });

// ---------------------------------------------------------------- 설정: 화면 밝기 · 조명 밝기 · 음량 · 소리 끄기
const SET = Object.assign({ bright: 100, light: 100, vol: 50, mute: false }, (() => { try { return JSON.parse(localStorage.getItem('tyme-set') || '{}'); } catch (e) { return {}; } })());
let settingsOpen = false, lightScale = 1;
const ambLift = new THREE.AmbientLight(0xffffff, 0); scene.add(ambLift);
scene.traverse(o => { if (o.isLight) o.userData.baseI = o.intensity; });
function applySettings() {
  $('c').style.filter = SET.bright < 100 ? `brightness(${SET.bright / 100})` : 'none';   // 밝게 할 땐 화면 전체가 아니라 주변 환경광만 올림 → 작품·글씨는 하얗게 날아가지 않음
  lightScale = SET.light / 100;
  { const want = lightScale > 1.001 ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; if (renderer.toneMapping !== want) renderer.toneMapping = want; renderer.toneMappingExposure = lightScale > 1.001 ? 1.0 + (lightScale - 1) * 0.35 : 1; }   // 밝게 올려도 작품·물건이 하얗게 날아가지 않게 scene.traverse(o => { if (o.isLight && o.userData.baseI !== undefined) o.intensity = o.userData.baseI * lightScale; });
  ambLift.intensity = SET.bright > 100 ? (SET.bright - 100) / 100 * 2.2 : 0;
  soundOn = !SET.mute; if (masterGain) masterGain.gain.value = soundOn ? SET.vol / 100 : 0;
  $('set-bright').value = SET.bright; $('set-light').value = SET.light; $('set-vol').value = SET.vol; $('set-mute').checked = SET.mute;
  $('v-bright').textContent = SET.bright + '%'; $('v-light').textContent = SET.light + '%'; $('v-vol').textContent = SET.vol + '%';
  try { localStorage.setItem('tyme-set', JSON.stringify(SET)); } catch (e) { }
}
for (const [id, key] of [['set-bright', 'bright'], ['set-light', 'light'], ['set-vol', 'vol']]) $(id).addEventListener('input', e => { SET[key] = +e.target.value; applySettings(); });
$('set-mute').addEventListener('change', e => { SET.mute = e.target.checked; applySettings(); });
function openSettings() { if (!started || modalOpen) return; if (menuOpen) closeMenu(false); settingsOpen = true; if (controls.isLocked) controls.unlock(); $('settings').classList.add('on'); }
function closeSettings(relock) { settingsOpen = false; $('settings').classList.remove('on'); if (relock && mode === 'free') controls.lock(); }
function toggleSettings() { if (settingsOpen) closeSettings(true); else openSettings(); }
$('set-btn').addEventListener('click', e => { e.stopPropagation(); toggleSettings(); });
$('settings').addEventListener('click', e => { if (e.target.id === 'settings') closeSettings(true); });
$('settings').addEventListener('contextmenu', e => e.stopPropagation());
applySettings();

// ---------------------------------------------------------------- 지도 (우측 상단): 평소엔 위치 표시, Tab/우클릭으로 커서를 풀면 클릭해서 이동
const MAP_W = 320, ZMAX = TUN_END + 0.5, ZMIN = -12, XMIN = -22, XSPAN = 47, HK = 0.3;           // 복도는 지도에서 짧게(30%) 표시
const zf = z => z <= 16 ? z : 16 + (z - 16) * HK, zfInv = v => v <= 16 ? v : 16 + (v - 16) / HK, ZM = zf(ZMAX);
const MAP_H = Math.round(MAP_W * (ZM - ZMIN) / XSPAN);
// 지도에서는 네 방을 모두 같은 크기로 그림: 한유지 방(실제 15×12m)을 12×10m로 줄여 표시
const bw = (x, z) => (x >= 10 && z <= 0) ? [10 + (x - 10) * 0.8, z * 10 / 12] : [x, z];
const bwInv = (x, z) => (x >= 10 && z <= 0) ? [10 + (x - 10) / 0.8, z * 1.2] : [x, z];
const mx = x => (x - XMIN) / XSPAN * MAP_W, mz = z => (zf(z) - ZMIN) / (ZM - ZMIN) * MAP_H;
{
  const base = $('map-base'), me = $('map-me'); base.width = me.width = MAP_W; base.height = me.height = MAP_H;
  const g = base.getContext('2d');
  g.fillStyle = 'rgba(8,8,10,.9)'; g.fillRect(0, 0, MAP_W, MAP_H);
  const rect = (x1, z1, x2, z2, col) => { g.fillStyle = col; g.fillRect(mx(x1), mz(z1), mx(x2) - mx(x1), mz(z2) - mz(z1)); };
  rect(-4, 10, 4, 16, '#3a3026'); rect(-2.5, 16, 2.5, TUN_END, '#46382a');
  rect(-10, -10, 10, 10, '#2f3037');
  rect(-22, -10, -10, 0, '#7a2f2a'); rect(10, -10, 22, 0, '#1f6a68'); rect(-22, 0, -10, 10, '#3a3b40'); rect(10, 0, 22, 10, '#3a3b40');
  g.save(); g.translate(mx(0), mz(0)); g.rotate(HUB_ROT); const ph = (PED * 2) / XSPAN * MAP_W; g.fillStyle = '#8a8c96'; g.fillRect(-ph / 2, -ph / 2, ph, ph); g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 15px ${FONT}`; g.fillStyle = '#f1efe9';
  for (const [k, x, z] of [['A', -16, -5], ['B', 16, -5], ['C', -16, 5], ['D', 16, 5]]) { g.font = `700 10px ${FONT}`; g.fillText(CONFIG.rooms[k].title || '제목 미정', mx(x), mz(z) - 8); g.font = `700 14px ${FONT}`; g.fillText(CONFIG.rooms[k].artist, mx(x), mz(z) + 8); }
  g.fillText('홀', mx(0), mz(8.4)); g.font = `400 12px ${FONT}`; g.fillText('기획의도', mx(0), mz(13)); g.fillText('복도 (누르면 입구로)', mx(0), mz(33));
  const mg = me.getContext('2d');
  window.__drawMe = () => {
    mg.clearRect(0, 0, MAP_W, MAP_H);
    const [bx_, bz_] = bw(camera.position.x, camera.position.z), x = mx(bx_), z = mz(bz_), yaw = camera.rotation.y, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    mg.fillStyle = 'rgba(255,230,120,.28)'; mg.beginPath(); mg.moveTo(x, z); mg.arc(x, z, 34, Math.atan2(dz, dx) - 0.6, Math.atan2(dz, dx) + 0.6); mg.closePath(); mg.fill();
    mg.fillStyle = '#ffe278'; mg.strokeStyle = '#000'; mg.lineWidth = 2; mg.beginPath(); mg.arc(x, z, 6, 0, 6.3); mg.fill(); mg.stroke();
  };
  me.addEventListener('click', e => {
    if (!menuOpen) return; e.stopPropagation();
    const r = me.getBoundingClientRect();
    const [wx, wz] = bwInv(((e.clientX - r.left) / r.width) * XSPAN + XMIN, zfInv(((e.clientY - r.top) / r.height) * (ZM - ZMIN) + ZMIN));
    if (wz > 16.3 && Math.abs(wx) < 6) { teleport({ x: 0, z: START_Z - 0.8, yaw: 0 }); closeMenu(true); return; }   // 복도를 누르면 복도 맨 앞(입구)으로
    let best = null;                                                    // 벽 위를 눌렀으면 가장 가까운 걸을 수 있는 자리로
    for (let rad = 0; rad <= 2.4 && !best; rad += 0.3) for (let a = 0; a < 6.3 && !best; a += 0.5) { const x = wx + Math.cos(a) * rad, z = wz + Math.sin(a) * rad; if (!blocked(x, z) && x > -21.5 && x < 24.5 && z > -11.5 && z < TUN_END - 0.5) best = { x, z }; }
    if (!best) return;
    teleport({ x: best.x, z: best.z, yaw: camera.rotation.y }); closeMenu(true);
  });
}

// ---------------------------------------------------------------- 자유 이동 (홀에 들어온 뒤)
const vel = new THREE.Vector3(); const R = 0.35;
function blocked(x, z) {
  for (const c of colliders) {
    if (c.round) { if (Math.hypot(x - c.cx, z - c.cz) < c.r - 1e-4) return true; else continue; }
    if (c.obb) {
      const dx = x - c.cx, dz = z - c.cz, xl = dx * c.c - dz * c.s, zl = dx * c.s + dz * c.c;
      if (Math.abs(xl) < c.hw + R && Math.abs(zl) < c.hd + R) return true; else continue;
    }
    if (x > c.minX - R && x < c.maxX + R && z > c.minZ - R && z < c.maxZ + R) return true;
  }
  return false;
}
function screenPose(scr, rm) {  // 휴대폰: 영상이 화면에 거의 꽉 차는 정면 자리 (눈높이도 영상 가운데로)
  const c = scr.getWorldPosition(new THREE.Vector3()), n = scr.getWorldDirection(new THREE.Vector3()), { width: w, height: h } = scr.geometry.parameters, FILL = 0.94;
  const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), half = Math.max(h / 2, w / 2 / camera.aspect) / FILL;   // 세로 화면이면 가로 폭에 맞춤
  const room = Math.abs(n.x) > 0.5 ? (n.x > 0 ? rm.x2 - c.x : c.x - rm.x1) : (n.z > 0 ? rm.z2 - c.z : c.z - rm.z1), d = Math.min(half / t, room - 0.6);   // 벽을 넘지 않게, 모자라면 시야를 넓힘
  return { p: c.addScaledVector(n, d), ry: Math.atan2(n.x, n.z), fov: THREE.MathUtils.radToDeg(Math.atan(half / d)) * 2 };
}
function enterScreen(scr, room) {
  const s = screenPose(scr, room), f0 = camera.fov, from = { p: camera.position.clone(), rx: 0, ry: camera.rotation.y }, rx0 = camera.rotation.x, a = s.ry - from.ry, dr = Math.atan2(Math.sin(a), Math.cos(a));
  aerial = { from, screen: scr, room }; vel.set(0, 0, 0);
  tween(0.7, p => { const e = ease(p); camera.position.lerpVectors(from.p, s.p, e); camera.rotation.set(rx0 * (1 - e), from.ry + dr * e, 0); setFov(f0 + (s.fov - f0) * e); }, () => { const q = screenPose(scr, room); camera.position.copy(q.p); setFov(q.fov); });
}
function dashTo(pt, gap = 0) {   // 바닥 클릭 → 그 지점으로 슉 이동 (벽·기둥은 통과하지 않음). gap = 그 앞에서 멈출 거리(벽을 터치했을 때)
  const x0 = camera.position.x, z0 = camera.position.z;
  let dx = pt.x - x0, dz = pt.z - z0, dist = Math.hypot(dx, dz);
  if (gap) { const k = Math.max(0, 1 - gap / dist); dx *= k; dz *= k; dist *= k; }
  if (dist < 0.6 || dist > 16) return;
  let best = 0;
  for (let t = 0.1; t <= 1.0001; t += 0.1) { const x = x0 + dx * t, z = z0 + dz * t; if (blocked(x, z)) break; best = t; }
  if (best < 0.1) return;
  const x1 = x0 + dx * best, z1 = z0 + dz * best, rx0 = camera.rotation.x; stepSound();
  tween(0.44, p => { const e = ease(p); if (IS_MOBILE) camera.rotation.x = rx0 * (1 - e);   // 걸어가면 시선을 다시 정면으로
    camera.position.x = x0 + (x1 - x0) * e; camera.position.z = z0 + (z1 - z0) * e; camera.fov = FOV + 4 * Math.sin(p * Math.PI); camera.updateProjectionMatrix(); },
    () => { camera.fov = FOV; camera.updateProjectionMatrix(); vel.set(0, 0, 0); });
}
function moveFree(dt) {
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize();
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const speed = keys.ShiftLeft || keys.ShiftRight ? 6.0 : 3.5;
  const target = new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(right, s);
  if (target.lengthSq() > 0) target.normalize().multiplyScalar(speed);
  vel.lerp(target, 1 - Math.exp(-10 * dt));
  const dx = vel.x * dt, dz = vel.z * dt;
  for (const c of colliders) if (c.round) {   // 둥근 영역 안으로 들어가려 하면 멈추지 않고 둘레를 따라 밀려 나감
    let ox = camera.position.x + dx - c.cx, oz = camera.position.z + dz - c.cz; const d = Math.hypot(ox, oz);
    if (d >= c.r || d < 0.01) continue; ox = c.cx + ox / d * c.r; oz = c.cz + oz / d * c.r;
    if (!blocked(ox, oz)) { camera.position.set(ox, EYE, oz); return; }
  }
  if (!blocked(camera.position.x + dx, camera.position.z)) camera.position.x += dx;
  if (!blocked(camera.position.x, camera.position.z + dz)) camera.position.z += dz;
  camera.position.y = EYE;
}

// ---------------------------------------------------------------- 메인 루프
const zoneLights = { hub: [], A: [], B: [], C: [], D: [], cave: [] };
const zoneOf = (x, z) => z >= 10.5 ? 'cave' : x <= -10.3 ? (z < 0 ? 'A' : 'C') : x >= 10.3 ? (z < 0 ? 'B' : 'D') : 'hub';
scene.traverse(o => { if (o.isPointLight || o.isSpotLight) zoneLights[zoneOf(o.position.x, o.position.z)].push(o); });
let curZone = '';
function applyZone(zn) {
  const on = new Set(zoneLights[zn.replace('-', '')]);
  if (zn.endsWith('-')) { }   // 전시실 안쪽: 그 방 조명만 (벽 너머 중앙홀 조명까지 계산하지 않아 영상이 덜 끊김)
  else if (zn === 'cave1') { zoneLights.cave.forEach(l => on.add(l)); zoneLights.hub.forEach(l => on.add(l)); }
  else if (zn === 'cave2') zoneLights.cave.forEach(l => on.add(l));
  else if (zn === 'hub') for (const k of 'ABCD') zoneLights[k].forEach(l => { if (l.isPointLight) on.add(l); });
  else zoneLights.hub.forEach(l => on.add(l));
  for (const k in zoneLights) zoneLights[k].forEach(l => { l.visible = on.has(l); });
  curZone = zn;
}
const look = new THREE.Vector3();
const zoneNow = () => {
  const x = camera.position.x, z = camera.position.z; if (z >= 24) return 'cave2'; if (z >= 10.5) return 'cave1';
  const zn = zoneOf(x, z); if (zn === 'hub') return zn;
  camera.getWorldDirection(look);
  return Math.abs(x) > 12.5 && look.x * Math.sign(x) > -0.3 ? zn + '-' : zn;   // 문가이거나 중앙홀 쪽을 보면 홀 조명도 켬
};
let warming = true;   // 처음 보이는 곳만 준비해 입장 버튼을 열고, 나머지는 관람객이 복도를 지나는 동안 나눠서 준비
// 셰이더가 다 준비됐는지 직접 확인 (three 의 compileAsync 는 도중에 재질이 지워지면 영영 끝나지 않을 수 있음)
const shadersReady = async (max = 5000) => { const t = performance.now(); while (performance.now() - t < max && !renderer.info.programs.every(p => p.isReady())) await new Promise(r => setTimeout(r, 15)); };
(async () => {
  try { applyZone(zoneNow()); renderer.compile(scene, camera); await shadersReady(); } catch (e) { console.warn('첫 준비 중 문제', e); }
  warming = false; applyZone(zoneNow());
  for (let ok = 0, last = performance.now(); ok < 12;) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); ok = n - last < 90 ? ok + 1 : 0; last = n; }   // 끊김 없이 12장면을 이어 그린 뒤에 버튼을 엶
  setTimeout(ticketReady, 0);
  await prepareRest();
})();
async function prepareZone(zn) {   // 한 구역의 조명 조합을 셰이더 한두 개씩 나눠 준비. 조명은 매번 지금 구역으로 되돌려 화면이 깜빡이지 않음
  const one = new Map(); scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) if (!one.has(m)) one.set(m, o); });
  const list = [...new Set(one.values())]; let i = 0;
  while (i < list.length) {
    await calmFrame(); const t = performance.now(), n = renderer.info.programs.length; applyZone(zn);
    while (i < list.length && performance.now() - t < 10 && renderer.info.programs.length < n + 1) renderer.compile(list[i++], camera, scene);
    applyZone(zoneNow()); if (renderer.info.programs.length > n) await shadersReady(1500);
  }
}
async function prepareRest() {
  try {
    await prepareZone('cave1');
    for (const f of shelfQueue) { await calmFrame(); await f(); }
    for (const zn of ['hub', 'A', 'B', 'C', 'D', 'A-', 'B-', 'C-', 'D-']) await prepareZone(zn);
  } catch (e) { console.warn('나머지 준비 중 문제', e); }
  restDone();
}
setTimeout(ticketReady, 15000);   // 준비가 늦어져도 15초 뒤에는 입장할 수 있게
const clock = new THREE.Clock();
let fogN = 40, fogF = 140;
const fl = { t: 0, next: 45, m: 1 };   // 첫 깜빡임은 입장 45초 뒤, 이후 3분마다
function step(dt) {
  if (!warming) { const zn = zoneNow(); if (zn !== curZone) applyZone(zn); }
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i]; a.t += dt; const p = Math.min(a.t / a.dur, 1); a.fn(p);
    if (p >= 1) { anims.splice(i, 1); a.done && a.done(); }
  }
  if (mode === 'free' && controls.isLocked && !modalOpen && !busy() && !aerial) moveFree(dt);
  // 사진을 통과할 때 흐려짐
  const cz = camera.position.z;
  const fwd = c => (c.z <= cz + 0.5 ? Math.abs(cz - c.z) : 99);   // 이미 지나온(뒤쪽) 사진은 '가장 가까운 사진' 계산에서 제외
  const dNear = Math.min(...cavePhotos.map(fwd));
  for (const c of cavePhotos) {
    const d = Math.abs(cz - c.z); const o = d < 1.3 ? 0.18 + 0.82 * (d / 1.3) : 1;
    const cf = Math.max(0, Math.min(1, (dNear + 1.0 - fwd(c)) / 1.0));   // 가장 가까운 사진의 설명만 보이고, 다음·이전 사진의 글자는 숨김
    c.ph.material.opacity = o; c.card.material.opacity = o * cf; c.card.visible = cf > 0.01;
  }
  { const d = Math.abs(cz - PART_Z), o = d < 1.6 ? 0.1 + 0.9 * (d / 1.6) : 1; for (const m of partMats) m.opacity = o; }   // 기획의도 벽은 가까이 가면 투명해져 통과
  // 동굴은 안개로 어둡게, 홀·전시실은 멀리까지
  const inCave = cz > 16;
  const tn = inCave ? 3 : 40, tf = inCave ? 24 : 140;
  fogN += (tn - fogN) * Math.min(1, dt * 3); fogF += (tf - fogF) * Math.min(1, dt * 3);
  scene.fog.near = fogN; scene.fog.far = fogF;
  // 권은영 방 조명: 평소엔 켜져 있다가 3분마다 한 번 지지직거리며 꺼졌다 켜짐
  {
    fl.t += dt; fl.next -= dt;
    if (fl.next <= 0) { fl.ev = 0; fl.next = 180; }        // 3분 간격
    let m = 1;
    if (fl.ev !== undefined) {
      fl.ev += dt; const e = fl.ev, slot = Math.floor(e / 0.055);
      if (fl.slot !== slot) { fl.slot = slot; fl.r = Math.random(); }
      if (e < 0.6) m = fl.r < 0.55 ? 0.05 + fl.r * 0.4 : 1;            // 지지직 (불규칙하게 깜빡)
      else if (e < 1.5) m = 0;                                          // 꺼짐
      else if (e < 2.1) m = fl.r < 0.5 ? 0.0 : 0.35 + fl.r * 0.6;       // 켜지려고 깜빡
      else { m = 1; fl.ev = undefined; }
    }
    fl.m = m;
    for (const f of flickerA) f.l.intensity = f.I * fl.m * lightScale;
  }
  // 먼지
  for (const d of dusts) {
    const a = d.geometry.attributes.position, [x0, x1, y0, y1, z0, z1] = d.userData.box;
    for (let i = 0; i < a.count; i++) {
      let y = a.getY(i) + dt * 0.03; if (y > y1) y = y0; a.setY(i, y);
      let x = a.getX(i) + Math.sin(performance.now() * 0.0002 + i) * dt * 0.03; x = Math.min(x1, Math.max(x0, x)); a.setX(i, x);
      let z = a.getZ(i) + Math.cos(performance.now() * 0.00015 + i * 1.7) * dt * 0.05; z = Math.min(z1, Math.max(z0, z)); a.setZ(i, z);
    }
    a.needsUpdate = true;
  }
  // 일시정지(계속하기 화면)에서는 영상·음악도 함께 멈춤
  paused = started && $('overlay').style.display === 'flex';
  if (paused) { for (const { v } of videos) if (!v.paused) { v.pause(); heldVideos.add(v); } }
  else if (heldVideos.size) { for (const v of heldVideos) v.play().catch(() => { }); heldVideos.clear(); }
  // 전시실 영상: 방 안에 있을 때만 재생
  let waiting = null;
  for (const vr of paused ? [] : videos) {
    const { v, room, manual, ui } = vr;
    if (ui) ui.visible = v.paused;
    const inside = camera.position.x > room.x1 && camera.position.x < room.x2 && camera.position.z > room.z1 && camera.position.z < room.z2;
    const clip = clips.get(v);
    if (clip && !clip.ready) {
      if (inside) { fetchClip(clip); if (!vr.restart && (!manual || clip.want)) waiting = clip; } else clip.want = false;
    }
    if (vr.restart) {
      // 클릭해야 재생. 들어올 때 처음 장면으로, 나가면 멈춤
      if (inside && !vr.in) { try { v.currentTime = vr.start || 0; } catch { } }
      if (!inside && vr.in) { v.pause(); try { v.currentTime = vr.start || 0; } catch { } }
      vr.in = inside;
    } else if (manual) { if (!inside && !v.paused) v.pause(); } else if (inside && v.paused && (!clip || clip.ready)) v.play().catch(e => { if (IS_MOBILE && e.name === 'NotAllowedError') v.muted = vr.forced = true; }); else if (!inside && !v.paused) v.pause();   // 미디어아트는 클릭해야 재생, 방을 나가면 멈춤
    v.volume = soundOn && !(vr.muteWhile && !vr.muteWhile.paused) ? Math.min(1, SET.vol / 50) : 0;   // 영상 소리(기본 음량 50 = 영상 100%)는 설정(음량·음소거)을 따름
    if (IS_MOBILE) { if (v.volume === 0 || !soundOn || (vr.muteWhile && !vr.muteWhile.paused)) v.muted = vr.zero = true; else if (vr.zero) { vr.zero = false; v.muted = !!vr.forced; } }   // 아이폰은 음량 조절이 안 되어 음소거로 처리
  }
  loadNote.style.display = waiting ? 'block' : 'none'; if (waiting) loadNote.textContent = `영상 불러오는 중… ${waiting.pct}%`;
  { // 장태원 방 음악: 영상을 클릭해 재생하면 함께 시작, 멈추거나 방을 나가면 서서히 꺼짐 / 복도·로비 배경음악
    const rd = RB.D, inD = camera.position.x > rd.x1 && camera.position.x < rd.x2 && camera.position.z > rd.z1 && camera.position.z < rd.z2;
    if (roomMusic) {
      // 방 배경음: 들어오면 흐르고, 영상을 클릭해 재생하는 동안에는 바로 끔
      const dv = videos.find(x => x.room === rd), vp = dv && !dv.v.paused, want = inD && !vp && soundOn && !paused;
      roomMusicVol = want ? roomMusicVol + (0.6 * Math.min(1, SET.vol / 50) - roomMusicVol) * Math.min(1, dt * 1.6) : 0;
      setVol(roomMusic, Math.max(0, Math.min(1, roomMusicVol)));
      if (want && roomMusic.paused) roomMusic.play().catch(() => { }); else if (!want && !roomMusic.paused) roomMusic.pause();
    }
    const here = camera.position.z > 10.5 ? 'corridor' : zoneOf(camera.position.x, camera.position.z) === 'hub' ? 'lobby' : '';
    for (const t of bgm) {   // 구간이 바뀌면 서서히 교차, 일시정지·소리 끄기는 바로 멈춤
      const on = started && soundOn && !paused, goal = on && t.zone === here ? Math.min(1, CONFIG.bgm.volume * (t.zone === 'lobby' ? CONFIG.bgm.lobbyScale ?? 1 : 1) * SET.vol / 50) : 0;
      t.vol = on ? t.vol + (goal - t.vol) * Math.min(1, dt * 1.5) : 0;
      setVol(t.el, Math.max(0, Math.min(1, t.vol)));
      if (on && (goal > 0 || t.vol > 0.005)) { if (t.el.paused) t.el.play().catch(() => { }); } else if (!t.el.paused) t.el.pause();
    }
  }
  { const tt = performance.now() / 1000; for (const f of animCbs) f(dt, tt); }
  updateHint(dt); updateLinkWall();
  { const show = started && camera.position.z > 16.2 && !menuOpen && !modalOpen; const b = $('go-intent'); if ((b.style.display === 'block') !== show) b.style.display = show ? 'block' : 'none';
    const sb = $('set-btn'), ss = started && camera.position.z <= 16.2 && !modalOpen; if ((sb.style.display === 'flex') !== ss) sb.style.display = ss ? 'flex' : 'none'; }
  if (IS_MOBILE) {
    document.body.classList.toggle('at-screen', !!aerial?.screen); document.body.classList.toggle('at-wall', aerial?.board === 'link' || !!aerial?.screen);   // 벽을 볼 때는 물건을 가리는 버튼을 숨김
    { const f = canFull && started && !document.fullscreenElement && !modalOpen && !menuOpen ? 'flex' : 'none', fb = $('full-btn'); if (fb.style.display !== f) fb.style.display = f; }
    const t = busy() || modalOpen || menuOpen || settingsOpen ? '' : aerial ? '돌아가기' : (mode === 'cave' && caveK > 0) || mode === 'last' ? '이전 사진' : '', b = $('back-btn'); if (b.textContent !== t) { b.textContent = t; b.style.display = t ? 'block' : 'none'; }
  }
  mapTick += dt; if (mapTick > 0.07 && window.__drawMe) { mapTick = 0; window.__drawMe(); }
}
function loop() {
  step(Math.min(clock.getDelta(), 0.05));
  if (!warming && !$('enter').classList.contains('tear')) renderer.render(scene, camera);   // 티켓이 찢어지는 동안은 가려진 3D 를 그리지 않아 더 매끄럽게
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- 시작
camera.position.set(0, EYE, START_Z);
if (DEBUG_CAM) {
  const [x, z, yaw, pitch] = DEBUG_CAM.split(',').map(Number);
  camera.position.set(x, +(qs.get('y') || EYE), z); camera.rotation.set((pitch || 0) * Math.PI / 180, (yaw || 0) * Math.PI / 180, 0);
  mode = qs.get('mode') || 'free'; started = true; $('overlay').style.display = 'none';
  if (qs.get('open')) world.remove(startWall);
  if (qs.get('wallup')) world.remove(startWall);
  if (qs.get('map')) { $('map-btn').style.display = 'flex'; if (qs.get('map') === 'big') { $('map').classList.add('big'); } }
}
window.__museum = { camera, scene, advance, step, enterAerial: sh => enterAerial(sh), exitAerial: () => exitAerial(), enterBoard: w => enterBoard(w), LW, boardItems, bgm, hangItem, render: () => renderer.render(scene, camera), get mode() { return mode; }, get caveK() { return caveK; } };   // 점검용
loop();
// 모든 텍스처가 읽힌 뒤 표시(스크린샷 검증용)
setTimeout(() => { document.title = 'ready'; }, 2500);
