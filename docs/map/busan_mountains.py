"""부산 산지 백지도.

경계: 행정동 경계(raqoon886/Local_HangJeongDong, 부산) -> 구·군으로 합침
산지: ESA WorldCover 2021 v200 (10m) '나무 덮인 땅'(10). 가로수·작은 공원 같은 자잘한 조각은 지우고
      숲 속 작은 빈터는 메워서 '산 덩어리'만 남김.
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window
from rasterio.transform import Affine
from rasterio.features import geometry_mask
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from scipy import ndimage

HERE = Path(__file__).parent
D = HERE / 'data'
RES = 1 / 12000  # WorldCover 픽셀 크기(도)
MIN_FOREST_KM2 = 0.05  # 이보다 작은 숲 조각은 산이 아니라고 봄 (가로수, 작은 공원)
MAX_HOLE_KM2 = 0.02    # 숲 속 이보다 작은 빈터는 산의 일부로 메움 (등산로, 작은 공터)


def load_gu():
    g = json.load(open(D / 'busan_dong.geojson', encoding='utf-8'))
    by = {}
    for f in g['features']:
        p = f['properties']
        by.setdefault((p['sgg'], p['sggnm']), []).append(shape(f['geometry']).buffer(0))
    return {k: unary_union(v) for k, v in sorted(by.items())}


def read_landcover(bounds, pad=0.01):
    minx, miny, maxx, maxy = bounds
    minx, miny, maxx, maxy = minx - pad, miny - pad, maxx + pad, maxy + pad
    r0 = int(np.floor((36 - maxy) / RES)); r1 = int(np.ceil((36 - miny) / RES))
    parts = []
    # 경도 129°에서 두 장이 맞닿음
    with rasterio.open(D / 'wc_N33E126.tif') as a:
        c0 = int(np.floor((minx - 126) / RES))
        parts.append(a.read(1, window=Window(c0, r0, 36000 - c0, r1 - r0)))
    with rasterio.open(D / 'wc_N33E129.tif') as b:
        c1 = int(np.ceil((maxx - 129) / RES))
        parts.append(b.read(1, window=Window(0, r0, c1, r1 - r0)))
    lc = np.hstack(parts)
    tf = Affine(RES, 0, 126 + c0 * RES, 0, -RES, 36 - r0 * RES)
    return lc, tf


def px_km2(lat):
    return (RES * 111.32 * np.cos(np.deg2rad(lat))) * (RES * 110.57)


def mountains(lc, inside, lat):
    a = px_km2(lat)
    tree = (lc == 10) & inside
    # 가장자리를 조금 고르게 (5x5 다수결)
    smooth = ndimage.uniform_filter(tree.astype(np.float32), size=5) > 0.5
    smooth &= inside
    lab, n = ndimage.label(smooth)
    sizes = ndimage.sum(smooth, lab, index=np.arange(1, n + 1)) * a
    keep = np.zeros(n + 1, bool); keep[1:] = sizes >= MIN_FOREST_KM2
    m = keep[lab]
    holes = ~m & inside
    hl, hn = ndimage.label(holes)
    hs = ndimage.sum(holes, hl, index=np.arange(1, hn + 1)) * a
    fill = np.zeros(hn + 1, bool); fill[1:] = hs < MAX_HOLE_KM2
    m |= fill[hl]
    return tree, m


def main():
    gu = load_gu()
    busan = unary_union(list(gu.values()))
    lc, tf = read_landcover(busan.bounds)
    lat = (busan.bounds[1] + busan.bounds[3]) / 2
    inside = geometry_mask([mapping(busan)], lc.shape, tf, invert=True)
    tree, m = mountains(lc, inside, lat)
    a = px_km2(lat)
    out = {
        'busan_km2': round(inside.sum() * a, 1),
        'tree_raw_pct': round(100 * tree.sum() / inside.sum(), 1),
        'mountain_pct': round(100 * m.sum() / inside.sum(), 1),
        'mountain_km2': round(m.sum() * a, 1),
        'classes_pct': {int(k): round(100 * ((lc == k) & inside).sum() / inside.sum(), 1) for k in np.unique(lc[inside])},
        'gu': {},
    }
    for (code, name), geom in gu.items():
        gi = geometry_mask([mapping(geom)], lc.shape, tf, invert=True)
        out['gu'][name] = {'km2': round(gi.sum() * a, 1), 'mountain_pct': round(100 * (m & gi).sum() / gi.sum(), 1)}
    np.savez_compressed(HERE / 'mask.npz', m=m, inside=inside, tf=np.array(tf)[:6])
    json.dump(out, open(HERE / 'stats.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('ok')


ELEV_M = 80          # 논문 기준: 표고 80m 이상
BUILDING_R_PX = 5    # 건물 지우기: 반지름 5px(약 130~150m)보다 좁게 솟은 것은 지형이 아니라고 봄


def main_elev():
    """Copernicus GLO-30 DEM(30m)으로 해발 80m 이상인 땅. DEM은 건물·나무 높이가 섞인 표면 모델이라
    좁게 솟은 것(고층 건물)을 회색조 열림(opening)으로 깎아 낸 뒤 80m로 자른다."""
    from rasterio.merge import merge
    gu = load_gu()
    busan = unary_union(list(gu.values()))
    minx, miny, maxx, maxy = busan.bounds
    pad = 0.01
    srcs = [rasterio.open(D / f'dem_{t}.tif') for t in ['N35_00_E128_00', 'N35_00_E129_00', 'N34_00_E128_00', 'N34_00_E129_00']]
    dem, tf = merge(srcs, bounds=(minx - pad, miny - pad, maxx + pad, maxy + pad))
    for s in srcs: s.close()
    dem = dem[0].astype(np.float32)
    inside = geometry_mask([mapping(busan)], dem.shape, tf, invert=True)
    yy, xx = np.mgrid[-BUILDING_R_PX:BUILDING_R_PX + 1, -BUILDING_R_PX:BUILDING_R_PX + 1]
    disk = (xx ** 2 + yy ** 2) <= BUILDING_R_PX ** 2
    opened = ndimage.grey_opening(dem, footprint=disk)
    # 깎기는 시가지(WorldCover 50 '건물')에서만: 산봉우리는 원래 높이 그대로 둔다
    from rasterio.warp import reproject, Resampling
    lc, lc_tf = read_landcover(busan.bounds)
    built = np.zeros(dem.shape, np.uint8)
    reproject((lc == 50).astype(np.uint8), built, src_transform=lc_tf, src_crs='EPSG:4326',
              dst_transform=tf, dst_crs='EPSG:4326', resampling=Resampling.max)
    built = ndimage.binary_dilation(built.astype(bool), iterations=2)  # 건물 가장자리까지
    terrain = np.where(built, opened, dem)
    lat = (miny + maxy) / 2
    a = abs(tf.a) * 111.32 * np.cos(np.deg2rad(lat)) * abs(tf.e) * 110.57
    raw = (dem >= ELEV_M) & inside
    hi = (terrain >= ELEV_M) & inside
    lab, n = ndimage.label(hi)  # 남은 자잘한 조각 지우기
    sizes = ndimage.sum(hi, lab, index=np.arange(1, n + 1)) * a
    keep = np.zeros(n + 1, bool); keep[1:] = sizes >= MIN_FOREST_KM2
    m = keep[lab]
    out = {
        'busan_km2': round(inside.sum() * a, 1),
        'raw_dsm_pct': round(100 * raw.sum() / inside.sum(), 1),
        'elev_pct': round(100 * m.sum() / inside.sum(), 1),
        'elev_km2': round(m.sum() * a, 1),
        'gu': {},
    }
    for (code, name), geom in gu.items():
        gi = geometry_mask([mapping(geom)], dem.shape, tf, invert=True)
        out['gu'][name] = round(100 * (m & gi).sum() / gi.sum(), 1)
    # 고도 구간 지도용: 건물을 깎은 지형 높이도 함께 저장
    np.savez_compressed(HERE / 'mask_elev.npz', m=m, inside=inside, tf=np.array(tf)[:6],
                        terrain=np.clip(np.round(terrain), -50, 2000).astype(np.int16))
    json.dump(out, open(HERE / 'stats_elev.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('ok')


if __name__ == '__main__':
    main_elev() if 'elev' in sys.argv else main()
