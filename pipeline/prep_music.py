"""Prepare background music for the Remotion film using ffmpeg.

Trims the track to its first downbeat and writes uncompressed 44.1 kHz stereo WAV
(avoiding MP3 encoder priming delay so cuts stay locked to the beat grid).

Usage:
  uv run python prep_music.py --input ~/Music/track.mp3 --start 12.36 --bpm 120
  uv run python prep_music.py --input ~/Music/track.mp3 --start 12.36 --bpm 120 --fast-skip 12
"""

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

from wrapped.config import ROOT


def _run_ffmpeg(args: list[str]) -> None:
    res = subprocess.run(["ffmpeg", "-y", "-v", "error", *args], capture_output=True, text=True)
    if res.returncode != 0:
        print(f"ffmpeg failed: {res.stderr.strip()}", file=sys.stderr)
        sys.exit(res.returncode)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Trim and convert a song to beat-aligned WAV for the Wrapped film.")
    ap.add_argument("--input", type=Path, required=True, help="Source audio file (mp3, wav, flac, m4a, etc.)")
    ap.add_argument("--start", type=float, default=0.0, help="Timestamp (seconds) of the first downbeat (frame 0)")
    ap.add_argument("--bpm", type=float, required=True, help="Song tempo in BPM (used to print web/src/film/config.ts snippet)")
    ap.add_argument("--out", type=Path, default=ROOT / "web" / "public" / "music" / "film.wav", help="Output WAV path")
    ap.add_argument("--fast-skip", type=float, default=0.0,
                    help="Optional: beats to skip after the 8-beat intro when building film-fast.wav")
    args = ap.parse_args(argv)

    if not shutil.which("ffmpeg"):
        print("Error: ffmpeg not found on PATH.", file=sys.stderr)
        sys.exit(1)
    if not args.input.exists():
        print(f"Error: input file not found: {args.input}", file=sys.stderr)
        sys.exit(1)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    _run_ffmpeg([
        "-ss", f"{args.start:.4f}",
        "-i", str(args.input),
        "-ar", "44100",
        "-ac", "2",
        "-c:a", "pcm_s16le",
        str(args.out),
    ])
    print(f"Wrote: {args.out}")

    if args.fast_skip > 0:
        beat_sec = 60.0 / args.bpm
        intro_end = 8 * beat_sec
        drop_at = (8 + args.fast_skip) * beat_sec
        fast_out = args.out.with_name("film-fast.wav")
        filter_expr = (
            f"[0:a]atrim=0:{intro_end:.4f},asetpts=PTS-STARTPTS[a0];"
            f"[0:a]atrim={drop_at:.4f},asetpts=PTS-STARTPTS[a1];"
            "[a0][a1]concat=n=2:v=0:a=1[out]"
        )
        _run_ffmpeg([
            "-i", str(args.out),
            "-filter_complex", filter_expr,
            "-map", "[out]",
            "-ar", "44100",
            "-ac", "2",
            "-c:a", "pcm_s16le",
            str(fast_out),
        ])
        print(f"Wrote: {fast_out}")

    print("\nUpdate web/src/film/config.ts:")
    print(f"  export const BPM = {args.bpm:g};")


if __name__ == "__main__":
    main()
