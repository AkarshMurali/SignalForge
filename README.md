# SignalForge — RF Spectrum Lab

A zero-hardware, educational signal analysis instrument for ECE students. SignalForge generates synthetic signals locally, computes a real radix-2 FFT, and visualizes time-domain samples, the magnitude spectrum and spectral history.

**No antenna, real-world RF monitoring or radio transmission is involved.** A standard browser is enough.

[Open SignalForge on GitHub Pages](https://akarshmurali.github.io/SignalForge/) (once deployment is enabled).

## Features

- Sine and amplitude-modulated (AM) synthetic signals.
- Adjustable carrier, amplitude, Gaussian noise RMS and an optional independent interference tone.
- Sample-rate and FFT-size controls, Hann and rectangular windows, and Nyquist-aware frequency bounds.
- Frequency spectrum, time-domain plot and rolling waterfall.
- Measured peak bin, FFT resolution, signal RMS, SNR, SINR and median magnitude of non-DC bins.
- Clean carrier, adjacent tone, low-SNR and AM presets; pause/resume, reset, clear history and CSV export.
- Dependency-free Python reference for comparing a synthetic sine wave's FFT and SNR.
- Responsive dashboard and no remote API or frontend dependencies.

## Run locally

Use Python's built-in HTTP server:

```sh
python -m http.server 8000
```

Open http://localhost:8000 in a modern browser. JavaScript modules require a local HTTP server; do not open the HTML as a file URL.

## DSP fundamentals

### Frequency resolution

The spacing of adjacent DFT bins is **Δf = Fs / N**, where Fs is the sample rate and N is the FFT size. At 48 kS/s and 2048 samples, the spacing is 23.4375 Hz. The strongest non-DC bin is reported, not a guaranteed exact carrier estimate.

The positive-frequency spectrum extends from DC to the Nyquist frequency (Fs/2). AM carrier settings are constrained so both ideal sidebands remain inside this range. Sampling is simulated independently of the browser's refresh interval; the waterfall shows recent generated frames, not a continuous real-time RF stream.

### FFT and windowing

A radix-2 Cooley–Tukey FFT computes the DFT in O(N log₂N) time. A periodic Hann window reduces leakage from off-bin tones but broadens the main lobe; a rectangular window preserves narrow bin-centered tones but has larger sidelobes for off-bin signals.

The one-sided magnitude is scaled by the window's coherent gain. Interior bins are doubled; DC and Nyquist are not. For an exactly bin-centered sine of peak amplitude A, the displayed magnitude is approximately A. Levels are **20 log₁₀(magnitude / 1)** dB, relative to unit peak. This is not calibrated dBm or field strength, and the simulated samples are not hardware-clipped.

### Signal-to-noise ratios

- SNR = 10 log₁₀(P_signal / P_noise)
- SINR = 10 log₁₀(P_signal / P_noise+interference)

Power is computed directly from the finite generated component samples. SINR uses the mean square of the combined noise and interference residual, including any finite-frame cross term. These quantities are known because the input is simulated; they are not blind estimates from a captured spectrum. The median bin level is not a calibrated noise density or noise floor.

### AM signal

SignalForge uses `A × (1 + m cos(2πfm t)) × sin(2πfc t)`. An ideal AM carrier at fc has sidebands at fc ± fm; each sideband amplitude is Am/2.

## Python reference

No third-party packages required. Compare the JavaScript output against the independent Python FFT implementation using the same clean, bin-centered carrier:

```sh
python reference.py --frequency 6000 --sample-rate 48000 --size 2048 --amplitude 0.72 --noise 0 --output spectrum.csv
```

Expected peak: 6000 Hz, magnitude 0.72, bin spacing 23.4375 Hz. The Python and browser noise generators use different PRNGs, so individual noisy samples need not match.

## Automated tests

```sh
node --test tests/*.test.mjs
```

Tests verify FFT output, amplitude normalization, DC/Nyquist, AM sidebands, SINR, seeded noise, frequency bounds, CSV format, and control behavior using a mock DOM/canvas. A real browser is still needed to verify visual rendering and downloads.

## Files

- `index.html`, `style.css` — responsive instrument interface
- `app.mjs` — controls, chart rendering and CSV export
- `dsp.mjs` — signal generator, FFT, windowing and metrics
- `reference.py` — independent Python FFT
- `tests/dsp.test.mjs` — unit tests

Built by **Akarsh Murali B.** as an ECE signal processing portfolio project.

## License

MIT — see the [LICENSE](LICENSE) file.
