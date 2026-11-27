#!/usr/bin/env bash
# 산복도로 승강기 알림 — 스모크 테스트
# 임시 DB로 서버를 127.0.0.1:8765 에 띄우고 curl 로 주요 흐름을 확인한 뒤 서버를 내린다.
# 사용:  bash app/tests/smoke.sh
set -u

HOST=127.0.0.1
PORT=8765
BASE="http://$HOST:$PORT"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
export SANBOK_DB="$TMP/smoke.db"      # 실제 state.db 는 건드리지 않는다
PASS=0
FAIL=0
PID=""

ok()   { PASS=$((PASS + 1)); echo "  [통과] $1"; }
ng()   { FAIL=$((FAIL + 1)); echo "  [실패] $1"; }
check() {  # check "설명" "실제값" "기대값"
  if [ "$2" = "$3" ]; then ok "$1 → $2"; else ng "$1 → 실제 '$2', 기대 '$3'"; fi
}
# 표준입력의 JSON 을 d 로 읽어 파이썬 식을 출력
jget() { python3 -c "import sys, json; d = json.load(sys.stdin); print($1)"; }
post() { curl -sS -m 5 -X POST -H 'Content-Type: application/json' -d "$2" "$BASE$1"; }
get()  { curl -sS -m 5 "$BASE$1"; }
fac()  { get /api/facilities | FID="$FID" jget "(lambda f: $1)([x for x in d if x['id'] == __import__('os').environ['FID']][0])"; }

