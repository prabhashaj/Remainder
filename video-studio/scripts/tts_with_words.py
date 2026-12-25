"""
Generates crisp neural TTS narration per scene using edge-tts, captures exact
WordBoundary timestamps (startMs, endMs), stitches scene audio cleanly via ffmpeg
with natural breath pauses, and writes a master manifest JSON for Remotion.

Usage:
  python tts_with_words.py --input scenes.json --out-dir ./tmp/job1 --voice en-US-AndrewMultilingualNeural
"""

import argparse
import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import edge_tts


def get_audio_duration_ms(mp3_path: Path) -> int:
    """Measure exact MP3 duration in ms via ffprobe/ffmpeg."""
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(mp3_path),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        sec = float(proc.stdout.strip())
        return max(500, int(round(sec * 1000)))
    except Exception:
        return 4000


async def synthesize_scene(text: str, voice: str, out_mp3: Path):
    """Stream edge-tts audio with multi-voice fallback and capture WordBoundary timestamps."""
    candidate_voices = []
    for v in [voice, "en-US-GuyNeural", "en-GB-RyanNeural", "en-US-AriaNeural", "en-US-JennyNeural"]:
        if v and v not in candidate_voices:
            candidate_voices.append(v)

    words = []
    audio_bytes = bytearray()
    last_err = None

    for candidate in candidate_voices:
        for boundary_mode in ("WordBoundary", "SentenceBoundary"):
            try:
                communicate = edge_tts.Communicate(
                    text, candidate, rate="+4%", boundary=boundary_mode
                )
                words = []
                audio_bytes = bytearray()
                async for chunk in communicate.stream():
                    if chunk["type"] == "audio":
                        audio_bytes.extend(chunk["data"])
                    elif chunk["type"] == "WordBoundary":
                        start_ms = int(round(chunk["offset"] / 10_000))
                        dur_ms = max(60, int(round(chunk["duration"] / 10_000)))
                        words.append(
                            {
                                "text": chunk["text"],
                                "startMs": start_ms,
                                "endMs": start_ms + dur_ms,
                            }
                        )
                if len(audio_bytes) > 512:
                    break
            except Exception as err:
                last_err = err
                audio_bytes = bytearray()
                words = []
                await asyncio.sleep(0.3)
        if len(audio_bytes) > 512:
            break

    if len(audio_bytes) <= 512:
        raise RuntimeError(f"All TTS voices failed: {last_err}")

    out_mp3.write_bytes(bytes(audio_bytes))
    actual_ms = get_audio_duration_ms(out_mp3)

    # Fallback word timings if voice skips boundary events
    if not words:
        tokens = [w for w in text.split() if w.strip()]
        step = actual_ms / max(1, len(tokens))
        for idx, tok in enumerate(tokens):
            words.append(
                {
                    "text": tok,
                    "startMs": int(round(idx * step)),
                    "endMs": int(round((idx + 1) * step)),
                }
            )

    return actual_ms, words


async def run_pipeline(input_json: Path, out_dir: Path, voice: str, pause_ms: int):
    out_dir.mkdir(parents=True, exist_ok=True)
    scenes = json.loads(input_json.read_text(encoding="utf-8"))

    concat_list_lines = []
    silence_mp3 = out_dir / "pause.mp3"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=24000:cl=mono",
            "-t",
            f"{pause_ms / 1000:.3f}",
            "-q:a",
            "9",
            "-acodec",
            "libmp3lame",
            str(silence_mp3),
        ],
        capture_output=True,
        check=True,
    )
    actual_pause_ms = get_audio_duration_ms(silence_mp3)

    cursor_ms = 0
    scene_timings = []
    all_captions = []

    for idx, scene in enumerate(scenes):
        scene_id = str(scene.get("id") or f"scene-{idx + 1}")
        narration = str(scene.get("narration") or "").strip()
        if not narration:
            narration = str(scene.get("title") or "Let's explore this concept.")

        scene_mp3 = out_dir / f"scene_{idx}.mp3"
        scene_dur_ms, scene_words = await synthesize_scene(narration, voice, scene_mp3)

        # Pad slightly at the end of scene for breath pause except last scene
        include_pause = idx < len(scenes) - 1
        total_slot_ms = scene_dur_ms + (actual_pause_ms if include_pause else 400)

        for w in scene_words:
            all_captions.append(
                {
                    "text": w["text"],
                    "startMs": cursor_ms + w["startMs"],
                    "endMs": cursor_ms + min(scene_dur_ms, w["endMs"]),
                }
            )

        scene_timings.append(
            {
                "id": scene_id,
                "startMs": cursor_ms,
                "durationMs": total_slot_ms,
                "audioDurationMs": scene_dur_ms,
            }
        )

        concat_list_lines.append(f"file '{scene_mp3.resolve().as_posix()}'")
        if include_pause:
            concat_list_lines.append(f"file '{silence_mp3.resolve().as_posix()}'")

        cursor_ms += total_slot_ms

    concat_txt = out_dir / "concat.txt"
    concat_txt.write_text("\n".join(concat_list_lines), encoding="utf-8")

    master_mp3 = out_dir / "voiceover.mp3"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-acodec",
            "libmp3lame",
            "-ab",
            "192k",
            "-ar",
            "44100",
            str(master_mp3),
        ],
        capture_output=True,
        check=True,
    )

    total_ms = max(cursor_ms, get_audio_duration_ms(master_mp3))
    manifest = {
        "audioFile": master_mp3.name,
        "totalDurationMs": total_ms,
        "scenes": scene_timings,
        "captions": all_captions,
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    print(json.dumps({"ok": True, "totalDurationMs": total_ms, "words": len(all_captions)}))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--voice", default="en-US-GuyNeural")
    parser.add_argument("--pause-ms", type=int, default=260)
    args = parser.parse_args()

    asyncio.run(
        run_pipeline(
            Path(args.input),
            Path(args.out_dir),
            args.voice,
            args.pause_ms,
        )
    )


if __name__ == "__main__":
    main()
