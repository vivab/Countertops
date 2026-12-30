"""Refinish just the baked base-color image of the licensed M4 game prop.

The old 0.7.3/0.8.1 game art is the input. Preserve the existing
artist geometry, texture coordinates, normals and other image channels;
only change the visible color grade. Arbitrary game-model units.
"""
from io import BytesIO
from pathlib import Path
import hashlib
import json
import struct
import sys
from PIL import Image, ImageOps

source, output = map(Path, sys.argv[1:3])
raw = source.read_bytes()
expected = "c5731251871266dade71f3f41a89ff6164f3bdb7c7e0a60f94147210ab3e1f66"
if hashlib.sha256(raw).hexdigest() != expected:
    raise SystemExit("Incorrect baseline art (need original baked game prop).")
magic, version, _ = struct.unpack_from("<III", raw)
js_len, js_type = struct.unpack_from("<II", raw, 12)
doc = json.loads(raw[20:20+js_len])
bin_len, bin_type = struct.unpack_from("<II", raw, 20+js_len)
if magic != 0x46546C67 or version != 2 or js_type != 0x4E4F534A or bin_type != 0x004E4942:
    raise ValueError("Not a GLB 2.0.")
old_bin = raw[28+js_len:28+js_len+bin_len]
base_view = next(x["bufferView"] for x in doc["images"] if x.get("name") == "view-base")
view = doc["bufferViews"][base_view]
offset = view.get("byteOffset", 0)
gray = ImageOps.grayscale(Image.open(BytesIO(old_bin[offset:offset+view["byteLength"]])))
# Muted warm graphite/olive stone tones. Dark grooves stay dark,
# with a subdued contrast lift for smaller phone displays.
def grade(value, factor):
    # Keep the original shadow islands near charcoal; only lift
    # the mid-tones. Existing texture wear and material panel boundaries
    # remain distinct rather than a single flat recolor.
    tone = value * 0.68 if value <= 40 else 27.2 + (value - 40) * 1.6
    return min(255, round(tone * factor))
rgb = Image.merge("RGB", tuple(gray.point([grade(v, factor) for v in range(256)])
                               for factor in (1.06, 1.07, 0.94)))
image_bytes = BytesIO()
rgb.save(image_bytes, format="PNG", optimize=True)
# Rewrite only the image's buffer view, preserving every other binary view.
old_replaced = image_bytes.getvalue()
new_bin = bytearray()
for i, buffer_view in enumerate(doc["bufferViews"]):
    while len(new_bin) % 4:
        new_bin.append(0)
    original_offset = buffer_view.get("byteOffset", 0)
    content = (old_replaced if i == base_view else
               old_bin[original_offset:original_offset+buffer_view["byteLength"]])
    buffer_view["byteOffset"] = len(new_bin)
    buffer_view["byteLength"] = len(content)
    new_bin.extend(content)
while len(new_bin) % 4:
    new_bin.append(0)
doc["buffers"][0]["byteLength"] = len(new_bin)
doc["materials"][0]["name"] = "M4 / warm matte graphite game art"
new_js = json.dumps(doc, separators=(",", ":")).encode()
new_js += b" " * ((-len(new_js)) % 4)
data = (struct.pack("<III", magic, version, 28+len(new_js)+len(new_bin)) +
        struct.pack("<II", len(new_js), js_type) + new_js +
        struct.pack("<II", len(new_bin), bin_type) + new_bin)
output.write_bytes(data)
print(len(data), hashlib.sha256(data).hexdigest())
