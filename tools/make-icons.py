# Writes the app's PNG icons (stdlib only): a light barbell on a dark rounded square.
# Usage: python3 -I tools/make-icons.py app            (web: 180, 192, 512)
#        python3 -I tools/make-icons.py <dir> 1024       (iOS app icon)
import struct, sys, zlib

def png(size):
    bg, fg, acc = (22, 24, 28), (232, 234, 237), (60, 207, 145)
    s = size / 180.0
    def inside(x, y, x0, y0, x1, y1):
        return x0 * s <= x < x1 * s and y0 * s <= y < y1 * s
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            c = bg
            if inside(x, y, 30, 86, 150, 94): c = fg                      # bar
            if inside(x, y, 44, 56, 58, 124) or inside(x, y, 122, 56, 136, 124): c = acc   # inner plates
            if inside(x, y, 32, 68, 44, 112) or inside(x, y, 136, 68, 148, 112): c = acc   # outer plates
            row += bytes(c)
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

out = sys.argv[1] if len(sys.argv) > 1 else 'app'
sizes = [int(a) for a in sys.argv[2:]] or [180, 192, 512]
for n in sizes:
    with open(f'{out}/icon-{n}.png', 'wb') as f:
        f.write(png(n))
