# Лист «было → стало»: python pairs.py hires-wikiart.json out_prefix
import json, sys, os, time, urllib.request, urllib.parse, re, hashlib
from PIL import Image, ImageDraw, ImageFont
here = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(here, sys.argv[1]), encoding='utf-8'))
M = json.load(open(os.path.join(here, 'hires-meta.json'), encoding='utf-8'))
pre = sys.argv[2]
cache = os.path.join(here, 'thumbs'); os.makedirs(cache, exist_ok=True)
UA = 'ArtFeedPersonal/0.1 (personal learning app)'

def small(u, big):
    if 'wikiart.org' in u: return re.sub(r'!\w+\.jpg$', '', u) + '!Blog.jpg'
    if 'images.metmuseum.org' in u: return u.replace('/original/', '/web-large/')
    m = re.match(r'(https://(?:upload|thumb)\.wikimedia\.org/wikipedia/\w+/)(?:thumb/)?([0-9a-f]/[0-9a-f]{2}/[^/]+)', u)
    if not m or big < 400: return u
    n = m.group(2).split('/')[-1]
    return f"{m.group(1)}thumb/{m.group(2)}/250px-{n}" + ('.jpg' if re.search(r'\.tiff?$', n, re.I) else '')

def get(u):
    f = os.path.join(cache, hashlib.md5(u.encode()).hexdigest() + '.img')
    if not os.path.exists(f):
        for i in range(5):
            try:
                req = urllib.request.Request(urllib.parse.quote(u, safe=':/%?=&!,()'), headers={'User-Agent': UA})
                open(f, 'wb').write(urllib.request.urlopen(req, timeout=40).read()); time.sleep(0.6); break
            except Exception as e:
                time.sleep(4 * (i + 1))
    try: return Image.open(f).convert('RGB')
    except Exception: return None

font = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 13)
items = list(R.items())
C, CW, CH = 3, 420, 250  # 3 пары в ряд
for k in range(0, len(items), 24):
    part = items[k:k+24]; rows = (len(part) + C - 1) // C
    sheet = Image.new('RGB', (C * CW, rows * CH), (25, 25, 25)); d = ImageDraw.Draw(sheet)
    for i, (key, v) in enumerate(part):
        x0, y0 = (i % C) * CW, (i // C) * CH
        x = M[key]; b = v['best']
        for j, (u, big) in enumerate([(x['src'], max(x['ow'], x['oh'])), (b['url'], max(b['w'], b['h']))]):
            im = get(small(u, big))
            if im: im.thumbnail((200, 200)); sheet.paste(im, (x0 + 5 + j * 205, y0 + 5))
            else: d.text((x0 + 40 + j * 205, y0 + 90), 'FAIL', fill=(255, 80, 80), font=font)
        d.text((x0 + 5, y0 + 210), f"{k+i+1}. {v['t'][:42]}", fill=(255, 255, 255), font=font)
        d.text((x0 + 5, y0 + 227), f"{max(x['ow'],x['oh'])} → {max(b['w'],b['h'])}  {(b.get('title') or b.get('file') or '')[:34]}", fill=(255, 200, 90), font=font)
    out = f'{pre}-{k//24+1}.jpg'; sheet.save(os.path.join(here, out), quality=85); print(out)
