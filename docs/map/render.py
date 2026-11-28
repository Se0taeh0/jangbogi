"""부산 산지 백지도 그리기 (busan_mountains.py 를 먼저 돌려 mask.npz, stats.json 생성)."""
import json
import sys
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from matplotlib.colors import ListedColormap
from matplotlib.patches import Rectangle
import matplotlib.patheffects as pe
from rasterio.transform import Affine
from shapely.geometry import Polygon, MultiPolygon

from busan_mountains import load_gu

HERE = Path(__file__).parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'out'
OUT.mkdir(parents=True, exist_ok=True)
HEADLINE = sys.argv[2] if len(sys.argv) > 2 else '44'

for f in ['GowunBatang-Bold.ttf', 'GowunDodum-Regular.ttf']:
    fm.fontManager.addfont(str(HERE / 'data' / f))
HEAD, BODY = 'Gowun Batang', 'Gowun Dodum'

INK = '#3b2a20'; MUTED = '#8a7563'
LAND = '#f4f0e8'; GREEN = '#5f8a5a'
GU_LINE = '#b3a796'; OUTLINE = '#4a3f35'

z = np.load(HERE / 'mask_elev.npz')
m = z['m']; tf = Affine(*z['tf'])
H, W = m.shape
extent = (tf.c, tf.c + tf.a * W, tf.f + tf.e * H, tf.f)
stats = json.load(open(HERE / 'stats_elev.json', encoding='utf-8'))
gu = load_gu()
LAT = 35.17

# 해발 고도 구간 (80m 이상을 모두 합치면 44% 지도의 초록과 같은 영역)
BANDS = [80, 150, 300, 500]
BAND_COLORS = ['#bcd2ae', '#8fb584', '#5f8a5a', '#365a38']
BAND_LABELS = ['80 – 150m', '150 – 300m', '300 – 500m', '500m 이상']
inside = z['inside']
band = np.digitize(z['terrain'], BANDS)
band[~m] = 0
band_pct = [100 * ((band == i) & inside).sum() / inside.sum() for i in range(5)]
# 정수로 반올림해도 합이 100이 되게 (큰 나머지 순으로 1씩 올림) -> 80m 이상 칸들의 합 = 합계 표시
_fl = [int(np.floor(v)) for v in band_pct]
for i in sorted(range(5), key=lambda i: band_pct[i] - _fl[i], reverse=True)[:100 - sum(_fl)]:
    _fl[i] += 1
band_int = _fl
# 산 이름 표시: 창 안에서 가장 높은 점에 공식 높이를 붙임 (부산시: 금정산 801.5m, 장산 634m)
PEAKS = [('금정산', '801.5m', (129.03, 129.08, 35.25, 35.31)), ('장산', '634m', (129.12, 129.18, 35.17, 35.22))]


def peak_xy(box):
    x0, x1, y0, y1 = box
    rows, cols = np.indices(band.shape, sparse=True)
    xs = tf.c + (cols + 0.5) * tf.a; ys = tf.f + (rows + 0.5) * tf.e
    win = (xs >= x0) & (xs <= x1) & (ys >= y0) & (ys <= y1)
    t = np.where(win & inside, z['terrain'], -9999)
    r, c = np.unravel_index(np.argmax(t), t.shape)
    return tf.c + (c + 0.5) * tf.a, tf.f + (r + 0.5) * tf.e, int(t[r, c])


def polys(g):
    return list(g.geoms) if isinstance(g, MultiPolygon) else [g]


