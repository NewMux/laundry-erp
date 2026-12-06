"""Mix the narrated documentary: the narration, the score ducked under it, and sound effects on the narration's cues.

  python3 scripts/narrated_mix.py en|ar

Reads assets/voice/doc-narration-<lang>.mp3, src/doc/cues-<lang>.json (from scripts/doc_cues.py), src/doc/narrated-sfx.json,
public/doc/audio/<music> and public/doc/audio/sfx-narr-<lang>/*.mp3 (each video gets its own download of each licensed
effect), and writes public/doc/audio/narrated-<lang>.wav, mastered to -14 LUFS and -1 dBTP.

The score starts where its lift lands on the cut to the logo ("This is Ghassla"), sits 5 LU under the voice in the pauses
and ducks a further 6 dB while the narrator speaks. Needs numpy, scipy, soundfile, pyloudnorm and ffmpeg.
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy.signal import butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
FPS = 30
lang = sys.argv[1] if len(sys.argv) > 1 else 'en'
spec = json.load(open(os.path.join(ROOT, 'src', 'doc', 'narrated-sfx.json')))
cues = json.load(open(os.path.join(ROOT, 'src', 'doc', f'cues-{lang}.json')))
order = [c[0] for c in json.load(open(os.path.join(ROOT, 'src', 'doc', 'cues.json')))['cues']]
audio_dir = os.path.join(ROOT, 'public', 'doc', 'audio')
sfx_dir = os.path.join(audio_dir, f'sfx-narr-{lang}')
meter = pyln.Meter(SR)


def load(path, start=0.0, dur=None):
    cmd = ['ffmpeg', '-v', 'error', '-ss', f'{max(0.0, start):.3f}', '-i', path]
    if dur:
        cmd += ['-t', f'{dur:.3f}']
    cmd += ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def fade(x, fi=0.0, fo=0.0):
    n = len(x)
    if fi > 0:
        k = min(n, int(fi * SR))
        x[:k] *= np.linspace(0, 1, k)[:, None]
    if fo > 0:
        k = min(n, int(fo * SR))
        x[n - k:] *= np.linspace(1, 0, k)[:, None]
    return x


total = cues['total']
n = int(total / FPS * SR)
lead = cues['lead']

# the voice: high-passed, at -18 LUFS
voice = load(os.path.join(ROOT, 'assets', 'voice', f'doc-narration-{lang}.mp3'))
voice = sosfilt(butter(2, 70, 'highpass', fs=SR, output='sos'), voice, axis=0)
voice *= 10 ** ((spec['voice']['lufs'] - meter.integrated_loudness(voice)) / 20)
vtrack = np.zeros((n, 2))
a = int(lead * SR)
vtrack[a:a + len(voice)] = voice[: n - a]

# speech activity: 10 ms RMS against the loudest speech, held 150 ms, fast attack and slow release
hop = SR // 100
mono = vtrack.mean(axis=1)
rms = np.sqrt(np.convolve(mono ** 2, np.ones(hop) / hop, mode='same')[::hop] + 1e-12)
db = 20 * np.log10(rms)
active = (db > db.max() - 32).astype(float)
hold = 15
active = np.array([active[max(0, i - hold):i + 1].max() for i in range(len(active))])
env = np.zeros_like(active)
for i in range(1, len(active)):
    k = 0.35 if active[i] > env[i - 1] else 0.02  # ~60 ms down, ~500 ms back up
    env[i] = env[i - 1] + k * (active[i] - env[i - 1])
env = np.interp(np.arange(n) / hop, np.arange(len(env)), env)

# the score: its lift on the cut to the logo
m = spec['music']
offset = m['lift'] - cues['frames'][m['liftCue']] / FPS
music = load(os.path.join(audio_dir, m['file']), offset, total / FPS)[:n]
if len(music) < n:
    music = np.vstack([music, np.zeros((n - len(music), 2))])
music = fade(music, m['fadeIn'], m['fadeOut'])
music *= 10 ** ((spec['voice']['lufs'] + m['bedLU'] - meter.integrated_loudness(music)) / 20)
music *= (10 ** (m['duckDb'] * env / 20))[:, None]

mix = vtrack + music

# the effects, on the narration's cue frames
for c in spec['cues']:
    if c['cue'] == '_start':
        f = c.get('f', 0)
    else:
        f = cues['frames'][c['cue']]
        if 'split' in c:
            k, parts = c['split']
            nxt = order[order.index(c['cue']) + 1]
            f += ((cues['frames'][nxt] - f) * k) // parts
        f += c.get('off', 0)
    dur = c.get('dur')
    if 'to' in c:
        dur = cues['frames'][c['to']] / FPS - f / FPS
    x = load(os.path.join(sfx_dir, f"{c['s']}.mp3"), c.get('at', 0), dur)
    x = x / (np.abs(x).max() or 1.0) * 10 ** (-6 / 20) * 10 ** (c.get('db', 0) / 20)
    x = fade(x, c.get('fi', 0.004), c.get('fo', 0.03))
    s0 = int(f / FPS * SR)
    s1 = min(n, s0 + len(x))
    mix[s0:s1] += x[: s1 - s0]

with tempfile.TemporaryDirectory() as tmp:
    pre = os.path.join(tmp, 'pre.wav')
    sf.write(pre, mix.astype(np.float32), SR, subtype='FLOAT')
    probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', pre, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr
    j = json.loads(probe[probe.rindex('{'):])
    out = os.path.join(audio_dir, f'narrated-{lang}.wav')
    af = (
        f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
        f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true,aresample=48000"
    )
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', pre, '-af', af, '-ar', '48000', '-c:a', 'pcm_s16le', out], check=True)
    check = subprocess.run(['ffmpeg', '-hide_banner', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    summary = [l.strip() for l in check.splitlines() if l.strip().startswith(('I:', 'LRA:', 'Peak:'))][-3:]
    print(out, f'music from {offset:.2f} s', summary)
