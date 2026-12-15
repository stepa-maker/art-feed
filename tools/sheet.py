# Контактный лист: python sheet.py list.json out_prefix  (list = [[id, src], ...])
import json, sys, os, time, urllib.request, io, re, hashlib
from PIL import Image, ImageDraw, ImageFont
items = json.load(open(sys.argv[1], encoding='utf-8')); pre = sys.argv[2]
cache = os.path.join(os.path.dirname(__file__), 'thumbs'); os.makedirs(cache, exist_ok=True)
def thumb(src):
    m = re.match(r'(https://(?:upload|thumb)\.wikimedia\.org/wikipedia/(\w+)/)(?:thumb/)?([0-9a-f]/[0-9a-f]{2}/[^/]+)', src)
    url = f"{m.group(1)}thumb/{m.group(3)}/250px-{m.group(3).split('/')[-1]}" if m else src
    if re.search(r'\.(tiff?)$', m.group(3) if m else '', re.I): url += '.jpg'
    f = os.path.join(cache, hashlib.md5(url.encode()).hexdigest() + '.img')
    if not os.path.exists(f):
        for u in (url, src):
            try:
                req = urllib.request.Request(u, headers={'User-Agent': 'ArtFeedPersonal/0.1 (personal learning app)'})
                open(f, 'wb').write(urllib.request.urlopen(req, timeout=30).read()); time.sleep(0.25); break
            except Exception as e: time.sleep(1)
    try: return Image.open(f).convert('RGB')
    except Exception: return None
font = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 11)
C, W, H = 12, 140, 150
for k in range(0, len(items), 96):
    part = items[k:k+96]; rows = (len(part)+C-1)//C
    sheet = Image.new('RGB', (C*W, rows*H), (30,30,30)); d = ImageDraw.Draw(sheet)
    for i, (id_, src) in enumerate(part):
        x, y = (i % C)*W, (i//C)*H
        im = thumb(src)
        if im: im.thumbnail((W-10, H-30)); sheet.paste(im, (x+5, y+5))
        else: d.text((x+10, y+60), 'FAIL', fill=(255,80,80), font=font)
        d.text((x+5, y+H-22), id_[:22], fill=(255,255,255), font=font)
    sheet.save(f'{pre}-{k//96+1}.jpg', quality=80); print(f'{pre}-{k//96+1}.jpg')
