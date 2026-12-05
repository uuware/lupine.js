Copied unchanged from react-native 0.88.1 (MIT, see LICENSE):

- `yoga/yoga`  <- `ReactCommon/yoga/yoga`: the flexbox layout engine
- `jsi/jsi`    <- `ReactCommon/jsi/jsi`: the C++ interface of Hermes (Android links `jsi.cpp` itself; the Apple Hermes already contains it)

Hermes itself is not in the repository: `bin/hermes.js` builds it from source (GitHub `facebook/hermes`, the newest stable tag, or `lupine-native hermes --update=<version>`), `bin/deps.js` downloads its compiler and, with `--hermes=prebuilt`, the libraries of Meta (Maven `hermes-ios`, `hermes-android`) and Microsoft (NuGet `Microsoft.JavaScript.Hermes`, chosen by the version of the bytecode). Which version a computer has: `lupine-native hermes`.

`miniaudio/miniaudio.h` is [miniaudio](https://github.com/mackron/miniaudio) 0.11.22, unchanged (public domain or MIT-0): audio devices and the wav / mp3 / flac decoders.
