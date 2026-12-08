# SP2 measurement, run 48139846305 at `6a1e08a`

Copied from the job log of run 48139846305 (job 147738163533), workflow `sp2-try` on `app/st0-sp2-check` at `6a1e08a`, which never merges (`docs/plans/stage-0-sp2.md`). The run's artifact `sp2` holds the same; the session can't download artifacts (`docs/LIMITATIONS.md`), so this is the log's text, times stripped. Report: `docs/spikes/SP2.md`.

Emulator options as asked: as run 3 ("android-15-cold": API 35, `-memory 2048 -cores 2`; "android-12-2gb-cold": API 31, `-memory 2048 -cores 2`; both `--throttle`), but the app stopped before the caches drop, and each row records `cached_kb` (`Cached:` in `/proc/meminfo` after the drop). What took effect is on each `Device` and `Throttled` line.

```
INFO         | Increasing RAM size to 2560MB
[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label android-15-cold --throttle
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
## SP2: android-15-cold

Device: {"model": "sdk_gphone64_x86_64", "sdk": "35", "cores": "2", "memtotal": "MemTotal:        2532420 kB", "rooted_drop_caches": true, "avd": ["hw.cpu.ncore = 2", "hw.ramSize = 1536M"]}
APK 34756129 bytes; bundle 2278480 bytes; Home's total PSS 74897 kB

Throttled (netem on the runner's link): True

| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 2174/2532/2882 | 550/756/789 | 809 | 1680 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 1462/1532/1677 | 334/388/444 | 433 | 1179 | [0] |

Raw rows, B04-peu-d-offres:
{"be": 62285, "bundle": 0, "cached_kb": 759080, "en": 62673, "end": 388, "laidout": 62874, "origin": 1796758224393, "painted": 720, "resources": 0, "rt": 62285, "runtime": 0, "start": 62285, "total_time": 1795, "useful": 589, "wall": 2469}
{"be": 68421, "bundle": 0, "cached_kb": 815704, "en": 68939, "end": 518, "laidout": 69190, "origin": 1796758224393, "painted": 805, "resources": 0, "rt": 68421, "runtime": 0, "start": 68421, "total_time": 2460, "useful": 769, "wall": 2881}
{"be": 73937, "bundle": 0, "cached_kb": 810288, "en": 74481, "end": 544, "laidout": 74746, "origin": 1796758224393, "painted": 841, "resources": 0, "rt": 73937, "runtime": 0, "start": 73937, "total_time": 1935, "useful": 809, "wall": 2651}
{"be": 79822, "bundle": 0, "cached_kb": 832460, "en": 80230, "end": 408, "laidout": 80517, "origin": 1796758224393, "painted": 735, "resources": 0, "rt": 79822, "runtime": 0, "start": 79822, "total_time": 1433, "useful": 695, "wall": 2191}
{"be": 84820, "bundle": 0, "cached_kb": 826988, "en": 85133, "end": 313, "laidout": 85337, "origin": 1796758224393, "painted": 611, "resources": 0, "rt": 84820, "runtime": 0, "start": 84820, "total_time": 1509, "useful": 517, "wall": 2013}
{"be": 89720, "bundle": 0, "cached_kb": 860780, "en": 89990, "end": 270, "laidout": 90173, "origin": 1796758224393, "painted": 487, "resources": 0, "rt": 89720, "runtime": 0, "start": 89720, "total_time": 1623, "useful": 453, "wall": 2019}
{"be": 94972, "bundle": 0, "cached_kb": 846892, "en": 95241, "end": 269, "laidout": 95469, "origin": 1796758224393, "painted": 519, "resources": 0, "rt": 94972, "runtime": 0, "start": 94972, "total_time": 1473, "useful": 497, "wall": 2196}
{"be": 100747, "bundle": 0, "cached_kb": 844508, "en": 100901, "end": 154, "laidout": 101097, "origin": 1796758224393, "painted": 988, "resources": 0, "rt": 100747, "runtime": 0, "start": 100747, "total_time": 1521, "useful": 350, "wall": 2759}
{"be": 106256, "bundle": 0, "cached_kb": 874624, "en": 106499, "end": 243, "laidout": 106733, "origin": 1796758224393, "painted": 490, "resources": 0, "rt": 106256, "runtime": 0, "start": 106256, "total_time": 1641, "useful": 477, "wall": 2171}
{"be": 110964, "bundle": 0, "cached_kb": 874352, "en": 111287, "end": 323, "laidout": 111463, "origin": 1796758224393, "painted": 532, "resources": 0, "rt": 110964, "runtime": 0, "start": 110964, "total_time": 1453, "useful": 499, "wall": 2016}
{"be": 115759, "bundle": 0, "cached_kb": 867580, "en": 115999, "end": 240, "laidout": 116210, "origin": 1796758224393, "painted": 488, "resources": 0, "rt": 115759, "runtime": 0, "start": 115759, "total_time": 1449, "useful": 451, "wall": 1987}
{"be": 120275, "bundle": 0, "cached_kb": 838424, "en": 120620, "end": 345, "laidout": 120857, "origin": 1796758224393, "painted": 612, "resources": 0, "rt": 120275, "runtime": 0, "start": 120275, "total_time": 1267, "useful": 582, "wall": 1869}
{"be": 125326, "bundle": 0, "cached_kb": 906220, "en": 125899, "end": 573, "laidout": 126114, "origin": 1796758224393, "painted": 822, "resources": 0, "rt": 125326, "runtime": 0, "start": 125326, "total_time": 1892, "useful": 788, "wall": 2506}
{"be": 131619, "bundle": 0, "cached_kb": 897028, "en": 132069, "end": 450, "laidout": 132400, "origin": 1796758224393, "painted": 843, "resources": 0, "rt": 131619, "runtime": 0, "start": 131619, "total_time": 1858, "useful": 781, "wall": 2894}
{"be": 136618, "bundle": 0, "cached_kb": 903696, "en": 137164, "end": 546, "laidout": 137388, "origin": 1796758224393, "painted": 863, "resources": 0, "rt": 136618, "runtime": 0, "start": 136618, "total_time": 1227, "useful": 770, "wall": 2176}
{"be": 142369, "bundle": 0, "cached_kb": 857212, "en": 142817, "end": 448, "laidout": 143121, "origin": 1796758224393, "painted": 792, "resources": 0, "rt": 142369, "runtime": 0, "start": 142369, "total_time": 1600, "useful": 752, "wall": 2612}
{"be": 148130, "bundle": 0, "cached_kb": 859812, "en": 148374, "end": 244, "laidout": 148540, "origin": 1796758224393, "painted": 446, "resources": 0, "rt": 148130, "runtime": 0, "start": 148130, "total_time": 1372, "useful": 410, "wall": 2042}
{"be": 153237, "bundle": 0, "cached_kb": 908208, "en": 153424, "end": 187, "laidout": 153668, "origin": 1796758224393, "painted": 464, "resources": 0, "rt": 153237, "runtime": 0, "start": 153237, "total_time": 1583, "useful": 431, "wall": 2168}
{"be": 157733, "bundle": 0, "cached_kb": 984192, "en": 158122, "end": 389, "laidout": 158329, "origin": 1796758224393, "painted": 648, "resources": 0, "rt": 157733, "runtime": 0, "start": 157733, "total_time": 1136, "useful": 596, "wall": 1765}
{"be": 162155, "bundle": -1, "cached_kb": 952484, "en": 162285, "end": 129, "laidout": 162521, "origin": 1796758224393, "painted": 414, "resources": 0, "rt": 162155, "runtime": -1, "start": 162156, "total_time": 1266, "useful": 365, "wall": 1566}

Raw rows, B01-nouvel-invite:
{"be": 175156, "bundle": 0, "cached_kb": 883064, "en": 175372, "end": 216, "laidout": 175527, "origin": 1796758224393, "painted": 413, "resources": 0, "rt": 175156, "runtime": 0, "start": 175156, "total_time": 948, "useful": 371, "wall": 1279}
{"be": 179676, "bundle": 0, "cached_kb": 884444, "en": 179937, "end": 261, "laidout": 180056, "origin": 1796758224393, "painted": 742, "resources": 0, "rt": 179676, "runtime": 0, "start": 179676, "total_time": 1495, "useful": 380, "wall": 2030}
{"be": 183656, "bundle": 0, "cached_kb": 861216, "en": 183938, "end": 282, "laidout": 184069, "origin": 1796758224393, "painted": 429, "resources": 0, "rt": 183656, "runtime": 0, "start": 183656, "total_time": 1174, "useful": 413, "wall": 1567}
{"be": 187727, "bundle": 0, "cached_kb": 863012, "en": 188112, "end": 385, "laidout": 188269, "origin": 1796758224393, "painted": 549, "resources": 0, "rt": 187727, "runtime": 0, "start": 187727, "total_time": 1085, "useful": 542, "wall": 1490}
{"be": 192353, "bundle": 0, "cached_kb": 863588, "en": 192618, "end": 265, "laidout": 192787, "origin": 1796758224393, "painted": 446, "resources": 0, "rt": 192353, "runtime": 0, "start": 192353, "total_time": 1210, "useful": 434, "wall": 1617}
{"be": 195948, "bundle": 0, "cached_kb": 863140, "en": 196103, "end": 155, "laidout": 196201, "origin": 1796758224393, "painted": 264, "resources": 0, "rt": 195948, "runtime": 0, "start": 195948, "total_time": 1174, "useful": 253, "wall": 1474}
{"be": 199828, "bundle": 0, "cached_kb": 863112, "en": 199965, "end": 137, "laidout": 200050, "origin": 1796758224393, "painted": 234, "resources": 0, "rt": 199828, "runtime": 0, "start": 199828, "total_time": 1067, "useful": 222, "wall": 1363}
{"be": 203300, "bundle": 0, "cached_kb": 863252, "en": 203509, "end": 209, "laidout": 203621, "origin": 1796758224393, "painted": 329, "resources": 0, "rt": 203300, "runtime": 0, "start": 203300, "total_time": 1063, "useful": 321, "wall": 1277}
{"be": 206652, "bundle": 0, "cached_kb": 863336, "en": 206811, "end": 159, "laidout": 206956, "origin": 1796758224393, "painted": 309, "resources": 0, "rt": 206652, "runtime": 0, "start": 206652, "total_time": 1080, "useful": 304, "wall": 1312}
{"be": 210154, "bundle": 0, "cached_kb": 863176, "en": 210363, "end": 209, "laidout": 210455, "origin": 1796758224393, "painted": 307, "resources": 0, "rt": 210154, "runtime": 0, "start": 210154, "total_time": 862, "useful": 301, "wall": 1160}
{"be": 214004, "bundle": 0, "cached_kb": 863616, "en": 214196, "end": 192, "laidout": 214290, "origin": 1796758224393, "painted": 296, "resources": 0, "rt": 214004, "runtime": 0, "start": 214004, "total_time": 1344, "useful": 286, "wall": 1611}
{"be": 217837, "bundle": 0, "cached_kb": 863804, "en": 218118, "end": 281, "laidout": 218205, "origin": 1796758224393, "painted": 372, "resources": 0, "rt": 217837, "runtime": 0, "start": 217837, "total_time": 1095, "useful": 368, "wall": 1344}
{"be": 222322, "bundle": 0, "cached_kb": 864076, "en": 222543, "end": 221, "laidout": 222654, "origin": 1796758224393, "painted": 338, "resources": 0, "rt": 222322, "runtime": 0, "start": 222322, "total_time": 1182, "useful": 332, "wall": 1487}
{"be": 225537, "bundle": -1, "cached_kb": 864348, "en": 225885, "end": 347, "laidout": 225977, "origin": 1796758224393, "painted": 477, "resources": 0, "rt": 225538, "runtime": 0, "start": 225538, "total_time": 1092, "useful": 439, "wall": 1461}
{"be": 229672, "bundle": 0, "cached_kb": 864576, "en": 229972, "end": 300, "laidout": 230082, "origin": 1796758224393, "painted": 771, "resources": 0, "rt": 229672, "runtime": 0, "start": 229672, "total_time": 916, "useful": 410, "wall": 1658}
{"be": 233428, "bundle": 0, "cached_kb": 864108, "en": 233667, "end": 239, "laidout": 233767, "origin": 1796758224393, "painted": 352, "resources": 0, "rt": 233428, "runtime": 0, "start": 233428, "total_time": 1255, "useful": 339, "wall": 1521}
{"be": 237004, "bundle": 0, "cached_kb": 864372, "en": 237213, "end": 209, "laidout": 237339, "origin": 1796758224393, "painted": 343, "resources": 0, "rt": 237004, "runtime": 0, "start": 237004, "total_time": 1144, "useful": 335, "wall": 1417}
{"be": 240806, "bundle": 0, "cached_kb": 864372, "en": 240995, "end": 189, "laidout": 241088, "origin": 1796758224393, "painted": 311, "resources": 0, "rt": 240806, "runtime": 0, "start": 240806, "total_time": 1031, "useful": 282, "wall": 1397}
{"be": 244964, "bundle": 0, "cached_kb": 864312, "en": 245176, "end": 212, "laidout": 245286, "origin": 1796758224393, "painted": 333, "resources": 0, "rt": 244964, "runtime": 0, "start": 244964, "total_time": 1178, "useful": 322, "wall": 1462}
{"be": 248572, "bundle": 0, "cached_kb": 864872, "en": 248773, "end": 201, "laidout": 248868, "origin": 1796758224393, "painted": 306, "resources": 0, "rt": 248572, "runtime": 0, "start": 248572, "total_time": 883, "useful": 296, "wall": 1124}

Network check: [{"status": "200", "cold": "1478", "warm": "255", "bytes": "306466", "ms": "1437", "kbps": "1706", "resources_after": "0", "wall": "4587"}, {"status": "200", "cold": "1066", "warm": "260", "bytes": "306466", "ms": "1197", "kbps": "2048", "resources_after": "0", "wall": "4300"}, {"status": "200", "cold": "1178", "warm": "384", "bytes": "306466", "ms": "1188", "kbps": "2064", "resources_after": "0", "wall": "4074"}]

[command]/usr/bin/sh -c python3 tools/ci/sp2_steps.py --apk "$RUNNER_TEMP/app/app.apk" --out "$RUNNER_TEMP/sp2" --label android-12-2gb-cold --throttle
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
## SP2: android-12-2gb-cold

Device: {"model": "sdk_gphone64_x86_64", "sdk": "31", "cores": "2", "memtotal": "MemTotal:        2015572 kB", "rooted_drop_caches": true, "avd": ["hw.cpu.ncore = 2", "hw.ramSize = 1536M"]}
APK 34756129 bytes; bundle 2278480 bytes; Home's total PSS 74563 kB

Throttled (netem on the runner's link): True

| State | runs | tap to painted p50/p75/p95 ms | useful p50/p75/p95 (since RN start) | painted p75 | am TotalTime p75 | resources |
|---|---|---|---|---|---|---|
| B04-peu-d-offres | 20 (failed 0) | 1617/1864/2150 | 404/508/555 | 553 | 993 | [0] |
| B01-nouvel-invite | 20 (failed 0) | 1210/1436/1865 | 207/240/349 | 472 | 771 | [0] |

Raw rows, B04-peu-d-offres:
{"be": 77213, "bundle": 0, "cached_kb": 610252, "en": 77488, "end": 275, "laidout": 77734, "origin": 1796758552465, "painted": 586, "resources": 0, "rt": 77213, "runtime": 0, "start": 77213, "total_time": 951, "useful": 521, "wall": 1937}
{"be": 81295, "bundle": 0, "cached_kb": 652072, "en": 81625, "end": 330, "laidout": 81953, "origin": 1796758552465, "painted": 1157, "resources": 0, "rt": 81295, "runtime": 0, "start": 81295, "total_time": 1330, "useful": 658, "wall": 2747}
{"be": 85576, "bundle": -1, "cached_kb": 595064, "en": 85787, "end": 210, "laidout": 85994, "origin": 1796758552465, "painted": 451, "resources": 0, "rt": 85577, "runtime": 0, "start": 85577, "total_time": 978, "useful": 417, "wall": 1714}
{"be": 88826, "bundle": 0, "cached_kb": 582680, "en": 89002, "end": 176, "laidout": 89094, "origin": 1796758552465, "painted": 293, "resources": 0, "rt": 88826, "runtime": 0, "start": 88826, "total_time": 813, "useful": 268, "wall": 1297}
{"be": 92260, "bundle": 0, "cached_kb": 590452, "en": 92418, "end": 158, "laidout": 92650, "origin": 1796758552465, "painted": 492, "resources": 0, "rt": 92260, "runtime": 0, "start": 92260, "total_time": 1044, "useful": 390, "wall": 1862}
{"be": 95588, "bundle": 0, "cached_kb": 586404, "en": 95786, "end": 198, "laidout": 95921, "origin": 1796758552465, "painted": 360, "resources": 0, "rt": 95588, "runtime": 0, "start": 95588, "total_time": 886, "useful": 333, "wall": 1484}
{"be": 98614, "bundle": 0, "cached_kb": 587812, "en": 98832, "end": 218, "laidout": 99031, "origin": 1796758552465, "painted": 451, "resources": 0, "rt": 98614, "runtime": 0, "start": 98614, "total_time": 786, "useful": 417, "wall": 1463}
{"be": 102129, "bundle": 0, "cached_kb": 587124, "en": 102376, "end": 247, "laidout": 102636, "origin": 1796758552465, "painted": 972, "resources": 0, "rt": 102129, "runtime": 0, "start": 102129, "total_time": 928, "useful": 507, "wall": 2119}
{"be": 106224, "bundle": 0, "cached_kb": 637568, "en": 106382, "end": 158, "laidout": 106490, "origin": 1796758552465, "painted": 364, "resources": 0, "rt": 106224, "runtime": 0, "start": 106224, "total_time": 1005, "useful": 266, "wall": 1603}
{"be": 109430, "bundle": 0, "cached_kb": 655744, "en": 109774, "end": 344, "laidout": 109976, "origin": 1796758552465, "painted": 608, "resources": 0, "rt": 109430, "runtime": 0, "start": 109430, "total_time": 964, "useful": 546, "wall": 1780}
{"be": 113323, "bundle": 0, "cached_kb": 613688, "en": 113483, "end": 160, "laidout": 113635, "origin": 1796758552465, "painted": 398, "resources": 0, "rt": 113323, "runtime": 0, "start": 113323, "total_time": 903, "useful": 312, "wall": 1544}
{"be": 116542, "bundle": 0, "cached_kb": 568512, "en": 116768, "end": 226, "laidout": 116931, "origin": 1796758552465, "painted": 452, "resources": 0, "rt": 116542, "runtime": 0, "start": 116542, "total_time": 813, "useful": 389, "wall": 1483}
{"be": 120116, "bundle": 0, "cached_kb": 653388, "en": 120362, "end": 246, "laidout": 120476, "origin": 1796758552465, "painted": 388, "resources": 0, "rt": 120116, "runtime": 0, "start": 120116, "total_time": 1002, "useful": 360, "wall": 1631}
{"be": 123324, "bundle": 0, "cached_kb": 644716, "en": 123588, "end": 264, "laidout": 123837, "origin": 1796758552465, "painted": 542, "resources": 0, "rt": 123324, "runtime": 0, "start": 123324, "total_time": 990, "useful": 513, "wall": 1694}
{"be": 127175, "bundle": 0, "cached_kb": 617932, "en": 127477, "end": 302, "laidout": 127656, "origin": 1796758552465, "painted": 527, "resources": 0, "rt": 127175, "runtime": 0, "start": 127175, "total_time": 1069, "useful": 481, "wall": 1868}
{"be": 130958, "bundle": 0, "cached_kb": 639276, "en": 131129, "end": 171, "laidout": 131257, "origin": 1796758552465, "painted": 329, "resources": 0, "rt": 130958, "runtime": 0, "start": 130958, "total_time": 962, "useful": 299, "wall": 1597}
{"be": 133934, "bundle": 0, "cached_kb": 669172, "en": 134232, "end": 298, "laidout": 134417, "origin": 1796758552465, "painted": 531, "resources": 0, "rt": 133934, "runtime": 0, "start": 133934, "total_time": 802, "useful": 483, "wall": 1532}
{"be": 137467, "bundle": 0, "cached_kb": 637016, "en": 137750, "end": 283, "laidout": 138017, "origin": 1796758552465, "painted": 897, "resources": 0, "rt": 137467, "runtime": 0, "start": 137467, "total_time": 780, "useful": 550, "wall": 1930}
{"be": 141005, "bundle": 0, "cached_kb": 635180, "en": 141257, "end": 252, "laidout": 141394, "origin": 1796758552465, "painted": 441, "resources": 0, "rt": 141005, "runtime": 0, "start": 141005, "total_time": 760, "useful": 389, "wall": 1429}
{"be": 144309, "bundle": 0, "cached_kb": 644108, "en": 144477, "end": 168, "laidout": 144624, "origin": 1796758552465, "painted": 348, "resources": 0, "rt": 144309, "runtime": 0, "start": 144309, "total_time": 861, "useful": 315, "wall": 1484}

Raw rows, B01-nouvel-invite:
{"be": 155072, "bundle": 0, "cached_kb": 561376, "en": 155278, "end": 206, "laidout": 155409, "origin": 1796758552465, "painted": 679, "resources": 0, "rt": 155072, "runtime": 0, "start": 155072, "total_time": 929, "useful": 337, "wall": 1861}
{"be": 158618, "bundle": 0, "cached_kb": 605544, "en": 158764, "end": 146, "laidout": 158891, "origin": 1796758552465, "painted": 605, "resources": 0, "rt": 158618, "runtime": 0, "start": 158618, "total_time": 930, "useful": 273, "wall": 1751}
{"be": 161660, "bundle": 0, "cached_kb": 604592, "en": 161755, "end": 95, "laidout": 161865, "origin": 1796758552465, "painted": 403, "resources": 0, "rt": 161660, "runtime": 0, "start": 161660, "total_time": 609, "useful": 205, "wall": 1224}
{"be": 164548, "bundle": 0, "cached_kb": 604896, "en": 164647, "end": 99, "laidout": 164755, "origin": 1796758552465, "painted": 220, "resources": 0, "rt": 164548, "runtime": 0, "start": 164548, "total_time": 676, "useful": 207, "wall": 1070}
{"be": 167473, "bundle": 0, "cached_kb": 559764, "en": 167653, "end": 180, "laidout": 167772, "origin": 1796758552465, "painted": 688, "resources": 0, "rt": 167473, "runtime": 0, "start": 167473, "total_time": 710, "useful": 299, "wall": 1652}
{"be": 171465, "bundle": -4, "cached_kb": 602940, "en": 171798, "end": 329, "laidout": 172037, "origin": 1796758552465, "painted": 602, "resources": 0, "rt": 171469, "runtime": 0, "start": 171469, "total_time": 1106, "useful": 568, "wall": 1939}
{"be": 174811, "bundle": -1, "cached_kb": 602620, "en": 174916, "end": 104, "laidout": 174996, "origin": 1796758552465, "painted": 440, "resources": 0, "rt": 174812, "runtime": 0, "start": 174812, "total_time": 806, "useful": 184, "wall": 1423}
{"be": 177757, "bundle": 0, "cached_kb": 602492, "en": 177873, "end": 116, "laidout": 177987, "origin": 1796758552465, "painted": 468, "resources": 0, "rt": 177757, "runtime": 0, "start": 177757, "total_time": 720, "useful": 230, "wall": 1338}
{"be": 180469, "bundle": 0, "cached_kb": 605884, "en": 180574, "end": 105, "laidout": 180689, "origin": 1796758552465, "painted": 232, "resources": 0, "rt": 180469, "runtime": 0, "start": 180469, "total_time": 597, "useful": 220, "wall": 1002}
{"be": 183306, "bundle": 0, "cached_kb": 607160, "en": 183393, "end": 87, "laidout": 183489, "origin": 1796758552465, "painted": 198, "resources": 0, "rt": 183306, "runtime": 0, "start": 183306, "total_time": 649, "useful": 183, "wall": 1063}
{"be": 186058, "bundle": -1, "cached_kb": 604912, "en": 186156, "end": 97, "laidout": 186273, "origin": 1796758552465, "painted": 431, "resources": 0, "rt": 186059, "runtime": 0, "start": 186059, "total_time": 669, "useful": 214, "wall": 1266}
{"be": 188924, "bundle": 0, "cached_kb": 604824, "en": 189025, "end": 101, "laidout": 189193, "origin": 1796758552465, "painted": 456, "resources": 0, "rt": 188924, "runtime": 0, "start": 188924, "total_time": 722, "useful": 269, "wall": 1325}
{"be": 191887, "bundle": 0, "cached_kb": 605152, "en": 192010, "end": 123, "laidout": 192095, "origin": 1796758552465, "painted": 212, "resources": 0, "rt": 191887, "runtime": 0, "start": 191887, "total_time": 732, "useful": 208, "wall": 1195}
{"be": 194541, "bundle": 0, "cached_kb": 569172, "en": 194632, "end": 91, "laidout": 194745, "origin": 1796758552465, "painted": 251, "resources": 0, "rt": 194541, "runtime": 0, "start": 194541, "total_time": 574, "useful": 204, "wall": 1011}
{"be": 197372, "bundle": 0, "cached_kb": 538668, "en": 197475, "end": 103, "laidout": 197578, "origin": 1796758552465, "painted": 214, "resources": 0, "rt": 197372, "runtime": 0, "start": 197372, "total_time": 652, "useful": 206, "wall": 1065}
{"be": 200085, "bundle": -3, "cached_kb": 538804, "en": 200191, "end": 103, "laidout": 200295, "origin": 1796758552465, "painted": 214, "resources": 0, "rt": 200088, "runtime": 0, "start": 200088, "total_time": 630, "useful": 207, "wall": 1030}
{"be": 202908, "bundle": 0, "cached_kb": 540388, "en": 203005, "end": 97, "laidout": 203104, "origin": 1796758552465, "painted": 212, "resources": 0, "rt": 202908, "runtime": 0, "start": 202908, "total_time": 627, "useful": 196, "wall": 1006}
{"be": 205495, "bundle": 0, "cached_kb": 541224, "en": 205586, "end": 91, "laidout": 205657, "origin": 1796758552465, "painted": 177, "resources": 0, "rt": 205495, "runtime": 0, "start": 205495, "total_time": 550, "useful": 162, "wall": 852}
{"be": 208181, "bundle": 0, "cached_kb": 542300, "en": 208270, "end": 89, "laidout": 208361, "origin": 1796758552465, "painted": 192, "resources": 0, "rt": 208181, "runtime": 0, "start": 208181, "total_time": 761, "useful": 180, "wall": 1117}
{"be": 211132, "bundle": 0, "cached_kb": 541412, "en": 211223, "end": 91, "laidout": 211329, "origin": 1796758552465, "painted": 486, "resources": 0, "rt": 211132, "runtime": 0, "start": 211132, "total_time": 800, "useful": 197, "wall": 1474}

Network check: [{"status": "200", "cold": "1009", "warm": "226", "bytes": "306466", "ms": "826", "kbps": "2968", "resources_after": "0", "wall": "3023"}, {"status": "200", "cold": "1034", "warm": "223", "bytes": "306466", "ms": "1173", "kbps": "2090", "resources_after": "0", "wall": "3670"}, {"status": "200", "cold": "1002", "warm": "235", "bytes": "306466", "ms": "1186", "kbps": "2067", "resources_after": "0", "wall": "3493"}]

```
