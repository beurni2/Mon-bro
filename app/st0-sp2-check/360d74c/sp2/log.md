# SP2 measurement, run 48119658822 at `360d74c`

Copied from the job log of run 48119658822 (job 147666469565), workflow `sp2-try` on `app/st0-sp2-check` at `360d74c`, which never merges (`docs/plans/stage-0-sp2.md`). The run's artifact `sp2` holds the same; the session can't download artifacts (`docs/LIMITATIONS.md`), so this is the log's text, times stripped. Report: `docs/spikes/SP2.md`.

Emulator options as asked: both emulators API 35 through the action's inputs `ram-size: 2048M`, `cores: 2`; "low-end" with `-netspeed 1500:1500 -netdelay 125:125` too. What took effect is on each `Device` line.

```
INFO         | Increasing RAM size to 2560MB
[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label low-end
## SP2: low-end

Device: {"model": "sdk_gphone64_x86_64", "sdk": "35", "cores": "2", "memtotal": "MemTotal:        2532416 kB", "rooted_drop_caches": true}
APK 34755589 bytes; bundle 2277940 bytes; Home's total PSS 71566 kB

| State | runs | useful p50/p75/p95 ms | painted p75 | bundle start p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 594/686/832 | 717 | 0 | 2001 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 304/334/374 | 354 | 0 | 1482 | [0] |

Network check: [{"status": "200", "rtt": "808", "bytes": "306466", "ms": "786", "kbps": "3119"}, {"status": "200", "rtt": "758", "bytes": "306466", "ms": "538", "kbps": "4557"}, {"status": "200", "rtt": "773", "bytes": "306466", "ms": "733", "kbps": "3345"}]

INFO         | Increasing RAM size to 2560MB
[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label baseline
## SP2: baseline

Device: {"model": "sdk_gphone64_x86_64", "sdk": "35", "cores": "2", "memtotal": "MemTotal:        2532416 kB", "rooted_drop_caches": true}
APK 34755589 bytes; bundle 2277940 bytes; Home's total PSS 71658 kB

| State | runs | useful p50/p75/p95 ms | painted p75 | bundle start p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 494/584/780 | 646 | 0 | 1333 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 342/362/394 | 390 | 0 | 1025 | [0] |

Network check: [{"status": "200", "rtt": "877", "bytes": "306466", "ms": "606", "kbps": "4046"}, {"status": "200", "rtt": "742", "bytes": "306466", "ms": "741", "kbps": "3309"}, {"status": "200", "rtt": "849", "bytes": "306466", "ms": "545", "kbps": "4499"}]

```
