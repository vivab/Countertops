"""Cosmetic tonal lift for the licensed P250-labelled game art's black atlas.
The source atlas is almost completely black; preserve its details and all
other artist maps/mesh compression. No shape or animation change.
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
if hashlib.sha256(raw).hexdigest() != "b5da1408d872a5585cf39d29d7f28825cbac816ec07da92b9f29f1260c332f36":
    raise ValueError("Incorrect baseline art.")
magic, version, _ = struct.unpack_from("<III", raw)
js_len, js_type = struct.unpack_from("<II", raw, 12)
doc = json.loads(raw[20:20+js_len])
bin_len, bin_type = struct.unpack_from("<II", raw, 20+js_len)
if magic != 0x46546C67 or version != 2 or js_type != 0x4E4F534A or bin_type != 0x004E4942:
    raise ValueError("Not a GLB 2.0.")
blob = bytearray(raw[28+js_len:28+js_len+bin_len])
view = doc["bufferViews"][next(x["bufferView"] for x in doc["images"] if x.get("name") == "atlas_base")]
offset = view.get("byteOffset", 0)
gray = ImageOps.grayscale(Image.open(BytesIO(blob[offset:offset+view["byteLength"]])))
# Lift black to a neutral deep gray, keep the atlas detail contrast.
lut = lambda floor: [min(255, round(floor + (v/255)**0.86 * (255-floor))) for v in range(256)]
rgb = Image.merge("RGB", tuple(gray.point(lut(floor)) for floor in (39,42,45)))
image = BytesIO()
rgb.save(image, format="WEBP", lossless=True)
replacement = image.getvalue()
# Append instead of reordering; compressed buffer views still point to the
# exact original byte offsets. Only the image points to the new data.
while len(blob)%4: blob.append(0)
view["byteOffset"]=len(blob)
view["byteLength"]=len(replacement)
blob.extend(replacement)
while len(blob)%4: blob.append(0)
doc["buffers"][0]["byteLength"]=len(blob)
js = json.dumps(doc, separators=(",",":")).encode()
js += b" " * ((-len(js)) % 4)
data = (struct.pack("<III", magic, version, 28+len(js)+len(blob)) +
        struct.pack("<II",len(js),js_type) + js +
        struct.pack("<II",len(blob),bin_type) + blob)
output.write_bytes(data)
print(len(data),hashlib.sha256(data).hexdigest())
