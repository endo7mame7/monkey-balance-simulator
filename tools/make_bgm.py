"""BGM 2曲（通常・緊迫）を合成して audio/ に書き出す。曲はこのゲームのためのオリジナル。

使い方: python3 tools/make_bgm.py   （numpy と ffmpeg が必要）
"""
import subprocess
from pathlib import Path

import numpy as np

SR = 44100
PAD = 0.5  # 継ぎ目なくループさせるため、曲の前後に付ける余白（秒）。js/sound.js の LOOP_PAD と同じ値
OUT = Path(__file__).resolve().parent.parent / "audio"
rng = np.random.default_rng(7)
NAMES = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def hz(note):
    return 440 * 2 ** ((NAMES[note[:-1]] + 12 * (int(note[-1]) + 1) - 69) / 12)


class Song:
    def __init__(self, bpm, bars, swing):
        self.beat = 60 / bpm
        self.swing = swing
        self.seconds = bars * 4 * self.beat
        self.n = round(self.seconds * SR)
        self.buf = np.zeros(self.n)

    def at(self, bar, eighth):
        """小節と8分音符の位置を秒にする。swing は裏拍の位置（0.5 で均等）。"""
        whole, half = divmod(eighth, 2)
        return (bar * 4 + whole + (self.swing * half)) * self.beat

    def add(self, t, wave, gain):
        # 末尾の余韻は曲の頭に回り込ませる。
        i = (round(t * SR) + np.arange(len(wave))) % self.n
        np.add.at(self.buf, i, wave * gain)

    def line(self, bar, text, voice, gain, length=0.5):
        """8分音符8つを空白区切りで書いた1小節を鳴らす。- は休みか、直前の音の伸ばし。"""
        notes = text.split()
        assert len(notes) == 8, text
        for k, n in enumerate(notes):
            if n == "-":
                continue
            hold = 1
            while k + hold < 8 and notes[k + hold] == "-":
                hold += 1
            self.add(self.at(bar, k), voice(hz(n), hold * length * self.beat), gain)

    def save(self, name, title, lufs):
        x = np.tanh(self.buf / np.max(np.abs(self.buf)) * 1.3)
        pad = round(PAD * SR)
        x = np.concatenate([x[-pad:], x, x[:pad]])
        subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
             "-af", f"volume={gain_for(x, lufs)}dB", "-b:a", "96k", "-metadata", f"title={title}", str(OUT / name)],
            input=x.astype("<f4").tobytes(), check=True)
        print(name, f"loop={self.seconds:.6f}s")


def gain_for(x, target):
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", "ebur128=framelog=quiet", "-f", "null", "-"],
        input=x.astype("<f4").tobytes(), capture_output=True, check=True).stderr.decode()
    return round(target - float(r.split("I:")[-1].split()[0]), 2)


# ---- 音色 ----
def time(sec):
    return np.arange(int(sec * SR)) / SR


def soften(w, attack=0.004, release=0.02):
    a, r = int(attack * SR), min(len(w), int(release * SR))
    w[:a] *= np.linspace(0, 1, a)
    w[-r:] *= np.linspace(1, 0, r)
    return w


def marimba(f, _):
    t = time(0.55)
    return soften(np.sin(2 * np.pi * f * t) * np.exp(-7 * t) + 0.35 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-28 * t)
                  + 0.12 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-60 * t), 0.002)


def whistle(f, sec):
    t = time(sec * 0.95)
    vib = 0.010 * np.sin(2 * np.pi * 5.6 * t) * np.minimum(1, t / 0.18)
    p = 2 * np.pi * f * np.cumsum(1 + vib) / SR
    return soften(np.sin(p) + 0.13 * np.sin(2 * p) + 0.05 * np.sin(3 * p), 0.03, 0.06)


def pluck(f, _):
    t = time(0.35)
    return soften(sum(np.sin(2 * np.pi * f * k * t) / k ** 1.3 * np.exp(-(8 + 4 * k) * t) for k in range(1, 7)), 0.002)


def bass(f, sec):
    # スマホでも聞こえるよう倍音を多めにする。
    t = time(max(0.12, sec * 0.9))
    return soften(sum(np.sin(2 * np.pi * f * k * t) * a for k, a in [(1, 1), (2, 0.7), (3, 0.45), (4, 0.22), (5, 0.1)]) * np.exp(-3.5 * t), 0.004, 0.03)


def strings(f, sec):
    t = time(sec)
    w = sum(np.sin(2 * np.pi * f * d * k * t + d * 40) / k for d in (0.996, 1, 1.004) for k in range(1, 8)) / 3
    return soften(w, 0.05, 0.08)


def pulse(f, sec):
    t = time(sec * 0.8)
    return soften(sum(np.sin(2 * np.pi * f * k * t) / k for k in (1, 2, 3, 5)) * np.exp(-6 * t), 0.003)


def noise(sec, decay, low):
    t = time(sec)
    w = rng.standard_normal(len(t))
    if low:
        w = np.convolve(w, np.ones(low) / low, "same") * low ** 0.5
    else:
        w = np.diff(w, prepend=0)
    return soften(w * np.exp(-decay * t), 0.001)


def wood(f):
    t = time(0.09)
    return soften(np.sin(2 * np.pi * f * t) * np.exp(-55 * t), 0.001)


def tom(f):
    t = time(0.3)
    return soften(np.sin(2 * np.pi * (f * t + f * 0.05 * (1 - np.exp(-25 * t)))) * np.exp(-11 * t), 0.002) + 0.12 * noise(0.3, 40, 6)


