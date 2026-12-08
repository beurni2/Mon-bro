# SP2 measurement, run 48130231568 at `ce2d385`

Copied from the job log of run 48130231568 (job 147704113552), workflow `sp2-try` on `app/st0-sp2-check` at `ce2d385`, which never merges (`docs/plans/stage-0-sp2.md`). The run's artifact `sp2` holds the same; the session can't download artifacts (`docs/LIMITATIONS.md`), so this is the log's text, times stripped. Report: `docs/spikes/SP2.md`.

Emulator options as asked: "android-15": API 35, `-memory 2048 -cores 2`, netem on the runner (`--throttle`); "android-12-2gb": API 31, `-memory 2048 -cores 2`, `--throttle`. What took effect is on each `Device` and `Throttled` line.

```
INFO         | Increasing RAM size to 2560MB
[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label android-15 --throttle
+ tc qdisc show dev eth0 -> 0 
+ sudo modprobe ifb numifbs=1 -> 0 
+ sudo ip link set dev ifb0 up -> 0 
+ sudo tc qdisc add dev eth0 root netem delay 125ms rate 1500kbit -> 0 
+ sudo tc filter add dev eth0 ingress protocol all matchall action mirred egress redirect dev ifb0 -> 0 
+ sudo tc qdisc add dev ifb0 root netem delay 125ms rate 1500kbit -> 0 
+ tc qdisc show dev eth0 -> 0 
+ tc qdisc show dev ifb0 -> 0 
+ sudo tc qdisc del dev eth0 root -> 0 
+ sudo tc qdisc del dev ifb0 root -> 0 
## SP2: android-15

Device: {"model": "sdk_gphone64_x86_64", "sdk": "35", "cores": "2", "memtotal": "MemTotal:        2532416 kB", "rooted_drop_caches": true, "avd": ["hw.cpu.ncore = 2", "hw.ramSize = 1536M"]}
APK 34756125 bytes; bundle 2278480 bytes; Home's total PSS 71771 kB

Throttled (netem on the runner's link): True

| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 1599/1897/2145 | 374/544/688 | 744 | 1198 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 1070/1133/1352 | 330/383/456 | 515 | 846 | [0] |

Raw rows, B04-peu-d-offres:
{"be": 54649, "bundle": 0, "en": 55065, "end": 416, "laidout": 55215, "origin": 1796755056516, "painted": 577, "resources": 0, "rt": 54649, "runtime": 0, "start": 54649, "total_time": 1137, "useful": 566, "wall": 1602}
{"be": 57876, "bundle": 0, "en": 58271, "end": 395, "laidout": 58413, "origin": 1796755056516, "painted": 564, "resources": 0, "rt": 57876, "runtime": 0, "start": 57876, "total_time": 929, "useful": 537, "wall": 1429}
{"be": 61000, "bundle": 0, "en": 61257, "end": 257, "laidout": 61375, "origin": 1796755056516, "painted": 874, "resources": 0, "rt": 61000, "runtime": 0, "start": 61000, "total_time": 745, "useful": 375, "wall": 1596}
{"be": 65271, "bundle": 0, "en": 65491, "end": 220, "laidout": 65594, "origin": 1796755056516, "painted": 352, "resources": 0, "rt": 65271, "runtime": 0, "start": 65271, "total_time": 1100, "useful": 323, "wall": 1624}
{"be": 69123, "bundle": 0, "en": 69325, "end": 202, "laidout": 69488, "origin": 1796755056516, "painted": 390, "resources": 0, "rt": 69123, "runtime": 0, "start": 69123, "total_time": 1402, "useful": 365, "wall": 1893}
{"be": 74195, "bundle": 0, "en": 74538, "end": 343, "laidout": 74799, "origin": 1796755056516, "painted": 651, "resources": 0, "rt": 74195, "runtime": 0, "start": 74195, "total_time": 1907, "useful": 604, "wall": 2654}
{"be": 78135, "bundle": 0, "en": 78589, "end": 454, "laidout": 78810, "origin": 1796755056516, "painted": 1192, "resources": 0, "rt": 78135, "runtime": 0, "start": 78135, "total_time": 1189, "useful": 675, "wall": 2118}
{"be": 83021, "bundle": 0, "en": 83265, "end": 244, "laidout": 83371, "origin": 1796755056516, "painted": 373, "resources": 0, "rt": 83021, "runtime": 0, "start": 83021, "total_time": 1172, "useful": 350, "wall": 1672}
{"be": 86568, "bundle": -1, "en": 86987, "end": 418, "laidout": 87253, "origin": 1796755056516, "painted": 721, "resources": 0, "rt": 86569, "runtime": 0, "start": 86569, "total_time": 1388, "useful": 684, "wall": 2015}
{"be": 90705, "bundle": 0, "en": 91222, "end": 517, "laidout": 91469, "origin": 1796755056516, "painted": 851, "resources": 0, "rt": 90705, "runtime": 0, "start": 90705, "total_time": 1224, "useful": 764, "wall": 1974}
{"be": 95096, "bundle": 0, "en": 95459, "end": 363, "laidout": 95623, "origin": 1796755056516, "painted": 553, "resources": 0, "rt": 95096, "runtime": 0, "start": 95096, "total_time": 1398, "useful": 527, "wall": 1910}
{"be": 98440, "bundle": 0, "en": 98671, "end": 231, "laidout": 98895, "origin": 1796755056516, "painted": 870, "resources": 0, "rt": 98440, "runtime": 0, "start": 98440, "total_time": 900, "useful": 455, "wall": 1691}
{"be": 102400, "bundle": 0, "en": 102679, "end": 279, "laidout": 102816, "origin": 1796755056516, "painted": 446, "resources": 0, "rt": 102400, "runtime": 0, "start": 102400, "total_time": 891, "useful": 416, "wall": 1262}
{"be": 105809, "bundle": 0, "en": 106039, "end": 230, "laidout": 106173, "origin": 1796755056516, "painted": 812, "resources": 0, "rt": 105809, "runtime": 0, "start": 105809, "total_time": 757, "useful": 364, "wall": 1581}
{"be": 110066, "bundle": 0, "en": 110314, "end": 248, "laidout": 110430, "origin": 1796755056516, "painted": 401, "resources": 0, "rt": 110066, "runtime": 0, "start": 110066, "total_time": 1029, "useful": 364, "wall": 1559}
{"be": 113126, "bundle": 0, "en": 113295, "end": 169, "laidout": 113414, "origin": 1796755056516, "painted": 319, "resources": 0, "rt": 113126, "runtime": 0, "start": 113126, "total_time": 896, "useful": 288, "wall": 1253}
{"be": 116059, "bundle": 0, "en": 116339, "end": 280, "laidout": 116432, "origin": 1796755056516, "painted": 392, "resources": 0, "rt": 116059, "runtime": 0, "start": 116059, "total_time": 896, "useful": 373, "wall": 1167}
{"be": 118937, "bundle": 0, "en": 119157, "end": 220, "laidout": 119263, "origin": 1796755056516, "painted": 345, "resources": 0, "rt": 118937, "runtime": 0, "start": 118937, "total_time": 688, "useful": 326, "wall": 923}
{"be": 121325, "bundle": -1, "en": 121578, "end": 252, "laidout": 121675, "origin": 1796755056516, "painted": 369, "resources": 0, "rt": 121325, "runtime": -1, "start": 121326, "total_time": 593, "useful": 349, "wall": 835}
{"be": 123792, "bundle": 0, "en": 123995, "end": 203, "laidout": 124081, "origin": 1796755056516, "painted": 300, "resources": 0, "rt": 123792, "runtime": 0, "start": 123792, "total_time": 484, "useful": 289, "wall": 751}

Raw rows, B01-nouvel-invite:
{"be": 132397, "bundle": 0, "en": 132573, "end": 176, "laidout": 132726, "origin": 1796755056516, "painted": 546, "resources": 0, "rt": 132397, "runtime": 0, "start": 132397, "total_time": 842, "useful": 329, "wall": 1221}
{"be": 135389, "bundle": 0, "en": 135553, "end": 164, "laidout": 135630, "origin": 1796755056516, "painted": 255, "resources": 0, "rt": 135389, "runtime": 0, "start": 135389, "total_time": 746, "useful": 241, "wall": 987}
{"be": 137891, "bundle": 0, "en": 138066, "end": 175, "laidout": 138252, "origin": 1796755056516, "painted": 627, "resources": 0, "rt": 137891, "runtime": 0, "start": 137891, "total_time": 733, "useful": 361, "wall": 1192}
{"be": 140627, "bundle": 0, "en": 140828, "end": 201, "laidout": 140937, "origin": 1796755056516, "painted": 558, "resources": 0, "rt": 140627, "runtime": 0, "start": 140627, "total_time": 710, "useful": 310, "wall": 1175}
{"be": 143445, "bundle": -2, "en": 143809, "end": 362, "laidout": 143883, "origin": 1796755056516, "painted": 443, "resources": 0, "rt": 143447, "runtime": 0, "start": 143447, "total_time": 829, "useful": 436, "wall": 1119}
{"be": 146188, "bundle": 0, "en": 146364, "end": 176, "laidout": 146448, "origin": 1796755056516, "painted": 266, "resources": 0, "rt": 146188, "runtime": 0, "start": 146188, "total_time": 770, "useful": 260, "wall": 944}
{"be": 148656, "bundle": -1, "en": 148884, "end": 227, "laidout": 149111, "origin": 1796755056516, "painted": 505, "resources": 0, "rt": 148657, "runtime": 0, "start": 148657, "total_time": 730, "useful": 454, "wall": 1067}
{"be": 151589, "bundle": 0, "en": 151851, "end": 262, "laidout": 151983, "origin": 1796755056516, "painted": 413, "resources": 0, "rt": 151589, "runtime": 0, "start": 151589, "total_time": 858, "useful": 394, "wall": 1097}
{"be": 154309, "bundle": 0, "en": 154538, "end": 229, "laidout": 154696, "origin": 1796755056516, "painted": 407, "resources": 0, "rt": 154309, "runtime": 0, "start": 154309, "total_time": 776, "useful": 387, "wall": 1091}
{"be": 156964, "bundle": -10, "en": 157118, "end": 144, "laidout": 157305, "origin": 1796755056516, "painted": 581, "resources": 0, "rt": 156974, "runtime": 0, "start": 156974, "total_time": 887, "useful": 331, "wall": 1334}
{"be": 160244, "bundle": 0, "en": 160507, "end": 263, "laidout": 160738, "origin": 1796755056516, "painted": 872, "resources": 0, "rt": 160244, "runtime": 0, "start": 160244, "total_time": 866, "useful": 494, "wall": 1694}
{"be": 163739, "bundle": 0, "en": 163962, "end": 223, "laidout": 164061, "origin": 1796755056516, "painted": 331, "resources": 0, "rt": 163739, "runtime": 0, "start": 163739, "total_time": 687, "useful": 322, "wall": 974}
{"be": 166415, "bundle": 0, "en": 166557, "end": 142, "laidout": 166712, "origin": 1796755056516, "painted": 317, "resources": 0, "rt": 166415, "runtime": 0, "start": 166415, "total_time": 708, "useful": 297, "wall": 924}
{"be": 168959, "bundle": -1, "en": 169096, "end": 136, "laidout": 169312, "origin": 1796755056516, "painted": 364, "resources": 0, "rt": 168960, "runtime": 0, "start": 168960, "total_time": 713, "useful": 352, "wall": 932}
{"be": 171580, "bundle": 0, "en": 171788, "end": 208, "laidout": 171854, "origin": 1796755056516, "painted": 300, "resources": 0, "rt": 171580, "runtime": 0, "start": 171580, "total_time": 662, "useful": 274, "wall": 881}
{"be": 174003, "bundle": 0, "en": 174230, "end": 227, "laidout": 174385, "origin": 1796755056516, "painted": 400, "resources": 0, "rt": 174003, "runtime": 0, "start": 174003, "total_time": 635, "useful": 382, "wall": 912}
{"be": 176685, "bundle": 0, "en": 176872, "end": 187, "laidout": 176948, "origin": 1796755056516, "painted": 270, "resources": 0, "rt": 176685, "runtime": 0, "start": 176685, "total_time": 856, "useful": 263, "wall": 1075}
{"be": 179325, "bundle": 0, "en": 179478, "end": 153, "laidout": 179583, "origin": 1796755056516, "painted": 263, "resources": 0, "rt": 179325, "runtime": 0, "start": 179325, "total_time": 780, "useful": 258, "wall": 972}
{"be": 181828, "bundle": 0, "en": 182084, "end": 256, "laidout": 182197, "origin": 1796755056516, "painted": 376, "resources": 0, "rt": 181828, "runtime": 0, "start": 181828, "total_time": 826, "useful": 369, "wall": 1072}
{"be": 184634, "bundle": -12, "en": 184875, "end": 229, "laidout": 184966, "origin": 1796755056516, "painted": 325, "resources": 0, "rt": 184646, "runtime": 0, "start": 184646, "total_time": 882, "useful": 320, "wall": 949}

Network check: [{"status": "200", "cold": "1038", "warm": "299", "bytes": "306466", "ms": "1185", "kbps": "2069", "resources_after": "0", "wall": "3804"}, {"status": "200", "cold": "928", "warm": "277", "bytes": "306466", "ms": "868", "kbps": "2825", "resources_after": "0", "wall": "2972"}, {"status": "200", "cold": "802", "warm": "272", "bytes": "306466", "ms": "902", "kbps": "2718", "resources_after": "0", "wall": "3284"}]

[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label android-12-2gb --throttle
+ tc qdisc show dev eth0 -> 0 
+ sudo modprobe ifb numifbs=1 -> 0 
+ sudo ip link set dev ifb0 up -> 0 
+ sudo tc qdisc add dev eth0 root netem delay 125ms rate 1500kbit -> 0 
+ sudo tc filter add dev eth0 ingress protocol all matchall action mirred egress redirect dev ifb0 -> 0 
+ sudo tc qdisc add dev ifb0 root netem delay 125ms rate 1500kbit -> 0 
+ tc qdisc show dev eth0 -> 0 
+ tc qdisc show dev ifb0 -> 0 
+ sudo tc qdisc del dev eth0 root -> 0 
+ sudo tc qdisc del dev ifb0 root -> 0 
## SP2: android-12-2gb

Device: {"model": "sdk_gphone64_x86_64", "sdk": "31", "cores": "2", "memtotal": "MemTotal:        2015572 kB", "rooted_drop_caches": true, "avd": ["hw.cpu.ncore = 2", "hw.ramSize = 1536M"]}
APK 34756125 bytes; bundle 2278480 bytes; Home's total PSS 75178 kB

Throttled (netem on the runner's link): True

| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 1358/1544/1817 | 291/373/445 | 441 | 930 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 908/947/1372 | 152/168/253 | 187 | 672 | [0] |

Raw rows, B04-peu-d-offres:
{"be": 45907, "bundle": 0, "en": 46150, "end": 243, "laidout": 46323, "origin": 1796755306667, "painted": 450, "resources": 0, "rt": 45907, "runtime": 0, "start": 45907, "total_time": 1262, "useful": 416, "wall": 1885}
{"be": 49608, "bundle": 0, "en": 49761, "end": 153, "laidout": 49935, "origin": 1796755306667, "painted": 358, "resources": 0, "rt": 49608, "runtime": 0, "start": 49608, "total_time": 941, "useful": 327, "wall": 1444}
{"be": 53037, "bundle": 0, "en": 53171, "end": 134, "laidout": 53305, "origin": 1796755306667, "painted": 363, "resources": 0, "rt": 53037, "runtime": 0, "start": 53037, "total_time": 967, "useful": 268, "wall": 1568}
{"be": 55821, "bundle": 0, "en": 56036, "end": 215, "laidout": 56196, "origin": 1796755306667, "painted": 398, "resources": 0, "rt": 55821, "runtime": 0, "start": 55821, "total_time": 800, "useful": 375, "wall": 1523}
{"be": 59031, "bundle": 0, "en": 59115, "end": 84, "laidout": 59222, "origin": 1796755306667, "painted": 232, "resources": 0, "rt": 59031, "runtime": 0, "start": 59031, "total_time": 1005, "useful": 191, "wall": 1391}
{"be": 62048, "bundle": 0, "en": 62317, "end": 269, "laidout": 62576, "origin": 1796755306667, "painted": 606, "resources": 0, "rt": 62048, "runtime": 0, "start": 62048, "total_time": 992, "useful": 528, "wall": 1813}
{"be": 65284, "bundle": 0, "en": 65503, "end": 219, "laidout": 65641, "origin": 1796755306667, "painted": 438, "resources": 0, "rt": 65284, "runtime": 0, "start": 65284, "total_time": 921, "useful": 357, "wall": 1574}
{"be": 67981, "bundle": 0, "en": 68103, "end": 122, "laidout": 68299, "origin": 1796755306667, "painted": 742, "resources": 0, "rt": 67981, "runtime": 0, "start": 67981, "total_time": 722, "useful": 318, "wall": 1536}
{"be": 71244, "bundle": 0, "en": 71515, "end": 271, "laidout": 71685, "origin": 1796755306667, "painted": 741, "resources": 0, "rt": 71244, "runtime": 0, "start": 71244, "total_time": 824, "useful": 441, "wall": 1718}
{"be": 74677, "bundle": -1, "en": 74899, "end": 221, "laidout": 75050, "origin": 1796755306667, "painted": 401, "resources": 0, "rt": 74678, "runtime": 0, "start": 74678, "total_time": 927, "useful": 372, "wall": 1457}
{"be": 77466, "bundle": 0, "en": 77707, "end": 241, "laidout": 77875, "origin": 1796755306667, "painted": 436, "resources": 0, "rt": 77466, "runtime": 0, "start": 77466, "total_time": 764, "useful": 409, "wall": 1300}
{"be": 80300, "bundle": 0, "en": 80433, "end": 133, "laidout": 80550, "origin": 1796755306667, "painted": 340, "resources": 0, "rt": 80300, "runtime": 0, "start": 80300, "total_time": 688, "useful": 250, "wall": 1200}
{"be": 83126, "bundle": 0, "en": 83268, "end": 142, "laidout": 83388, "origin": 1796755306667, "painted": 294, "resources": 0, "rt": 83126, "runtime": 0, "start": 83126, "total_time": 836, "useful": 262, "wall": 1285}
{"be": 85737, "bundle": 0, "en": 85821, "end": 84, "laidout": 86024, "origin": 1796755306667, "painted": 590, "resources": 0, "rt": 85737, "runtime": 0, "start": 85737, "total_time": 596, "useful": 287, "wall": 1325}
{"be": 88822, "bundle": 0, "en": 88911, "end": 89, "laidout": 88985, "origin": 1796755306667, "painted": 185, "resources": 0, "rt": 88822, "runtime": 0, "start": 88822, "total_time": 860, "useful": 163, "wall": 1148}
{"be": 91367, "bundle": 0, "en": 91558, "end": 191, "laidout": 91662, "origin": 1796755306667, "painted": 319, "resources": 0, "rt": 91367, "runtime": 0, "start": 91367, "total_time": 741, "useful": 295, "wall": 1247}
{"be": 94009, "bundle": 0, "en": 94124, "end": 115, "laidout": 94233, "origin": 1796755306667, "painted": 260, "resources": 0, "rt": 94009, "runtime": 0, "start": 94009, "total_time": 742, "useful": 224, "wall": 1154}
{"be": 96903, "bundle": 0, "en": 97030, "end": 127, "laidout": 97172, "origin": 1796755306667, "painted": 309, "resources": 0, "rt": 96903, "runtime": 0, "start": 96903, "total_time": 838, "useful": 269, "wall": 1242}
{"be": 99456, "bundle": 0, "en": 99551, "end": 95, "laidout": 99671, "origin": 1796755306667, "painted": 246, "resources": 0, "rt": 99456, "runtime": 0, "start": 99456, "total_time": 559, "useful": 215, "wall": 909}
{"be": 102013, "bundle": -1, "en": 102120, "end": 106, "laidout": 102220, "origin": 1796755306667, "painted": 219, "resources": 0, "rt": 102014, "runtime": 0, "start": 102014, "total_time": 610, "useful": 206, "wall": 949}

Raw rows, B01-nouvel-invite:
{"be": 108676, "bundle": 0, "en": 108744, "end": 68, "laidout": 108819, "origin": 1796755306667, "painted": 152, "resources": 0, "rt": 108676, "runtime": 0, "start": 108676, "total_time": 648, "useful": 143, "wall": 882}
{"be": 110884, "bundle": 0, "en": 111004, "end": 120, "laidout": 111085, "origin": 1796755306667, "painted": 212, "resources": 0, "rt": 110884, "runtime": 0, "start": 110884, "total_time": 646, "useful": 201, "wall": 943}
{"be": 113256, "bundle": 0, "en": 113325, "end": 69, "laidout": 113402, "origin": 1796755306667, "painted": 158, "resources": 0, "rt": 113256, "runtime": 0, "start": 113256, "total_time": 688, "useful": 146, "wall": 989}
{"be": 115402, "bundle": 0, "en": 115491, "end": 89, "laidout": 115567, "origin": 1796755306667, "painted": 174, "resources": 0, "rt": 115402, "runtime": 0, "start": 115402, "total_time": 606, "useful": 165, "wall": 864}
{"be": 117685, "bundle": 0, "en": 117758, "end": 73, "laidout": 117836, "origin": 1796755306667, "painted": 171, "resources": 0, "rt": 117685, "runtime": 0, "start": 117685, "total_time": 653, "useful": 151, "wall": 924}
{"be": 119820, "bundle": 0, "en": 119895, "end": 75, "laidout": 119970, "origin": 1796755306667, "painted": 157, "resources": 0, "rt": 119820, "runtime": 0, "start": 119820, "total_time": 589, "useful": 150, "wall": 876}
{"be": 121662, "bundle": 0, "en": 121727, "end": 65, "laidout": 121803, "origin": 1796755306667, "painted": 148, "resources": 0, "rt": 121662, "runtime": 0, "start": 121662, "total_time": 306, "useful": 141, "wall": 570}
{"be": 123796, "bundle": 0, "en": 123859, "end": 63, "laidout": 123935, "origin": 1796755306667, "painted": 148, "resources": 0, "rt": 123796, "runtime": 0, "start": 123796, "total_time": 598, "useful": 139, "wall": 854}
{"be": 125768, "bundle": 0, "en": 125837, "end": 69, "laidout": 125920, "origin": 1796755306667, "painted": 159, "resources": 0, "rt": 125768, "runtime": 0, "start": 125768, "total_time": 460, "useful": 152, "wall": 719}
{"be": 128193, "bundle": 0, "en": 128265, "end": 72, "laidout": 128337, "origin": 1796755306667, "painted": 153, "resources": 0, "rt": 128193, "runtime": 0, "start": 128193, "total_time": 786, "useful": 144, "wall": 1101}
{"be": 130784, "bundle": -1, "en": 130919, "end": 134, "laidout": 131034, "origin": 1796755306667, "painted": 275, "resources": 0, "rt": 130785, "runtime": 0, "start": 130785, "total_time": 938, "useful": 249, "wall": 1362}
{"be": 133756, "bundle": -1, "en": 133939, "end": 182, "laidout": 134078, "origin": 1796755306667, "painted": 612, "resources": 0, "rt": 133757, "runtime": 0, "start": 133757, "total_time": 767, "useful": 321, "wall": 1566}
{"be": 136400, "bundle": 0, "en": 136464, "end": 64, "laidout": 136535, "origin": 1796755306667, "painted": 144, "resources": 0, "rt": 136400, "runtime": 0, "start": 136400, "total_time": 552, "useful": 135, "wall": 803}
{"be": 138552, "bundle": 0, "en": 138642, "end": 90, "laidout": 138719, "origin": 1796755306667, "painted": 236, "resources": 0, "rt": 138552, "runtime": 0, "start": 138552, "total_time": 566, "useful": 167, "wall": 958}
{"be": 140917, "bundle": 0, "en": 140987, "end": 70, "laidout": 141069, "origin": 1796755306667, "painted": 163, "resources": 0, "rt": 140917, "runtime": 0, "start": 140917, "total_time": 683, "useful": 152, "wall": 941}
{"be": 143096, "bundle": 0, "en": 143189, "end": 93, "laidout": 143269, "origin": 1796755306667, "painted": 179, "resources": 0, "rt": 143096, "runtime": 0, "start": 143096, "total_time": 668, "useful": 173, "wall": 931}
{"be": 145120, "bundle": 0, "en": 145200, "end": 80, "laidout": 145285, "origin": 1796755306667, "painted": 176, "resources": 0, "rt": 145120, "runtime": 0, "start": 145120, "total_time": 545, "useful": 165, "wall": 827}
{"be": 146857, "bundle": 0, "en": 146946, "end": 89, "laidout": 147020, "origin": 1796755306667, "painted": 175, "resources": 0, "rt": 146857, "runtime": 0, "start": 146857, "total_time": 309, "useful": 163, "wall": 544}
{"be": 149119, "bundle": 0, "en": 149191, "end": 72, "laidout": 149269, "origin": 1796755306667, "painted": 159, "resources": 0, "rt": 149119, "runtime": 0, "start": 149119, "total_time": 646, "useful": 150, "wall": 904}
{"be": 151212, "bundle": 0, "en": 151310, "end": 98, "laidout": 151420, "origin": 1796755306667, "painted": 220, "resources": 0, "rt": 151212, "runtime": 0, "start": 151212, "total_time": 597, "useful": 208, "wall": 912}

Network check: [{"status": "200", "cold": "1101", "warm": "304", "bytes": "306466", "ms": "1225", "kbps": "2001", "resources_after": "0", "wall": "3829"}, {"status": "200", "cold": "1049", "warm": "276", "bytes": "306466", "ms": "1210", "kbps": "2026", "resources_after": "0", "wall": "3434"}, {"status": "200", "cold": "1060", "warm": "284", "bytes": "306466", "ms": "1192", "kbps": "2057", "resources_after": "0", "wall": "3686"}]

```
