"""Compare two local speech models on identical recordings; never execute commands."""
import argparse
import os
from pathlib import Path
import re
import time

PHRASES = (
    ("ordinary speech", "Today I am testing my computer microphone."),
    ("direct command", "Jarvis help me."),
    ("long command", "Computer, please tell me the current time."),
    ("note command", "Please take a note for me."),
    ("negative control", ""),
)

def normalize(text):
    text = text.lower().replace("’", "'").replace("i'm", "i am")
    return " ".join(re.findall(r"[a-z0-9]+", text))

def self_test():
    assert normalize("Today I'm testing.") == normalize("Today I am testing.")
    assert normalize("Jarvis, help me!") == "jarvis help me"
    assert normalize("Computer, please tell me the current time.") != normalize("open calculator")
    assert normalize("") == ""
    print("4 transcript comparison tests passed.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--self-test", action="store_true")
    modes.add_argument("--prepare", action="store_true")
    modes.add_argument("--test", action="store_true")
    parser.add_argument("--device", type=int, default=10)
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    if args.test:
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
    from faster_whisper import WhisperModel
    cache = str(Path(__file__).resolve().parent / "models")
    def load(name):
        print("Loading", name, flush=True)
        return WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=4,
                            num_workers=1, download_root=cache, local_files_only=args.test)
    if args.prepare:
        load("small")
        print("Small multilingual model ready. Microphone was not opened.")
        return
    import numpy as np
    import sounddevice as sd
    device = sd.query_devices(args.device, kind="input")
    host = sd.query_hostapis(device["hostapi"])["name"]
    if "mic array" not in device["name"].lower() or "WDM-KS" not in host:
        raise RuntimeError("Device ID no longer matches the tested Realtek microphone array. Check python -m sounddevice.")
    rate = int(device["default_samplerate"])
    if not 8000 <= rate <= 192000 or device["max_input_channels"] < 4:
        raise RuntimeError("Unsupported microphone configuration.")
    sd.check_input_settings(device=args.device, channels=4, dtype="float32", samplerate=rate)
    print("Microphone:", device["name"], host, "channel 1", rate, "Hz")
    print("Five recordings in memory only. No actions or network inference. Remain silent for the final clip.")
    if input("Type START to allow microphone testing: ").strip() != "START":
        return
    clips = []
    for label, phrase in PHRASES:
        print("\n", label, ": ", phrase or "REMAIN SILENT", sep="")
        input("Press Enter when ready: ")
        time.sleep(0.5)
        print("LISTEN NOW (7 seconds)", flush=True)
        try:
            capture = sd.rec(rate * 7, samplerate=rate, channels=4, device=args.device,
                             dtype="float32", blocking=True)
        finally:
            sd.stop()
        raw = capture[:, 0].copy()
        del capture
        raw -= np.mean(raw)
        peak = float(np.max(np.abs(raw)))
        rms = float(np.sqrt(np.mean(raw**2)))
        gain = min(10.0, 0.8 / max(peak, 0.00001))
        boosted = np.clip(raw * gain, -1, 1).astype(np.float32)
        print(f"Peak {peak:.4f} RMS {rms:.4f} Gain {gain:.2f}x")
        if phrase and input("Play this recording? [y/N]: ").strip().lower() == "y":
            try:
                sd.play(boosted, rate, blocking=True)
            finally:
                sd.stop()
            time.sleep(0.5)
        samples = np.interp(np.arange(16000 * 7) * rate / 16000,
                            np.arange(len(boosted)), boosted).astype(np.float32)
        clips.append((label, phrase, samples))
    for name in ("base.en", "small"):
        model = load(name)
        passed = 0
        print("\nMODEL:", name)
        for label, phrase, samples in clips:
            start = time.monotonic()
            segments, _ = model.transcribe(samples, language="en", beam_size=5,
                                           temperature=0.0, vad_filter=True,
                                           condition_on_previous_text=False)
            heard = " ".join(s.text.strip() for s in segments).strip()
            ok = normalize(heard) == normalize(phrase)
            passed += int(ok)
            print(f"{label}: {heard or '(no speech)'} | {'PASS' if ok else 'MISS'} | {time.monotonic()-start:.1f}s")
        print(f"{name}: {passed}/{len(clips)} exact transcripts including silence control.")
        del model
    print("Comparison complete. No recognized commands were executed.")

if __name__ == "__main__":
    main()
