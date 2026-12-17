"""Offline, bounded speech-to-text subprocess. No actions, credentials or audio files."""
import argparse
from collections import deque
from contextlib import redirect_stdout
import json
import math
import os
from pathlib import Path
import sys
import time

PROTOCOL = sys.stdout
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"


def emit(**payload):
    print(json.dumps(payload, ensure_ascii=True, allow_nan=False), file=PROTOCOL, flush=True)


def load_model(name, prepare=False):
    if not prepare:
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
    from faster_whisper import WhisperModel
    return WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=4,
                        num_workers=1, download_root=str(Path(__file__).resolve().parent / "models"),
                        local_files_only=not prepare)


def capture(sd, np, device, channel, seconds, rate, channels):
    # Short preroll, energy gate and a trailing pause. The quiet microphone
    # still needs adequate speech energy; silence must not become a command.
    frames = max(1, int(rate * 0.1))
    preroll = deque(maxlen=4)
    captured = []
    active = False
    consecutive = 0
    quiet = 0
    noise = 0.0005
    deadline = time.monotonic() + seconds
    with sd.InputStream(device=device, samplerate=rate, channels=channels,
                        dtype="float32", blocksize=frames) as stream:
        while time.monotonic() < deadline:
            block, overflowed = stream.read(frames)
            if overflowed:
                return None
            mono = block[:, channel].copy()
            mono -= np.mean(mono)
            if not np.isfinite(mono).all():
                return None
            rms = float(np.sqrt(np.mean(mono ** 2)))
            peak = float(np.max(np.abs(mono)))
            threshold = max(0.0012, min(noise * 3.0, 0.015))
            audible = rms >= threshold and peak >= 0.007
            if not active:
                preroll.append(mono)
                if audible:
                    consecutive += 1
                else:
                    consecutive = 0
                    noise = 0.95 * noise + 0.05 * min(rms, 0.005)
                if consecutive >= 2:
                    active = True
                    captured.extend(preroll)
            else:
                captured.append(mono)
                quiet = 0 if audible else quiet + 1
                if quiet >= 9:
                    break
    if not active or len(captured) < 3:
        return None
    audio = np.concatenate(captured)
    peak = float(np.max(np.abs(audio)))
    if peak < 0.007:
        return None
    # Percentile-based gain avoids a single spike determining amplification.
    robust_peak = float(np.percentile(np.abs(audio), 99.5))
    gain = min(10.0, 0.75 / max(robust_peak, 0.00001))
    audio = np.clip(audio * gain, -1, 1)
    count = int(len(audio) * 16000 / rate)
    if count < 3200:
        return None
    return np.interp(np.arange(count) * rate / 16000,
                     np.arange(len(audio)), audio).astype(np.float32)


def recognize(model, audio):
    if audio is None:
        return ""
    segments, _ = model.transcribe(audio, language="en", beam_size=5,
                                   temperature=0.0, vad_filter=True,
                                   condition_on_previous_text=False)
    pieces = []
    for segment in segments:
        # These are rejection heuristics, NOT calibrated command confidence
        # or identity authentication. No listing of expected commands as a prompt.
        logprob = float(segment.avg_logprob)
        no_speech = float(segment.no_speech_prob)
        if (not math.isfinite(logprob) or not math.isfinite(no_speech)
                or logprob < -0.8 or no_speech > 0.5):
            return ""
        pieces.append(segment.text.strip())
    text = " ".join(pieces).strip()
    if len(text) > 1000 or any(ord(c) < 32 for c in text):
        return ""
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", action="store_true")
    parser.add_argument("--model", choices=["small", "base.en"], default="small")
    parser.add_argument("--device", type=int)
    parser.add_argument("--channel", type=int, default=1)
    args = parser.parse_args()
    if args.prepare:
        # Explicit setup only: model files may be downloaded, never microphone audio.
        load_model(args.model, prepare=True)
        emit(status="prepared")
        return
    if args.device is None or not 1 <= args.channel <= 32:
        raise ValueError("Select a valid device ID and one-based channel.")
    import numpy as np
    import sounddevice as sd
    info = sd.query_devices(args.device, kind="input")
    rate = int(info["default_samplerate"])
    channels = int(info["max_input_channels"])
    if not 8000 <= rate <= 192000 or not args.channel <= channels <= 32:
        raise ValueError("Unsupported input device configuration.")
    sd.check_input_settings(device=args.device, channels=channels,
                            dtype="float32", samplerate=rate)
    host = sd.query_hostapis(info["hostapi"])["name"]
    model = load_model(args.model)
    emit(status="ready", device=info["name"], host=host, channel=args.channel,
         rate=rate, model=args.model)
    # Never accept code or actions over the pipe, only bounded listening requests.
    while True:
        line = sys.stdin.readline(4097)
        if not line:
            return
        if len(line) > 4096:
            raise ValueError("Oversized request.")
        request = json.loads(line)
        if request == {"op": "stop"}:
            return
        if (not isinstance(request, dict) or set(request) != {"op", "seconds"}
                or request["op"] != "listen" or type(request["seconds"]) is not int
                or not 1 <= request["seconds"] <= 12):
            raise ValueError("Invalid listening request.")
        audio = capture(sd, np, args.device, args.channel - 1,
                        request["seconds"], rate, channels)
        transcript = recognize(model, audio)
        emit(status="heard", text=transcript)


if __name__ == "__main__":
    try:
        # Keep stdout reserved for protocol frames; third-party Python logs go
        # to stderr. No token, environment dump or transcript is logged here.
        with redirect_stdout(sys.stderr):
            main()
    except Exception as exc:
        print("Speech worker failed:", type(exc).__name__, file=sys.stderr, flush=True)
        emit(status="error")
        sys.exit(1)
