"""Precompute demo data for To Market Together (같이 장보러 가요, HS4).
Outputs JSON with depot, places, 18 residents (real coordinates on 동구 산복도로),
boarding points (nearest drivable road via OSRM), OR-Tools VRP result for 17 & 18 people,
and road geometry for go / return legs.
Travel times: OSRM public demo (car). To be swapped to Kakao Mobility when the key exists.
"""
import json, math, sys, time, urllib.request, urllib.parse
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

OUT = sys.argv[1]
CAND = sys.argv[2]
UA = {"User-Agent": "hs4-hackathon-demo"}

def get(url, t=30):
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t))
        except Exception as e:
            print("retry", e, file=sys.stderr); time.sleep(2 + i * 2)
    raise RuntimeError(url)

DEPOT = {"id": "depot", "name": "수정2동 행정복지센터", "addr": "부산 동구 수정중로11번길 23", "lat": 35.129973, "lon": 129.042648}
PLACES = [
    {"id": "sujeong", "kind": "market", "name": "수정시장", "addr": "부산 동구 고관로 106", "lat": 35.128928, "lon": 129.046626, "approx": True},
    {"id": "choryang", "kind": "market", "name": "초량전통시장", "addr": "부산 동구 초량동", "lat": 35.118216, "lon": 129.039907},
    {"id": "busanjin", "kind": "market", "name": "부산진시장", "addr": "부산 동구 범일로", "lat": 35.13638, "lon": 129.058831},
    {"id": "pyeonghwa", "kind": "market", "name": "평화시장", "addr": "부산 동구 자유평화로", "lat": 35.141446, "lon": 129.060273},
    {"id": "jayu", "kind": "market", "name": "자유시장", "addr": "부산 동구 조방로", "lat": 35.140877, "lon": 129.060452},
    {"id": "emart", "kind": "mart", "name": "이마트 문현점", "addr": "부산", "lat": 35.144293, "lon": 129.064241, "approx": True},
    {"id": "lotte", "kind": "mart", "name": "롯데마트 광복점", "addr": "부산 중구", "lat": 35.097774, "lon": 129.036248},
    {"id": "homeplus", "kind": "mart", "name": "홈플러스 익스프레스 좌천점", "addr": "부산 동구 좌천동", "lat": 35.130925, "lon": 129.0488},
    {"id": "topmart", "kind": "mart", "name": "탑마트 초량점", "addr": "부산 동구 초량로13번길 53", "lat": 35.11684, "lon": 129.039543},
]
NAMES = ["김순자", "박말순", "이복례", "최영자", "정옥순", "강춘자", "조금례", "윤정희", "장순이", "임복순",
         "한말자", "오영희", "서순덕", "신옥자", "권분이", "황정자", "안순례", "송말년"]

cand = json.load(open(CAND))
BAD = {"school", "kindergarten", "pitch", "toilets", "parking", "townhall", "artwork", "trunk", "path"}
cand = [c for c in cand if c["road"] and "터널" not in c["road"] and c["elev"] >= 55 and c.get("type") not in BAD]  # 학교·운동장·등산로 등 집이 아닌 곳 제외(Nominatim 역지오코딩)
# spread: sort by latitude, take evenly
cand.sort(key=lambda c: c["lat"])
step = len(cand) / 18
homes = [cand[int(i * step)] for i in range(18)]

residents = []
for i, h in enumerate(homes):
    walk_m = round(h["snap"] * 1.4)  # straight-line snap distance x1.4 (alleys/stairs) -- estimate
    walk_min = max(1, round(walk_m / 0.7 / 60))  # elderly pace 0.7 m/s, escorted
    r = get("https://nominatim.openstreetmap.org/reverse?" + urllib.parse.urlencode(
        {"lat": h["lat"], "lon": h["lon"], "format": "json", "accept-language": "ko", "zoom": 18}))
    a = r.get("address", {})
    addr = " ".join(x for x in ["부산 동구", a.get("road") or h["road"], a.get("house_number", "")] if x).strip()
    dong = a.get("quarter") or a.get("suburb") or a.get("neighbourhood") or ""
    residents.append({"id": f"r{i+1:02d}", "name": NAMES[i], "addr": addr, "dong": dong,
                      "home": [h["lat"], h["lon"]], "board": [h["slat"], h["slon"]], "boardRoad": h["road"],
                      "walkM": walk_m, "walkMin": walk_min, "elev": h["elev"]})
    time.sleep(1.1)

# demo user = resident nearest to depot-ish north cluster, make her 김순자 and the "live" applicant
market = PLACES[0]

def table(points):
    coords = ";".join(f"{p[1]},{p[0]}" for p in points)
    d = get(f"https://router.project-osrm.org/table/v1/driving/{coords}?annotations=duration,distance")
    return d["durations"], d["distances"]