def draw_map(ax, labels=True, layer='mask', peaks=False):
    ax.set_aspect(1 / np.cos(np.deg2rad(LAT)))
    ax.axis('off')
    allp = [p for g in gu.values() for p in polys(g)]
    for p in allp:  # 땅
        ax.fill(*p.exterior.xy, color=LAND, lw=0, zorder=1)
        for r in p.interiors:
            ax.fill(*r.xy, color='white', lw=0, zorder=1)
    if layer == 'mask':
        ax.imshow(np.ma.masked_where(~m, m), extent=extent, cmap=ListedColormap([GREEN]), interpolation='antialiased', zorder=2)
    else:  # 고도 구간
        ax.imshow(np.ma.masked_where(band == 0, band), extent=extent, cmap=ListedColormap(BAND_COLORS), vmin=0.5, vmax=4.5,
                  interpolation='antialiased', interpolation_stage='rgba', zorder=2)
    if peaks:
        halo = [pe.withStroke(linewidth=2.0, foreground='white')]
        for name, h, box in PEAKS:
            x, y, _ = peak_xy(box)
            ax.plot(x, y, marker='^', ms=5, color=INK, mec='white', mew=0.8, zorder=6)
            ax.text(x + 0.006, y + 0.002, f'{name} {h}', fontfamily=HEAD, fontsize=6.8, color=INK, ha='left', va='bottom', zorder=6, path_effects=halo)
    for g in gu.values():  # 구·군 경계
        for p in polys(g):
            ax.plot(*p.exterior.xy, color=GU_LINE, lw=0.5, zorder=3, solid_joinstyle='round')
    from shapely.ops import unary_union
    for p in polys(unary_union(list(gu.values()))):  # 부산 바깥 경계
        for ring in [p.exterior, *p.interiors]:  # 수영만처럼 안쪽으로 들어온 바다도 테두리
            ax.plot(*ring.xy, color=OUTLINE, lw=0.9, zorder=4, solid_joinstyle='round')
    if labels:
        fixed = {'중구': (129.043, 35.1035), '서구': (129.004, 35.097), '해운대구': (129.185, 35.168)}  # 작은 구는 겹치지 않게 직접 자리 지정
        nudge = {'동구': (0.002, 0.002), '영도구': (0.0, -0.002), '수영구': (0.003, -0.002)}
        halo = [pe.withStroke(linewidth=1.8, foreground='white')]
        for (_, name), g in gu.items():
            pt = g.representative_point() if name not in ('강서구', '기장군') else g.centroid
            dx, dy = nudge.get(name, (0, 0))
            x, y = fixed.get(name, (pt.x + dx, pt.y + dy))
            ax.text(x, y, name, fontfamily=BODY, fontsize=6.6, color=INK, ha='center', va='center', zorder=5, path_effects=halo)
    b = unary_union(list(gu.values())).bounds
    ax.set_xlim(b[0] - 0.01, b[2] + 0.01); ax.set_ylim(b[1] - 0.01, b[3] + 0.01)


def annotated():
    fig = plt.figure(figsize=(9.6, 5.4), dpi=200)
    fig.patch.set_facecolor('white')
    ax = fig.add_axes([0.02, 0.03, 0.56, 0.94])
    draw_map(ax)
    t = fig.add_axes([0.60, 0.0, 0.38, 1.0]); t.axis('off'); t.set_xlim(0, 1); t.set_ylim(0, 1)
    t.text(0, 0.80, '부산광역시', fontfamily=BODY, fontsize=15, color=MUTED, va='bottom')
    t.text(0, 0.555, f'{HEADLINE}%', fontfamily=HEAD, fontsize=78, color=GREEN, va='bottom')
    t.text(0, 0.475, '부산 땅의 절반 가까이가', fontfamily=HEAD, fontsize=17, color=INK, va='bottom')
    t.text(0, 0.415, '해발 80m가 넘는 산이에요', fontfamily=HEAD, fontsize=17, color=INK, va='bottom')
    t.add_patch(Rectangle((0, 0.285), 0.05, 0.05, color=GREEN, transform=t.transAxes))
    t.text(0.075, 0.31, '해발 80m 이상', fontfamily=BODY, fontsize=11, color=INK, va='center')
    t.plot([0, 0.05], [0.235, 0.235], color=GU_LINE, lw=1.2)
    t.text(0.075, 0.235, '구·군 경계', fontfamily=BODY, fontsize=11, color=INK, va='center')
    note = ('44.22%: 이동현, 「부산지역 구릉지 토지이용 및 주택개발에 관한 연구」,\n'
            '한국지리정보학회지 11(3), 2008 (표고 80m 이상 면적 비율)\n'
            f'지도: Copernicus DEM 30m로 다시 그린 해발 80m 이상 땅 (부산 면적의 {stats["elev_pct"]:.0f}%)\n'
            '경계: 행정동 경계 (Local_HangJeongDong)')
    t.text(0, 0.07, note, fontfamily=BODY, fontsize=7.2, color=MUTED, va='bottom', linespacing=1.6)
    fig.savefig(OUT / 'busan_mountains_44.png', facecolor='white')
    plt.close(fig)