cleanup() {
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    kill "$PID" 2>/dev/null
    wait "$PID" 2>/dev/null
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT

if curl -s -o /dev/null -m 2 "$BASE/api/meta"; then
  echo "이미 $BASE 에 서버가 떠 있습니다. 먼저 내린 뒤 다시 실행하세요."
  exit 2
fi

echo "== 0. 서버 시작 (임시 DB: $SANBOK_DB)"
cd "$APP_DIR" || exit 2
python3 -m uvicorn server:app --host "$HOST" --port "$PORT" --log-level warning >"$TMP/server.log" 2>&1 &
PID=$!
for _ in $(seq 1 50); do
  curl -s -o /dev/null -m 1 "$BASE/api/meta" && break
  sleep 0.2
done
if ! curl -s -o /dev/null -m 2 "$BASE/api/meta"; then
  echo "서버가 뜨지 않았습니다. 로그:"; cat "$TMP/server.log"; exit 1
fi
echo "  서버 PID $PID"
get /api/meta | jget "'  자료 파일: %s (예시 자료: %s)' % (d['data_file'], d['is_sample'])"

echo "== 1. GET /api/facilities"
COUNT=$(get /api/facilities | jget "len(d)")
echo "  시설 수: $COUNT"
[ "$COUNT" -ge 1 ] && ok "시설이 1곳 이상" || ng "시설이 없음"
get /api/facilities | jget "'  상태별: ' + ', '.join('%s=%d' % (s, sum(1 for x in d if x['status'] == s)) for s in ('running', 'stopped', 'maintenance'))"
get /api/facilities | jget "'\n'.join('   - %s | %s | %s | %s' % (x['id'], x['name'], x['status'], x['updated_by']) for x in d[:5])"
# 시험 대상: 지금 '운행 중'인 첫 시설
FID=$(get /api/facilities | jget "[x['id'] for x in d if x['status'] == 'running'][0]")
export FID
echo "  시험 대상 시설: $FID"
STOP0=$(fac "f['stats']['stop_count']")
check "처음 suspected" "$(fac "f['suspected']")" "False"

echo "== 2. POST /api/report 두 번 → 멈춤 의심"
post /api/report "{\"facility_id\": \"$FID\"}" | jget "'  1번째 신고 응답: reports_60m=%s suspected=%s' % (d['reports_60m'], d['suspected'])"
check "신고 1건 뒤 suspected" "$(fac "f['suspected']")" "False"
post /api/report "{\"facility_id\": \"$FID\"}" | jget "'  2번째 신고 응답: reports_60m=%s suspected=%s' % (d['reports_60m'], d['suspected'])"
check "신고 2건 뒤 suspected" "$(fac "f['suspected']")" "True"
check "신고 2건 뒤 reports_60m" "$(fac "f['reports_60m']")" "2"
check "신고만으로는 status 유지" "$(fac "f['status']")" "running"

echo "== 3. POST /api/status stopped (메모 포함)"
post /api/status "{\"facility_id\": \"$FID\", \"status\": \"stopped\", \"note\": \"스모크 테스트: 부품 점검 <b>굵게</b>\"}" \
  | jget "'  응답: ok=%s event.status=%s event.actor=%s' % (d['ok'], d['event']['status'], d['event']['actor'])"
check "status" "$(fac "f['status']")" "stopped"
check "status_note (입력 그대로 저장, 화면에서 글자로만 표시)" "$(fac "f['status_note']")" "스모크 테스트: 부품 점검 <b>굵게</b>"
check "stop_count 증가" "$(fac "f['stats']['stop_count']")" "$((STOP0 + 1))"
check "suspected 해제" "$(fac "f['suspected']")" "False"
check "updated_by" "$(fac "f['updated_by']")" "staff"
sleep 2

echo "== 4. POST /api/status running"
post /api/status "{\"facility_id\": \"$FID\", \"status\": \"running\"}" | jget "'  응답: ok=%s event.status=%s' % (d['ok'], d['event']['status'])"
check "status" "$(fac "f['status']")" "running"
check "suspected (예전 신고는 세지 않음)" "$(fac "f['suspected']")" "False"
check "stop_count 유지" "$(fac "f['stats']['stop_count']")" "$((STOP0 + 1))"
SEC=$(fac "f['stats']['total_stopped_seconds']")
[ "$SEC" -ge 1 ] && ok "멈춘 시간 합계 ${SEC}초 (1초 이상)" || ng "멈춘 시간 합계 ${SEC}초"

echo "== 5. GET /api/events?facility_id=$FID (최신순)"
get "/api/events?facility_id=$FID&limit=10" | jget "'\n'.join('   #%s %s %-6s %-8s %-8s demo=%s %s' % (e['id'], e['ts'][11:19], e['kind'], e['status'], e['actor'], e['demo'], e['note'] or '') for e in d)"
SEQ=$(get "/api/events?facility_id=$FID&limit=10" | jget "' > '.join((e['kind'] + ':' + (e['status'] or '-')) for e in d)")
check "이벤트 순서" "$SEQ" "status:running > status:stopped > report:- > report:- > status:running"
check "limit=2 일 때 건수" "$(get "/api/events?facility_id=$FID&limit=2" | jget "len(d)")" "2"

echo "== 6. 잘못된 입력"
check "없는 시설 신고 → HTTP" "$(curl -s -o /dev/null -w '%{http_code}' -m 5 -X POST -H 'Content-Type: application/json' -d '{"facility_id": "no-such-id"}' "$BASE/api/report")" "404"
check "없는 상태값 → HTTP" "$(curl -s -o /dev/null -w '%{http_code}' -m 5 -X POST -H 'Content-Type: application/json' -d "{\"facility_id\": \"$FID\", \"status\": \"broken\"}" "$BASE/api/status")" "422"

echo "== 7. 화면 3개"
page() {  # page 경로 제목
  local code body
  code=$(curl -s -o "$TMP/page.html" -w '%{http_code}' -m 5 "$BASE$1")
  check "GET $1 HTTP" "$code" "200"
  if grep -q "<title>$2</title>" "$TMP/page.html"; then ok "GET $1 제목 '$2'"; else ng "GET $1 에 제목 '$2' 없음"; fi
}
page /      "산복도로 승강기 알림"
page /staff "산복도로 승강기 알림 — 안내원"
grep -q "시연용" "$TMP/page.html" && ok "/staff 에 '시연용' 표시" || ng "/staff 에 '시연용' 없음"
page /admin "산복도로 승강기 알림 — 관리"
grep -q "시연용" "$TMP/page.html" && ok "/admin 에 '시연용' 표시" || ng "/admin 에 '시연용' 없음"
for f in style.css common.js resident.js staff.js admin.js; do
  check "GET /static/$f HTTP" "$(curl -s -o /dev/null -w '%{http_code}' -m 5 "$BASE/static/$f")" "200"
done

echo "== 8. POST /api/demo/reset"
post /api/demo/reset '{}' | jget "'  응답: ok=%s deleted=%s seeded=%s' % (d['ok'], d['deleted'], d['seeded'])"
check "초기화 뒤 이벤트 수 = 시설 수" "$(get '/api/events?limit=1000' | jget "len(d)")" "$COUNT"
check "초기화 뒤 stop_count" "$(fac "f['stats']['stop_count']")" "$STOP0"

echo "== 9. 서버 종료"
kill "$PID" 2>/dev/null
wait "$PID" 2>/dev/null
PID=""
sleep 0.3
if curl -s -o /dev/null -m 2 "$BASE/api/meta"; then ng "서버가 아직 떠 있음"; else ok "서버 내려감 (포트 $PORT 응답 없음)"; fi
if [ -s "$TMP/server.log" ]; then echo "  서버 로그(경고 이상):"; sed 's/^/    /' "$TMP/server.log"; fi

echo
echo "결과: 통과 $PASS · 실패 $FAIL"
[ "$FAIL" -eq 0 ]
