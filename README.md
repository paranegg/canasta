# 카나스타 (Canasta)

브라우저에서 바로 하는 4인 팀전 카나스타 카드 게임입니다. 설치할 것 없이 링크만 열면 돼요.

- 플레이: https://paranegg.github.io/canasta/
- 자동 테스트: https://paranegg.github.io/canasta/test.html

## 특징
- 4인 팀전(나 + 파트너 AI vs AI 2명) / 2인 대전
- AI 4단계: 쉬움, 보통, 어려움, 전문가 (파트너와 상대를 따로 설정)
- 마우스, 손가락, 애플펜슬로 카드 드래그 앤 드롭
- 카드 소리, 카나스타·빨간 3·얼어붙은 더미 연출, 결과 화면 점수 카운트업
- 테이블 색과 카드 뒷면 테마 (메뉴에서 선택, 기기에 저장)
- 홈 화면에 추가하면 앱처럼 실행, 한 번 열어두면 오프라인에서도 동작

## 파일 구성
| 파일 | 역할 |
|---|---|
| `index.html` | 화면 뼈대 (메뉴, 시작 화면, 규칙 창) |
| `style.css` | 기본 디자인 |
| `fx.css`, `fx.js` | 연출(파티클, 얼음, 조커 반짝임), 테마. 게임 규칙과 분리되어 있어요 |
| `game.js` | 규칙 엔진, AI, 화면 그리기, 입력 처리 |
| `audio-data.js` | 카드 소리 샘플 (Kenney Casino Audio, CC0) |
| `sw.js`, `manifest.webmanifest`, `pwa.js` | 앱 설치, 오프라인 지원 |
| `icon-*.png`, `canasta-touch-icon.png` | 앱 아이콘 |
| `test.html` | AI끼리 수백 판을 돌려 규칙이 깨지지 않았는지 확인 |

## 수정하고 배포하기
1. 파일을 고쳐서 `main` 브랜치에 올리면 GitHub Pages가 1~2분 안에 반영해요.
2. 올린 뒤 `test.html`을 열어 **모두 통과**인지 확인하세요 (특히 `game.js`를 고쳤을 때).
3. 오래된 캐시를 강제로 비우고 싶으면 `sw.js`의 `VERSION` 값을 바꾸세요.

## 구현 메모
- `game.js`는 연출 코드를 모릅니다. 화면을 그릴 때 `canasta:render`, 판이 끝나면 `canasta:result` 이벤트만 보내고, `fx.js`가 화면 상태를 읽어 연출을 만들어요.
- 테스트용으로 `window.__C`에 게임 상태와 일부 함수가 노출돼 있어요 (`FAST.on=true`이면 화면 그리기와 소리를 건너뜁니다).
- 서비스 워커는 네트워크 우선이라 온라인에서는 항상 최신 파일을 받고, 오프라인일 때만 저장된 복사본을 써요.

## 출처
카드 소리: Kenney Casino Audio (CC0).