def blank():
    fig = plt.figure(figsize=(7, 7.6), dpi=300)
    ax = fig.add_axes([0, 0, 1, 1])
    draw_map(ax, labels=False)
    fig.savefig(OUT / 'busan_mountains_blank.png', transparent=True)
    plt.close(fig)


def elev_annotated():
    fig = plt.figure(figsize=(9.6, 5.4), dpi=200)
    fig.patch.set_facecolor('white')
    ax = fig.add_axes([0.02, 0.03, 0.56, 0.94])
    draw_map(ax, layer='bands', peaks=True)
    t = fig.add_axes([0.60, 0.0, 0.38, 1.0]); t.axis('off'); t.set_xlim(0, 1); t.set_ylim(0, 1)
    t.text(0, 0.80, '부산광역시', fontfamily=BODY, fontsize=15, color=MUTED, va='bottom')
    t.text(0, 0.665, '해발 고도', fontfamily=HEAD, fontsize=40, color=INK, va='bottom')
    t.text(0, 0.605, '초록이 진할수록 높은 곳이에요', fontfamily=BODY, fontsize=13, color=MUTED, va='bottom')
    rows = [(BAND_COLORS[i - 1], BAND_LABELS[i - 1], band_int[i]) for i in range(4, 0, -1)] + [(LAND, '80m 미만', band_int[0])]
    y = 0.515
    for color, label, pct in rows:
        t.add_patch(Rectangle((0, y - 0.022), 0.05, 0.044, facecolor=color, edgecolor=GU_LINE if color == LAND else color, lw=0.6, transform=t.transAxes))
        t.text(0.075, y, label, fontfamily=BODY, fontsize=11.5, color=INK, va='center')
        t.text(0.60, y, f'{pct:.0f}%', fontfamily=BODY, fontsize=11.5, color=INK, va='center', ha='right')
        y -= 0.062
    hi = sum(band_int[1:])
    t.plot([0.66, 0.68, 0.68, 0.66], [0.537, 0.537, 0.515 - 0.062 * 3 - 0.022, 0.515 - 0.062 * 3 - 0.022], color=MUTED, lw=0.8)
    t.text(0.70, 0.515 - 0.062 * 1.5, f'80m 이상\n합계 {hi:.0f}%', fontfamily=HEAD, fontsize=11.5, color=GREEN, va='center', linespacing=1.4)
    note = ('지도: Copernicus DEM 30m · 좁게 솟은 고층 건물 높이는 깎아 냄\n'
            '비율은 부산 면적 대비 (논문 값: 80m 이상 44.22%, 이동현 2008)\n'
            '경계: 행정동 경계 (Local_HangJeongDong)')
    t.text(0, 0.07, note, fontfamily=BODY, fontsize=7.2, color=MUTED, va='bottom', linespacing=1.6)
    fig.savefig(OUT / 'busan_elevation.png', facecolor='white')
    plt.close(fig)


def elev_blank():
    fig = plt.figure(figsize=(7, 7.6), dpi=300)
    ax = fig.add_axes([0, 0, 1, 1])
    draw_map(ax, labels=False, layer='bands')
    fig.savefig(OUT / 'busan_elevation_blank.png', transparent=True)
    plt.close(fig)


if 'elev' in sys.argv:
    print('bands %:', [round(p, 1) for p in band_pct], 'peaks:', [(n, peak_xy(b)) for n, _, b in PEAKS])
    elev_annotated()
    elev_blank()
else:
    annotated()
    blank()
print('saved to', OUT)
