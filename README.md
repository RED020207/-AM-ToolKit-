# AM Toolbox

A web-based playground for **Amplitude Modulation (AM)**. You feed in a message signal — as a math formula, a voice recording, or by freehand-drawing a waveform on a canvas — pick a sinusoidal carrier, and watch the three signals (message, carrier, modulated) animate together in real time.

The message signal can be supplied in three ways:
- A mathematical function in `t` (e.g. `24*sin(10*t)`, `cos(2*pi*t) + 0.5*sin(8*t)`).
- A voice recording, up to 60 seconds, captured straight from your microphone.
- A waveform you sketch on a virtual canvas with the mouse or a finger.

The carrier signal is a simple sine or cosine with an amplitude and a frequency you specify. The modulated signal is then computed from those two and drawn for you.

## Tech

- **Vite** for the dev server and build pipeline.
- **Tailwind CSS v4** for styling (dark/light theme, layout, transitions).
- **Vanilla JavaScript** (ES modules) for the simulation logic — no framework.
- **HTML5 Canvas API** for all waveform rendering.
- **mathjs** for safely parsing and evaluating user-supplied math expressions.
- **MediaRecorder + AudioContext** for the voice-input path.
- **requestAnimationFrame** to drive a smooth moving-time animation.

## How to use the website

1. **Pick a message signal.**
   - *Function:* type something like `sin(2*pi*t)` into the `m(t) =` field. Tap the keyboard icon to open the scientific keypad if you don't have a full keyboard handy.
   - *Voice:* hit **Record Voice**, speak for up to 60 seconds, and the recording becomes the message.
   - *Draw:* hit **Draw Signal** and sketch a waveform from left to right on the modal canvas, then press **Done**.
2. **Set the carrier.** Choose the amplitude $A_c$, pick `sin` or `cos`, and the frequency $w_c$ in the carrier panel.
3. **Press Modulate.** The modulated signal is calculated and shown on the right.
4. If you change either input afterwards, the modulated graph goes blank — press **Modulate** again to recompute.
5. Hit **Reset** at any time to throw everything away and start over with sensible defaults (`m(t) = sin(2*pi*t)`, `c(t) = 1·cos(20·t)`).
6. Click the expand icon in the corner of any graph to view it full-screen.

You can also flip between dark and light mode with the toggle in the header.

## Getting started (local development)

```bash
npm install
npm run dev
```

---

## How it works — a deeper dive

The project is intentionally small, but a few interesting design choices are worth calling out.

### 1. Custom `WaveformCanvas` class

All three graphs are driven by a single reusable class defined in `src/canvas.js`. It wraps an HTML `<canvas>`, handles HiDPI scaling via `devicePixelRatio`, and exposes a small API: `setMathFunction`, `setDataArray` (for voice/drawn input), `setCarrier`, and `setModulated` (for the output).

Every animation frame the canvas is cleared and redrawn from scratch — there is no incremental drawing. For each pixel column `x` across the width of the canvas, the class asks its configured source *"what is your value at this time?"*, maps that value to a Y coordinate using an amplitude scale, and adds the point to a single `Path2D` that is then stroked in one go.

### 2. The "moving time window" trick

The time axis is not a static strip — it scrolls. The current time `t` is a global counter in `main.js` that monotonically increases via `requestAnimationFrame`. Each canvas converts a pixel `x` to a time value via:

```
timeAtX = currentT - (width - x) / timeScale
```

so the **rightmost** pixel represents `currentT` and the **leftmost** represents `currentT - 5s` (a 5-second window). Incrementing `currentT` every frame produces the "waveform moves from right to left" effect that an oscilloscope gives you.

`timeScale` is computed once during `resize()` as `width / windowSize`, so resizing the window never breaks the time-per-pixel mapping.

### 3. Amplitude auto-scaling

The Y axis is *not* fixed. When you supply a message function, `setMathFunction` samples the function at 200 points across a representative 10-second window and uses the maximum absolute value (with a small floor of `0.1`) as `maxAmp`. The amplitude scale is then:

