> **WARNING:** This is a supplement for listed smoke alarms. It is not a smoke alarm. It does not detect smoke. It can miss an alarm or give a false alert. Keep listed, working smoke alarms on every level and in every sleeping area. Test them monthly. This design is not tested, listed, or certified to any standard.

# smoke-alarm-alert-js

[![ci](https://github.com/andrew-myers-collab/smoke-alarm-alert-js/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/smoke-alarm-alert-js/actions/workflows/ci.yml)

A person who is deaf, hard of hearing, or a deep sleeper can miss the sound of a smoke alarm. This tool listens for the temporal-three (T3) alarm pattern in a WAV recording. When it finds two T3 groups at the correct spacing, it reports an alert. It also finds the temporal-four (T4) carbon monoxide pattern. It is a supplement to listed smoke alarms only. This project is a JavaScript (Node 22) port of the Python project `smoke-alarm-alert`. It has the same rules, rule IDs, rounding, report fields and exit codes, so you can compare the two implementations. It has no npm dependency.

## Quick start

You need Node 22 or later.

```
node bin/cli.js demo                        # generate 12 synthetic WAV files and score them
node bin/cli.js analyze golden/clean_t3.wav
node bin/cli.js analyze demo-out/*.wav --format json -o report.json
node bin/cli.js generate my-set --seed 7
node --test
```

`npm run demo` and `npm test` run the same commands.

Exit codes for `analyze`: 0 = no alert in any file, 1 = at least one alert, 2 = usage error or a WAV that is not mono 16-bit PCM at 16000 Hz. Exit codes for `demo`: 0 = every file gives its expected result, 1 = a mismatch.

## Sample output

Real output of `node bin/cli.js demo`:

```
t3_3100_clean.wav      ALERT T3 at 12.7 s   expected ALERT T3   OK
t3_3400_noisy.wav      ALERT T3 at 12.7 s   expected ALERT T3   OK
t3_520_square.wav      ALERT T3 at 12.7 s   expected ALERT T3   OK
t3_jitter.wav          ALERT T3 at 12.3 s   expected ALERT T3   OK
t3_far.wav             ALERT T3 at 12.7 s   expected ALERT T3   OK
t3_dropout.wav         ALERT T3 at 20.7 s   expected ALERT T3   OK
t4_co.wav              ALERT T4 at 15.5 s   expected ALERT T4   OK
continuous_tone.wav    no alert             expected no alert   OK
appliance_beeps.wav    no alert             expected no alert   OK
t3_single_group.wav    no alert             expected no alert   OK
music_like.wav         no alert             expected no alert   OK
speech_like.wav        no alert             expected no alert   OK
latency on t3_3100_clean.wav: 7.712 s (goal <= 10 s)
12 file(s): 12 OK, 0 mismatch
```

Real output of `node bin/cli.js analyze golden/clean_t3.wav golden/beeps_no_alert.wav`:

```
golden/clean_t3.wav: ALERT T3 at 12.70 s
  group T3 start=4.99 s
  group T3 start=8.99 s
  group T3 start=12.99 s
  group T3 start=16.99 s
  group T3 start=20.99 s
  group T3 start=24.99 s
  segments: 39, tone frames: 602
golden/beeps_no_alert.wav: no alert
  segments: 7, tone frames: 48
```

The JSON report (`--format json`) has the keys `file`, `alert`, `kind`, `alert_time_s`, `groups`, `segments` and `tone_frames` for each file, in this order, under a top-level `files` list.

## Design notes

The chain is: samples, frames, tone frames, segments, pattern, alert.

1. The signal is cut into frames of 256 samples (16 ms at 16000 Hz).
2. A radix-2 FFT with a Hann window gives the power spectrum of each frame.
3. A frame is a tone frame when one band holds most of the power in a narrow peak and the level is well above the noise floor.
4. A debounce step turns tone frames into ON and OFF segments.
5. A matcher finds T3 groups (three 0.5 s pulses, then a long gap) and T4 groups (four 0.1 s pulses, then a long gap).
6. Two groups at the correct spacing start the alert.

Source files in `src/`: `config.js` (constants), `fft.js`, `features.js` (TON001), `segments.js` (SEG001), `pattern.js` (PAT001, PAT002), `alert.js` (ALR001 to ALR004 and the outputs), `wav.js`, `synth.js` and `rng.js` (the synthetic set), `report.js`, `cli.js`.

Two choices keep the port equal to the original on the same input.

- `rng.js` is a Mersenne Twister with the seeding and the draws of the Python `random` module (`random`, `uniform`, `randint`, `gauss`). A seed gives the same 12 WAV files as the original. The test `generated WAV files are the same bytes as the original` checks the SHA-256 hash of each file.
- `features.js` sums the power with a compensated sum. The Python `sum()` of floats does the same since Python 3.12.

The JSON writer in `report.js` prints the keys `alert_time_s`, `start_s` and `dur_s` as floats (`5.0`, not `5`), as the original does.

## Detection rules

All constants are in `src/config.js`. The rule IDs and conditions are those of the original.

| Rule | What it does |
|---|---|
| FFT | 256-point radix-2 FFT, Hann window. Power P[k] for k = 1..127. Bin width 62.5 Hz. |
| Bands | High band H = bins 40..67 (2500 to 4187.5 Hz). Low band L = bins 7..10 (437.5 to 625 Hz). |
| Ratio, concentration | r = band power / total power. c = largest 3-bin sum in the band / band power. |
| Level | level_db = 10 log10(mean(x^2) + 1e-12) + 3.01. A full-scale sine reads 0 dBFS. |
| Noise floor | Starts at the first frame level. A lower level sets the floor at once. A higher level moves the floor 1 % of the difference per frame. Tone frames do not change it. |
| TON001 | Tone frame: (r_H >= 0.5 and c_H >= 0.6) or (r_L >= 0.5 and c_L >= 0.6), and level >= floor + 10 dB, and level >= -55 dBFS. |
| SEG001 | The ON/OFF state changes only after 2 frames in a row disagree with it. |
| PAT001 | T3 group: ON, OFF, ON, OFF, ON, OFF. Each ON 0.35 to 0.75 s. The first two OFF 0.35 to 0.75 s. The last OFF >= 1.2 s. The group is found when the last OFF reaches 1.2 s. An OFF longer than 2.2 s ends the cycle chain. |
| PAT002 | T4 group: 4 ON of 0.05 to 0.2 s, 3 OFF of 0.05 to 0.2 s, then OFF >= 4.0 s. |
| ALR001 | Alert starts when two T3 groups start 3.2 to 5.0 s apart. |
| ALR002 | Alert starts when two T4 groups start 4.5 to 7.5 s apart. |
| ALR003 | Alert ends when no group comes for 15 s and the alert lasted at least 60 s. |
| ALR004 | A button press stops the outputs for 300 s. Detection continues. An alert after 300 s starts the outputs again. |
| Outputs | Light: 1 Hz for T3, 2 Hz for T4, 100 ms on (less than 3 flashes per second). Shaker: 0.5 s on, 0.5 s off. |

One group alone never starts an alert. The alert time is the time when the second group is found. For the nominal T3 pattern this is 5.0 + 4.0 + 2.5 + 1.2 = 12.7 s, so the latency is 7.7 s.

`AlertMachine.press()` and `AlertMachine.outputs()` (ALR004 and Outputs) are in the library and have unit tests. No command uses them, because the original command line does not use them either.

## Golden files

`golden/` holds inputs and outputs of the original, made with seed 7. Four WAV files (`clean_t3`, `dropout_t3`, `beeps_no_alert`, `co_t4`), the JSON report of each, a three-file report, a text report, the demo output, a JSON report of all 12 generated files, and the SHA-256 list of the 12 WAV files. See `golden/README.md`. The tests compare the output of the port with these files as text, so the numbers are equal after the same rounding.

## Differences from the original

- Left out: the CircuitPython firmware (`firmware/code.py`) and its wiring section. The port has no firmware and no `keep=False` option or injected FFT hook for a board.
- Left out: the committed `demo-out/` WAV files. The demo generates them again, byte for byte.
- Left out: the "Human verification status" check list is not copied as a task list. It still applies: see "Human verification status" below.
- The command line parser is hand written (no `argparse`). It accepts `--format X`, `--format=X`, `-o X`, `-oX`, `--seed N`, `-h`. It does not accept shortened long options such as `--for`. Usage errors give exit 2 as in the original; the message text is not the same.
- A report file (`-o`) that cannot be written gives a message and exit 2. The original stops with a Python error and exit 1.
- The WAV reader accepts PCM format code 1 only. The Python `wave` module can also read some extensible headers.
- The message text of a bad WAV file is not the same as the Python text. The prefix `error: <path>:` and exit 2 are the same.
- Internal names use camelCase. The JSON fields keep the snake_case names of the original.
- The demo writes to `demo-out/` in the current folder, as the original does.

## Human verification status

No item below is done. A person must do all of them before this tool is used for any real purpose.

- [ ] Bench test with at least two listed smoke alarms (one 3 kHz type, one 520 Hz type if available) at 1 m, 3 m, and through a closed door. Record the detection latency for 10 trials each.
- [ ] False-alert check: 8 h of normal household sound (TV, kitchen, appliance beeps). Record the alerts.
- [ ] Compare the T3 tolerances and the T4 timing with the current standards text (references 2 and 4).

## What listed alarms meet

Listed smoke alarms are tested to UL 217 (10th edition). Their alarm sound uses the T3 pattern. This design claims none of these requirements. It is not a smoke alarm and it is not a replacement for one.

References:

1. CPSC staff report CPSC-ES-0505, "Smoke Alarm Audibility", September 2005, section 2.3 and Figure 5: T3 = 0.5 s on, 0.5 s off, three times, then 1.5 s off. Horns are typically 3000 to 4000 Hz.
2. ANSI/ASA S3.41-2015 (R2025) and ISO 8201:2017: the audible emergency evacuation (T3) signal. The tolerances in this project were not read from these documents.
3. UL 217, Smoke Alarms, 10th edition.
4. NFPA 72, National Fire Alarm and Signaling Code, 2025 edition: the 520 Hz low-frequency signal and the temporal-four CO pattern. The 0.1 s T4 pulse time comes from a product manual only and is not verified.
5. W3C WCAG 2.2, SC 2.3.1 Three Flashes or Below Threshold.

## Limits

- Input must be 16 kHz mono 16-bit PCM WAV. The tool does not resample.
- The tool does not sense smoke. It only listens for an alarm sound.
- Voice alarms and alarms with other patterns are not found.
- A loud tone pattern from a TV or a phone can give a false alert.
- A closed door, distance, or loud noise can make the tool miss an alarm.
- The tool reads files. It does not listen to a live microphone and it does not drive a light or a shaker.
- These are synthetic signals only. They do not show how the detector works in a real room.
- No radio, Wi-Fi, cloud, or phone app.

## Data

All data is synthetic. The WAV files come from `src/synth.js`. No real recordings are in this repository.

## License

MIT. See `LICENSE`.
