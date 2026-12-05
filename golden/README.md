# Golden files

All data is synthetic. The original project `smoke-alarm-alert` made these files (Python 3.14, seed 7).
The tests of the port compare its output with them as text (line ends normalized to LF).

| File | How the original made it |
|---|---|
| `clean_t3.wav`, `dropout_t3.wav`, `beeps_no_alert.wav`, `co_t4.wav` | `generate --seed 7`, then a copy of `t3_3100_clean`, `t3_dropout`, `appliance_beeps`, `t4_co` |
| `<case>.json` | `analyze golden/<case>.wav --format json -o golden/<case>.json` |
| `multi.json` | the same command for `clean_t3`, `beeps_no_alert`, `co_t4` in one run |
| `text_report.txt` | `analyze golden/clean_t3.wav golden/beeps_no_alert.wav` (text format) |
| `demo.txt` | `demo` |
| `all12_seed7.json` | `analyze gen/*.wav --format json` on the 12 generated files (sorted by name) |
| `wav_sha256.txt` | SHA-256 of each of the 12 generated WAV files |

Cases: clean_t3 is the clean case. dropout_t3 has a planted defect (one pulse removed). beeps_no_alert is the edge case (a tone burst that is not a T3 pattern). co_t4 is the T4 pattern.
