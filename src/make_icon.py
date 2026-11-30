"""app.ico üretir (16-256 px, PNG gömülü). Yalnızca standart kütüphane.

Tasarım: koyu gri yuvarlatılmış kare üzerinde açık gri, köşesi kıvrık belge.
Kullanım: python make_icon.py  ->  app.ico
"""
import struct
import zlib
from pathlib import Path

SS = 4  # kenar yumuşatma için alt örnekleme


def rounded_rect(x, y, x0, y0, x1, y1, r):
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r and x0 <= x <= x1 and y0 <= y <= y1


def shade(u, v):
    """0..1 koordinatta piksel rengi (RGBA) döndürür."""
    # Belge
    dx0, dy0, dx1, dy1, fold = 0.27, 0.17, 0.73, 0.83, 0.13
    in_doc = rounded_rect(u, v, dx0, dy0, dx1, dy1, 0.035) and not (u > dx1 - fold and v < dy0 + fold and (u - (dx1 - fold)) > (v - dy0))
    in_fold = (dx1 - fold) <= u <= dx1 and dy0 <= v <= dy0 + fold and (u - (dx1 - fold)) <= (v - dy0)
    if in_fold:
        return (176, 176, 180, 255)
    if in_doc:
        for ly, lx1 in ((0.42, 0.63), (0.52, 0.63), (0.62, 0.63), (0.72, 0.52)):
            if abs(v - ly) <= 0.022 and 0.37 <= u <= lx1:
                return (120, 120, 126, 255)
        return (232, 232, 236, 255)
    # Arka plan karesi (hafif dikey geçiş)
    if rounded_rect(u, v, 0.04, 0.04, 0.96, 0.96, 0.22):
        t = v
        c = int(62 - 18 * t)
        return (c, c, c + 2, 255)
    return (0, 0, 0, 0)


def render(size):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    r, g, b, a = shade((x + (sx + .5) / SS) / size, (y + (sy + .5) / SS) / size)
                    acc[0] += r * a; acc[1] += g * a; acc[2] += b * a; acc[3] += a
            n = SS * SS
            a = acc[3] / n
            if a:
                row += bytes((int(acc[0] / acc[3]), int(acc[1] / acc[3]), int(acc[2] / acc[3]), int(a)))
            else:
                row += b"\0\0\0\0"
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def main():
    sizes = [16, 24, 32, 48, 64, 128, 256]
    pngs = [render(s) for s in sizes]
    head = struct.pack("<HHH", 0, 1, len(sizes))
    offset = 6 + 16 * len(sizes)
    entries = b""
    for s, png in zip(sizes, pngs):
        entries += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(png), offset)
        offset += len(png)
    out = Path(__file__).with_name("app.ico")
    out.write_bytes(head + entries + b"".join(pngs))
    print("yazıldı:", out)


if __name__ == "__main__":
    main()
