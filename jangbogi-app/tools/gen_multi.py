"""시연 데이터의 차 3대를 각각 다른 목적지로 바꾼다 (HS4).

- demo.json의 after 묶음(누가 몇 호차인지)은 그대로 두고, 차마다 목적지를 정해 경로·시간을 OSRM으로 다시 계산한다.
- 시연 주인공(liveUser)이 탄 차는 손대지 않는다. 녹음된 전날 알림 음성(rem_demo: 픽업 시각·호차)과 맞아야 하기 때문.
- before(주인공 신청 전)는 after에서 주인공만 뺀 같은 묶음이다.
- 태우는 순서는 OR-Tools 없이 전수 비교(6명이면 720가지)로 정한다. 비용(이동 + 집 앞 동행 시간)은 gen_demo.py와 같다.
- 시간 규칙도 gen_demo.py와 같다: 첫 픽업 9:00, 마지막 하차 13:00 이전이 되게 모이는 시간을 10분 단위로 내림.

사용: python tools/gen_multi.py src/data/demo.json [목적지id ...]
      목적지는 주인공 차를 뺀 나머지 차 순서대로 (기본: choryang busanjin)
"""
import itertools, json, math, sys, time, urllib.request

UA = {"User-Agent": "hs4-hackathon-demo"}
FIRST_PICKUP = 9 * 60


def get(url, t=30):
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t))
        except Exception as e:
            print("retry", e, file=sys.stderr); time.sleep(2 + i * 2)
    raise RuntimeError(url)


def table(points):
    coords = ";".join(f"{p[1]},{p[0]}" for p in points)
    return get(f"https://router.project-osrm.org/table/v1/driving/{coords}?annotations=duration")["durations"]


def route(points):
    coords = ";".join(f"{p[1]},{p[0]}" for p in points)
    rt = get(f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson")["routes"][0]
    return {"coords": [[c[1], c[0]] for c in rt["geometry"]["coordinates"]],
            "legs": [round(l["duration"]) for l in rt["legs"]], "sec": round(rt["duration"]), "m": round(rt["distance"])}


path = sys.argv[1]
dests = sys.argv[2:] or ["choryang", "busanjin"]
data = json.load(open(path, encoding="utf-8"))
DEPOT = [data["depot"]["lat"], data["depot"]["lon"]]
places = {p["id"]: p for p in data["places"]}
byid = {r["id"]: r for r in data["residents"]}
live, live_place = data["demo"]["liveUser"], data["demo"]["place"]
svc = lambda rid: byid[rid]["walkMin"] * 2 + 2  # 동행자 집 앞 왕복 + 2분 (분)
pos = lambda pid: [places[pid]["lat"], places[pid]["lon"]]


def best_order(ids, mk):
    pts = [DEPOT] + [byid[i]["board"] for i in ids] + [mk]
    dur = table(pts); end = len(pts) - 1
    service = [0] + [svc(i) * 60 for i in ids] + [0]

    def cost(order):
        t, prev = 0, 0
        for nd in order:
            t += dur[prev][nd] + service[prev]; prev = nd
        return t + dur[prev][end] + service[prev]
    best = min(itertools.permutations(range(1, end)), key=cost)
    time.sleep(1)
    return [ids[nd - 1] for nd in best]


def schedule(ids, pid):
    mk = pos(pid)
    go = route([DEPOT] + [byid[i]["board"] for i in ids] + [mk]); time.sleep(1)
    back = route([mk] + [byid[i]["board"] for i in reversed(ids)] + [DEPOT]); time.sleep(1)
    t = FIRST_PICKUP - go["legs"][0] / 60; depart = t; t += go["legs"][0] / 60
    stops = []
    for k, rid in enumerate(ids):
        stops.append({"id": rid, "carArrive": round(t), "doorTime": round(t + byid[rid]["walkMin"])})
        t += svc(rid) + go["legs"][k + 1] / 60
    arrive = t
    gather = math.floor((13 * 60 - sum(back["legs"][:-1]) / 60 - sum(svc(i) for i in ids)) / 10) * 10
    t = gather + back["legs"][0] / 60
    drops = []
    for k, rid in enumerate(reversed(ids)):
        drops.append({"id": rid, "carArrive": round(t), "doorTime": round(t + byid[rid]["walkMin"])})
        t += svc(rid) + back["legs"][k + 1] / 60
    return {"order": ids, "place": pid, "orderBy": "bruteforce", "orderCount": math.factorial(len(ids)),
            "depart": round(depart), "pickups": stops, "arriveMarket": round(arrive), "gather": gather,
            "drops": drops, "lastDrop": drops[-1]["doorTime"], "backDepot": round(t), "go": go, "back": back}


after = data["after"]
li = next(i for i, c in enumerate(after) if live in c["order"])
others = [i for i in range(len(after)) if i != li]
assert len(dests) >= len(others), f"목적지 {len(others)}개 필요"
new_after, new_before = [], []
for i, c in enumerate(after):
    if i == li:  # 주인공 차: 그대로(목적지만 표시)
        new_after.append(dict(c, place=live_place))
        ids = [x for x in c["order"] if x != live]
        new_before.append(schedule(best_order(ids, pos(live_place)), live_place))
    else:
        pid = dests[others.index(i)]
        s = schedule(best_order(c["order"], pos(pid)), pid)
        new_after.append(s); new_before.append(s)

data["before"], data["after"] = new_before, new_after
data["multiDest"] = time.strftime("%Y-%m-%d %H:%M") + " tools/gen_multi.py (차마다 다른 목적지)"
json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False)
for label in ("before", "after"):
    for k, c in enumerate(data[label]):
        print(label, f"{k + 1}호차", places[c["place"]]["name"], len(c["order"]), "명",
              f"출발 {c['depart'] // 60}:{c['depart'] % 60:02d} 도착 {c['arriveMarket'] // 60}:{c['arriveMarket'] % 60:02d}"
              f" 모임 {c['gather'] // 60}:{c['gather'] % 60:02d} 마지막하차 {c['lastDrop'] // 60}:{c['lastDrop'] % 60:02d}")
