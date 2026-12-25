"""Vérifie Orient.java contre Pillow : java -cp build/t cd.salem.signateur.OrientTest | python3 tests/orient.py"""
import sys
from PIL import Image, ImageOps
n = 0
for l in sys.stdin:
    o, x, y, X, Y = map(int, l.split())
    im = Image.new("L", (5, 3)); im.putpixel((x, y), 255)
    ex = im.getexif(); ex[0x112] = o; im.info["exif"] = ex.tobytes()
    assert ImageOps.exif_transpose(im).getpixel((X, Y)) == 255, (o, x, y); n += 1
print("orientation OK,", n, "cas")
