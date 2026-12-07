#!/usr/bin/env python3
"""
Builds the promo's soundtrack and timeline from the narration take and assets/spec.json:

  1. re-times the narration (extra air before each section and the logo),
  2. composes the score to picture (D minor; tense intro, a groove for the three moves,
     a resolve on the logo) and the sound effects, all synthesised here, no samples,
  3. mixes and masters to -14 LUFS / -1 dBTP,
  4. writes public/audio/mix.wav and src/timeline.json (word, caption, scene and mark times).

  python3 scripts/build_audio.py [en|ar]   (Arabic reads assets/spec-ar.json, writes mix-ar.wav and timeline-ar.json)

  python3 scripts/build_audio.py      (needs numpy, scipy, soundfile, pyloudnorm and ffmpeg)
"""
import json
import os
import subprocess
import sys

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy import signal

SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
rng = np.random.default_rng(7)


# ── helpers ────────────────────────────────────────────────────────────────────
def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def secs(n):
    return int(round(n * SR))


def env_adsr(n, a=0.005, d=0.1, s=0.0, r=0.05, hold=None):
    """Attack-decay-sustain-release envelope of n samples (times in seconds)."""
    t = np.arange(n) / SR
    e = np.zeros(n)
    a = max(a, 1e-4)
    hold = (n / SR - r) if hold is None else hold
    e = np.where(t < a, t / a, 0)
    dec = (t >= a) & (t < hold)
    e = np.where(dec, s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)), e)
    rel = t >= hold
    lvl = s + (1 - s) * np.exp(-(hold - a) / max(d, 1e-4))
    e = np.where(rel, lvl * np.exp(-(t - hold) / max(r, 1e-4) * 3), e)
    return e


def lp(x, f, order=2):
    sos = signal.butter(order, min(f, SR * 0.45), 'low', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def hp(x, f, order=2):
    sos = signal.butter(order, f, 'high', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def bp(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, min(hi, SR * 0.45)], 'band', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def peaking(x, f0, gain_db, q=1.0):
    a = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * f0 / SR
    alpha = np.sin(w0) / (2 * q)
    b = [1 + alpha * a, -2 * np.cos(w0), 1 - alpha * a]
    den = [1 + alpha / a, -2 * np.cos(w0), 1 - alpha / a]
    return signal.lfilter(np.array(b) / den[0], np.array(den) / den[0], x, axis=0)


def sweep_filter(x, f_from, f_to, kind='band', q=1.4, block=256):
    """Band/low-pass whose centre moves exponentially from f_from to f_to over x."""
    out = np.zeros_like(x)
    nb = int(np.ceil(len(x) / block))
    zi = np.zeros(2)
    for k in range(nb):
        frac = k / max(nb - 1, 1)
        f = f_from * (f_to / f_from) ** frac
        w0 = 2 * np.pi * min(f, SR * 0.45) / SR
        alpha = np.sin(w0) / (2 * q)
        cw = np.cos(w0)
        if kind == 'band':
            b = [alpha, 0, -alpha]
        else:
            b = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2]
        a = [1 + alpha, -2 * cw, 1 - alpha]
        b = np.array(b) / a[0]
        a = np.array(a) / a[0]
        seg = x[k * block:(k + 1) * block]
        y, zi = signal.lfilter(b, a, seg, zi=zi)
        out[k * block:(k + 1) * block] = y
    return out


def reverb_ir(rt60=1.8, pre=0.015, damp=6000, seed=1, length=None):
    r = np.random.default_rng(seed)
    n = secs(length or rt60 * 1.1)
    t = np.arange(n) / SR
    decay = np.exp(-6.9 * t / rt60)
    ir = np.zeros((n, 2))
    for c in range(2):
        noise = r.standard_normal(n) * decay
        # darker tail: blend a low-passed copy in as it decays
        dark = lp(noise, damp * 0.35)
        mix = np.clip(t / (rt60 * 0.6), 0, 1)
        ir[:, c] = noise * (1 - mix) + dark * mix * 1.6
    ir = np.vstack([np.zeros((secs(pre), 2)), ir])
    return ir / np.sqrt(np.sum(ir ** 2) / 2)


def convolve_stereo(x, ir):
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    out = np.zeros((len(x) + len(ir) - 1, 2))
    for c in range(2):
        out[:, c] = signal.fftconvolve(x[:, c], ir[:, c])
    return out[:len(x)]


def pan(x, p):
    """Mono → stereo, p in [-1, 1]."""
    ang = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(ang), x * np.sin(ang)], axis=1)


