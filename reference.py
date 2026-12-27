"""Independent, dependency-free FFT reference for SignalForge's synthetic sine signal."""
import argparse
import cmath
import csv
import math
import random


def fft(values):
    """Recursive radix-2 discrete Fourier transform."""
    n = len(values)
    if n < 1 or n & (n - 1):
        raise ValueError("sample count must be a power of two")
    if n == 1:
        return [complex(values[0])]
    even, odd = fft(values[::2]), fft(values[1::2])
    rotated = [cmath.exp(-2j * math.pi * k / n) * odd[k] for k in range(n // 2)]
    return [a + b for a, b in zip(even, rotated)] + [a - b for a, b in zip(even, rotated)]


def analyze(sample_rate, count, frequency, amplitude, noise_rms, window="hann", seed=7):
    if sample_rate <= 0 or count < 2 or count & (count - 1):
        raise ValueError("positive sample rate and power-of-two count >= 2 required")
    if not 0 < frequency < sample_rate / 2:
        raise ValueError("frequency must lie between DC and Nyquist")
    if amplitude <= 0 or noise_rms < 0:
        raise ValueError("positive amplitude and nonnegative noise required")
    rng = random.Random(seed)
    wanted = [amplitude * math.sin(2 * math.pi * frequency * i / sample_rate) for i in range(count)]
    noise = [rng.gauss(0, noise_rms) for _ in wanted]
    weights = [0.5 - 0.5 * math.cos(2 * math.pi * i / count) if window == "hann" else 1 for i in range(count)]
    transformed = fft([(s + w) * weight for s, w, weight in zip(wanted, noise, weights)])
    gain = sum(weights)
    bins = []
    for k, coefficient in enumerate(transformed[:count // 2 + 1]):
        peak = abs(coefficient) * (1 if k in (0, count // 2) else 2) / gain
        bins.append((k * sample_rate / count, peak, 20 * math.log10(max(peak, 1e-12))))
    signal_power = sum(s * s for s in wanted)
    noise_power = sum(s * s for s in noise)
    snr = 10 * math.log10(signal_power / noise_power) if noise_power else math.inf
    return bins, snr


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sample-rate", type=int, default=48000)
    p.add_argument("--size", type=int, default=2048)
    p.add_argument("--frequency", type=float, default=6000)
    p.add_argument("--amplitude", type=float, default=.72)
    p.add_argument("--noise", type=float, default=.065)
    p.add_argument("--window", choices=["hann", "rect"], default="hann")
    p.add_argument("--output", default="spectrum.csv")
    a = p.parse_args()
    try:
        bins, snr = analyze(a.sample_rate, a.size, a.frequency, a.amplitude, a.noise, a.window)
    except ValueError as exc:
        p.error(str(exc))
    peak = max(bins[1:], key=lambda b: b[1])
    with open(a.output, "w", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["frequency_hz", "peak_amplitude", "db_re_unit_peak"])
        writer.writerows(bins)
    print(f"Peak: {peak[0]:.3f} Hz | amplitude: {peak[1]:.4f} | SNR: {snr:.2f} dB")
    print(f"FFT resolution: {a.sample_rate / a.size:.4f} Hz | saved: {a.output}")


if __name__ == "__main__":
    main()
