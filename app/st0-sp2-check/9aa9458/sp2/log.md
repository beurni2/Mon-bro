# SP2 measurement, run 48125280653 at `9aa9458`

Copied from the job log of run 48125280653 (job 147686473657), workflow `sp2-try` on `app/st0-sp2-check` at `9aa9458`, which never merges (`docs/plans/stage-0-sp2.md`). The run's artifact `sp2` holds the same; the session can't download artifacts (`docs/LIMITATIONS.md`), so this is the log's text, times stripped. Report: `docs/spikes/SP2.md`.

Emulator options as asked: "low-end": API 35, `-memory 2048 -cores 2`, netem on the runner (`--throttle`); "baseline": API 35, `-memory 4096 -cores 4`, no shaping. What took effect is on each `Device` and `Throttled` line.

```
INFO         | Increasing RAM size to 2560MB
[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label low-end --throttle
+ sudo modprobe ifb numifbs=1 -> 0 
+ sudo ip link set dev ifb0 up -> 0 
+ sudo tc qdisc add dev eth0 root netem delay 125ms rate 1500kbit -> 0 
+ sudo tc qdisc add dev eth0 handle ffff: ingress -> 2 Error: Exclusivity flag on, cannot modify.
+ sudo tc qdisc del dev eth0 root -> 0 
+ sudo tc qdisc del dev eth0 ingress -> 2 Error: Invalid qdisc name: must match existing qdisc.
+ sudo tc qdisc del dev ifb0 root -> 2 Error: Cannot delete qdisc with handle of zero.
## SP2: low-end

Device: {"model": "sdk_gphone64_x86_64", "sdk": "35", "cores": "2", "memtotal": "MemTotal:        2532420 kB", "rooted_drop_caches": true, "avd": ["hw.cpu.ncore = 2", "hw.ramSize = 1536M"]}
APK 34756125 bytes; bundle 2278480 bytes; Home's total PSS 71391 kB

Throttled (netem on the runner's link): False

| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 2564/2933/3222 | 592/648/688 | 749 | 2125 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 1664/1878/2166 | 280/333/553 | 551 | 1538 | [0] |

Raw rows, B04-peu-d-offres:
{"be": 59009, "bundle": 0, "en": 59357, "end": 348, "laidout": 59587, "origin": 1796753701442, "painted": 638, "resources": 0, "rt": 59009, "runtime": 0, "start": 59009, "total_time": 2025, "useful": 578, "wall": 2904}
{"be": 64610, "bundle": 0, "en": 64969, "end": 359, "laidout": 65183, "origin": 1796753701442, "painted": 617, "resources": 0, "rt": 64610, "runtime": 0, "start": 64610, "total_time": 2470, "useful": 573, "wall": 2747}
{"be": 69301, "bundle": 0, "en": 69568, "end": 267, "laidout": 69780, "origin": 1796753701442, "painted": 532, "resources": 0, "rt": 69301, "runtime": 0, "start": 69301, "total_time": 2064, "useful": 479, "wall": 2359}
{"be": 73891, "bundle": 0, "en": 74344, "end": 453, "laidout": 74544, "origin": 1796753701442, "painted": 690, "resources": 0, "rt": 73891, "runtime": 0, "start": 73891, "total_time": 1878, "useful": 653, "wall": 2472}
{"be": 78809, "bundle": 0, "en": 79131, "end": 322, "laidout": 79392, "origin": 1796753701442, "painted": 1394, "resources": 0, "rt": 78809, "runtime": 0, "start": 78809, "total_time": 1918, "useful": 583, "wall": 3214}
{"be": 84023, "bundle": 0, "en": 84463, "end": 440, "laidout": 84651, "origin": 1796753701442, "painted": 671, "resources": 0, "rt": 84023, "runtime": 0, "start": 84023, "total_time": 1698, "useful": 628, "wall": 2162}
{"be": 88978, "bundle": -1, "en": 89440, "end": 461, "laidout": 89587, "origin": 1796753701442, "painted": 642, "resources": 0, "rt": 88979, "runtime": 0, "start": 88979, "total_time": 2308, "useful": 608, "wall": 2757}
{"be": 93025, "bundle": 0, "en": 93309, "end": 284, "laidout": 93452, "origin": 1796753701442, "painted": 440, "resources": 0, "rt": 93025, "runtime": 0, "start": 93025, "total_time": 1725, "useful": 427, "wall": 2067}
{"be": 97618, "bundle": 0, "en": 97959, "end": 341, "laidout": 98106, "origin": 1796753701442, "painted": 512, "resources": 0, "rt": 97618, "runtime": 0, "start": 97618, "total_time": 1934, "useful": 488, "wall": 2188}
{"be": 102094, "bundle": -1, "en": 102587, "end": 492, "laidout": 102762, "origin": 1796753701442, "painted": 1302, "resources": 0, "rt": 102095, "runtime": 0, "start": 102095, "total_time": 1986, "useful": 667, "wall": 3218}
{"be": 107880, "bundle": 0, "en": 108086, "end": 206, "laidout": 108312, "origin": 1796753701442, "painted": 456, "resources": 0, "rt": 107880, "runtime": 0, "start": 107880, "total_time": 2365, "useful": 432, "wall": 3020}
{"be": 112796, "bundle": 0, "en": 113455, "end": 659, "laidout": 113775, "origin": 1796753701442, "painted": 1022, "resources": 0, "rt": 112796, "runtime": 0, "start": 112796, "total_time": 1952, "useful": 979, "wall": 3060}
{"be": 119093, "bundle": 0, "en": 119498, "end": 405, "laidout": 119753, "origin": 1796753701442, "painted": 785, "resources": 0, "rt": 119093, "runtime": 0, "start": 119093, "total_time": 2798, "useful": 660, "wall": 3289}
{"be": 124657, "bundle": 0, "en": 125135, "end": 478, "laidout": 125304, "origin": 1796753701442, "painted": 719, "resources": 0, "rt": 124657, "runtime": 0, "start": 124657, "total_time": 2041, "useful": 647, "wall": 2655}
{"be": 129697, "bundle": 0, "en": 130188, "end": 491, "laidout": 130370, "origin": 1796753701442, "painted": 737, "resources": 0, "rt": 129697, "runtime": 0, "start": 129697, "total_time": 1886, "useful": 673, "wall": 2429}
{"be": 136348, "bundle": 0, "en": 136730, "end": 382, "laidout": 136991, "origin": 1796753701442, "painted": 1249, "resources": 0, "rt": 136348, "runtime": 0, "start": 136348, "total_time": 2436, "useful": 643, "wall": 2846}
{"be": 141248, "bundle": 0, "en": 141562, "end": 314, "laidout": 141748, "origin": 1796753701442, "painted": 529, "resources": 0, "rt": 141248, "runtime": 0, "start": 141248, "total_time": 1514, "useful": 500, "wall": 1994}
{"be": 145303, "bundle": -8, "en": 145478, "end": 167, "laidout": 145590, "origin": 1796753701442, "painted": 292, "resources": 0, "rt": 145311, "runtime": 0, "start": 145311, "total_time": 1575, "useful": 279, "wall": 1967}
{"be": 148732, "bundle": 0, "en": 149181, "end": 449, "laidout": 149333, "origin": 1796753701442, "painted": 626, "resources": 0, "rt": 148732, "runtime": 0, "start": 148732, "total_time": 1430, "useful": 601, "wall": 1798}
{"be": 152371, "bundle": 0, "en": 152654, "end": 283, "laidout": 152785, "origin": 1796753701442, "painted": 434, "resources": 0, "rt": 152371, "runtime": 0, "start": 152371, "total_time": 1398, "useful": 414, "wall": 1718}

Raw rows, B01-nouvel-invite:
{"be": 162671, "bundle": 0, "en": 163071, "end": 400, "laidout": 163221, "origin": 1796753701442, "painted": 952, "resources": 0, "rt": 162671, "runtime": 0, "start": 162671, "total_time": 1469, "useful": 550, "wall": 2147}
{"be": 166709, "bundle": 0, "en": 166965, "end": 256, "laidout": 167038, "origin": 1796753701442, "painted": 340, "resources": 0, "rt": 166709, "runtime": 0, "start": 166709, "total_time": 971, "useful": 329, "wall": 1366}
{"be": 170290, "bundle": 0, "en": 170405, "end": 115, "laidout": 170488, "origin": 1796753701442, "painted": 210, "resources": 0, "rt": 170290, "runtime": 0, "start": 170290, "total_time": 1399, "useful": 198, "wall": 1615}
{"be": 173537, "bundle": 0, "en": 173645, "end": 108, "laidout": 173721, "origin": 1796753701442, "painted": 192, "resources": 0, "rt": 173537, "runtime": 0, "start": 173537, "total_time": 1312, "useful": 184, "wall": 1563}
{"be": 176973, "bundle": 0, "en": 177446, "end": 473, "laidout": 177581, "origin": 1796753701442, "painted": 1056, "resources": 0, "rt": 176973, "runtime": 0, "start": 176973, "total_time": 1657, "useful": 608, "wall": 2531}
{"be": 181412, "bundle": 0, "en": 181566, "end": 154, "laidout": 181666, "origin": 1796753701442, "painted": 281, "resources": 0, "rt": 181412, "runtime": 0, "start": 181412, "total_time": 1456, "useful": 254, "wall": 1404}
{"be": 184844, "bundle": 0, "en": 185024, "end": 180, "laidout": 185119, "origin": 1796753701442, "painted": 286, "resources": 0, "rt": 184844, "runtime": 0, "start": 184844, "total_time": 1535, "useful": 275, "wall": 1804}
{"be": 188196, "bundle": 0, "en": 188295, "end": 99, "laidout": 188481, "origin": 1796753701442, "painted": 658, "resources": 0, "rt": 188196, "runtime": 0, "start": 188196, "total_time": 1612, "useful": 285, "wall": 2018}
{"be": 191816, "bundle": 0, "en": 191911, "end": 95, "laidout": 191988, "origin": 1796753701442, "painted": 179, "resources": 0, "rt": 191816, "runtime": 0, "start": 191816, "total_time": 1250, "useful": 172, "wall": 1531}
{"be": 195084, "bundle": 0, "en": 195188, "end": 104, "laidout": 195270, "origin": 1796753701442, "painted": 197, "resources": 0, "rt": 195084, "runtime": 0, "start": 195084, "total_time": 1486, "useful": 186, "wall": 1674}
{"be": 198502, "bundle": 0, "en": 198607, "end": 105, "laidout": 198687, "origin": 1796753701442, "painted": 195, "resources": 0, "rt": 198502, "runtime": 0, "start": 198502, "total_time": 1205, "useful": 185, "wall": 1655}
{"be": 201678, "bundle": 0, "en": 201932, "end": 254, "laidout": 202004, "origin": 1796753701442, "painted": 337, "resources": 0, "rt": 201678, "runtime": 0, "start": 201678, "total_time": 1156, "useful": 326, "wall": 1563}
{"be": 205001, "bundle": 0, "en": 205270, "end": 269, "laidout": 205346, "origin": 1796753701442, "painted": 370, "resources": 0, "rt": 205001, "runtime": 0, "start": 205001, "total_time": 1481, "useful": 345, "wall": 1743}
{"be": 208124, "bundle": 0, "en": 208573, "end": 449, "laidout": 208654, "origin": 1796753701442, "painted": 542, "resources": 0, "rt": 208124, "runtime": 0, "start": 208124, "total_time": 1322, "useful": 530, "wall": 1648}
{"be": 212166, "bundle": -1, "en": 212369, "end": 202, "laidout": 212454, "origin": 1796753701442, "painted": 294, "resources": 0, "rt": 212167, "runtime": 0, "start": 212167, "total_time": 1616, "useful": 287, "wall": 1855}
{"be": 215672, "bundle": 0, "en": 215764, "end": 92, "laidout": 215861, "origin": 1796753701442, "painted": 578, "resources": 0, "rt": 215672, "runtime": 0, "start": 215672, "total_time": 1290, "useful": 189, "wall": 1945}
{"be": 219466, "bundle": 0, "en": 219751, "end": 285, "laidout": 219865, "origin": 1796753701442, "painted": 757, "resources": 0, "rt": 219466, "runtime": 0, "start": 219466, "total_time": 1520, "useful": 399, "wall": 2048}
{"be": 223589, "bundle": 0, "en": 223821, "end": 232, "laidout": 223895, "origin": 1796753701442, "painted": 337, "resources": 0, "rt": 223589, "runtime": 0, "start": 223589, "total_time": 1559, "useful": 306, "wall": 1641}
{"be": 226908, "bundle": 0, "en": 227002, "end": 94, "laidout": 227121, "origin": 1796753701442, "painted": 233, "resources": 0, "rt": 226908, "runtime": 0, "start": 226908, "total_time": 1545, "useful": 213, "wall": 1689}
{"be": 230377, "bundle": 0, "en": 230479, "end": 102, "laidout": 230554, "origin": 1796753701442, "painted": 188, "resources": 0, "rt": 230377, "runtime": 0, "start": 230377, "total_time": 1231, "useful": 177, "wall": 1464}

Network check: [{"status": "200", "cold": "1663", "warm": "318", "bytes": "306466", "ms": "1450", "kbps": "1691", "resources_after": "0", "wall": "4798"}, {"status": "200", "cold": "1165", "warm": "618", "bytes": "306466", "ms": "1174", "kbps": "2088", "resources_after": "0", "wall": "4646"}, {"status": "200", "cold": "1190", "warm": "329", "bytes": "306466", "ms": "1170", "kbps": "2095", "resources_after": "0", "wall": "3957"}]

[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label baseline
## SP2: baseline

Device: {"model": "sdk_gphone64_x86_64", "sdk": "35", "cores": "4", "memtotal": "MemTotal:        4013928 kB", "rooted_drop_caches": true, "avd": ["hw.cpu.ncore = 4", "hw.ramSize = 1536M"]}
APK 34756125 bytes; bundle 2278480 bytes; Home's total PSS 71664 kB

Throttled (netem on the runner's link): False

| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 1924/2177/2328 | 621/682/818 | 820 | 1548 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 1312/1382/1651 | 344/356/399 | 686 | 998 | [0] |

Raw rows, B04-peu-d-offres:
{"be": 63523, "bundle": 0, "en": 63913, "end": 390, "laidout": 64221, "origin": 1796753966432, "painted": 720, "resources": 0, "rt": 63523, "runtime": 0, "start": 63523, "total_time": 1711, "useful": 698, "wall": 2127}
{"be": 67704, "bundle": 0, "en": 68175, "end": 471, "laidout": 68344, "origin": 1796753966432, "painted": 726, "resources": 0, "rt": 67704, "runtime": 0, "start": 67704, "total_time": 1424, "useful": 640, "wall": 1894}
{"be": 71722, "bundle": 0, "en": 72130, "end": 408, "laidout": 72288, "origin": 1796753966432, "painted": 616, "resources": 0, "rt": 71722, "runtime": 0, "start": 71722, "total_time": 1470, "useful": 566, "wall": 1955}
{"be": 75550, "bundle": 0, "en": 76159, "end": 609, "laidout": 76375, "origin": 1796753966432, "painted": 874, "resources": 0, "rt": 75550, "runtime": 0, "start": 75550, "total_time": 1510, "useful": 825, "wall": 2198}
{"be": 80128, "bundle": -1, "en": 80410, "end": 281, "laidout": 80747, "origin": 1796753966432, "painted": 666, "resources": 0, "rt": 80129, "runtime": 0, "start": 80129, "total_time": 1738, "useful": 618, "wall": 2222}
{"be": 84784, "bundle": -1, "en": 85301, "end": 516, "laidout": 85603, "origin": 1796753966432, "painted": 842, "resources": 0, "rt": 84785, "runtime": 0, "start": 84785, "total_time": 1666, "useful": 818, "wall": 2302}
{"be": 89013, "bundle": 0, "en": 89413, "end": 400, "laidout": 89807, "origin": 1796753966432, "painted": 812, "resources": 0, "rt": 89013, "runtime": 0, "start": 89013, "total_time": 1791, "useful": 794, "wall": 2127}
{"be": 93296, "bundle": 0, "en": 93718, "end": 422, "laidout": 93920, "origin": 1796753966432, "painted": 690, "resources": 0, "rt": 93296, "runtime": 0, "start": 93296, "total_time": 1384, "useful": 624, "wall": 2171}
{"be": 97704, "bundle": 0, "en": 98155, "end": 451, "laidout": 98377, "origin": 1796753966432, "painted": 727, "resources": 0, "rt": 97704, "runtime": 0, "start": 97704, "total_time": 1359, "useful": 673, "wall": 2194}
{"be": 102209, "bundle": 0, "en": 102472, "end": 263, "laidout": 102661, "origin": 1796753966432, "painted": 483, "resources": 0, "rt": 102209, "runtime": 0, "start": 102209, "total_time": 1149, "useful": 452, "wall": 1840}
{"be": 105947, "bundle": 0, "en": 106177, "end": 230, "laidout": 106326, "origin": 1796753966432, "painted": 406, "resources": 0, "rt": 105947, "runtime": 0, "start": 105947, "total_time": 1324, "useful": 379, "wall": 1855}
{"be": 109733, "bundle": 0, "en": 110175, "end": 442, "laidout": 110383, "origin": 1796753966432, "painted": 1320, "resources": 0, "rt": 109733, "runtime": 0, "start": 109733, "total_time": 1660, "useful": 650, "wall": 2812}
{"be": 114011, "bundle": -2, "en": 114578, "end": 565, "laidout": 114775, "origin": 1796753966432, "painted": 795, "resources": 0, "rt": 114013, "runtime": 0, "start": 114013, "total_time": 1299, "useful": 762, "wall": 1992}
{"be": 117776, "bundle": 0, "en": 118330, "end": 554, "laidout": 118453, "origin": 1796753966432, "painted": 749, "resources": 0, "rt": 117776, "runtime": 0, "start": 117776, "total_time": 1116, "useful": 677, "wall": 1642}
{"be": 121293, "bundle": 0, "en": 121493, "end": 200, "laidout": 121761, "origin": 1796753966432, "painted": 586, "resources": 0, "rt": 121293, "runtime": 0, "start": 121293, "total_time": 1313, "useful": 468, "wall": 1664}
{"be": 124716, "bundle": 0, "en": 124940, "end": 224, "laidout": 125126, "origin": 1796753966432, "painted": 436, "resources": 0, "rt": 124716, "runtime": 0, "start": 124716, "total_time": 995, "useful": 410, "wall": 1313}
{"be": 127563, "bundle": 0, "en": 127882, "end": 319, "laidout": 127974, "origin": 1796753966432, "painted": 432, "resources": 0, "rt": 127563, "runtime": 0, "start": 127563, "total_time": 907, "useful": 411, "wall": 1187}
{"be": 130492, "bundle": 0, "en": 130773, "end": 281, "laidout": 130919, "origin": 1796753966432, "painted": 978, "resources": 0, "rt": 130492, "runtime": 0, "start": 130492, "total_time": 972, "useful": 427, "wall": 1770}
{"be": 134292, "bundle": -6, "en": 134497, "end": 199, "laidout": 134633, "origin": 1796753966432, "painted": 857, "resources": 0, "rt": 134298, "runtime": 0, "start": 134298, "total_time": 1124, "useful": 335, "wall": 1868}
{"be": 137962, "bundle": -1, "en": 138310, "end": 347, "laidout": 138457, "origin": 1796753966432, "painted": 506, "resources": 0, "rt": 137963, "runtime": 0, "start": 137963, "total_time": 1060, "useful": 494, "wall": 1391}

Raw rows, B01-nouvel-invite:
{"be": 147066, "bundle": -2, "en": 147318, "end": 250, "laidout": 147396, "origin": 1796753966432, "painted": 331, "resources": 0, "rt": 147068, "runtime": 0, "start": 147068, "total_time": 897, "useful": 328, "wall": 1173}
{"be": 149961, "bundle": 0, "en": 150189, "end": 228, "laidout": 150335, "origin": 1796753966432, "painted": 784, "resources": 0, "rt": 149961, "runtime": 0, "start": 149961, "total_time": 1095, "useful": 374, "wall": 1720}
{"be": 153243, "bundle": -1, "en": 153400, "end": 156, "laidout": 153554, "origin": 1796753966432, "painted": 665, "resources": 0, "rt": 153244, "runtime": 0, "start": 153244, "total_time": 1036, "useful": 310, "wall": 1582}
{"be": 156455, "bundle": -1, "en": 156646, "end": 190, "laidout": 156781, "origin": 1796753966432, "painted": 646, "resources": 0, "rt": 156456, "runtime": 0, "start": 156456, "total_time": 1206, "useful": 325, "wall": 1647}
{"be": 159413, "bundle": 0, "en": 159606, "end": 193, "laidout": 159762, "origin": 1796753966432, "painted": 357, "resources": 0, "rt": 159413, "runtime": 0, "start": 159413, "total_time": 745, "useful": 349, "wall": 1013}
{"be": 162202, "bundle": -14, "en": 162379, "end": 163, "laidout": 162565, "origin": 1796753966432, "painted": 371, "resources": 0, "rt": 162216, "runtime": 0, "start": 162216, "total_time": 1096, "useful": 349, "wall": 1334}
{"be": 165100, "bundle": -4, "en": 165259, "end": 155, "laidout": 165347, "origin": 1796753966432, "painted": 247, "resources": 0, "rt": 165104, "runtime": 0, "start": 165104, "total_time": 968, "useful": 243, "wall": 1321}
{"be": 167577, "bundle": -1, "en": 167801, "end": 223, "laidout": 167918, "origin": 1796753966432, "painted": 682, "resources": 0, "rt": 167578, "runtime": 0, "start": 167578, "total_time": 781, "useful": 340, "wall": 1292}
{"be": 170641, "bundle": 0, "en": 170846, "end": 205, "laidout": 170988, "origin": 1796753966432, "painted": 701, "resources": 0, "rt": 170641, "runtime": 0, "start": 170641, "total_time": 843, "useful": 347, "wall": 1256}
{"be": 173584, "bundle": -1, "en": 173905, "end": 320, "laidout": 174018, "origin": 1796753966432, "painted": 770, "resources": 0, "rt": 173585, "runtime": 0, "start": 173585, "total_time": 806, "useful": 433, "wall": 1448}
{"be": 177182, "bundle": 0, "en": 177406, "end": 224, "laidout": 177494, "origin": 1796753966432, "painted": 316, "resources": 0, "rt": 177182, "runtime": 0, "start": 177182, "total_time": 985, "useful": 312, "wall": 1189}
{"be": 179900, "bundle": 0, "en": 180043, "end": 143, "laidout": 180126, "origin": 1796753966432, "painted": 231, "resources": 0, "rt": 179900, "runtime": 0, "start": 179900, "total_time": 802, "useful": 226, "wall": 1072}
{"be": 182388, "bundle": -1, "en": 182673, "end": 284, "laidout": 182776, "origin": 1796753966432, "painted": 393, "resources": 0, "rt": 182389, "runtime": 0, "start": 182389, "total_time": 773, "useful": 387, "wall": 1028}
{"be": 184869, "bundle": -17, "en": 185133, "end": 247, "laidout": 185283, "origin": 1796753966432, "painted": 739, "resources": 0, "rt": 184886, "runtime": 0, "start": 184886, "total_time": 826, "useful": 397, "wall": 1388}
{"be": 187757, "bundle": 0, "en": 187991, "end": 234, "laidout": 188106, "origin": 1796753966432, "painted": 700, "resources": 0, "rt": 187757, "runtime": 0, "start": 187757, "total_time": 818, "useful": 349, "wall": 1380}
{"be": 190672, "bundle": -5, "en": 190900, "end": 223, "laidout": 191013, "origin": 1796753966432, "painted": 632, "resources": 0, "rt": 190677, "runtime": 0, "start": 190677, "total_time": 821, "useful": 336, "wall": 1312}
{"be": 193515, "bundle": 0, "en": 193749, "end": 234, "laidout": 193836, "origin": 1796753966432, "painted": 645, "resources": 0, "rt": 193515, "runtime": 0, "start": 193515, "total_time": 785, "useful": 321, "wall": 1311}
{"be": 196492, "bundle": 0, "en": 196725, "end": 233, "laidout": 196842, "origin": 1796753966432, "painted": 366, "resources": 0, "rt": 196492, "runtime": 0, "start": 196492, "total_time": 963, "useful": 350, "wall": 1194}
{"be": 199309, "bundle": 0, "en": 199550, "end": 241, "laidout": 199695, "origin": 1796753966432, "painted": 437, "resources": 0, "rt": 199309, "runtime": 0, "start": 199309, "total_time": 1090, "useful": 386, "wall": 1363}
{"be": 201849, "bundle": 0, "en": 202091, "end": 242, "laidout": 202173, "origin": 1796753966432, "painted": 338, "resources": 0, "rt": 201849, "runtime": 0, "start": 201849, "total_time": 644, "useful": 324, "wall": 914}

Network check: [{"status": "200", "cold": "967", "warm": "184", "bytes": "306466", "ms": "687", "kbps": "3569", "resources_after": "0", "wall": "2801"}, {"status": "200", "cold": "821", "warm": "195", "bytes": "306466", "ms": "557", "kbps": "4402", "resources_after": "0", "wall": "3347"}, {"status": "200", "cold": "879", "warm": "189", "bytes": "306466", "ms": "663", "kbps": "3698", "resources_after": "0", "wall": "2749"}]

```
