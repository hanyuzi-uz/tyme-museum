# TYME 미술관 (웹 3D)

PC 브라우저(크롬/엣지)와 휴대폰에서 1인칭으로 걸어 다니며 보는 3D 미술관입니다.

## 실행 방법 (내 컴퓨터에서 보기)
브라우저 보안 때문에 `index.html`을 더블클릭하면 열리지 않습니다. 아래 중 하나로 실행하세요.

1. **Windows**: `실행.bat` 더블클릭 → 브라우저가 열립니다. (Python이 설치되어 있어야 합니다)
2. 터미널에서 이 폴더로 이동해 `python -m http.server 8080` 실행 → 브라우저에서 `http://localhost:8080`

## 관람 방법
| 구간 | 조작 |
|---|---|
| 공통 | 마우스: 시점 회전 · ESC: 일시정지 · M: 소리 · 우측 상단 지도 아이콘 / Tab / 우클릭: 지도(클릭하면 이동) · 바닥 클릭: 그 자리로 이동 |
| 시작 벽 | 클릭하면 시작 |
| 동굴 | 시점 고정, 마우스 커서로 아무 곳이나 클릭 (또는 W / Enter / Space) → 다음 사진. 왼쪽 위 '기획의도 보러가기' 버튼은 동굴에서만 보임 |
| 홀·전시실 | W A S D 이동 · Shift 달리기 · 작품/카드 클릭 → 확대 |
| 휴대폰 | 터치: 다음 사진 · 그 자리로 이동 · 작품 감상 / 밀기: 좌우·위아래 둘러보기 (복도는 좌우 고정) / 영상 터치: 화면에 꽉 차게 재생 / 지도 버튼: 바로 이동 |

## 공간 구조
동굴 입구(시작 벽) → 활동사진 6장 → 기획의도 벽 → 중앙 홀(4면 받침대 + 검은 벽 4장) → 전시실 A·B·C·D

## 내용 바꾸는 법 (코드 몰라도 됨)
| 바꿀 것 | 파일 |
|---|---|
| 전시 제목, 기획의도 문장, 조작 안내 문구 | `src/config.js` |
| 동굴 사진 | `assets/lobby-photos/1.jpg ~ 8.jpg` 교체 (장수는 `config.js`의 `lobby.count`) |
| 동굴 사진 한 줄 설명 | `assets/captions.txt` (`1 | 설명`) |
| 홀 4명 사진 | `assets/hall-photos/1~4.jpg` |
| 홀 각자 기획의도 | `assets/hall-intents.txt` (`1 | 내용`) |
| 받침대 3D 작품 | `assets/hall-3d/` 에 `.glb` 넣고 `config.js`의 `hall.models`에 등록 |
| 전시실 영상/이미지 | `assets/rooms/A~D/` 에 넣고 `config.js`의 `rooms.A.works` 에 등록 |
| 복도·로비 배경음악 | `assets/bgm/corridor.mp3`, `lobby.mp3` 교체 (크기는 `config.js`의 `bgm.volume`) |
| 로비 음악만 더 작게/크게 | `config.js`의 `bgm.lobbyScale` (지금 0.5 = 절반) |
| 로비 입구 벽 설명문 | `config.js`의 `hall.entryTexts` |
| 작품 지침 벽(로비 입구 왼편) | `config.js`의 `hall.guide` |
| 박민호 방 기획의도 크기 · 입구 커튼 | `config.js`의 `rooms.C.statementScale`, `curtain` |
| 천장의 TYME 글자 켜기/끄기 | `config.js`의 `hall.tymeOnCeiling` |
| 물건 잇기 벽의 태그·선·이유 | `connect.html` 에서 작성 → `assets/links.json` 교체 (아래 설명) |
| 잇기 벽의 네 모퉁이 자리, 물건 이름 | `src/linkdata.js`의 `CORNERS`, `RAW` |

## 물건 잇기 벽 (중앙홀 북쪽)

연결선은 평소 회색으로 항상 보입니다. 선에 마우스를 올리거나(휴대폰은 터치) 물건을 누르면 그 선만 팀원 색으로 진해지고 가운데에 이은 이유가 나옵니다. 태그는 편집 화면에만 보입니다.
팀원 색(`src/linkdata.js`의 `MEMBER_COLORS`): 권은영 빨강 · 박민호 파랑 · 한유지 초록 · 장태원 노랑. 선마다의 색은 `assets/links.json`의 `color` 입니다.
1. `실행.bat`을 켠 뒤 `http://localhost:8080/connect.html` 을 엽니다. (마우스·터치 모두 가능)
2. 물건을 눌러 태그를 적고, `다른 물건과 잇기` → 다른 팀원의 물건을 누른 뒤 이유와 선 색을 정합니다. 작업은 그 브라우저에 자동 저장됩니다.
3. 각자 `links.json 저장`으로 파일을 받아 한 사람에게 보냅니다. 그 사람이 `파일 불러와 합치기`로 모은 뒤 다시 저장합니다.
4. 완성된 `links.json`을 `assets/links.json`에 덮어쓰면 전시관에 나타납니다.

예시 자료로 미리보기: `http://localhost:8080/?links=sample`

### 3D 파일(.glb) 규격
실제 크기(m 단위), 위쪽 +Y, 원점은 바닥 중앙, 20MB 이하, 텍스처 2048px 이하.

### 영상 규격
MP4(H.264), 작품당 1~2개, 가능하면 50MB 이하. 방 비율: A·C·D = 16:9, B = 4:3.
박민호 방(C)은 `motion-loop.mp4`(정면, 14초 모션 그래픽, 자동 반복)와 `film.mp4`(오른쪽, 1분 26초 본편, 클릭 재생) 두 개를 씁니다. 본편 재생 중에는 루프 영상의 소리만 꺼집니다.

## 폴더
```
index.html      화면
connect.html    물건 잇기 편집 화면
style.css       화면 스타일
src/config.js   설정 (여기만 주로 수정)
src/main.js     3D 공간·동작 코드
src/linkdata.js 잇기 벽의 물건 목록·자리
lib/            three.js (포함되어 있어 인터넷 없이 동작)
assets/         사진·영상·3D·텍스트
floorplan.svg   평면도
views/          공간 확인용 이미지
```
