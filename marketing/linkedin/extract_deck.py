"""Take the product mockups out of the investor deck, with their transparency, for the LinkedIn photos.

  python3 extract_deck.py path/to/Ghassla_Investor_Presentation.pdf

Writes assets/deck/*.png (git-ignored). Needs poppler's pdfimages and Pillow.
"""
import os
import subprocess
import sys
import tempfile

from PIL import Image

# (page, order of the large images on that page) -> name
NAMES = {
    (1, 0): 'cover-desktop', (1, 1): 'cover-phone',
    (2, 0): 'receipt',
    (3, 0): 'pos',
    (4, 0): 'board',
    (5, 0): 'phone-wallet', (5, 1): 'phone-pass', (5, 2): 'phone-arabic',
    (6, 0): 'vat',
}

pdf = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets', 'deck')
os.makedirs(out, exist_ok=True)
rows = [l.split() for l in subprocess.run(['pdfimages', '-list', pdf], capture_output=True, text=True, check=True).stdout.splitlines()[2:]]
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['pdfimages', '-png', pdf, os.path.join(tmp, 'img')], check=True)
    seen = {}
    for i, r in enumerate(rows):
        if r[2] != 'image':
            continue
        page, num = int(r[0]), int(r[1])
        im = Image.open(os.path.join(tmp, f'img-{num:03d}.png'))
        if i + 1 < len(rows) and rows[i + 1][2] == 'smask':
            mask = Image.open(os.path.join(tmp, f'img-{int(rows[i + 1][1]):03d}.png')).convert('L')
            if mask.size == im.size:
                im = im.convert('RGB')
                im.putalpha(mask)
        if max(im.size) < 500:  # logos and icons
            continue
        k = seen.get(page, 0)
        seen[page] = k + 1
        name = NAMES.get((page, k))
        if name:
            im.save(os.path.join(out, f'{name}.png'))
            print(name, im.size)
