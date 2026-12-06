"""Mix the documentary cut: the music from its drop-aligned start, the sound effects on their frames, mastered to −14 LUFS.

  python3 scripts/doc_mix.py en|ar

Reads src/doc/sfx.json, public/doc/audio/<music> and public/doc/audio/sfx-<lang>/*.mp3 (each video gets its own
download of each licensed effect), and writes public/doc/audio/mix-<lang>.wav. Needs numpy, soundfile and ffmpeg.
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
FPS = 30
FRAMES = 1560
lang = sys.argv[1] if len(sys.argv) > 1 else 'en'
spec = json.load(open(os.path.join(ROOT, 'src', 'doc', 'sfx.json')))
audio_dir = os.path.join(ROOT, 'public', 'doc', 'audio')
sfx_dir = os.path.join(audio_dir, f'sfx-{lang}')


def load(path, start=0.0, dur=None):
    """Decode a span of an audio file to float32 stereo at 48 kHz."""
    cmd = ['ffmpeg', '-v', 'error', '-ss', f'{start:.3f}', '-i', path]
    if dur:
        cmd += ['-t', f'{dur:.3f}']
    cmd += ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()


def fade(x, fi=0.0, fo=0.0):
    n = len(x)
    if fi > 0:
        k = min(n, int(fi * SR))
        x[:k] *= np.linspace(0, 1, k)[:, None]
    if fo > 0:
        k = min(n, int(fo * SR))
        x[n - k:] *= np.linspace(1, 0, k)[:, None]
    return x


n = int(FRAMES / FPS * SR)
mix = np.zeros((n, 2), dtype=np.float64)

m = spec['music']
music = load(os.path.join(audio_dir, m['file']), m['start'], FRAMES / FPS)
music = fade(music[:n], m.get('fadeIn', 0), m.get('fadeOut', 0))
music *= 10 ** (m.get('db', 0) / 20)
mix[: len(music)] += music

for c in spec['cues']:
    x = load(os.path.join(sfx_dir, f"{c['s']}.mp3"), c.get('at', 0), c.get('dur'))
    peak = np.abs(x).max() or 1.0
    x = x / peak * 10 ** (-6 / 20)  # every effect to a -6 dBFS peak, then its cue gain
    x *= 10 ** (c.get('db', 0) / 20)
    x = fade(x, c.get('fi', 0.004), c.get('fo', 0.03))
    a = int(c['f'] / FPS * SR)
    b = min(n, a + len(x))
    mix[a:b] += x[: b - a]

with tempfile.TemporaryDirectory() as tmp:
    pre = os.path.join(tmp, 'pre.wav')
    sf.write(pre, np.clip(mix, -1, 1).astype(np.float32), SR, subtype='FLOAT')
    probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', pre, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr
    j = json.loads(probe[probe.rindex('{'):])
    out = os.path.join(audio_dir, f'mix-{lang}.wav')
    af = (
        f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
        f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true,aresample=48000"
    )
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', pre, '-af', af, '-ar', '48000', '-c:a', 'pcm_s16le', out], check=True)
    check = subprocess.run(['ffmpeg', '-hide_banner', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    summary = [l.strip() for l in check.splitlines() if l.strip().startswith(('I:', 'LRA:', 'Peak:'))][-3:]
    print(out, summary)