def place(track, clip, t, gain=1.0):
    """Add clip (mono or stereo) into the track (mono or stereo) at time t (seconds)."""
    if clip.ndim == 1 and track.ndim == 2:
        clip = np.stack([clip, clip], axis=1) * 0.7071
    elif clip.ndim == 2 and track.ndim == 1:
        clip = clip.mean(axis=1)
    i = secs(t)
    if i < 0:
        clip = clip[-i:]
        i = 0
    j = min(len(track), i + len(clip))
    if j > i:
        track[i:j] += clip[:j - i] * gain


def db(x):
    return 10 ** (x / 20)


def saw(freq, n, phase=0.0):
    t = np.arange(n) / SR
    return signal.sawtooth(2 * np.pi * freq * t + phase)


NOTE = {'C': -9, 'C#': -8, 'Db': -8, 'D': -7, 'D#': -6, 'Eb': -6, 'E': -5, 'F': -4, 'F#': -3, 'Gb': -3,
        'G': -2, 'G#': -1, 'Ab': -1, 'A': 0, 'A#': 1, 'Bb': 1, 'B': 2}


def hz(name):
    """'D3' → frequency."""
    pitch, octave = name[:-1], int(name[-1])
    return 440.0 * 2 ** ((NOTE[pitch] + (octave - 4) * 12) / 12)


# ── instruments ────────────────────────────────────────────────────────────────
def kick(level=1.0, tight=False):
    n = secs(0.45)
    t = np.arange(n) / SR
    f = 44 + 110 * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / (0.16 if tight else 0.26))
    click = hp(rng.standard_normal(n), 2500) * np.exp(-t / 0.004) * 0.35
    return np.tanh((body + click) * 1.6) * 0.8 * level


def heartbeat():
    a = kick(0.8)
    b = kick(0.55)
    out = np.zeros(secs(0.75))
    out[:len(a)] += lp(a, 900)
    out[secs(0.24):secs(0.24) + len(b)] += lp(b, 700)
    return out


def hat(open_=False, level=1.0):
    n = secs(0.35 if open_ else 0.06)
    t = np.arange(n) / SR
    x = hp(rng.standard_normal(n), 7500, order=4) * np.exp(-t / (0.09 if open_ else 0.014))
    return x * 0.35 * level


def clap(level=1.0):
    n = secs(0.4)
    t = np.arange(n) / SR
    x = bp(rng.standard_normal(n), 900, 4200)
    e = np.zeros(n)
    for k, off in enumerate([0, 0.011, 0.022]):
        i = secs(off)
        e[i:] += np.exp(-(t[i:] - off) / (0.006 if k < 2 else 0.11))
    return x * e * 0.55 * level


def snare(level=1.0):
    n = secs(0.3)
    t = np.arange(n) / SR
    noise = bp(rng.standard_normal(n), 1500, 8000) * np.exp(-t / 0.09)
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05)
    return (noise * 0.6 + body * 0.5) * level * 0.7


