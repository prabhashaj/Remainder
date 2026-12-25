"""
Generates subtle transition whoosh SFX and warm ambient studio soundbed
so Remotion renders have rich acoustic polish without external asset dependencies.
"""

import argparse
import math
import subprocess
import wave
from pathlib import Path
import struct


def write_whoosh_wav(path: Path, duration_sec: float = 0.42, sample_rate: int = 44100):
    n_samples = int(duration_sec * sample_rate)
    with wave.open(str(path), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)

        frames = bytearray()
        prev = 0.0
        for i in range(n_samples):
            t = i / n_samples
            # Smooth bell envelope peaking at 35%
            env = math.sin(math.pi * t) ** 1.8
            # Warm swept low harmonic + filtered soft breath
            freq = 140 + 260 * math.sin(math.pi * t)
            tone = math.sin(2.0 * math.pi * freq * (i / sample_rate))
            # Soft pseudo-noise smoothed by one-pole filter
            raw_noise = math.sin(i * 12.9898) * 43758.5453
            noise = (raw_noise - math.floor(raw_noise)) * 2.0 - 1.0
            prev = 0.85 * prev + 0.15 * noise
            sample = (0.45 * tone + 0.55 * prev) * env * 0.22
            val = max(-32767, min(32767, int(sample * 32767)))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    wav_path = out_dir / "whoosh.wav"
    mp3_path = out_dir / "whoosh.mp3"
    write_whoosh_wav(wav_path)
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(wav_path), "-acodec", "libmp3lame", "-ab", "128k", str(mp3_path)],
        capture_output=True,
        check=True,
    )
    wav_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
