"""把 AI 生成的 2x2 立绘网格切成 24 张带透明通道的独立全身立绘。

要点：
1. 自动检测白色分隔线定位四个面板；
2. 用「从边缘泛洪」抠掉纸纹背景 —— 不能用亮度阈值，否则白胡子等内部浅色区域会被误抠；
3. 裁到内容包围盒，统一缩放并输出。
"""
import os
import sys
from collections import deque

from PIL import Image

SRC = os.path.join(os.path.dirname(__file__), "..", ".workbuddy", "tmp", "artgen2")
OUT = os.path.join(os.path.dirname(__file__), "..", "sanguo-hunter", "assets", "sprites")

# 网格图文件名 -> 职业/阵营（每张图 4 格，顺序：左上、右上、左下、右下）
SHEETS = {
    "Chinese_ink_wash_painting__shu_2026-11-30T08-37-03.png": "war",
    "Chinese_ink_wash_painting__shu_2026-11-30T08-37-24.png": "guard",
    "Chinese_ink_wash_painting__shu_2026-11-30T08-38-03.png": "assassin",
    "Chinese_ink_wash_painting__shu_2026-11-30T08-38-19.png": "mage",
    "Chinese_ink_wash_painting__shu_2026-11-30T08-38-57.png": "archer",
    "Chinese_ink_wash_painting__shu_2026-11-30T08-39-20.png": "medic",
}

FACTIONS = ["wei", "shu", "wu", "qun"]
CELL = 256          # 输出单张尺寸
BG_TOL = 34         # 背景色容差（与邻像素比较）
BG_REF = (228, 226, 220)


def find_gutters(im):
    """定位 2x2 网格的四条分割线。

    AI 生成的网格基本以中线为中心，因此在中线邻域内寻找「墨迹密度最低
    的连续空白带」作为分割线，比全局搜索稳定得多。
    """
    g = im.convert("L")
    w, h = g.size
    p = g.load()

    def profile(horizontal):
        n = w if horizontal else h
        m = h if horizontal else w
        prof = []
        for i in range(n):
            c = 0
            for j in range(m):
                v = p[j, i] if horizontal else p[i, j]
                if v < 170:
                    c += 1
            prof.append(c / float(m))
        return prof

    def find_band(prof, mid, span):
        """在中线附近找最低密度带，返回带的中心。"""
        lo = max(0, mid - span)
        hi = min(len(prof), mid + span)
        best_start, best_len, best_sum = mid, 0, None
        i = lo
        while i < hi:
            if prof[i] < 0.004:
                j = i
                while j < hi and prof[j] < 0.004:
                    j += 1
                length = j - i
                s = sum(prof[i:j])
                if length > best_len or (length == best_len and best_sum is not None and s < best_sum):
                    best_start, best_len, best_sum = i, length, s
                i = j
            else:
                i += 1
        if best_len > 0:
            return best_start + best_len // 2
        # 退化：直接取邻域最小值
        seg = range(lo, hi)
        return min(seg, key=lambda k: prof[k])

    gx = find_band(profile(True), w // 2, int(w * 0.18))
    gy = find_band(profile(False), h // 2, int(h * 0.18))
    return gx, gx, gy, gy


def panels(im, gx, gy):
    """按十字分割线切成四个面板。"""
    w, h = im.size
    gx = max(2, min(gx, w - 2))
    gy = max(2, min(gy, h - 2))
    return [
        im.crop((0, 0, gx, gy)),
        im.crop((gx, 0, w, gy)),
        im.crop((0, gy, gx, h)),
        im.crop((gx, gy, w, h)),
    ]


def flood_alpha(pil, tol=BG_TOL):
    """从四边泛洪，把与背景色相近的连通像素设为透明。"""
    im = pil.convert("RGB")
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    q = deque()

    def is_bg(x, y):
        r, g, b = px[x, y]
        return abs(r - BG_REF[0]) <= tol and abs(g - BG_REF[1]) <= tol and abs(b - BG_REF[2]) <= tol

    for x in range(w):
        for y in (0, h - 1):
            if is_bg(x, y) and not seen[y * w + x]:
                seen[y * w + x] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg(x, y) and not seen[y * w + x]:
                seen[y * w + x] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and is_bg(nx, ny):
                seen[ny * w + nx] = 1
                q.append((nx, ny))

    # 未被泛洪到的背景像素（内部纸纹空隙）也一并处理：颜色接近背景即视为透明
    out = im.convert("RGBA")
    op = out.load()
    for y in range(h):
        for x in range(w):
            i = y * w + x
            if seen[i] or is_bg(x, y):
                op[x, y] = (op[x, y][0], op[x, y][1], op[x, y][2], 0)
    return out


def trim(pil, pad=6):
    bbox = pil.getbbox()
    if not bbox:
        return pil
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - pad); y0 = max(0, y0 - pad)
    x1 = min(pil.size[0], x1 + pad); y1 = min(pil.size[1], y1 + pad)
    return pil.crop((x0, y0, x1, y1))


def fit(pil, size=CELL):
    w, h = pil.size
    s = size / float(max(w, h))
    nw, nh = max(1, int(w * s)), max(1, int(h * s))
    return pil.resize((nw, nh), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for fname, cls in SHEETS.items():
        path = os.path.join(SRC, fname)
        if not os.path.exists(path):
            print("MISSING", fname)
            continue
        im = Image.open(path)
        gx, _, gy, _ = find_gutters(im)
        cells = panels(im, gx, gy)
        for i, cell in enumerate(cells):
            fac = FACTIONS[i]
            a = flood_alpha(cell)
            a = trim(a)
            a = fit(a)
            # 统一画布：底部对齐，居中
            canvas = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            canvas.paste(a, ((CELL - a.size[0]) // 2, CELL - a.size[1]), a)
            out = os.path.join(OUT, "%s_%s.webp" % (cls, fac))
            canvas.save(out, "WEBP", quality=82, method=6)
            sz = os.path.getsize(out)
            total += sz
            print("%-18s %6.1f KB  content=%s" % (os.path.basename(out), sz / 1024.0, a.size))
    print("TOTAL %.1f KB" % (total / 1024.0))


if __name__ == "__main__":
    main()
