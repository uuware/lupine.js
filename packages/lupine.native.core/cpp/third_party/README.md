Copied from react-native 0.88.1 (MIT, see LICENSE):

- `yoga/yoga`  <- `ReactCommon/yoga/yoga`: the flexbox layout engine, with one change in `algorithm/CalculateLayout.cpp` (marked `lupine:`): `minHeight`, `maxHeight` … in percent are parts of the parent, as in css, not of the parent's parent
- `jsi/jsi`    <- `ReactCommon/jsi/jsi`: the C++ interface of Hermes (Android links `jsi.cpp` itself; the Apple Hermes already contains it)

Hermes itself is not in the repository: `bin/hermes.js` builds it from source (GitHub `facebook/hermes`, the newest stable tag, or `lupine-native hermes --update=<version>`), `bin/deps.js` downloads its compiler and, with `--hermes=prebuilt`, the libraries of Meta (Maven `hermes-ios`, `hermes-android`) and Microsoft (NuGet `Microsoft.JavaScript.Hermes`, chosen by the version of the bytecode). Which version a computer has: `lupine-native hermes`.

`miniaudio/miniaudio.h` is [miniaudio](https://github.com/mackron/miniaudio) 0.11.22, unchanged (public domain or MIT-0): audio devices and the wav / mp3 / flac decoders.

`miniz/miniz.c`, `miniz/miniz.h` are [miniz](https://github.com/richgel999/miniz) 3.0.2, unchanged (MIT, see `miniz/LICENSE`): only its inflate and crc32 are built (`MINIZ_NO_DEFLATE_APIS` and others in CMakeLists.txt), for packs (`lupine/pack.cpp`).
