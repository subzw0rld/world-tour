#!/usr/bin/env python3
"""
Generate 3D Gaussian Splat (.ply) scenes for Shanghai and Paris aligned to
data/cities/<cityId>.json coordinates, ready for SparkJS transcodeSpz -> scene.spz.
"""

import json
import math
import os
import struct
import numpy as np
from PIL import Image

SH_C0 = 0.28209479177387814
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class SplatBuilder:
    def __init__(self):
        self.pos = []
        self.rgb = []
        self.alpha = []
        self.scale = []
        self.rot = []

    def add_batch(self, pos, rgb, alpha, scale, rot=None):
        pos = np.asarray(pos, dtype=np.float32).reshape(-1, 3)
        n = pos.shape[0]
        if n == 0:
            return
        rgb = np.broadcast_to(np.asarray(rgb, dtype=np.float32), (n, 3)).copy()
        alpha = np.broadcast_to(np.asarray(alpha, dtype=np.float32), (n,)).copy()
        scale = np.broadcast_to(np.asarray(scale, dtype=np.float32), (n, 3)).copy()
        if rot is None:
            rot = np.zeros((n, 4), dtype=np.float32)
            rot[:, 0] = 1.0
        else:
            rot = np.broadcast_to(np.asarray(rot, dtype=np.float32), (n, 4)).copy()
        self.pos.append(pos)
        self.rgb.append(np.clip(rgb, 0.0, 1.0))
        self.alpha.append(np.clip(alpha, 0.01, 0.995))
        self.scale.append(np.clip(scale, 0.05, 400.0))
        self.rot.append(rot)

    def add_box(self, cx, cy, cz, sx, sy, sz, color, density=1.2, window_glow=None, rng=None):
        """Fill surfaces of an axis-aligned box with overlapping Gaussians."""
        if rng is None:
            rng = np.random.default_rng(42)
        base_col = np.asarray(color, dtype=np.float32)
        pts = []
        cols = []
        scales = []
        alphas = []

        # Roof
        nx = max(2, int(sx / max(density, 1.5)))
        nz = max(2, int(sz / max(density, 1.5)))
        xs = np.linspace(cx - sx / 2, cx + sx / 2, nx)
        zs = np.linspace(cz - sz / 2, cz + sz / 2, nz)
        gx, gz = np.meshgrid(xs, zs)
        roof_pts = np.stack([gx.ravel(), np.full(gx.size, cy + sy), gz.ravel()], axis=-1)
        pts.append(roof_pts)
        roof_col = np.clip(base_col * 0.75, 0, 1)
        cols.append(np.tile(roof_col, (roof_pts.shape[0], 1)))
        scales.append(
            np.tile(
                [max(0.6, sx / nx * 0.7), 0.35, max(0.6, sz / nz * 0.7)],
                (roof_pts.shape[0], 1),
            )
        )
        alphas.append(np.full(roof_pts.shape[0], 0.94, dtype=np.float32))

        # 4 vertical walls
        ny = max(2, int(sy / max(density, 1.6)))
        ys = np.linspace(cy + 0.5, cy + sy - 0.5, ny)
        for axis in range(2):
            for sign in (-1.0, 1.0):
                if axis == 0:
                    u = np.linspace(cz - sz / 2, cz + sz / 2, nz)
                    gu, gy = np.meshgrid(u, ys)
                    w_pts = np.stack(
                        [np.full(gu.size, cx + sign * sx / 2), gy.ravel(), gu.ravel()],
                        axis=-1,
                    )
                    w_scale = [0.35, max(0.6, sy / ny * 0.7), max(0.6, sz / nz * 0.7)]
                else:
                    u = np.linspace(cx - sx / 2, cx + sx / 2, nx)
                    gu, gy = np.meshgrid(u, ys)
                    w_pts = np.stack(
                        [gu.ravel(), gy.ravel(), np.full(gu.size, cz + sign * sz / 2)],
                        axis=-1,
                    )
                    w_scale = [max(0.6, sx / nx * 0.7), max(0.6, sy / ny * 0.7), 0.35]

                n_w = w_pts.shape[0]
                w_col = np.tile(base_col, (n_w, 1))
                # Height gradient (brighter near top/base)
                h_frac = np.clip((w_pts[:, 1] - cy) / max(sy, 1.0), 0.0, 1.0)
                w_col *= (0.75 + 0.35 * h_frac)[:, None]
                if window_glow is not None:
                    mask = rng.random(n_w) < 0.34
                    glow = np.asarray(window_glow, dtype=np.float32)
                    jitter = rng.uniform(0.85, 1.15, (mask.sum(), 1)).astype(np.float32)
                    w_col[mask] = np.clip(glow * jitter, 0.0, 1.0)
                pts.append(w_pts)
                cols.append(w_col)
                scales.append(np.tile(w_scale, (n_w, 1)))
                alphas.append(np.full(n_w, 0.92, dtype=np.float32))

        self.add_batch(
            np.concatenate(pts, axis=0),
            np.concatenate(cols, axis=0),
            np.concatenate(alphas, axis=0),
            np.concatenate(scales, axis=0),
        )

    def add_sphere(self, cx, cy, cz, radius, color, n_pts=450, alpha=0.95, rng=None):
        if rng is None:
            rng = np.random.default_rng(7)
        idx = np.arange(n_pts, dtype=np.float32) + 0.5
        phi = np.arccos(1.0 - 2.0 * idx / n_pts)
        theta = math.pi * (1.0 + 5.0 ** 0.5) * idx
        x = cx + radius * np.sin(phi) * np.cos(theta)
        y = cy + radius * np.cos(phi)
        z = cz + radius * np.sin(phi) * np.sin(theta)
        pts = np.stack([x, y, z], axis=-1)
        s = max(0.45, radius * 2.1 / math.sqrt(n_pts))
        base = np.asarray(color, dtype=np.float32)
        shade = 0.85 + 0.25 * np.cos(phi)[:, None]
        cols = np.clip(base * shade, 0.0, 1.0)
        self.add_batch(pts, cols, alpha, [s, s, s])

    def add_cylinder(self, cx, y0, y1, cz, r0, r1, color, n_rings=24, n_seg=20, glow_color=None, twist=0.0, rng=None):
        if rng is None:
            rng = np.random.default_rng(11)
        pts = []
        cols = []
        scales = []
        base = np.asarray(color, dtype=np.float32)
        dy = (y1 - y0) / max(n_rings, 1)
        for i in range(n_rings):
            t = i / max(n_rings - 1, 1)
            y = y0 + t * (y1 - y0)
            r = r0 + t * (r1 - r0)
            ang = np.linspace(0, 2 * math.pi, n_seg, endpoint=False) + t * twist
            x = cx + r * np.cos(ang)
            z = cz + r * np.sin(ang)
            ring_pts = np.stack([x, np.full(n_seg, y), z], axis=-1)
            ring_cols = np.tile(base * (0.75 + 0.35 * t), (n_seg, 1))
            if glow_color is not None:
                mask = rng.random(n_seg) < 0.35
                ring_cols[mask] = glow_color
            arc = max(0.35, 2 * math.pi * r / n_seg * 0.65)
            ring_scales = np.tile([arc, max(0.4, dy * 0.7), arc], (n_seg, 1))
            pts.append(ring_pts)
            cols.append(ring_cols)
            scales.append(ring_scales)
        self.add_batch(
            np.concatenate(pts, axis=0),
            np.concatenate(cols, axis=0),
            0.94,
            np.concatenate(scales, axis=0),
        )

    def add_twilight_sky_dome(self, radius=950.0, n_pts=4500):
        idx = np.arange(n_pts, dtype=np.float32) + 0.5
        # Upper hemisphere + slight band below horizon
        u = idx / n_pts
        cos_phi = 1.0 - 1.15 * u  # from +1 (zenith) to -0.15 (below horizon)
        sin_phi = np.sqrt(np.clip(1.0 - cos_phi * cos_phi, 0.0, 1.0))
        theta = math.pi * (1.0 + 5.0 ** 0.5) * idx
        x = radius * sin_phi * np.cos(theta)
        y = radius * cos_phi
        z = radius * sin_phi * np.sin(theta)
        pts = np.stack([x, y, z], axis=-1)

        # Match twilight sky in reference photo: soft lavender-blue zenith -> pink/peach horizon
        t = np.clip(cos_phi, 0.0, 1.0)
        horizon = np.array([0.82, 0.66, 0.74], dtype=np.float32)
        mid = np.array([0.56, 0.55, 0.78], dtype=np.float32)
        zenith = np.array([0.36, 0.42, 0.72], dtype=np.float32)
        cols = np.where(
            t[:, None] < 0.35,
            horizon + (mid - horizon) * (t[:, None] / 0.35),
            mid + (zenith - mid) * ((t[:, None] - 0.35) / 0.65),
        )
        # Warm sunset glow toward east/southeast
        warmth = np.clip(0.5 + 0.5 * np.cos(theta - 0.6), 0.0, 1.0) * (1.0 - t)
        cols[:, 0] = np.clip(cols[:, 0] + 0.10 * warmth, 0.0, 1.0)
        cols[:, 1] = np.clip(cols[:, 1] + 0.04 * warmth, 0.0, 1.0)

        s = radius * 2.4 / math.sqrt(n_pts)
        self.add_batch(pts, cols, 0.96, [s, s, s])

    def write_ply(self, out_path):
        pos = np.concatenate(self.pos, axis=0)
        rgb = np.concatenate(self.rgb, axis=0)
        alpha = np.concatenate(self.alpha, axis=0)
        scale = np.concatenate(self.scale, axis=0)
        rot = np.concatenate(self.rot, axis=0)
        n = pos.shape[0]

        f_dc = (rgb - 0.5) / SH_C0
        opacity = np.log(alpha / (1.0 - alpha))
        log_scale = np.log(scale)

        dtype = np.dtype(
            [
                ("x", "<f4"), ("y", "<f4"), ("z", "<f4"),
                ("f_dc_0", "<f4"), ("f_dc_1", "<f4"), ("f_dc_2", "<f4"),
                ("opacity", "<f4"),
                ("scale_0", "<f4"), ("scale_1", "<f4"), ("scale_2", "<f4"),
                ("rot_0", "<f4"), ("rot_1", "<f4"), ("rot_2", "<f4"), ("rot_3", "<f4"),
            ]
        )
        arr = np.empty(n, dtype=dtype)
        arr["x"], arr["y"], arr["z"] = pos[:, 0], pos[:, 1], pos[:, 2]
        arr["f_dc_0"], arr["f_dc_1"], arr["f_dc_2"] = f_dc[:, 0], f_dc[:, 1], f_dc[:, 2]
        arr["opacity"] = opacity
        arr["scale_0"], arr["scale_1"], arr["scale_2"] = log_scale[:, 0], log_scale[:, 1], log_scale[:, 2]
        arr["rot_0"], arr["rot_1"], arr["rot_2"], arr["rot_3"] = rot[:, 0], rot[:, 1], rot[:, 2], rot[:, 3]

        header = (
            "ply\n"
            "format binary_little_endian 1.0\n"
            f"element vertex {n}\n"
            "property float x\n"
            "property float y\n"
            "property float z\n"
            "property float f_dc_0\n"
            "property float f_dc_1\n"
            "property float f_dc_2\n"
            "property float opacity\n"
            "property float scale_0\n"
            "property float scale_1\n"
            "property float scale_2\n"
            "property float rot_0\n"
            "property float rot_1\n"
            "property float rot_2\n"
            "property float rot_3\n"
            "end_header\n"
        )
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "wb") as f:
            f.write(header.encode("ascii"))
            arr.tofile(f)
        print(f"Wrote {out_path} ({n:,} splats)")