```
ampScale = (canvasHeight * 0.8 / 2) / maxAmp
```

The `* 0.8` reserves a 10% top/bottom pad so the waveform never touches the border. For the modulated graph, `maxAmp` is recomputed on every frame as `carrierAc + messageMaxAmp`, which is the analytical envelope of standard AM.

### 4. Message inputs

**Math function.** `mathjs`'s `compile()` is used to turn the user's string into a reusable evaluator. Before accepting it, the function is invoked once with `t = 1`; if it throws or returns a non-finite number (e.g. `tan(pi/2)`), the input is rejected and the animation pauses. The same check is re-applied at runtime — if the function happens to be undefined for some *other* `t`, the canvas returns `null` and an "Invalid Function" overlay is shown.

**Voice recording.** `MediaRecorder` captures a `webm` blob, which is decoded by `AudioContext.decodeAudioData` into a `Float32Array` of PCM samples. Because 44.1 kHz audio has far more samples than we need to draw a smooth line, the array is downsampled by integer-stepping to roughly 1000 points per second of audio. Those points become the `dataPoints` array on the message canvas, and `duration` is captured so the playback can loop with a 5-second trailing pause.

**Canvas drawing.** A modal canvas captures raw pointer events, enforcing that the new X is always `>=` the previous X — so the user can never "go back in time". On **Done**, the captured pixel coordinates are interpolated into 60 evenly-spaced samples per second of drawing time, Y is mapped from canvas-space to amplitude `[-1, 1]`, and the result is fed into the same `setDataArray` path as the voice input.

### 5. Carrier and modulated signals

The carrier is pure math: `Ac * sin(wc * t)` or `Ac * cos(wc * t)`. The modulated signal samples both the message and the carrier at the same `t` and applies the textbook formula:

```
s(t) = (Ac + m(t)) * cos(wc * t)    (or sin, depending on carrier type)
```

Importantly, the modulated canvas **delegates** to the message and carrier canvases — it doesn't duplicate any state. Each frame it calls `messageCanvas.getValueAtTime(t)` and `carrierCanvas.getValueAtTime(t)` and combines them. This means whatever the user does upstream (record, draw, edit) is reflected in the modulated graph with no extra wiring.

### 6. Modulate / Reset workflow

The modulated graph is hidden by default — `modCanvas.showModulated` is set to `false` so `draw()` just clears the canvas and exits. A `modulateActive` flag in `main.js` is flipped to `true` only when the user explicitly presses **Modulate** or **Reset**. Every user input that affects the message or carrier (typing in the math field, editing the carrier inputs, finishing a recording or a drawing) flips it back to `false`, which immediately blanks the modulated graph and shows a "No Result" overlay. This guarantees the user is never looking at a stale modulated waveform.

Both buttons also reset `globalTime` to `0` and zero out each canvas's `t`, so the animation always restarts from the beginning of the time axis.

### 7. Theming

Tailwind's `dark:` variant is used everywhere. A single class on the `<html>` element (`dark`) is toggled by the header button, and the canvases are told the new theme via `setTheme(isDark)` so they pick the right grid/axis/waveform colors. A `transition-colors` class smooths the swap.

### 8. Expand-to-fullscreen

Each section has an expand icon. Clicking it adds a `canvas-expanded` class that uses `position: fixed` with `!important` to make the canvas fill `90vw × 80vh` and centers it over a blurred backdrop. A 50 ms `setTimeout` then calls `resize()` on every canvas so the resolution recalculates for the new dimensions; the same dance happens on close.

### 9. Layout

The whole grid is a 2-column CSS Grid (`grid-cols-1 lg:grid-cols-2`) with `items-start` so the columns top-align when their content heights differ. Heights of the three canvases are fixed at 140 px (message), 180 px (carrier) and 220 px (modulated), keeping the message < carrier < modulated ordering with a small, visually-consistent step.

---

AM-ToolBox is live here, check it out: https://am-toolkit.netlify.app/
