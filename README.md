<div align="center">

# 🛒 같이 장보러 가요

**마을버스도 안 올라가는 산동네 어르신을, 동 행정복지센터가 이웃과 한 차에 태워 시장까지 모셔 갑니다.**

🏆 **ICT INNOHACK 2026 대상 (Grand Prize, 22팀 중 1위)**

트랙 1 「지역과 사람 연결」 · 팀 HS4 · 부산 · 2026.11.27–28

**[▶ 라이브 데모](https://jangbogi-app.vercel.app)** · [어르신 화면](https://jangbogi-app.vercel.app/?as=user) · [담당자 화면](https://jangbogi-app.vercel.app/?as=admin)

🌐 [English](#-english)

`React PWA` · `OR-Tools 배차` · `카카오맵` · `웹 푸시` · `음성 안내`

</div>

<p align="center">
  <img src="docs/screenshots/user_2_home.jpg" width="19%">
  <img src="docs/screenshots/user_3_date.jpg" width="19%">
  <img src="docs/screenshots/user_4_market.jpg" width="19%">
  <img src="docs/screenshots/user_5_confirm.jpg" width="19%">
  <img src="docs/screenshots/user_6_ticket.jpg" width="19%">
</p>
<p align="center"><sub>어르신 앱: 장보기 → 날짜 → 시장 → 확인 → 장보기 표(차가 서는 곳·모시러 가는 시각)</sub></p>

---

## ⚡ 30초 요약

| | |
| --- | --- |
| **누가 힘든가** | 부산 동구 산복도로 고지대 어르신. 계단이 많고 마을버스도 안 다녀 장보기가 큰일 |
| **무엇을 하나** | 어르신이 버튼 몇 번으로 신청하면, 동 행정복지센터가 같은 날·시간·시장 신청을 묶어 승합차 한 대로 모셔 감. 센터 직원이 **동행자**로 함께 탐 |
| **어떻게 묶나** | OR-Tools로 가까운 집끼리 묶고(한 차 최대 6명, 시연용 가정), 태우는 순서는 전수 비교로 검증 |
| **구청은 뭘 얻나** | 쌓인 신청으로 "어느 골목에 이동 지원이 필요한지" 수요 지도로 확인 |

> 시연용 MVP예요. 인물은 가상이고, 경로·시간은 미리 계산해 둔 값이에요.

---

## 👥 누가, 어떻게 쓰나요

**👵 어르신 앱**
시작 → 장보기 → **날짜** → **시장·마트** → **장소** → **오전·오후** → 확인 → 🎫 장보기 표

- 화면마다 **목소리로 읽어 줌** (브라우저 음성 합성. 시연 때 쓴 녹음 음성은 공개 저장소에서 뺐어요)
- 큰 글씨, 한 화면에 질문 하나, 언제든 🔊 다시 듣기 · 📞 전화
- 신청이 끝나면 **차가 서는 곳 지도 · 모시러 가는 시각 · 몇 호차**를 보여 줌

**🏢 담당자 화면**

| 탭 | 쓰는 곳 | 하는 일 |
| --- | --- | --- |
| 🗺️ 배차 | 동 행정복지센터 | 신청을 차별로 묶고, 호차별 색·순서·경로를 지도에 표시 |
| 🚐 운행 시뮬레이션 | 동 행정복지센터 | 실제 약 4시간을 **50초**로 재생 (모시러 감 → 장보기 → 모셔다 드림) |
| 📊 수요 지도 | 구청 | 신청이 몰린 골목 TOP 5, 장소별 신청 수 |

<p align="center">
  <img src="docs/screenshots/admin_dispatch.jpg" width="49%">
  <img src="docs/screenshots/admin_demand.jpg" width="49%">
</p>
<p align="center"><sub>왼쪽: OR-Tools 배차 결과(호차별 색·순서·경로) · 오른쪽: 구청용 수요 지도</sub></p>

신청하면 담당자 화면에 바로 떠요. 시연에서는 담당자 화면에서 **🔔 전날 알림**을 보내면 어르신 폰에 도착해요.

---

## 🚀 바로 실행

```bash
cd jangbogi-app
npm install
npm run dev
```

한 브라우저에서 탭 두 개로 열면 서로 연동돼요.

- 어르신: `http://localhost:5173/?as=user`
- 담당자: `http://localhost:5173/?as=admin`

> **카카오맵 키가 없어도 돌아가요.** 그때는 OpenStreetMap 지도로 자동 전환돼요.
> 카카오맵·웹 푸시 설정은 👉 [`jangbogi-app/README.md`](jangbogi-app/README.md)

---

## 📂 폴더 안내

| 폴더 | 무엇 |
| --- | --- |
| [`jangbogi-app/`](jangbogi-app) | **최종 제출물.** 장보기 합승 React PWA |
| [`jangbogi-app/tools/`](jangbogi-app/tools) | OR-Tools 배차·시연 데이터 생성 스크립트 (Python) |
| [`docs/screenshots/`](docs/screenshots) | README용 화면 캡처 |

---

## 🧭 배차는 이렇게 정해요

1. **승차 위치**: 집에서 가장 가까운 차도 지점 (OSRM `nearest`)
2. **묶기**: OR-Tools VRP. 정원 6명(시연용 가정), 수정2동 행정복지센터 출발
3. **순서**: 한 차 6명의 태우는 순서 **720가지를 전부 비교**해서 확인
4. **시간**: 9시 첫 픽업, 13시 전 마지막 하차. 돌아올 때는 태운 순서의 역순
5. **동행자(센터 직원)**: 픽업마다 집 앞까지 걸어가 모셔 옴 (왕복 도보 + 2분)

---

## 🚧 아직 안 된 것

- 이동 시간·경로를 **카카오내비로 바꾸기** (지금은 OSRM으로 미리 계산)
- 실제 기기 두 대에서 웹 푸시 받는지 확인
- 수정시장·이마트 문현점 좌표는 근사값, 장소 영업 여부 미확인

---

## 📜 사용한 오픈소스와 라이선스

| 이름 | 용도 | 라이선스 |
| --- | --- | --- |
| React | 화면 | MIT |
| Vite, vite-plugin-pwa, Workbox | 빌드·오프라인·서비스 워커 | MIT |
| Leaflet | 지도 (대체용) | BSD-2-Clause |
| web-push | 웹 푸시 발송 | MPL-2.0 |
| OR-Tools | 배차 계산 | Apache-2.0 |
| OSRM | 경로·이동 시간 | BSD-2-Clause |
| OpenStreetMap | 지도·도로 데이터 | ODbL |
| 고운돋움 · 고운바탕 (@fontsource) | 글꼴 | OFL-1.1 |
| 카카오맵 JavaScript API | 지도 (1순위) | 카카오 이용약관 (오픈소스 아님) |

장소 사진은 위키미디어 공용 사진이며, 사진마다 앱 화면에 작가와 라이선스를 적었어요 ([`credits.json`](jangbogi-app/src/data/credits.json)).

---

## 🌐 English

**Let's Go Grocery Shopping Together** — a shared-ride service that takes seniors living on Busan's steep hillside streets (*sanbok-doro*) to the market. The local community center groups neighbors' requests and drives them in one van.

🏆 **ICT INNOHACK 2026 Grand Prize (1st of 22 teams)** · Track 1 "Connecting Communities and People" · Team HS4 · Busan · Nov 27–28, 2026

**[▶ Live demo](https://jangbogi-app.vercel.app)** · [Senior app](https://jangbogi-app.vercel.app/?as=user) · [Staff dashboard](https://jangbogi-app.vercel.app/?as=admin)

**Summary**

- **Problem**: Seniors in the hillside areas of Dong-gu, Busan face many stairs and no village bus service, so grocery shopping is a burden.
- **Solution**: A senior requests a ride with a few taps. The community center groups requests with the same date, time slot and market into one van, and a staff member rides along as a **companion**.
- **Grouping**: OR-Tools clusters nearby homes (up to 6 people per van, a demo assumption). The pickup order is verified by checking every permutation.
- **For the district office**: Accumulated requests become a demand map showing which alleys need mobility support.

> This is a demo MVP. All people are fictional, and routes and times are precomputed.

**Senior app**: Start → Shopping → **Date** → **Market** → **Pickup place** → **Morning/Afternoon** → Confirm → 🎫 Ride ticket

- Every screen is **read aloud** (browser speech synthesis; the recorded voice used in the live demo was removed from this public repo).
- Large text, one question per screen, 🔊 replay and 📞 call buttons at any time.
- After booking, it shows a **map of the pickup point, the pickup time and the van number**.

**Staff dashboard**

| Tab | Used by | What it does |
| --- | --- | --- |
| 🗺️ Dispatch | Community center | Groups requests by van and shows each van's color, order and route on a map |
| 🚐 Ride simulation | Community center | Replays about 4 real hours in **50 seconds** (pickup → shopping → drop-off) |
| 📊 Demand map | District office | Top 5 alleys by requests and request counts per place |

New requests appear on the staff dashboard right away. In the demo, sending a **🔔 day-before reminder** from the dashboard delivers a push notification to the senior's phone.

**Run locally**

```bash
cd jangbogi-app
npm install
npm run dev
```

Open two tabs in the same browser and they stay in sync: senior `http://localhost:5173/?as=user`, staff `http://localhost:5173/?as=admin`.
**No Kakao Map key is needed**; the app falls back to OpenStreetMap. For Kakao Map and web push setup, see [`jangbogi-app/README.md`](jangbogi-app/README.md).

**How dispatch works**

1. **Pickup point**: the nearest road point to each home (OSRM `nearest`)
2. **Grouping**: OR-Tools VRP, capacity 6 (demo assumption), starting from the Sujeong 2-dong community center
3. **Order**: all **720 pickup orders** for a 6-person van are compared
4. **Time**: first pickup at 9:00, last drop-off before 13:00; drop-offs run in reverse pickup order
5. **Companion (center staff)**: walks to each door and escorts the senior (round-trip walk + 2 min)

**Not done yet**: switching travel times and routes to Kakao Navi (currently precomputed with OSRM), testing web push on two real devices, and verifying market coordinates (approximate) and opening status.

**Team HS4**: Jaegu Kang · Donghee Kim · Taeho Seo · Jeongwon Hwang. All code was written during the hackathon (Nov 27–28, 2026). Open-source licenses are listed in the table above.

---

<div align="center">

**팀 HS4** · 강재구 · 김동희 · 서태호 · 황정원

<sub>모든 코드는 해커톤 기간(2026-11-27 ~ 11-28) 안에 작성했습니다.</sub>

</div>
