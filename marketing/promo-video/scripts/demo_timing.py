"""Time the Arabic sales demo from its narration: where each section of the voice goes, the subtitle cues and every word.

  python3 scripts/demo_timing.py

Reads src/demo/script.json (cues: Arabic as spoken, English subtitle) and assets/voice/demo-narration-ar.words.json
([word, start, end] in seconds, one entry per spoken word, the voice's audio tags included). Writes:

  src/demo/timing.json       the edit's clock: sections (where each piece of the voice is cut from and placed),
                             cues and words on the video's timeline, and the total length
  out/ghassla-demo-ar.en.srt the English subtitles, for players and platforms that take a separate file

The voice is cut between sections and given a little more air before each one (GAP), so a screen can settle before the
narrator moves on. Inside a section it plays as recorded.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FPS = 30
LEAD = 2.4  # the title before the first word
TAIL = 6.0  # the end card after the last word
GAP = {'app': 1.4, 'packages': 1.0, 'closing': 1.2, 'reports': 0.9, 'cta': 1.6}
GAP_DEFAULT = 0.8
DIAC = re.compile('[ً-ْٰ]')


def norm(t):
    t = DIAC.sub('', t)
    return re.sub('[«»:،.؟?!…,"“”]', '', t).strip()


script = json.load(open(os.path.join(ROOT, 'src', 'demo', 'script.json')))
raw = json.load(open(os.path.join(ROOT, 'assets', 'voice', 'demo-narration-ar.words.json')))
words = [w for w in raw if not (w[0].startswith('[') and w[0].endswith(']'))]

# Each cue's words, in order: the take speaks the script word for word.
i = 0
spans = []  # per section: list of (first word index, last word index) per cue
for sec in script['sections']:
    cues = []
    for cue in sec['cues']:
        toks = [norm(x) for x in cue['ar'].split() if norm(x)]
        first = i
        for tok in toks:
            if i >= len(words) or norm(words[i][0]) != tok:
                raise SystemExit(f'{sec["id"]}: expected {tok!r}, the take has {words[i][0] if i < len(words) else "nothing"!r}')
            i += 1
        cues.append((first, i - 1))
    spans.append(cues)
if i != len(words):
    raise SystemExit(f'{len(words) - i} words of the take are not in the script')

# Cut the voice between sections and place each piece.
sections, cues_out, words_out = [], [], []
at = LEAD
for k, sec in enumerate(script['sections']):
    w0, w1 = spans[k][0][0], spans[k][-1][1]
    prev_end = words[w0 - 1][2] if w0 > 0 else 0.0
    next_start = words[w1 + 1][1] if w1 + 1 < len(words) else words[w1][2] + 1.0
    src_from = max(prev_end + 0.02, words[w0][1] - 0.12)
    src_to = min(next_start - 0.02, words[w1][2] + 0.25)
    if k > 0:
        at += GAP.get(sec['id'], GAP_DEFAULT)
    sections.append({'id': sec['id'], 'at': round(at, 3), 'from': round(src_from, 3), 'to': round(src_to, 3)})
    shift = at - src_from
    for c, (a, b) in enumerate(spans[k]):
        cues_out.append({'section': sec['id'], 'n': c, 'en': sec['cues'][c]['en'], 'ar': sec['cues'][c]['ar'],
                         't0': round(words[a][1] + shift, 3), 't1': round(words[b][2] + shift, 3)})
    for w in words[w0:w1 + 1]:
        words_out.append([norm(w[0]), round(w[1] + shift, 3), round(w[2] + shift, 3), sec['id']])
    at += src_to - src_from
total = at + TAIL

# Subtitles: on with the first word, held a little past the last, never over the next.
for j, c in enumerate(cues_out):
    nxt = cues_out[j + 1]['t0'] if j + 1 < len(cues_out) else total
    c['from'] = round(max(0.0, c['t0'] - 0.08), 3)
    c['to'] = round(min(c['t1'] + 0.45, nxt - 0.1), 3)

timing = {'fps': FPS, 'lead': LEAD, 'total': round(total, 3), 'frames': round(total * FPS), 'sections': sections, 'cues': cues_out, 'words': words_out}
json.dump(timing, open(os.path.join(ROOT, 'src', 'demo', 'timing.json'), 'w'), ensure_ascii=False, indent=1)


def stamp(s):
    ms = round(s * 1000)
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


os.makedirs(os.path.join(ROOT, 'out'), exist_ok=True)
with open(os.path.join(ROOT, 'out', 'ghassla-demo-ar.en.srt'), 'w') as f:
    for j, c in enumerate(cues_out, 1):
        f.write(f'{j}\n{stamp(c["from"])} --> {stamp(c["to"])}\n{c["en"]}\n\n')
print(f'{len(sections)} sections, {len(cues_out)} cues, {len(words_out)} words, {total:.1f} s ({timing["frames"]} frames)')
