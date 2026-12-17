"""Isolated offline speech evaluation. Never executes recognized instructions."""
import argparse
import os
from pathlib import Path
import re
import time
import unicodedata

PHRASES = (
    "Jarvis help", "Jarvis help me", "Jarvis time",
    "Jarvis system check", "Help", "Take a note",
)

def normalize(text):
    return " ".join(re.findall(r"[a-z0-9]+", unicodedata.normalize("NFKC", text).lower()))

def matches(expected, text):
    return normalize(expected) == normalize(text)

def validate_channel(channels, channel):
    if not 1 <= channel <= channels <= 16:
        raise ValueError("Select a channel between 1 and the capture channel count (maximum 16).")

def self_test():
    assert matches("Jarvis help", "Jarvis, help!")
    assert not matches("Jarvis help", "Jarvis time")
    assert not matches("Jarvis help", "")
    assert not matches("Jarvis help", "Jarvis help and open calculator")
    assert matches("Help", "HELP.")
    validate_channel(4, 1)
    for invalid in ((4, 0), (4, 5), (17, 1)):
        try:
            validate_channel(*invalid)
        except ValueError:
            continue
        raise AssertionError("Invalid channel selection accepted")
    print("9 transcript and channel selection tests passed. No microphone or model used.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--self-test", action="store_true")
    modes.add_argument("--prepare", action="store_true")
    modes.add_argument("--test", action="store_true")
    parser.add_argument("--cache", type=Path, default=Path(__file__).resolve().parent / "models")
    parser.add_argument("--device", type=int, help="Explicit input device ID from sounddevice")
    parser.add_argument("--channels", type=int, default=1, help="Number of input channels to capture")
    parser.add_argument("--channel", type=int, default=1, help="One-based channel to transcribe")
    parser.add_argument("--normalize-gain", action="store_true", help="Amplify selected channel up to 10x in memory")
    parser.add_argument("--no-vad", action="store_true", help="Diagnostic only: disable voice activity filtering")
    parser.add_argument("--seconds", type=int, choices=(5, 7), default=5)
    args = parser.parse_args()
    validate_channel(args.channels, args.channel)
    if args.self_test:
        self_test()
        return
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    if not args.prepare:
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
    from faster_whisper import WhisperModel
    print("Loading English Whisper base model on CPU. No GPU or cloud inference required.", flush=True)
    model = WhisperModel("base.en", device="cpu", compute_type="int8",
                         cpu_threads=4, num_workers=1,
                         download_root=str(args.cache), local_files_only=not args.prepare)
    if args.prepare:
        print("Model ready locally. Microphone was not opened.")
        return
    import numpy as np
    import sounddevice as sd
    device = sd.query_devices(args.device, kind="input")
    host = sd.query_hostapis(device["hostapi"])["name"]
    print("Microphone:", device["name"], "|", host)
    print("Capture channels:", args.channels, "| Selected channel:", args.channel)
    if args.channels > device["max_input_channels"]:
        raise RuntimeError("Selected microphone does not expose the requested channel count.")
    print(f"Six {args.seconds}-second recordings; audio stays in memory. Transcripts appear only in this terminal.")
    print("Gain normalization:", args.normalize_gain, "| VAD:", not args.no_vad)
    print("No command is executed. Close the terminal or press Ctrl+C to stop.")
    if input("Type START to allow microphone testing: ").strip() != "START":
        return
    rate = int(device["default_samplerate"])
    if not 8000 <= rate <= 192000:
        raise RuntimeError("Unsupported default microphone sample rate.")
    sd.check_input_settings(device=args.device, channels=args.channels, dtype="float32", samplerate=rate)
    passed = 0
    for phrase in PHRASES:
        print("\nSay:", phrase, flush=True)
        time.sleep(0.4)
        print(f"LISTEN NOW ({args.seconds} seconds)", flush=True)
        try:
            capture = sd.rec(int(rate * args.seconds), samplerate=rate, channels=args.channels,
                             device=args.device, dtype="float32", blocking=True)
        finally:
            sd.stop()
        samples = capture[:, args.channel - 1].copy()
        del capture
        peak = float(np.max(np.abs(samples)))
        rms = float(np.sqrt(np.mean(samples ** 2)))
        gain = min(10.0, 0.8 / max(peak, 0.00001)) if args.normalize_gain else 1.0
        samples = np.clip(samples * gain, -1, 1)
        if rate != 16000:
            samples = np.interp(np.arange(16000 * args.seconds) * rate / 16000,
                                np.arange(len(samples)), samples).astype(np.float32)
        started = time.monotonic()
        if peak < 0.001 or rms < 0.0001:
            heard = ""
        else:
            segments, _ = model.transcribe(samples, language="en", beam_size=5,
                                            vad_filter=not args.no_vad, condition_on_previous_text=False,
                                            temperature=0.0)
            heard = " ".join(segment.text.strip() for segment in segments).strip()
        ok = matches(phrase, heard)
        passed += int(ok)
        print("HEARD:", heard or "(no speech)")
        print(f"{'PASS' if ok else 'MISS'} | peak {peak:.4f} | RMS {rms:.4f} | gain {gain:.2f}x | inference {time.monotonic()-started:.1f}s", flush=True)
        del samples
    print(f"\nWHISPER COMPARISON: {passed}/{len(PHRASES)} exact phrases. No actions were executed.")

if __name__ == "__main__":
    main()
