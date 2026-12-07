"""Mix the Arabic sales demo: the narration, cut and placed section by section, over a licensed music bed ducked under it.

  python3 scripts/demo_mix.py

Reads src/demo/timing.json (from scripts/demo_timing.py), src/demo/assets.json and assets/voice/demo-narration-ar.mp3.
Downloads the music into public/demo/audio/ if it is not there yet, and writes public/demo/audio/demo-ar.wav, mastered
to -14 LUFS and -1 dBTP.

The voice sits at -18 LUFS. The music builds over its length, so its level is evened out first (two thirds of the way to
flat), then it sits 9 LU under the voice in the pauses, ducks a further 9 dB while the narrator speaks, comes up for the
end card and fades out. Needs numpy, scipy, soundfile, pyloudnorm and ffmpeg.
"""
import json
import os
import subprocess
import tempfile
import urllib.request

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy.signal import butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
VOICE_LUFS = -18.0
BED_LU = -9.0
DUCK_DB = -9.0
timing = json.load(open(os.path.join(ROOT, 'src', 'demo', 'timing.json')))
assets = json.load(open(os.path.join(ROOT, 'src', 'demo', 'assets.json')))
audio_dir = os.path.join(ROOT, 'public', 'demo', 'audio')
os.makedirs(audio_dir, exist_ok=True)
meter = pyln.Meter(SR)


def load(path, start=0.0, dur=None):
    cmd = ['ffmpeg', '-v', 'error', '-ss', f'{max(0.0, start):.3f}', '-i', path]
    if dur:
        cmd += ['-t', f'{dur:.3f}']
    cmd += ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def ramp(x, fi, fo):
    n = len(x)
    if fi:
        k = min(n, int(fi * SR))
        x[:k] *= np.linspace(0, 1, k)[:, None]
    if fo:
        k = min(n, int(fo * SR))
        x[n - k:] *= np.linspace(1, 0, k)[:, None]
    return x


total = timing['total']
n = int(total * SR)

# The voice: each section's piece of the take, placed on the timeline with short fades at the cuts.
take = load(os.path.join(ROOT, assets['voice']['file']))
take = sosfilt(butter(2, 70, 'highpass', fs=SR, output='sos'), take, axis=0)
take *= 10 ** ((VOICE_LUFS - meter.integrated_loudness(take)) / 20)
voice = np.zeros((n, 2))
for s in timing['sections']:
    piece = ramp(take[int(s['from'] * SR):int(s['to'] * SR)].copy(), 0.015, 0.04)
    a = int(s['at'] * SR)
    voice[a:a + len(piece)] += piece[: n - a]

# Speech activity from the word timings: fast down, slow back up.
hop = SR // 100
act = np.zeros(n // hop + 1)
for _, t0, t1, _sec in timing['words']:
    act[int((t0 - 0.05) * 100):int((t1 + 0.25) * 100) + 1] = 1.0
env = np.zeros_like(act)
for i in range(1, len(act)):
    k = 0.3 if act[i] > env[i - 1] else 0.025
    env[i] = env[i - 1] + k * (act[i] - env[i - 1])
env = np.interp(np.arange(n) / hop, np.arange(len(env)), env)

# The music: fetched once, evened out, under the voice.
m = assets['music']
path = os.path.join(audio_dir, m['file'])
if not os.path.exists(path):
    urllib.request.urlretrieve(m['url'], path)
music = load(path, m['start'], total)
if len(music) < n:
    music = np.vstack([music, np.zeros((n - len(music), 2))])
music = music[:n]
block, step = 6 * SR, SR
centres, levels = [], []
for a in range(0, max(1, n - block), step):
    seg = music[a:a + block]
    lv = meter.integrated_loudness(seg) if np.abs(seg).max() > 1e-4 else -70.0
    centres.append(a + block / 2)
    levels.append(max(lv, -40.0))
levels = np.array(levels)
ref = np.median(levels)
gain_db = np.clip((ref - levels) * 0.66, -7, 7)
music *= (10 ** (np.interp(np.arange(n), centres, gain_db) / 20))[:, None]
music *= 10 ** ((VOICE_LUFS + BED_LU - meter.integrated_loudness(music)) / 20)
music *= (10 ** (DUCK_DB * env / 20))[:, None]
last_word = timing['words'][-1][2]
lift = np.clip((np.arange(n) / SR - (last_word + 0.4)) / 1.2, 0, 1) * 4.0  # +4 dB for the end card
music *= (10 ** (lift / 20))[:, None]
music = ramp(music, 0.4, 3.0)

mix = voice + music
with tempfile.TemporaryDirectory() as tmp:
    pre = os.path.join(tmp, 'pre.wav')
    sf.write(pre, mix.astype(np.float32), SR, subtype='FLOAT')
    probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', pre, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'],
                           capture_output=True, text=True).stderr
    j = json.loads(probe[probe.rindex('{'):])
    out = os.path.join(audio_dir, 'demo-ar.wav')
    af = (f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
          f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true,aresample={SR}")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', pre, '-af', af, '-c:a', 'pcm_s16le', out], check=True)
print('wrote', os.path.relpath(out, ROOT), f'{total:.1f} s')