def pluck(freq, dur=0.5, bright=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for h in range(1, 14):
        if freq * h > SR * 0.42:
            break
        decay = 0.9 / (1 + 0.55 * h * bright) * dur
        out += np.sin(2 * np.pi * freq * h * t + h) * np.exp(-t / decay) / h ** 1.05
    out *= np.minimum(t / 0.003, 1)
    return out * 0.32


def keys(freq, dur=2.5):
    """Low, soft piano-ish note: slightly inharmonic partials, long decay."""
    n = secs(dur)
    t = np.arange(n) / SR
    out = np.zeros(n)
    B = 0.0004
    for h in range(1, 10):
        fh = freq * h * np.sqrt(1 + B * h * h)
        out += np.sin(2 * np.pi * fh * t) * np.exp(-t * (0.9 + 0.45 * h)) / h ** 1.3
    out *= np.minimum(t / 0.004, 1)
    return lp(out, 2200) * 0.5


def pad(freqs, dur, attack=0.6, release=0.9, cutoff=1800, detune=0.006, level=1.0):
    n = secs(dur + release)
    out = np.zeros((n, 2))
    t = np.arange(n) / SR
    for f in freqs:
        for c, sign in enumerate((-1, 1)):
            v = np.zeros(n)
            for d in (-detune, 0.0, detune):
                v += saw(f * (1 + d * sign + d * 0.37), n, phase=rng.uniform(0, 6.28))
            out[:, c] += v / 3
    e = np.clip(t / attack, 0, 1) * np.where(t > dur, np.exp(-(t - dur) / (release / 3)), 1.0)
    out = lp(out, cutoff, order=2) * e[:, None]
    return out * 0.16 * level / max(1, len(freqs) ** 0.5)


def bass_note(freq, dur, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    x = 0.65 * np.sin(2 * np.pi * freq * t) + 0.35 * lp(saw(freq, n), 500)
    e = np.minimum(t / 0.004, 1) * np.exp(-t / (dur * 0.9))
    return np.tanh(x * e * 1.4) * 0.55 * level


def drone(freq, dur, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * freq * t) + 0.5 * np.sin(2 * np.pi * freq * 2 * t + 0.3) + 0.2 * lp(saw(freq * 3, n), 400)
    swell = 0.6 + 0.4 * np.sin(2 * np.pi * 0.12 * t - 1.2)
    e = np.clip(t / 1.5, 0, 1) * np.clip((dur - t) / 1.0, 0, 1)
    return x * swell * e * 0.22 * level


# ── sound effects ──────────────────────────────────────────────────────────────
def sfx_whoosh(dur=0.45, up=True, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    y = sweep_filter(x, 400 if up else 3500, 3500 if up else 400, q=1.1)
    e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.6
    p = np.linspace(-0.6, 0.6, n) if up else np.linspace(0.6, -0.6, n)
    ang = (p + 1) * np.pi / 4
    m = y * e * 0.55 * level
    return np.stack([m * np.cos(ang), m * np.sin(ang)], axis=1)


def sfx_impact(level=1.0, size=1.0):
    n = secs(2.6 * size)
    t = np.arange(n) / SR
    f = 30 + 60 * np.exp(-t / 0.09)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (0.55 * size))
    crack = lp(rng.standard_normal(n), 3000) * np.exp(-t / 0.06)
    body = bp(rng.standard_normal(n), 120, 900) * np.exp(-t / 0.35)
    dry = np.tanh((boom * 1.2 + crack * 0.5 + body * 0.4) * 1.3) * 0.75
    wet = convolve_stereo(dry, reverb_ir(2.4 * size, seed=3))
    return np.stack([dry, dry], axis=1) * 0.75 * level + wet * 0.22 * level


def sfx_riser(dur=2.0, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    noise = sweep_filter(rng.standard_normal(n), 250, 7000, q=2.2)
    tone_f = 110 * (8 ** (t / dur))
    tone = np.sin(2 * np.pi * np.cumsum(tone_f) / SR) * 0.25
    e = (t / dur) ** 2.2
    m = (noise * 0.6 + tone) * e * level * 0.6
    return np.stack([m * 0.95, m], axis=1)


def sfx_reverse_swell(dur=1.2, level=1.0):
    hit = sfx_impact(1.0, 0.8)[:secs(dur)]
    return hit[::-1] * np.linspace(0, 1, secs(dur))[:, None] ** 2 * level * 0.6


def sfx_glitch(dur=0.22, level=1.0):
    n = secs(dur)
    out = np.zeros(n)
    i = 0
    while i < n:
        seg = secs(rng.uniform(0.008, 0.035))
        kind = rng.integers(0, 3)
        t = np.arange(seg) / SR
        if kind == 0:
            s = signal.square(2 * np.pi * rng.uniform(80, 900) * t) * 0.5
        elif kind == 1:
            s = np.round(rng.standard_normal(seg) * 3) / 3 * 0.5
        else:
            s = np.zeros(seg)
        out[i:i + seg] = s[:max(0, min(seg, n - i))]
        i += seg
    return hp(out, 200) * 0.35 * level


def sfx_click(level=1.0):
    n = secs(0.05)
    t = np.arange(n) / SR
    x = hp(rng.standard_normal(n), 3000) * np.exp(-t / 0.0015) * 0.6 + np.sin(2 * np.pi * 1800 * t) * np.exp(-t / 0.008) * 0.4
    return x * 0.5 * level


def sfx_beep(level=1.0, f=2900, dur=0.11):
    n = secs(dur)
    t = np.arange(n) / SR
    e = np.minimum(t / 0.003, 1) * np.minimum((dur - t) / 0.01, 1)
    return (np.sin(2 * np.pi * f * t) + 0.2 * np.sin(2 * np.pi * 2 * f * t)) * e * 0.22 * level


def sfx_printer(dur=1.6, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    motor = np.zeros(n)
    for h, a in [(1, 1), (2, 0.5), (3, 0.3), (5, 0.15)]:
        motor += np.sin(2 * np.pi * 410 * h * t + 0.4 * np.sin(2 * np.pi * 7 * t)) * a
    stepper = (np.sin(2 * np.pi * 95 * t) > 0.6).astype(float)
    grit = bp(rng.standard_normal(n), 1800, 6000) * (0.4 + 0.6 * stepper)
    e = np.minimum(t / 0.02, 1) * np.minimum((dur - t) / 0.05, 1)
    x = (lp(motor, 3000) * 0.18 + grit * 0.22) * e
    end = np.zeros(n)
    k = secs(dur - 0.08)
    end[k:k + secs(0.03)] = hp(rng.standard_normal(secs(0.03)), 1500)[:n - k] * 0.4  # paper cut
    return (x + end) * 0.6 * level


def sfx_pop(level=1.0):
    n = secs(0.16)
    t = np.arange(n) / SR
    f = 520 + 900 * (1 - np.exp(-t / 0.02))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.045)
    second = np.zeros(n)
    i = secs(0.06)
    t2 = t[:n - i]
    second[i:] = np.sin(2 * np.pi * 1320 * t2) * np.exp(-t2 / 0.04) * 0.6
    return (x + second) * 0.3 * level


def sfx_buzz(dur=0.5, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    x = np.tanh(np.sin(2 * np.pi * 170 * t) * 3) + 0.4 * np.sin(2 * np.pi * 340 * t)
    rattle = bp(rng.standard_normal(n), 2000, 5000) * 0.08
    e = np.minimum(t / 0.01, 1) * np.minimum((dur - t) / 0.02, 1)
    return lp(x * 0.3 + rattle, 2500) * e * 0.5 * level


def sfx_paper(dur=0.35, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    crackle = np.zeros(n)
    for _ in range(int(dur * 90)):
        i = rng.integers(0, n - 200)
        crackle[i:i + 200] += rng.standard_normal(200) * np.exp(-np.arange(200) / 30) * rng.uniform(0.3, 1)
    body = bp(rng.standard_normal(n), 800, 7000) * 0.25
    e = np.sin(np.pi * np.clip(t / dur, 0, 1))
    return hp(crackle * 0.5 + body, 500) * e * 0.5 * level


def sfx_pen(dur=0.6, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    strokes = 0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 7.5 * t + np.sin(2 * np.pi * 2.3 * t)))
    x = bp(rng.standard_normal(n), 2500, 7500) * strokes
    e = np.minimum(t / 0.02, 1) * np.minimum((dur - t) / 0.04, 1)
    return lp(x, 9000) * e * 0.22 * level


def sfx_page(level=1.0):
    n = secs(0.5)
    t = np.arange(n) / SR
    x = sweep_filter(rng.standard_normal(n), 3500, 600, q=0.8) * np.sin(np.pi * np.clip(t / 0.5, 0, 1)) ** 2
    return x * 0.5 * level


def sfx_bell(f=1320, dur=1.2, level=1.0):
    n = secs(dur)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for ratio, amp, dec in [(1, 1, 0.9), (2.76, 0.45, 0.45), (5.4, 0.25, 0.25), (8.93, 0.12, 0.15)]:
        x += np.sin(2 * np.pi * f * ratio * t) * amp * np.exp(-t / (dec * dur * 0.6))
    return x * np.minimum(t / 0.002, 1) * 0.16 * level


def sfx_thud(level=1.0):
    n = secs(0.35)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * (70 + 60 * np.exp(-t / 0.02)) * t) * np.exp(-t / 0.09) + lp(rng.standard_normal(n), 1200) * np.exp(-t / 0.02) * 0.5
    return np.tanh(x * 1.5) * 0.45 * level


def sfx_tick(level=1.0, f=3200):
    n = secs(0.03)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) * 0.5 + hp(rng.standard_normal(n), 4000) * 0.5) * np.exp(-t / 0.004) * 0.35 * level


def sfx_shimmer(dur=2.5, level=1.0):
    out = np.zeros((secs(dur), 2))
    notes = ['D6', 'A5', 'F#6', 'E6', 'A6', 'D7']
    for k, nm in enumerate(notes):
        b = sfx_bell(hz(nm), 1.4, 0.7)
        place(out, pan(b, -0.6 + 0.24 * k), 0.07 * k)
    return convolve_stereo(out, reverb_ir(2.5, seed=9)) * 0.6 * level + out * 0.5 * level


# ── 1. narration ───────────────────────────────────────────────────────────────
def quietest(audio, a, b, win=0.012):
    """The quietest moment between a and b (seconds), for cutting between lines."""
    i0, i1 = secs(max(0.0, a)), secs(b)
    n = secs(win)
    if i1 - i0 <= n:
        return (a + b) / 2
    seg = audio[i0:i1] ** 2
    energy = np.convolve(seg, np.ones(n) / n, mode='valid')
    return (i0 + int(np.argmin(energy)) + n // 2) / SR


def build_voice(spec, words):
    audio = decode(os.path.join(ASSETS, 'voice', f"{spec['voice']}.mp3"))
    lines = spec['lines']
    cuts = [0.0]
    for prev, nxt in zip(lines, lines[1:]):
        # Word end times run a little long; search from just before the last word ends.
        a = words[prev['to']][2] - 0.25
        b = words[nxt['from']][1] + 0.04
        cuts.append(quietest(audio, max(a, words[prev['to']][1] + 0.1), b))
    cuts.append(len(audio) / SR)
    pieces = []
    timed = [None] * len(words)
    t = spec['leadIn']
    for k, line in enumerate(lines):
        t += line.get('extra', 0.0)
        a, b = secs(cuts[k]), secs(cuts[k + 1])
        seg = audio[a:b].copy()
        f = min(secs(0.006), len(seg) // 4)
        seg[:f] *= np.linspace(0, 1, f)
        seg[-f:] *= np.linspace(1, 0, f)
        pieces.append((t, seg))
        shift = t - cuts[k]
        for i in range(line['from'], line['to'] + 1):
            timed[i] = [words[i][0], round(words[i][1] + shift, 3), round(words[i][2] + shift, 3)]
        t += len(seg) / SR
    duration = t + spec['tail']
    voice = np.zeros(secs(duration) + SR)
    for start, seg in pieces:
        i = secs(start)
        voice[i:i + len(seg)] += seg
    voice = voice[:secs(duration)]
    # Broadcast chain: clean lows, a little presence, gentle compression.
    voice = hp(voice, 75)
    voice = peaking(voice, 180, -1.5, 0.9)
    voice = peaking(voice, 3800, 2.5, 0.9)
    env = np.sqrt(signal.lfilter([1 - 0.995], [1, -0.995], voice ** 2) + 1e-12)
    lvl = 20 * np.log10(env + 1e-9)
    gain_db = np.where(lvl > -26, -(lvl + 26) * (1 - 1 / 2.5), 0.0)
    gain = db(signal.lfilter([1 - 0.999], [1, -0.999], gain_db))
    voice = voice * gain
    meter = pyln.Meter(SR)
    voice *= db(-16 - meter.integrated_loudness(voice))
    return voice, timed, duration


# ── 2. score ───────────────────────────────────────────────────────────────────
def build_score(T, duration):
    """T: section start times. Every section restarts the grid on its own downbeat."""
    beat = 60 / 100
    music = np.zeros((secs(duration) + SR * 3, 2))
    drums = np.zeros_like(music)
    bass = np.zeros(len(music))

    # Intro: drone, heartbeat, a ticking clock and two low notes. Tension, not melody.
    intro_end = T['fix']
    place(music, np.stack([drone(hz('D1'), intro_end + 1.0)] * 2, axis=1), 0.0, 0.9)
    place(music, np.stack([drone(hz('A1'), intro_end + 1.0, 0.5)] * 2, axis=1), 0.0, 0.5)
    k = 0
    while k * beat * 2 < intro_end - 0.4:
        place(drums, heartbeat(), 0.05 + k * beat * 2, 0.55)
        k += 1
    k = 0
    while k * beat < intro_end:
        place(drums, pan(sfx_tick(0.7, 2600 if k % 2 else 3400), 0.3 if k % 2 else -0.3), k * beat, 0.6)
        k += 1
    for k, nm in enumerate(['D2', 'A1', 'Bb1', 'A1'] * 4):
        t0 = k * beat * 4
        if t0 < intro_end - 0.3:
            place(music, convolve_stereo(keys(hz(nm), 3.0), reverb_ir(2.2, seed=4)) * 0.6 + np.stack([keys(hz(nm), 3.0)] * 2, axis=1) * 0.5, t0, 0.8)

    # "The fix?": everything drops, a riser pulls into #1.
    place(music, sfx_riser(T['title1'] - T['fix'] + 0.05, 0.9), T['fix'])
    place(music, sfx_reverse_swell(1.0, 0.8), T['title1'] - 1.0)

    # The three moves and the owner: one groove, more of it each time.
    prog = [['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['F3', 'A3', 'C4'], ['C3', 'E3', 'G3']]
    roots = ['D2', 'Bb1', 'F2', 'C2']
    arp = {0: ['D4', 'F4', 'A4', 'D5'], 1: ['Bb3', 'D4', 'F4', 'Bb4'], 2: ['F4', 'A4', 'C5', 'F5'], 3: ['C4', 'E4', 'G4', 'C5']}
    sections = [
        ('title1', 'title2', dict(hats=1, clap=False, arp=False)),
        ('title2', 'title3', dict(hats=1, clap=False, arp=True)),
        ('title3', 'owner', dict(hats=2, clap=True, arp=True)),
        ('owner', 'system', dict(hats=2, clap=True, arp=True)),
    ]
    for a, b, opt in sections:
        start, end = T[a], T[b]
        nbeats = int(np.floor((end - start) / beat + 1e-6))
        for i in range(nbeats):
            tb = start + i * beat
            if tb > end - 0.05:
                break
            bar, pos = divmod(i, 4)
            chord = bar % 4
            if pos == 0:
                bar_len = min(4 * beat, end - tb)
                place(music, pad([hz(n) for n in prog[chord]], bar_len, attack=0.25, release=0.6, cutoff=1400 if a == 'title1' else 2200), tb, 0.9)
            place(drums, kick(0.95, tight=True), tb, 1.0 if pos in (0, 2) else 0.55)
            if opt['clap'] and pos in (1, 3):
                place(drums, pan(clap(), 0.05), tb, 0.7)
            for s in range(2 * opt['hats']):
                th = tb + s * beat / (2 * opt['hats'])
                if th < end - 0.02 and (s % 2 == 1 or opt['hats'] == 2):
                    place(drums, pan(hat(level=0.9 if s % 2 else 0.5), 0.35), th, 0.8)
            for s in range(2):
                tn = tb + s * beat / 2
                if tn < end - 0.05:
                    place(bass, bass_note(hz(roots[chord]), beat / 2 * 0.95), tn, 0.8)
            if opt['arp']:
                for s in range(4):
                    tn = tb + s * beat / 4
                    if tn < end - 0.05:
                        f = hz(arp[chord][(i * 4 + s) % 4])
                        place(music, pan(pluck(f, 0.35), -0.4 + 0.8 * (s % 2)), tn, 0.5)
        # a soft impact on every section's downbeat
        place(music, sfx_impact(0.55, 0.7), start)
        # small fill and lift into the next section
        place(music, sfx_reverse_swell(0.8, 0.5), end - 0.8)

    # "Three moves. One system.": drums out, rising tension, snare roll into the logo.
    a, b = T['system'], T['logo']
    place(music, pad([hz('D3'), hz('A3'), hz('D4')], b - a, attack=0.4, release=0.3, cutoff=2600, level=1.1), a)
    place(music, sfx_riser(b - a, 1.0), a)
    nroll = int((b - a) / (beat / 4))
    for i in range(nroll):
        tr = b - (nroll - i) * beat / 4
        place(drums, pan(snare(0.25 + 0.75 * i / max(nroll - 1, 1)), 0.1), tr, 0.55)

    # Logo: the resolve. D major, a big hit and a shimmer.
    place(music, sfx_impact(1.0, 1.3), T['logo'])
    place(music, sfx_shimmer(3.0, 0.8), T['logo'] + 0.05)
    out_len = duration - T['logo'] + 1.0
    place(music, pad([hz('D3'), hz('F#3'), hz('A3'), hz('E4')], out_len, attack=0.08, release=1.8, cutoff=2600, level=1.1), T['logo'])
    place(bass, bass_note(hz('D2'), 2.4, 1.0), T['logo'])
    # Outro groove from the languages line to the end card: light, resolved.
    start = T['langs']
    i = 0
    while start + i * beat < duration - 1.4:
        tb = start + i * beat
        pos = i % 4
        place(drums, kick(0.7, tight=True), tb, 0.8 if pos in (0, 2) else 0.0)
        place(drums, pan(hat(level=0.7), 0.35), tb + beat / 2, 0.7)
        notes = ['D5', 'A4', 'F#5', 'E5']
        place(music, pan(pluck(hz(notes[i % 4]), 0.5), -0.3 + 0.6 * (i % 2)), tb, 0.45)
        place(bass, bass_note(hz('D2' if (i // 4) % 2 == 0 else 'B1'), beat * 0.9, 0.8), tb, 0.8 if pos in (0, 2) else 0)
        i += 1
    place(music, sfx_impact(0.5, 0.8), T['cta'])

    # Bass and pads duck under each kick (sidechain feel).
    kick_env = np.zeros(len(bass))
    for idx in np.nonzero(np.abs(drums[:, 0]) > 0.3)[0][::400]:
        kick_env[idx:idx + secs(0.12)] = np.maximum(kick_env[idx:idx + secs(0.12)], np.linspace(1, 0, len(kick_env[idx:idx + secs(0.12)])))
    duck = 1 - 0.45 * lp(kick_env, 40)
    bass = lp(bass, 900) * duck
    music = music * (1 - 0.25 * (1 - duck))[:, None]
    wet = convolve_stereo(music, reverb_ir(2.0, seed=11)) * 0.18
    mix = music + wet + np.stack([bass, bass], axis=1) * 0.7 + drums * 0.8 + convolve_stereo(drums, reverb_ir(0.8, seed=12)) * 0.06
    # Fade the end.
    n = secs(duration)
    mix = mix[:n]
    fade = secs(1.6)
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
    return mix


# ── 3. sound effects to picture ────────────────────────────────────────────────
def build_sfx(W, S, M, duration):
    """W(i): (start, end) of word i; S[id]: scene start; M[name]: the word index of a named mark."""
    fx = np.zeros((secs(duration) + SR * 3, 2))
    ws = lambda name: W(M[name])[0]
    we = lambda name: W(M[name])[1]
    add = lambda clip, t, g=1.0: place(fx, clip, t, g)

    add(sfx_impact(0.55, 0.8), 0.0)
    # machines: a low wash-drum rumble
    n = secs(S['counter'])
    t = np.arange(n) / SR
    rumble = lp(rng.standard_normal(n), 160) * (0.6 + 0.4 * np.sin(2 * np.pi * 1.6 * t)) * 0.7
    add(np.stack([rumble, rumble], axis=1) * np.minimum(t / 0.3, 1)[:, None], 0.0, 0.5)
    # counter: tickets landing, then a hit on "counter"
    add(sfx_whoosh(0.4, True, 0.6), S['counter'] - 0.2)
    for k in range(6):
        add(pan(sfx_paper(0.3, 0.8), rng.uniform(-0.6, 0.6)), S['counter'] + 0.1 + k * 0.28)
    add(sfx_impact(0.75, 0.9), ws('counterHit'))
    # missing: rail slides, stops on the empty hanger
    add(sfx_whoosh(0.5, False, 0.5), S['missing'] - 0.15)
    add(pan(sfx_bell(2600, 0.6, 0.5), 0.3), ws('missingHit') - 0.05)
    add(sfx_thud(0.7), ws('missingHit'))
    # calls: three buzzes
    for k in ('buzz1', 'buzz2', 'buzz3'):
        add(sfx_buzz(0.42, 0.9), ws(k) - 0.05)
    # notebook: a page, then the pen
    add(sfx_page(0.8), S['notebook'] - 0.1)
    add(sfx_pen(0.9, 0.9), ws('pen1'))
    add(sfx_pen(0.7, 0.8), ws('pen2'))
    # fix: glitch in, three ticks for three moves
    add(pan(sfx_glitch(0.25, 0.9), 0), S['fix'] - 0.05)
    add(sfx_thud(0.6), ws('fixHit'))
    for k in ('card1', 'card2', 'card3'):
        add(sfx_tick(1.4, 2200), ws(k))
    # section titles: big hit + whoosh
    for k in ('title1', 'title2', 'title3'):
        add(sfx_whoosh(0.35, True, 0.5), S[k] - 0.3)
    # pos: seven taps across "Seven shirts in."
    a, b = ws('tapsFrom'), we('tapsTo')
    for k in range(7):
        add(pan(sfx_click(0.9), 0.15), a + (b - a) * k / 7)
    # tags: the printer
    add(sfx_printer(max(0.6, we('printTo') - ws('printFrom')), 0.9), ws('printFrom'))
    # timer: fast ticks and a ding on "minute."
    a = ws('timerFrom')
    for k in range(int((we('timerDone') - a) / 0.09)):
        add(sfx_tick(0.5, 3600), a + k * 0.09)
    add(sfx_bell(1760, 1.2, 0.9), we('timerDone') - 0.1)
    # scan: one beep per status
    for k in ('scan1', 'scan2', 'scan3'):
        add(sfx_beep(1.0), ws(k))
    add(sfx_whoosh(0.4, True, 0.6), S['board'] - 0.2)
    add(sfx_thud(0.5), ws('boardGlow'))
    # message
    add(pan(sfx_click(1.0), 0.2), ws('tapClick'))
    add(sfx_pop(1.0), ws('chatIn'))
    add(sfx_pop(0.7), ws('chatHlTo'))
    add(sfx_whoosh(0.4, False, 0.5), S['app'] - 0.2)
    for k in ('app1', 'app2', 'app3'):
        add(sfx_tick(0.6, 2400), ws(k))
    # money
    add(sfx_bell(1568, 1.0, 0.7), ws('bell1'))
    add(sfx_bell(2093, 1.0, 0.6), ws('bell2'))
    add(sfx_bell(1760, 1.0, 0.7), ws('bell3'))
    add(sfx_page(0.7), S['statement'] - 0.05)
    # owner
    add(sfx_whoosh(0.4, True, 0.6), S['owner'] - 0.2)
    a = ws('countFrom')
    for k in range(int((we('countTo') - a) / 0.06)):
        add(sfx_tick(0.35, 4200), a + k * 0.06)
    # cash and VAT
    add(sfx_click(1.2), ws('cashStamp'))
    add(sfx_thud(0.8), ws('cashStamp') + 0.08)
    add(sfx_thud(0.9), ws('vatGlow'))
    # languages and currencies
    add(sfx_whoosh(0.45, True, 0.7), ws('langAr') - 0.1)
    add(sfx_whoosh(0.45, False, 0.6), ws('langEn') - 0.05)
    a, b = ws('curFrom'), we('curTo')
    for k in range(6):
        add(sfx_tick(1.0, 2000 + 200 * k), a + (b - a) * k / 6)
    add(sfx_pop(0.6), ws('ctaPill'))
    return fx[:secs(duration)]


def main():
    lang = sys.argv[1] if len(sys.argv) > 1 else 'en'
    suffix = '' if lang == 'en' else f'-{lang}'
    spec = json.load(open(os.path.join(ASSETS, f'spec{suffix}.json')))
    words = json.load(open(os.path.join(ASSETS, 'voice', f"{spec['voice']}.words.json")))
    voice, timed, duration = build_voice(spec, words)
    duration = round(duration * spec['fps']) / spec['fps']
    W = lambda i: (timed[i][1], timed[i][2])

    # Scene cuts land two frames before their first word.
    scenes = []
    for k, sc in enumerate(spec['scenes']):
        start = 0.0 if k == 0 else max(0.0, W(sc['at'])[0] - 2 / spec['fps'])
        scenes.append({'id': sc['id'], 'start': round(start, 3)})
    for k, sc in enumerate(scenes):
        sc['end'] = scenes[k + 1]['start'] if k + 1 < len(scenes) else duration
    S = {sc['id']: sc['start'] for sc in scenes}

    music = build_score(S, duration)
    fx = build_sfx(W, S, spec['marks'], duration)

    n = secs(duration)
    if len(voice) < n:  # the duration rounds to whole frames, which can run a few samples past the voice
        voice = np.concatenate([voice, np.zeros(n - len(voice))])
    v = np.stack([voice[:n], voice[:n]], axis=1)
    # Music ducks under the voice.
    venv = np.sqrt(np.maximum(lp(voice[:n] ** 2, 8), 0) + 1e-12)
    speaking = np.clip((20 * np.log10(venv + 1e-9) + 40) / 15, 0, 1)
    duck = db(-7.5 * lp(speaking, 3))
    mix = v * 1.0 + music[:n] * db(-7) * duck[:, None] + fx[:n] * db(-6)

    os.makedirs(os.path.join(ROOT, 'public', 'audio'), exist_ok=True)
    raw = os.path.join(ROOT, 'scripts', '.raw', lang)
    os.makedirs(raw, exist_ok=True)
    pre = os.path.join(raw, 'premaster.wav')
    mix /= max(1.0, np.max(np.abs(mix)) / 0.98)
    sf.write(pre, mix, SR, subtype='FLOAT')
    sf.write(os.path.join(raw, 'stem-voice.wav'), v, SR, subtype='PCM_16')
    sf.write(os.path.join(raw, 'stem-music.wav'), music[:n] * db(-7) * duck[:, None], SR, subtype='PCM_16')
    sf.write(os.path.join(raw, 'stem-sfx.wav'), fx[:n] * db(-6), SR, subtype='PCM_16')

    # Master with ffmpeg loudnorm (two passes): -14 LUFS, -1 dBTP.
    out = os.path.join(ROOT, 'public', 'audio', f'mix{suffix}.wav')
    first = subprocess.run(['ffmpeg', '-v', 'info', '-y', '-i', pre, '-af', 'loudnorm=I=-14:TP=-1.0:LRA=9:print_format=json', '-f', 'null', '-'],
                           capture_output=True, text=True).stderr
    m = json.loads(first[first.rindex('{'):first.rindex('}') + 1])
    af = (f"loudnorm=I=-14:TP=-1.0:LRA=9:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', pre, '-af', af, '-ar', str(SR), '-c:a', 'pcm_s16le', out], check=True)

    captions = []
    for c in spec['captions']:
        captions.append({**c, 'start': W(c['from'])[0], 'end': W(c['to'])[1]})
    timeline = {
        'fps': spec['fps'],
        'duration': duration,
        'durationInFrames': int(round(duration * spec['fps'])),
        'words': [{'i': i, 'text': w[0], 'start': w[1], 'end': w[2]} for i, w in enumerate(timed)],
        'captions': captions,
        'scenes': scenes,
        'titles': spec['titles'],
        'marks': {k: {'i': i, 'start': W(i)[0], 'end': W(i)[1]} for k, i in spec['marks'].items()},
    }
    with open(os.path.join(ROOT, 'src', f'timeline{suffix}.json'), 'w') as f:
        json.dump(timeline, f, indent=1, ensure_ascii=False)
    print(f'duration {duration:.2f}s, {len(scenes)} scenes, input {m["input_i"]} LUFS → -14')


if __name__ == '__main__':
    sys.exit(main())