def build_shanghai():
    rng = np.random.default_rng(2026)
    sb = SplatBuilder()
    sb.add_twilight_sky_dome(radius=980.0, n_pts=4500)

    with open(os.path.join(ROOT, "data/cities/shanghai.json"), "r", encoding="utf-8") as f:
        city = json.load(f)

    lat0 = city["geo"]["lat"]
    lng0 = city["geo"]["lng"]
    cos_lat = math.cos(math.radians(lat0))
    scale_m = 0.2  # 1 world unit = 5 meters

    def latlng_to_xz(lat, lng):
        x = (lng - lng0) * 111320.0 * cos_lat * scale_m
        z = -(lat - lat0) * 111320.0 * scale_m
        return x, z

    # 1. Ground & Huangpu River from shanghai-ground.webp (covers +/- 360 units)
    ground_path = os.path.join(ROOT, "public/images/maps/shanghai-ground.webp")
    if os.path.exists(ground_path):
        img = Image.open(ground_path).convert("RGB").resize((240, 240), Image.Resampling.BILINEAR)
        arr = np.asarray(img, dtype=np.float32) / 255.0
        extent = 360.0
        xs = np.linspace(-extent, extent, 240)
        zs = np.linspace(-extent, extent, 240)
        gx, gz = np.meshgrid(xs, zs)
        g_pts = np.stack([gx.ravel(), np.zeros(gx.size, dtype=np.float32), gz.ravel()], axis=-1)
        g_cols = arr.reshape(-1, 3)

        # Detect water pixels (blueish/dark) and style as silky twilight Huangpu River
        is_water = (g_cols[:, 2] > g_cols[:, 0] * 1.08) & (g_cols[:, 2] > 0.18)
        water_col = np.array([0.36, 0.36, 0.46], dtype=np.float32)
        g_cols[is_water] = g_cols[is_water] * 0.25 + water_col * 0.75
        # Dusk tint on urban ground
        g_cols[~is_water] = np.clip(g_cols[~is_water] * np.array([0.45, 0.42, 0.52]), 0.0, 1.0)
        sb.add_batch(g_pts, g_cols, 0.96, [2.2, 0.35, 2.2])

    # 2. Real OSM Buildings from scripts/cache/shanghai_osm.json
    osm_path = os.path.join(ROOT, "scripts/cache/shanghai_osm.json")
    cull_zones = [
        (lm["position"][0], lm["position"][2], lm.get("cullRadius", 20.0))
        for lm in city["landmarks"]
    ]

    if os.path.exists(osm_path):
        with open(osm_path, "r", encoding="utf-8") as f:
            osm = json.load(f)
        nodes = {}
        ways = []
        for el in osm.get("elements", []):
            if el.get("type") == "node":
                nodes[el["id"]] = (el["lat"], el["lon"])
            elif el.get("type") == "way":
                ways.append(el)

        building_count = 0
        for w in ways:
            tags = w.get("tags", {})
            if "building" not in tags:
                continue
            nds = w.get("nodes", [])
            coords = [latlng_to_xz(*nodes[nid]) for nid in nds if nid in nodes]
            if len(coords) < 3:
                continue
            xs_c = [c[0] for c in coords]
            zs_c = [c[1] for c in coords]
            cx = (min(xs_c) + max(xs_c)) * 0.5
            cz = (min(zs_c) + max(zs_c)) * 0.5
            if abs(cx) > 330 or abs(cz) > 330:
                continue
            # Cull hero zones
            if any((cx - zx) ** 2 + (cz - zz) ** 2 < zr ** 2 for zx, zz, zr in cull_zones):
                continue

            sx = np.clip(max(xs_c) - min(xs_c), 3.0, 32.0)
            sz = np.clip(max(zs_c) - min(zs_c), 3.0, 32.0)
            raw_h = tags.get("height") or tags.get("building:levels")
            h_m = 28.0
            if raw_h:
                try:
                    val = float(str(raw_h).split()[0].replace("m", ""))
                    h_m = val * 3.4 if "building:levels" in tags and "height" not in tags else val
                except ValueError:
                    pass
            else:
                # Taller in Lujiazui (east), mid-rise in Puxi (west)
                h_m = rng.uniform(45.0, 140.0) if cx > -20 else rng.uniform(18.0, 58.0)

            sy = np.clip(h_m * scale_m, 3.5, 48.0)
            is_lujiazui = cx > -20
            if is_lujiazui:
                facade = rng.choice(
                    [[0.14, 0.24, 0.34], [0.16, 0.20, 0.32], [0.22, 0.24, 0.34]]
                )
                glow = rng.choice(
                    [[0.98, 0.82, 0.52], [0.42, 0.88, 0.96], [0.95, 0.55, 0.45]]
                )
            else:
                facade = [0.28, 0.22, 0.24]
                glow = [0.98, 0.78, 0.44]

            sb.add_box(cx, 0.0, cz, sx, sy, sz, facade, density=4.5, window_glow=glow, rng=rng)
            building_count += 1
            if building_count >= 520:
                break

    # 3. Sculpted Hero Landmarks at exact data/cities/shanghai.json coordinates
    # Oriental Pearl TV Tower [-0.8, 0, 0.2]
    px, _, pz = -0.8, 0.0, 0.2
    sb.add_cylinder(px, 0, 74, pz, 2.2, 1.4, [0.58, 0.48, 0.56], n_rings=30, n_seg=14, glow_color=[0.98, 0.52, 0.62], rng=rng)
    # 3 slanted legs
    for a in (0, 2.094, 4.189):
        for t in np.linspace(0, 1, 20):
            lx = px + math.cos(a) * (14.0 * (1 - t) + 2.0 * t)
            lz = pz + math.sin(a) * (14.0 * (1 - t) + 2.0 * t)
            sb.add_batch([[lx, t * 24.0, lz]], [0.76, 0.62, 0.68], 0.95, [1.2, 1.2, 1.2])
    sb.add_sphere(px, 24.0, pz, 8.5, [0.98, 0.46, 0.58], n_pts=550, rng=rng)
    sb.add_sphere(px, 56.0, pz, 6.2, [0.98, 0.52, 0.68], n_pts=400, rng=rng)
    sb.add_sphere(px, 72.0, pz, 3.0, [1.0, 0.72, 0.80], n_pts=200, rng=rng)
    sb.add_cylinder(px, 74, 94, pz, 1.0, 0.25, [0.95, 0.75, 0.85], n_rings=14, n_seg=10, rng=rng)

    # Shanghai Tower [108.5, 0, 138.0] — twisting 632m spiral
    sb.add_cylinder(
        108.5, 0, 126.0, 138.0, 11.5, 5.2,
        [0.18, 0.28, 0.40], n_rings=52, n_seg=22,
        glow_color=[0.62, 0.86, 1.0], twist=2.1, rng=rng,
    )
    sb.add_sphere(108.5, 124.0, 138.0, 4.5, [0.95, 0.52, 0.48], n_pts=180, rng=rng)

    # Shanghai World Financial Center [151.9, 0, 110.9] — bottle opener
    sb.add_box(151.9, 0.0, 110.9, 13.0, 82.0, 13.0, [0.16, 0.24, 0.36], density=3.2, window_glow=[0.70, 0.88, 1.0], rng=rng)
    sb.add_box(151.9 - 5.2, 82.0, 110.9, 2.8, 14.0, 11.0, [0.22, 0.32, 0.46], density=2.8, window_glow=[0.85, 0.94, 1.0], rng=rng)
    sb.add_box(151.9 + 5.2, 82.0, 110.9, 2.8, 14.0, 11.0, [0.22, 0.32, 0.46], density=2.8, window_glow=[0.85, 0.94, 1.0], rng=rng)
    sb.add_box(151.9, 95.0, 110.9, 13.0, 3.2, 11.0, [0.75, 0.88, 1.0], density=2.6, rng=rng)

    # Jin Mao Tower [114.8, 0, 98.4] — tiered pagoda
    for tier, (y0, h, w) in enumerate([(0, 30, 12.5), (30, 22, 10.0), (52, 16, 7.6), (68, 11, 5.2)]):
        sb.add_box(114.8, y0, 98.4, w, h, w, [0.24, 0.28, 0.36], density=3.0, window_glow=[0.98, 0.84, 0.56], rng=rng)
    sb.add_cylinder(114.8, 79, 86, 98.4, 1.2, 0.25, [0.98, 0.88, 0.62], n_rings=8, n_seg=8, rng=rng)

    # The Bund [-178.9, 0, 15.6] — warm golden historic waterfront
    for i, dz in enumerate(np.linspace(-55, 55, 8)):
        sb.add_box(
            -178.9 + math.sin(dz * 0.02) * 8.0, 0.0, 15.6 + dz,
            11.0, 12.0 + (i % 3) * 3.5, 11.0,
            [0.56, 0.40, 0.26], density=3.2, window_glow=[1.0, 0.80, 0.42], rng=rng,
        )

    # Monument to the People's Heroes [-174.2, 0, -85.7]
    sb.add_cylinder(-174.2, 0, 1.2, -85.7, 10.5, 10.5, [0.72, 0.62, 0.52], n_rings=3, n_seg=22, rng=rng)
    sb.add_cylinder(-174.2, 1.2, 19.0, -85.7, 2.2, 0.7, [0.98, 0.80, 0.54], n_rings=16, n_seg=12, rng=rng)

    # Shanghai International Convention Center [-68.5, 0, 1.1]
    sb.add_box(-68.5, 0.0, 1.1, 22.0, 8.0, 14.0, [0.46, 0.36, 0.36], density=3.2, window_glow=[0.98, 0.78, 0.50], rng=rng)
    sb.add_sphere(-74.0, 10.0, 1.1, 5.2, [0.55, 0.78, 0.96], n_pts=240, rng=rng)
    sb.add_sphere(-63.0, 10.0, 1.1, 4.4, [0.55, 0.78, 0.96], n_pts=200, rng=rng)

    out_ply = os.path.join(ROOT, "public/models/shanghai/scene.ply")
    sb.write_ply(out_ply)