# ---- 通常の曲: 跳ねるリズムのジャングル散歩 ----
def calm():
    s = Song(bpm=138, bars=32, swing=2 / 3)
    chords = {
        "C": "C2 G2 E4 G4 C5", "Am": "A2 E3 E4 A4 C5", "F": "F2 C3 F4 A4 C5", "G": "G2 D3 D4 G4 B4",
        "A7": "A2 E3 E4 G4 C#5", "Dm": "D2 A2 F4 A4 D5", "Em": "E2 B2 E4 G4 B4",
    }
    a_chords = [["C"], ["Am"], ["F"], ["G"], ["C"], ["A7"], ["Dm", "G"], ["C"]]
    b_chords = [["F"], ["G"], ["Em"], ["Am"], ["F"], ["G"], ["C"], ["G"]]
    a_tune = ["E5 - G5 - A5 G5 E5 -", "C5 - E5 - D5 C5 A4 -", "A4 C5 F5 - E5 F5 A5 -", "G5 - - D5 G5 - - -",
              "E5 - G5 - A5 G5 C6 -", "B5 A5 G5 - E5 - C#5 -", "D5 F5 A5 - G5 F5 B4 D5", "C5 - - G4 C5 - - -"]
    a_answer = ["- - - - - - - -", "- - - - - - A5 G5", "F5 - - - - - - -", "- - - - - B5 D6 B5",
                "G5 - - - - - - -", "- - - - - - G5 E5", "F5 - - - D5 - - -", "E5 - - - - - - -"]
    b_tune = ["A5 - - C6 - A5 F5 -", "B5 - - D6 - B5 G5 -", "G5 - B5 - E5 - G5 -", "A5 - E5 - C5 - - -",
              "F5 A5 C6 - A5 - F5 -", "G5 B5 D6 - B5 - G5 -", "E6 - C6 - G5 - E5 -", "D5 - F5 - G5 B5 D6 -"]
    for part, (prog, tune) in enumerate([(a_chords, a_tune), (a_chords, a_tune), (b_chords, b_tune), (a_chords, a_tune)]):
        for i in range(8):
            bar = part * 8 + i
            s.line(bar, tune[i], whistle if part == 2 else marimba, 0.34 if part == 2 else 0.62)
            if part in (1, 3):
                s.line(bar, a_answer[i], whistle, 0.2)
            for beat in range(4):
                names = prog[i][beat * len(prog[i]) // 4]
                root, fifth, *top = chords[names].split()
                s.add(s.at(bar, beat * 2), bass(hz(root if beat % 2 == 0 else fifth), s.beat * 0.6), 0.34)
                for n in top:
                    s.add(s.at(bar, beat * 2 + 1), pluck(hz(n), 0), 0.13)
                s.add(s.at(bar, beat * 2), noise(0.05, 90, 0), 0.05)
                s.add(s.at(bar, beat * 2 + 1), noise(0.07, 60, 0), 0.08)
                if beat % 2:
                    s.add(s.at(bar, beat * 2), wood(1180), 0.22)
            if i % 4 == 3:
                for k, f in [(5, 900), (6, 1180), (7, 1500)]:
                    s.add(s.at(bar, k), wood(f), 0.24)
    s.save("calm.mp3", "Monkey Walk", -25)


# ---- 緊迫の曲: 半音でにじり寄る刻みと太鼓 ----
def tense():
    s = Song(bpm=156, bars=24, swing=0.5)
    riff = {"E": "E4 E4 G4 E4 A#4 E4 A4 G4", "F": "F4 F4 G#4 F4 B4 F4 A#4 G#4", "C": "C4 C4 E4 C4 F#4 C4 G4 E4", "B": "B3 B3 D#4 B3 F4 B3 F#4 D#4"}
    prog = ["E", "E", "F", "E", "E", "C", "F", "B"]
    low = {"E": "E2", "F": "F2", "C": "C2", "B": "B1"}
    stab = {"E": "E4 G4 B4", "F": "F4 G#4 C5", "C": "C4 E4 G4", "B": "B3 D#4 A4"}
    tune = ["E5 - - - G5 - F#5 -", "E5 - - - - - B4 -", "C5 - - - F5 - G#5 -", "G5 - - - E5 - - -",
            "E5 - - - G5 - B5 -", "C6 - - - B5 - G5 -", "G#5 - - - F5 - C5 -", "D#5 - F#5 - A5 - B5 -"]
    for part in range(3):
        for i, c in enumerate(prog):
            bar = part * 8 + i
            s.line(bar, riff[c], pulse, 0.36)
            for k in range(8):
                s.add(s.at(bar, k), bass(hz(low[c]), s.beat * 0.45), 0.3 if k % 2 == 0 else 0.2)
                s.add(s.at(bar, k), noise(0.04, 110, 0), 0.07 if k % 2 else 0.04)
            for k in (0, 3, 6):
                s.add(s.at(bar, k), tom(150 if k else 120), 0.55)
            s.add(s.at(bar, 4), noise(0.16, 28, 3), 0.2)
            if part >= 1:
                s.line(bar, tune[i], strings, 0.2)
            if part == 2:
                for k in (0, 3):
                    for n in stab[c].split():
                        s.add(s.at(bar, k), strings(hz(n), 0.16), 0.13)
            if i == 7:
                for k, f in enumerate([170, 170, 200, 200, 240, 240, 290, 290]):
                    s.add(s.at(bar, k), tom(f), 0.3 + k * 0.04)
    s.save("tense.mp3", "Wobble Alert", -23)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    calm()
    tense()
