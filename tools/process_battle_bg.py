"""把 AI 生成的战场背景处理成小程序可用的资源：
   - 裁掉右下角 AI 水印
   - 裁成 16:9
   - 压缩为 WebP（控制包体）
"""
import os
import glob
from PIL import Image

SRC = os.path.join(os.path.dirname(__file__), "..", ".workbuddy", "tmp", "artgen3")
OUT = os.path.join(os.path.dirname(__file__), "..", "sanguo-hunter", "assets", "battle")

# 按文件名时间戳顺序对应 6 个章节场景
ORDER = [
    ("2026-11-30T08-58-13", "battle_0"),   # 黄土战场
    ("2026-11-30T08-58-54", "battle_1"),   # 夜色城关
    ("2026-11-30T08-59-19", "battle_2"),   # 江畔赤壁
    ("2026-11-30T08-59-57", "battle_3"),   # 军营晨雾
    ("2026-11-30T09-00-22", "battle_4"),   # 山道关隘
    ("2026-11-30T09-01-02", "battle_5"),   # 宫阙庭院
    ("2026-11-30T09-01-23", "battle_6"),   # 塞外草原
]

TARGET_W, TARGET_H = 750, 420


def crop_watermark(im):
    """裁掉右下角水印区域（右下 18% 宽 / 14% 高）。"""
    w, h = im.size
    return im.crop((0, 0, int(w * 0.985), int(h * 0.975)))


def cover(im, tw, th):
    """等比裁切填满目标尺寸。"""
    w, h = im.size
    scale = max(tw / float(w), th / float(h))
    nw, nh = int(w * scale), int(h * scale)
    im = im.resize((nw, nh), Image.LANCZOS)
    left = (nw - tw) // 2
    top = int((nh - th) * 0.28)   # 略偏上，保留地面
    return im.crop((left, max(0, top), left + tw, max(0, top) + th))


def main():
    os.makedirs(OUT, exist_ok=True)
    files = glob.glob(os.path.join(SRC, "*.png"))
    by_stamp = {}
    for f in files:
        base = os.path.basename(f)
        for stamp, name in ORDER:
            if stamp in base:
                by_stamp[name] = f
    total = 0
    for _, name in ORDER:
        f = by_stamp.get(name)
        if not f:
            print("MISSING", name)
            continue
        im = Image.open(f).convert("RGB")
        im = crop_watermark(im)
        im = cover(im, TARGET_W, TARGET_H)
        out = os.path.join(OUT, name + ".webp")
        im.save(out, "WEBP", quality=78, method=6)
        sz = os.path.getsize(out)
        total += sz
        print("%-14s %6.1f KB  %s" % (name + ".webp", sz / 1024.0, im.size))
    print("TOTAL %.1f KB" % (total / 1024.0))


if __name__ == "__main__":
    main()
