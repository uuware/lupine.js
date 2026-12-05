# JS 引擎的比较

比较 Windows 版的三种引擎：`dll`（`--hermes=prebuilt`，微软的 `hermes.dll`）、`static`（默认，从源码编译，链接在 exe 里）、`quickjs`。结果在 `results`，文件名是日期、平台、应用。以后换引擎版本、改回收策略时，用同样的脚本再测一次来比较。

## windows.js：一个应用的大小、启动、内存、测试

在 Mac 上运行，需要 Parallels 里的 Windows，见文档“测试”一页。

```bash
node apps/native-bench/engines/windows.js --app=<应用的文件夹>
```

| 选项 | |
| --- | --- |
| `--vm="Windows 11"` | 虚拟机的名字 |
| `--variants=dll,static` | 只测其中几种 |
| `--starts=10` | 每种启动几次；三种轮流启动，所以别的程序的影响是一样的 |
| `--name=<名字>` | 结果里的名字（默认是应用的名字；私有应用用别的） |
| `--no-build` `--no-tests` | 不重新编译；不运行应用的测试 |

- 都是 `--release --one-file`，包名加 `.bench`，不碰正式应用的数据。
- “窗口出现”：从创建进程到窗口可见。窗口在第一次布局之后才显示，并且马上绘制。
- 内存、CPU：启动 5 秒后，`launch.c` 读自己启动的进程。
- `static` 比 `dll` 小，不只是因为链接：它不带编译器（不能 `eval` 源码）、调试器、Intl 和 Node-API，并且按体积优化（MinSizeRel）；链接时没用到的代码也会去掉。`dll` 是完整的引擎，按速度优化。

测之前让 Mac 和虚拟机都安静下来（`uptime` 的负载在 5 以下），不然差别在 20 % 以内的都不能算数。

## plain：只有引擎

`bench.js` 每一项是同样的工作量，输出毫秒。Hermes 用各平台的 `hermes -b bench.hbc`，QuickJS 用 `qrun.c`（把它和 `.deps/quickjs/quickjs-amalgam.c` 一起编译）。

## gc：QuickJS 的垃圾回收

`cpp/quickjs/slices.c` 的压力测试：许多活的对象，每帧产生约 5000 个带循环引用的对象，同时检查活的对象是否完好。

```bash
Q=packages/lupine.native.core
F="-I$Q/cpp/quickjs -I$Q/.deps/quickjs -funsigned-char -w"
cc -O2 -DNDEBUG $F apps/native-bench/engines/gc/gc.c $Q/cpp/quickjs/slices.c -o /tmp/gc
/tmp/gc 2 0 400000 2000      # 方式 2：QuickJS 自带的，一次查全部
/tmp/gc 4 0 400000 2000      # 方式 4：分片，和 engine_quickjs.cpp 的策略相同（改策略时两处一起改）
cc -O1 -g -fsanitize=address,undefined $F apps/native-bench/engines/gc/gc.c $Q/cpp/quickjs/slices.c -o /tmp/gc-asan
/tmp/gc-asan 1 3000 4000 120 # 方式 1：每帧一片，固定大小；看有没有内存错误
```

参数：方式、每片的对象数、活的对象数、帧数。时间是线程的 CPU 时间。
