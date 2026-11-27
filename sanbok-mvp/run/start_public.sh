#!/usr/bin/env bash
# 산복도로 승강기 알림 MVP: 앱 서버와 Cloudflare 임시 터널을 독립 실행으로 띄운다.
# 사용: bash run/start_public.sh   (주소는 run/public_url.txt 에 기록)
set -u
ROOT=/home/ubuntu/innohack-vibe
RUN=$ROOT/sanbok-mvp/run
PORT=8765

# 이전 실행 정리 (PID 파일 기준, 자기 자신을 죽이지 않도록 패턴 매칭은 쓰지 않는다)
for n in server tunnel; do
  if [ -f "$RUN/$n.pid" ]; then
    kill "$(cat "$RUN/$n.pid")" 2>/dev/null
    rm -f "$RUN/$n.pid"
  fi
done
# PID 파일 없이 떠 있던 이전 서버(포트 점유)를 정리
OLD=$(ss -ltnpH 2>/dev/null | grep "127.0.0.1:$PORT" | grep -oE "pid=[0-9]+" | head -1 | cut -d= -f2)
[ -n "${OLD:-}" ] && kill "$OLD" 2>/dev/null
sleep 1

cd "$ROOT/sanbok-mvp/app"
setsid nohup python3 -m uvicorn server:app --host 127.0.0.1 --port $PORT --log-level warning \
  > "$RUN/server.log" 2>&1 < /dev/null &
echo $! > "$RUN/server.pid"
sleep 3
curl -s -o /dev/null -w "local app: %{http_code}\n" "http://127.0.0.1:$PORT/"

cd "$ROOT"
: > "$RUN/tunnel.log"
setsid nohup "$ROOT/bin/cloudflared" tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate \
  > "$RUN/tunnel.log" 2>&1 < /dev/null &
echo $! > "$RUN/tunnel.pid"

U=""
for i in $(seq 1 30); do
  U=$(grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" "$RUN/tunnel.log" | head -1)
  [ -n "$U" ] && break
  sleep 1
done
echo "URL=$U"
echo "$U" > "$RUN/public_url.txt"