def build_paris():
    rng = np.random.default_rng(1889)
    sb = SplatBuilder()
    sb.add_twilight_sky_dome(radius=720.0, n_pts=3500)

    # Ground + Seine river
    xs = np.linspace(-180, 180, 140)
    zs = np.linspace(-180, 180, 140)
    gx, gz = np.meshgrid(xs, zs)
    gx_f, gz_f = gx.ravel(), gz.ravel()
    g_pts = np.stack([gx_f, np.zeros(gx_f.size, dtype=np.float32), gz_f], axis=-1)
    seine_center = 18.0 * np.sin(gx_f * 0.018) - 18.0
    is_seine = np.abs(gz_f - seine_center) < 11.0
    g_cols = np.tile(np.array([0.24, 0.22, 0.28], dtype=np.float32), (gx_f.size, 1))
    g_cols[is_seine] = np.array([0.32, 0.36, 0.50], dtype=np.float32)
    sb.add_batch(g_pts, g_cols, 0.96, [2.2, 0.35, 2.2])

    # Haussmann city blocks
    for bx in range(-130, 135, 24):
        for bz in range(-130, 135, 24):
            if math.hypot(bx, bz) < 26 or math.hypot(bx - 65, bz + 40) < 24 or math.hypot(bx + 70, bz + 55) < 22:
                continue
            if abs(bz - (18.0 * math.sin(bx * 0.018) - 18.0)) < 16.0:
                continue
            sb.add_box(
                bx, 0.0, bz, 14.0, rng.uniform(7.5, 12.0), 14.0,
                [0.44, 0.38, 0.34], density=4.0, window_glow=[0.98, 0.80, 0.46], rng=rng,
            )

    # Eiffel Tower at [0, 0..68, 0] (landmark position [0, 35, 0])
    for a in (0.785, 2.356, 3.927, 5.498):
        for t in np.linspace(0, 1, 28):
            r = 12.0 * ((1.0 - t) ** 1.55) + 1.2
            sb.add_batch(
                [[math.cos(a) * r, t * 66.0, math.sin(a) * r]],
                [0.95, 0.76, 0.42], 0.95, [1.2, 1.4, 1.2],
            )
    sb.add_box(0, 14, 0, 13.0, 2.2, 13.0, [0.96, 0.78, 0.44], density=2.5, rng=rng)
    sb.add_box(0, 32, 0, 7.5, 2.0, 7.5, [0.98, 0.82, 0.48], density=2.2, rng=rng)
    sb.add_cylinder(0, 34, 68, 0, 3.0, 0.5, [0.98, 0.80, 0.46], n_rings=24, n_seg=12, glow_color=[1.0, 0.92, 0.68], rng=rng)

    # Louvre Museum at [65, 18, -40]
    sb.add_box(65, 0, -52, 34, 12, 8, [0.56, 0.48, 0.38], density=3.2, window_glow=[0.98, 0.82, 0.48], rng=rng)
    sb.add_box(50, 0, -40, 8, 12, 24, [0.56, 0.48, 0.38], density=3.2, window_glow=[0.98, 0.82, 0.48], rng=rng)
    sb.add_box(80, 0, -40, 8, 12, 24, [0.56, 0.48, 0.38], density=3.2, window_glow=[0.98, 0.82, 0.48], rng=rng)
    # Glass pyramid
    for t in np.linspace(0, 1, 12):
        w = 13.0 * (1.0 - t) + 0.6
        sb.add_box(65, t * 9.5, -40, w, 1.0, w, [0.82, 0.88, 0.98], density=2.2, rng=rng)

    # Arc de Triomphe at [-70, 25, -55]
    sb.add_box(-76, 0, -55, 6, 16, 10, [0.64, 0.56, 0.46], density=2.8, rng=rng)
    sb.add_box(-64, 0, -55, 6, 16, 10, [0.64, 0.56, 0.46], density=2.8, rng=rng)
    sb.add_box(-70, 16, -55, 18, 8, 10, [0.72, 0.62, 0.48], density=2.8, window_glow=[1.0, 0.86, 0.56], rng=rng)

    out_ply = os.path.join(ROOT, "public/models/paris/scene.ply")
    sb.write_ply(out_ply)


if __name__ == "__main__":
    build_shanghai()
    build_paris()