def route(points):
    coords = ";".join(f"{p[1]},{p[0]}" for p in points)
    d = get(f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson")
    rt = d["routes"][0]
    return {"coords": [[c[1], c[0]] for c in rt["geometry"]["coordinates"]],
            "legs": [round(l["duration"]) for l in rt["legs"]], "sec": round(rt["duration"]), "m": round(rt["distance"])}

def solve(rs, nveh):
    pts = [[DEPOT["lat"], DEPOT["lon"]]] + [r["board"] for r in rs] + [[market["lat"], market["lon"]]]
    dur, _ = table(pts)
    n = len(pts); end = n - 1
    service = [0] + [r["walkMin"] * 2 * 60 + 120 for r in rs] + [0]  # round-trip walk + 2 min at door
    mgr = pywrapcp.RoutingIndexManager(n, nveh, [0] * nveh, [end] * nveh)
    rm = pywrapcp.RoutingModel(mgr)
    def tcb(i, j):
        a, b = mgr.IndexToNode(i), mgr.IndexToNode(j)
        return int(dur[a][b] + service[a])
    ti = rm.RegisterTransitCallback(tcb)
    rm.SetArcCostEvaluatorOfAllVehicles(ti)
    rm.AddDimension(ti, 3600, 4 * 3600, False, "Time")
    def dcb(i):
        nd = mgr.IndexToNode(i); return 1 if 0 < nd < end else 0
    di = rm.RegisterUnaryTransitCallback(dcb)
    rm.AddDimensionWithVehicleCapacity(di, 0, [6] * nveh, True, "Cap")
    p = pywrapcp.DefaultRoutingSearchParameters()
    p.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    p.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    p.time_limit.seconds = 15
    sol = rm.SolveWithParameters(p)
    assert sol, "no solution"
    cars = []
    for v in range(nveh):
        idx = rm.Start(v); seq = []
        while not rm.IsEnd(idx):
            nd = mgr.IndexToNode(idx)
            if 0 < nd < end: seq.append(nd)
            idx = sol.Value(rm.NextVar(idx))
        if seq: cars.append(seq)
    # brute-force check of order per car (<=6 -> 720)
    import itertools
    out = []
    for seq in cars:
        def cost(order):
            t, prev = 0, 0
            for nd in order:
                t += dur[prev][nd] + (service[prev] if prev else 0); prev = nd
            return t + dur[prev][end] + service[prev]
        best = min(itertools.permutations(seq), key=cost)
        out.append({"order": [rs[nd - 1]["id"] for nd in best], "ortoolsOptimal": abs(cost(best) - cost(seq)) < 1})
    return out

FIRST_PICKUP = 9 * 60  # minutes from midnight

def schedule(rs_by_id, car):
    ids = car["order"]
    go_pts = [[DEPOT["lat"], DEPOT["lon"]]] + [rs_by_id[i]["board"] for i in ids] + [[market["lat"], market["lon"]]]
    back_pts = [[market["lat"], market["lon"]]] + [rs_by_id[i]["board"] for i in reversed(ids)] + [[DEPOT["lat"], DEPOT["lon"]]]
    go = route(go_pts); back = route(back_pts)
    # times (minutes)
    t = FIRST_PICKUP - go["legs"][0] / 60  # depart depot so the car reaches stop 1 at 9:00
    depart = t
    stops = []
    t += go["legs"][0] / 60
    for k, rid in enumerate(ids):
        r = rs_by_id[rid]
        stops.append({"id": rid, "carArrive": round(t), "doorTime": round(t + r["walkMin"])})
        t += r["walkMin"] * 2 + 2
        t += go["legs"][k + 1] / 60
    arrive_market = t
    # gather so that the last drop-off is <= 13:00
    back_drive = sum(back["legs"][:-1]) / 60
    back_service = sum(rs_by_id[i]["walkMin"] * 2 + 2 for i in ids)
    gather = 13 * 60 - back_drive - back_service
    gather = math.floor(gather / 10) * 10  # round down to 10 min
    t = gather + back["legs"][0] / 60
    drops = []
    for k, rid in enumerate(reversed(ids)):
        r = rs_by_id[rid]
        drops.append({"id": rid, "carArrive": round(t), "doorTime": round(t + r["walkMin"])})
        t += r["walkMin"] * 2 + 2
        t += back["legs"][k + 1] / 60
    return {"order": ids, "ortoolsOptimal": car["ortoolsOptimal"], "depart": round(depart), "pickups": stops,
            "arriveMarket": round(arrive_market), "gather": gather, "drops": drops,
            "lastDrop": drops[-1]["doorTime"], "backDepot": round(t), "go": go, "back": back}

data = {"generated": time.strftime("%Y-%m-%d %H:%M"), "routing": "OSRM public demo (car) - Kakao 전환 예정",
        "depot": DEPOT, "places": PLACES, "residents": residents,
        "demo": {"today": "2026-11-28", "date": "2026-12-01", "slot": "am", "place": "sujeong", "liveUser": "r00"}}

# live applicant: choose the resident closest to depot in the north cluster as 김순자 (index chosen below)
live = max(residents, key=lambda r: r["walkM"])  # 시연 주인공: 차가 서는 곳까지 가장 먼 집(동행자가 모시러 가는 장면이 잘 보이게)
# swap names so the live applicant is 김순자
k0 = residents[0]
k0["name"], live["name"] = live["name"], k0["name"]
data["demo"]["liveUser"] = live["id"]
byid = {r["id"]: r for r in residents}

for label, rs in [("before", [r for r in residents if r["id"] != live["id"]]), ("after", residents)]:
    cars = solve(rs, 3)
    data[label] = [schedule(byid, c) for c in cars]
    print(label, [len(c["order"]) for c in data[label]], [c["ortoolsOptimal"] for c in data[label]],
          [(c["depart"], c["arriveMarket"], c["gather"], c["lastDrop"]) for c in data[label]], file=sys.stderr)

json.dump(data, open(OUT, "w"), ensure_ascii=False)
print("ok", OUT, file=sys.stderr)
