# 같이 장보러 가요 · React PWA (1번 기능: 장보기 합승)

ICT INNOHACK 2026 · 팀 HS4. 휴대폰(사용자) + 노트북(관리자) 두 기기로 시연하는 하드코딩 데모.

## 실행
```bash
npm install
npm run dev          # 개발 (서비스 워커·푸시는 꺼져 있음)
npm run build && npm run preview   # 서비스 워커까지 확인
```
- 같은 브라우저에서 두 화면 테스트: `/?as=user` 탭과 `/?as=admin` 탭을 같이 열면 BroadcastChannel로 연동된다.
- 실제 두 기기 연동은 웹 푸시(Vercel 배포 후)로 한다.

## 화면
- 사용자(폰): 시작(음성 켜기) → 첫 화면 3버튼(장보기 / 위급상황 신고·준비 중 / 준비 중) → 날짜(내일~7일 뒤, 오늘은 고를 수 없음) → 전통시장·마트 → 장소 → 오전·오후 → 확인 → 신청 완료(승차 위치 지도, 걷는 거리, 픽업 시각·호차)
- 관리자(노트북): 배차(5·6명 무작위 묶음 연출 → OR-Tools 결과, 호차별 색·순서·경로) / 운행 시뮬레이션(4시간을 50초) / 수요 지도(원 표시, 가상 데이터)
- 관리자 버튼: `시연 신청 반영`(푸시가 안 올 때 대비책), `전날 알림 보내기`, `초기화`
- 운행 시뮬레이션 `2배속`: 켜면 50초 재생이 약 25초로 빨라진다(재생 중에도 켜고 끌 수 있음).
- 감사 알림: `운행 시작`으로 재생한 운행이 끝까지 가면 사용자 폰으로 감사 알림을 한 번 보내고, 알림을 누르면 감사 편지 화면(`/?view=thanks`)이 열린다. 감사 알림을 받은 사용자 앱은 내 예약(`hs4.booking`)을 지워 신청 전 상태로 돌아간다.

## 시연 데이터 (`src/data/demo.json`, `tools/gen_demo.py`로 생성)
- 기준일 2026-11-28(토), 시연 조합 12월 1일(화) 오전 수정시장, 가상 인물 18명(시연 신청 1명 포함)
- 집 좌표: 동구 수정·초량 산복도로의 실제 좌표(표고 55~110m, 학교·공원·숲 제외). 사람 이름은 가상
- 승차 위치: OSRM `nearest`로 찾은 가장 가까운 차도 지점. 걷는 거리 = 직선 x1.4(추정)
- 이동 시간·경로: OSRM 공개 서버(자동차). **카카오 키를 받으면 카카오내비로 교체 예정**
- 배차: OR-Tools VRP(정원 6, 출발 수정2동 행정복지센터 → 시장), 픽업 지점마다 동행자 왕복 도보+2분. 호차별 순서는 720가지 전수 비교로 검증
- 시간: 9:00 첫 픽업, 마지막 하차 13:00 이전, 귀가는 태운 순서의 역순
- 재생성: `python tools/gen_demo.py out.json 후보좌표.json` (ortools, protobuf 필요)
- 차마다 다른 목적지: `python tools/gen_multi.py src/data/demo.json choryang busanjin` → 1호차 초량전통시장, 2호차(시연 주인공) 수정시장 그대로, 3호차 부산진시장.
  묶음은 그대로 두고 경로·시간만 OSRM으로 다시 계산, 태우는 순서는 전수 비교. 주인공 차는 녹음된 전날 알림 음성(rem_demo)과 맞추려고 손대지 않는다.

## 카카오맵 설정
- 지도는 카카오맵이 1순위. 키가 없거나 못 불러오면 Leaflet + OpenStreetMap으로 자동 전환된다(`src/lib/MapView.jsx`, 콘솔에 `[지도] 카카오맵 대신 …` 경고).
- 로컬: `jangbogi-app/.env.local`에 `VITE_KAKAO_JS_KEY=JavaScript키` (커밋 안 됨). 키를 바꾸면 개발 서버를 다시 켠다.
- Vercel: 환경 변수 `VITE_KAKAO_JS_KEY` 추가 후 **재배포**.
- 카카오 개발자 사이트 → 앱 → 플랫폼 키 → JavaScript 키 → **JavaScript SDK 도메인**에 여는 주소를 모두 등록(`http`/`https`, 포트까지 정확히, 끝에 `/` 없이):
  `http://localhost:5173`, 폰 테스트용 `http://(노트북 IP):5173`(와이파이가 바뀌면 IP도 바뀜), Vercel 배포 주소.
  등록 안 된 주소에서는 SDK가 401 `domain mismatched`로 막혀 OSM으로 뜬다.
- 앱 설정에서 카카오맵 사용 설정 ON 필요.

## 웹 푸시 설정 (Vercel)
1. `npx web-push generate-vapid-keys`
2. Vercel 환경 변수: `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT`(mailto:), `PUSH_SECRET`, `VITE_VAPID_PUBLIC`(=VAPID_PUBLIC), `VITE_PUSH_SECRET`(=PUSH_SECRET)
3. 배포 주소(production)에서 각 기기로 로그인 화면 → `푸시 준비` → 구독 정보 복사 → `SUB_USER`(폰) / `SUB_ADMIN`(노트북)
4. **환경 변수를 바꾸면 재배포.** 미리보기 주소에서 받은 구독은 쓰지 않는다. 키를 다시 만들면 구독도 다시.
- `PUSH_SECRET`은 화면 코드에 들어가므로 완전한 보안은 아니다(받는 기기가 우리 두 대뿐이라 시연용으로 허용).

## 아직 안 된 것
- 카카오내비 전환(지도는 카카오맵, 이동 시간·경로는 아직 OSRM으로 미리 계산한 값)
- 실제 기기 웹 푸시 수신 확인(https 배포 필요)
- 수정시장·이마트 문현점 좌표는 근사값, 장소 목록 영업 여부 미확인
- 집 좌표는 로드뷰로 한 번 더 확인 필요

## 라이선스
React(MIT), Vite(MIT), vite-plugin-pwa(MIT), Workbox(MIT), Leaflet(BSD-2), web-push(MPL-2.0), OR-Tools(Apache-2.0),
지도·경로 데이터 © OpenStreetMap contributors(ODbL), OSRM(BSD-2), 표고 SRTM(opentopodata), 역지오코딩 Nominatim,
카카오맵 JavaScript API(카카오 이용약관, 오픈소스 아님)
