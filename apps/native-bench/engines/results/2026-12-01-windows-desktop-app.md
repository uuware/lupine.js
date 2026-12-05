# a desktop app, 2026-12-01 10:02 UTC

Mac: Intel(R) Core(TM) i7-1068NG7 CPU @ 2.30GHz, load 6.8 13.4 18.3; Windows 11 in Parallels; 10 starts of each in turns; median (smallest - largest)

| | dll | static | quickjs |
| --- | --- | --- | --- |
| exe, MB | 10.5 | 12.6 | 11.3 |
| dll of the engine, MB | 6.9 | 0.0 | 0.0 |
| both, MB | 17.4 | 12.6 | 11.3 |
| bytecode (in the exe), MB | 0.8 | 0.8 | 0.5 |
| window shown after, ms | 291 (261 - 1786) | 247 (214 - 422) | 275 (228 - 513) |
| private memory after 5 s, MB | 48.2 (45.1 - 67.9) | 46.7 (45.2 - 68.8) | 50.1 (28.9 - 52.5) |
| working set after 5 s, MB | 84.5 (62.6 - 101.6) | 82.3 (79.7 - 102.2) | 95.0 (78.4 - 97.1) |
| CPU in 5 s, ms | 562 (203 - 938) | 328 (234 - 688) | 578 (203 - 797) |

## Tests, dll

- RESULT 0 failed

## Tests, static

- RESULT 0 failed

## Tests, quickjs

- RESULT 0 failed

## 说明

- 内存：每种版本都有几次启动多约 21 MB（图形部分，与引擎无关），QuickJS 的中位数正好落在那一边。不算这些：dll 约 47 MB，static 约 46 MB，QuickJS 约 30 MB；同一天稍早的一次（每种 10 次，没有这种情况）：static 43.5 - 46.2，QuickJS 26.8 - 29.0。
- 窗口出现：三种差不多，差别在波动之内。每种的第一次启动最慢（文件还没有在缓存里），dll 那次 1786 ms。
- CPU 5 秒：波动很大（200 - 900 ms），不能比较。
- 大小：static 比 dll 一共小 4.8 MB（exe 大 2.1 MB，但没有 6.9 MB 的 dll）。不含 ffmpeg（27 MB）。
- 测试：三种的功能测试都是 0 failed。


Every start: {"dll":[{"shown":1786,"private":45.1,"workingSet":62.6,"cpu":922},{"shown":292,"private":66.5,"workingSet":101.4,"cpu":938},{"shown":280,"private":47.3,"workingSet":83.8,"cpu":281},{"shown":298,"private":66.4,"workingSet":101,"cpu":719},{"shown":272,"private":47.4,"workingSet":83.8,"cpu":297},{"shown":269,"private":67.9,"workingSet":101.6,"cpu":578},{"shown":293,"private":67,"workingSet":101.4,"cpu":562},{"shown":291,"private":47.3,"workingSet":83.7,"cpu":375},{"shown":289,"private":48.2,"workingSet":84.5,"cpu":297},{"shown":261,"private":46.6,"workingSet":82.5,"cpu":203}],"static":[{"shown":422,"private":45.2,"workingSet":79.7,"cpu":312},{"shown":254,"private":64.6,"workingSet":98.5,"cpu":688},{"shown":229,"private":65.6,"workingSet":99.2,"cpu":609},{"shown":364,"private":46,"workingSet":81.7,"cpu":266},{"shown":245,"private":46.2,"workingSet":81.8,"cpu":234},{"shown":214,"private":46.1,"workingSet":81.7,"cpu":250},{"shown":246,"private":46.3,"workingSet":81.8,"cpu":312},{"shown":233,"private":52.6,"workingSet":90.1,"cpu":375},{"shown":247,"private":68.8,"workingSet":102.2,"cpu":531},{"shown":329,"private":46.7,"workingSet":82.3,"cpu":328}],"quickjs":[{"shown":513,"private":28.9,"workingSet":78.4,"cpu":312},{"shown":260,"private":29.8,"workingSet":79.3,"cpu":391},{"shown":280,"private":52.1,"workingSet":96.8,"cpu":578},{"shown":275,"private":51.6,"workingSet":96.8,"cpu":594},{"shown":236,"private":50.1,"workingSet":95,"cpu":625},{"shown":280,"private":52.5,"workingSet":97.1,"cpu":703},{"shown":228,"private":52.1,"workingSet":96.7,"cpu":797},{"shown":269,"private":29.8,"workingSet":79.2,"cpu":266},{"shown":256,"private":29.9,"workingSet":79.4,"cpu":203},{"shown":277,"private":30,"workingSet":79.4,"cpu":234}]}
