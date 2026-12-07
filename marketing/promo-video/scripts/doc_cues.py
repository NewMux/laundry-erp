"""Time the narrated documentary from its narration: cue frames, caption groups and the total length, per language.

  python3 scripts/doc_cues.py

Reads src/doc/cues.json and assets/voice/doc-narration-<lang>.words.json ([word, start, end] in seconds), writes
src/doc/cues-<lang>.json. Each cue is the first match of its word after the previous cue. Cuts land 2 frames before
the word; captions start on the word.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FPS = 30
spec = json.load(open(os.path.join(ROOT, 'src', 'doc', 'cues.json')))
DIAC = re.compile('[ً-ْٰ]')
PUNCT_END = ('.', ',', '…', '?', '،', '؟', '!', ':', '—')
STOP = {'en': {'a', 'an', 'the', 'of', 'in', 'on', 'to', 'and', 'that', 'its', 'at', 'is', 'for', 'it'}, 'ar': {'لا', 'في', 'على', 'عن', 'من', 'أن', 'كل'}}


def clean(w):
    w = DIAC.sub('', w)
    return w.strip('.,…—:;!،?؟').strip()


for li, lang in enumerate(('en', 'ar')):
    raw = json.load(open(os.path.join(ROOT, 'assets', 'voice', f'doc-narration-{lang}.words.json')))
    words = []
    for w in raw:
        if w[0] == '—':  # a dash ends the phrase before it
            if words:
                words[-1] = [words[-1][0] + '—', words[-1][1], words[-1][2]]
            continue
        if w[0] != '[pause]':
            words.append(list(w))
    lead = spec['lead']
    frames = {}
    i = 0
    for cue in spec['cues']:
        name, target = cue[0], cue[1 + li]
        while i < len(words) and words[i][0].rstrip('—') != target:
            i += 1
        if i >= len(words):
            raise SystemExit(f'{lang}: cue {name} ({target}) not found')
        frames[name] = round((words[i][1] + lead) * FPS) - 2
        i += 1
    end = round((words[-1][2] + lead) * FPS)
    total = round((words[-1][2] + lead + spec['tail']) * FPS)
    # caption groups: a phrase (up to punctuation or a pause) on one card when it is short, else split evenly in cards of
    # at most four words
    serif = set(spec['serif'][lang])
    groups = []
    k = 0
    while k < len(words):
        p = k
        while p < len(words) - 1 and not words[p][0].endswith(PUNCT_END) and words[p + 1][1] - words[p][2] <= 0.3:
            p += 1
        phrase = words[k:p + 1]
        if len(phrase) <= 5 and phrase[-1][2] - phrase[0][1] <= 1.7:
            chunks = [phrase]
        else:
            n = len(phrase)
            c = -(-n // 4)
            sizes = [n // c + (1 if j < n % c else 0) for j in range(c)]
            chunks, at = [], 0
            for sz in sizes:
                chunks.append(phrase[at:at + sz])
                at += sz
        # do not end a card on a little word: hand it to the next card
        for ci in range(len(chunks) - 1):
            while len(chunks[ci]) > 1 and clean(chunks[ci][-1][0]).lower() in STOP[lang]:
                chunks[ci + 1].insert(0, chunks[ci].pop())
        for ci, cur in enumerate(chunks):
            nxt_start = chunks[ci + 1][0][1] if ci + 1 < len(chunks) else (words[p + 1][1] if p + 1 < len(words) else None)
            text = ' '.join(clean(x[0]) for x in cur)
            if cur[-1][0].endswith(('?', '؟')):
                text += '?' if lang == 'en' else '؟'
            end = min(cur[-1][2] + 0.35, nxt_start) if nxt_start is not None else cur[-1][2] + 0.5
            g0 = round((cur[0][1] + lead) * FPS)
            groups.append({'text': text, 'from': g0, 'to': round((end + lead) * FPS), 'serif': any(clean(x[0]) in serif for x in cur), 'reveal': [round((x[1] + lead) * FPS) - g0 for x in cur]})
        k = p + 1
    # questions read as one line: merge "where did it all go?" style groups that follow each other without a pause
    out = {'lead': lead, 'frames': frames, 'speechEnd': end, 'total': total, 'groups': groups}
    json.dump(out, open(os.path.join(ROOT, 'src', 'doc', f'cues-{lang}.json'), 'w'), ensure_ascii=False, indent=1)
    print(lang, 'total', total, 'frames', len(frames), 'groups', len(groups), 'this', frames['this'])
