# 산복도로 승강기 알림 (시연용 MVP)

> 산복도로 승강기가 멈추면, 주민은 계단 앞에 가서야 알게 됩니다. 멈춘 걸 미리 알리고, 돌아가는 길을 알려 드립니다.

ICT INNOHACK 2026 · ‘지역과 사람 연결’ 트랙 출품용 시연 앱입니다.

부산 원도심 산복도로에는 긴 계단 옆에 경사형 엘리베이터·모노레일이 있습니다. 자주 멈추는데, 멈췄다는 사실은 구청 게시판에만 올라옵니다. 고장 신호는 관리자에게 가지만 **주민에게 알려 주거나 다른 길을 안내하는 곳은 없습니다.** 공개된 실시간 운행 정보도 없습니다.

그래서 이 앱은 이렇게 동작합니다.

- **현장 안내원(노인일자리)·구청 담당자**가 버튼 한 번으로 상태를 바꿉니다: 운행 중 / 멈춤 / 점검 예정.
- **주민**은 지도와 목록에서 어디가 멈췄는지 보고, 멈춘 곳이면 ‘돌아가는 길’(가장 가까운 운행 중 승강기 · 가까운 버스 정류장 · 계단 수)을 봅니다. 현장에서 멈춘 걸 보면 ‘멈췄어요’를 누릅니다. 1시간 안에 2건 이상 들어오면 ‘멈춤 의심’으로 표시됩니다.
- **관리 화면**에서 승강기별 멈춤 횟수·멈춘 시간·주민 신고와 전체 기록을 봅니다.

## 실행

Python 3 + FastAPI + Uvicorn 만 있으면 됩니다(추가 설치·빌드 단계 없음).

```bash
cd app && python3 -m uvicorn server:app --host 127.0.0.1 --port 8765
```

| 화면 | 주소 | 쓰는 사람 |
|---|---|---|
| 주민 | http://127.0.0.1:8765/ | 주민 (휴대폰 폭 390px 기준, 큰 글씨) |
| 안내원 | http://127.0.0.1:8765/staff | 현장 안내원·구청 담당자 |
| 관리 | http://127.0.0.1:8765/admin | 구청 담당 부서 |

- 로그인이 없습니다. **시연용이므로 127.0.0.1 에만 띄우고 외부에 공개하지 마세요.**
- 상태 기록은 `app/state.db`(SQLite)에 쌓입니다. 지우면 처음 상태로 돌아갑니다. 관리 화면의 ‘시연 초기화’ 버튼(= `POST /api/demo/reset`)도 같은 일을 합니다.
- 환경 변수: `SANBOK_DB`(DB 파일 경로), `SANBOK_DATA`(시설 자료 파일 경로). 테스트에서 씁니다.
- 지도(Leaflet, OpenStreetMap 타일)와 보행 경로는 인터넷이 필요합니다. 인터넷이 없으면 지도 자리에 안내 문구가 뜨고 목록·상태 변경·알림은 그대로 동작합니다.

### 시연 순서(예)

1. 창 두 개: 주민 화면(`/`)과 안내원 화면(`/staff`).
2. 주민 화면에서 승강기 하나를 열고 **알림 받기**를 켭니다.
3. 안내원 화면에서 같은 승강기를 고르고 **멈춤**을 누릅니다.
4. 5초 안에 주민 화면 맨 위에 빨간 띠가 뜨고, ‘돌아가는 길’이 나옵니다.
5. (선택) 다른 승강기에서 ‘멈췄어요’를 두 번 보내면 ‘멈춤 의심’(노랑)으로 바뀝니다. 같은 기기에서는 30초 뒤에 다시 누를 수 있습니다.
6. 관리 화면(`/admin`)에서 멈춤 횟수·시간과 기록을 확인하고, ‘시연 초기화’로 되돌립니다.

## 테스트

```bash
bash app/tests/smoke.sh                 # 임시 DB로 서버를 띄워 API·화면을 확인하고 서버를 내립니다
python3 -m py_compile app/server.py
for f in common resident staff admin; do node --check app/static/$f.js; done
```

## API

| 메서드·경로 | 설명 |
|---|---|
| `GET /api/facilities` | 시설 목록(배열). 자료 항목에 더해 `status`, `status_note`, `updated_at`, `updated_ago_sec`, `updated_by`, `reports_60m`, `suspected`, `stats.stop_count`, `stats.total_stopped_minutes` 등 |
| `POST /api/status` `{facility_id, status, note?}` | 안내원·담당자 상태 입력. `status` 는 `running`/`stopped`/`maintenance`. 입력하면 ‘멈춤 의심’이 풀립니다 |
| `POST /api/report` `{facility_id}` | 주민 ‘멈췄어요’ 신고 |
| `GET /api/events?facility_id=&limit=` | 기록, 최신순 |
| `POST /api/demo/reset` | 기록을 모두 지우고 초기 상태를 다시 넣음 |
| `GET /api/meta` | 자료 파일 경로, 예시 자료 여부 |

- `suspected`(멈춤 의심): 상태가 ‘운행 중’이고, **마지막 상태 입력 뒤** 최근 60분 안에 주민 신고가 2건 이상일 때 참.
- `stop_count`: ‘멈춤’으로 바뀐 횟수. `total_stopped_minutes`: 멈춤 상태였던 시간 합계(지금 멈춰 있으면 지금까지 포함).

## 무엇이 실제이고 무엇이 시연용인가

