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

def self_test():
    assert matches("Jarvis help", "Jarvis, help!")
    assert not matches("Jarvis help", "Jarvis time")
    assert not matches("Jarvis help", "")
    assert not matches("Jarvis help", "Jarvis help and open calculator")
    assert matches("Help", "HELP.")
    print("5 transcript comparison tests passed. No microphone or model used.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--self-test", action="store_true")
    modes.add_argument("--prepare", action="store_true")
    modes.add_argument("--test", action="store_true")
    parser.add_argument("--cache", type=Path, default=Path(__file__).resolve().parent / "models")
    args = parser.parse_args()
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
    device = sd.query_devices(kind="input")
    print("Default microphone:", device["name"])
    print("Six 5-second recordings; audio stays in memory. Transcripts appear only in this terminal.")
    print("No command is executed. Close the terminal or press Ctrl+C to stop.")
    if input("Type START to allow microphone testing: ").strip() != "START":
        return
    rate = int(device["default_samplerate"])
    if not 8000 <= rate <= 192000:
        raise RuntimeError("Unsupported default microphone sample rate.")
    sd.check_input_settings(channels=1, dtype="float32", samplerate=rate)
    passed = 0
    for phrase in PHRASES:
        print("\nSay:", phrase, flush=True)
        time.sleep(0.4)
        print("LISTEN NOW (5 seconds)", flush=True)
        samples = sd.rec(int(rate * 5), samplerate=rate, channels=1, dtype="float32", blocking=True).reshape(-1)
        sd.stop()
        if rate != 16000:
            samples = np.interp(np.arange(80000) * rate / 16000, np.arange(len(samples)), samples).astype(np.float32)
        rms = float(np.sqrt(np.mean(samples ** 2)))
        started = time.monotonic()
        if rms < 0.0005:
            heard = ""
        else:
            segments, _ = model.transcribe(samples, language="en", beam_size=3,
                                            vad_filter=True, condition_on_previous_text=False,
                                            temperature=0.0)
            heard = " ".join(segment.text.strip() for segment in segments).strip()
        ok = matches(phrase, heard)
        passed += int(ok)
        print("HEARD:", heard or "(no speech)")
        print(f"{'PASS' if ok else 'MISS'} | RMS {rms:.4f} | inference {time.monotonic()-started:.1f}s", flush=True)
        del samples
    print(f"\nWHISPER COMPARISON: {passed}/{len(PHRASES)} exact phrases. No actions were executed.")

if __name__ == "__main__":
    main()