| 항목 | 실제 / 시연 |
|---|---|
| 시설 목록·위치·계단 수·알려진 문제·버스 정류장 | `data/facilities.json`(별도 조사 자료, 항목마다 출처 표기)을 읽습니다. `coord_confidence` 가 `approx` 인 곳은 화면에 ‘위치는 대략적입니다’라고 표시합니다. |
| `data/facilities.json` 이 없을 때 | `app/sample_facilities.json` 의 **가짜 자료 3건**(이름이 `[예시]`로 시작)을 씁니다. 화면에도 ‘[예시] 자료’라고 표시됩니다. |
| 처음 상태 | 자료에 `reported_status`(공지·기사에 나온 상태)가 있으면 그 상태로 넣고 ‘공개 자료 기준’이라고 표시합니다. 없으면 **확인 없이 ‘운행 중’으로 가정**하고 ‘현장 확인 전 (초기값)’이라고 표시합니다. |
| 그 뒤의 운행 상태 | 전부 사람이 누른 값입니다(안내원 화면·API). 승강기에서 자동으로 받는 값이 아닙니다. |
| 멈춤 횟수·멈춘 시간 | 이 앱에 입력된 기록으로만 계산합니다. 실제 고장 통계가 아닙니다. |
| 걷는 시간 | 보행 경로 서버가 답하면 그 경로·시간을 쓰고(천천히 0.8 m/s 로 걸을 때의 시간도 함께 표시), 4초 안에 답이 없으면 직선거리 × 1.3 ÷ 0.8 m/s 로 추정합니다. **어느 쪽이든 경사·계단은 반영하지 않습니다.** |

## 아직 만들지 않은 것

- **실시간 센서·관제 연동**: 승강기 고장 신호를 자동으로 받지 않습니다. 공개된 실시간 운행 정보가 없어서 사람이 입력합니다.
- **문자(SMS)·카카오톡 알림**: 없습니다. ‘알림 받기’는 주민 화면을 열어 둔 동안에만 동작합니다(화면 위 띠, 진동, 브라우저 알림). 화면을 닫으면 알림이 오지 않습니다.
- **버스 도착 정보**: 정류장 이름과 거리만 보여 줍니다(‘도착 정보는 아직 연동 전’).
- **로그인·권한**: 없습니다. 누구나 상태를 바꿀 수 있으므로 공개 서버에 올리면 안 됩니다. 주민 신고 중복 방지도 기기에서 30초 막는 것뿐입니다.
- 경사·계단을 반영한 길 안내, 휠체어·유모차용 경로, 오프라인 지도.

## 구조

```
app/
  server.py               FastAPI 서버 (SQLite events 테이블 하나)
  sample_facilities.json  [예시] 가짜 시설 3건 (data/facilities.json 이 없을 때만 사용)
  static/
    index.html  resident.js   주민 화면
    staff.html  staff.js      안내원 화면
    admin.html  admin.js      관리 화면
    common.js   style.css     공통
  tests/smoke.sh          스모크 테스트
data/facilities.json      실제 시설 자료 (다른 작업에서 작성; 이 앱은 읽기만 함)
```

- 프레임워크·빌드 단계 없음(순수 HTML/CSS/JS).
- 메모 등 사람이 입력한 글자는 `textContent` 로만 화면에 넣습니다(HTML 로 해석하지 않음).
- 서버는 `data/facilities.json` 이 바뀌면 다시 읽습니다(읽다가 실패하면 기존 자료 유지).

## 오픈소스·라이선스

| 구성 요소 | 용도 | 라이선스·조건 |
|---|---|---|
| [Leaflet](https://leafletjs.com/) 1.9.4 (unpkg CDN) | 지도 표시 | BSD-2-Clause |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) 타일·지도 데이터 | 배경 지도, 경로의 바탕 자료 | ODbL, © OpenStreetMap contributors (지도에 표기). 타일 서버는 [이용 정책](https://operations.osmfoundation.org/policies/tiles/)에 따라 소량 사용만 |
| [FastAPI](https://fastapi.tiangolo.com/) | 서버 | MIT |
| [Uvicorn](https://www.uvicorn.org/) | 서버 실행 | BSD-3-Clause |
| [routing.openstreetmap.de](https://routing.openstreetmap.de/) (OSRM) | 보행 경로 | OSRM 은 BSD-2-Clause. FOSSGIS 가 운영하는 공개 서버이며 [서버 이용 정책](https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/)을 따라야 함(대량 호출 금지). 이 앱은 자세히 보기를 열 때 한 번만 묻고 결과를 기억합니다 |
| Python 표준 라이브러리 `sqlite3` | 기록 저장 | PSF License (SQLite 자체는 퍼블릭 도메인) |
| [Noto Sans KR](https://fonts.google.com/noto/specimen/Noto+Sans+KR) (Google Fonts CDN) | 한글 대체 글꼴 (기기 글꼴 다음 순서) | SIL Open Font License 1.1 |
| [Grand Hotel](https://fonts.google.com/specimen/Grand+Hotel) (Google Fonts CDN) | 글자 표지 "Sanbok Lift" | SIL Open Font License 1.1 |
| [Noto Color Emoji](https://fonts.google.com/noto/specimen/Noto+Color+Emoji) (Google Fonts CDN) | 그림 글자(🚡 🛗 🔧 등) 대체 글꼴 (기기 그림 글자 글꼴 다음 순서) | SIL Open Font License 1.1 |

화면 디자인은 사진 피드 앱처럼 흰 바탕·가는 선·둥근 카드에 상태 색 고리를 쓴 모습이며(좁은 화면은 위 막대와 아래 탭, 900px 이상은 왼쪽 옆 막대와 붙어 있는 지도), 한국어/영어 전환을 넣었고 다른 서비스나 기관의 로고·이름은 쓰지 않았습니다.
