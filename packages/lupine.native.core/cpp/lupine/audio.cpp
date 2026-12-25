// audio.*: the part of the Web Audio API that src/audio.ts exposes, mixed here in blocks of 128 stereo frames.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstring>
#include <numeric>
#include <set>
#include <stdexcept>
#include <thread>
#include <unordered_map>

#if defined(__ANDROID__)
#include <dlfcn.h>
#endif

#include "miniaudio.h"
#include "modules.h"

#if defined(__OHOS__)
ma_result lupineOhosAudio(ma_context*, const ma_context_config*, ma_backend_callbacks*);
#endif

namespace lupine {
namespace {

constexpr int kBlock = 128;
constexpr float kPi = 3.14159265358979f;
constexpr double kPiD = 3.14159265358979323846;

struct Buffer {
  int rate = 44100;
  size_t frames = 0;
  std::vector<std::vector<float>> data; // per channel
};
using BufferRef = std::shared_ptr<Buffer>;

struct Node;

struct Param {
  struct Event {
    enum Kind { Set, Linear, Exp, Target } kind;
    double time;
    float value;
    double constant;
  };
  float value = 0;
  std::vector<Event> events; // by time
  std::vector<Node*> inputs;
  float values[kBlock];
  bool constant = true;

  void insert(Event e) {
    auto it = std::upper_bound(events.begin(), events.end(), e.time, [](double t, const Event& x) { return t < x.time; });
    events.insert(it, e);
  }
  // after the values of the past are done with, `value` is where the next event starts from
  double from = 0;

  float at(double t) {
    while (!events.empty()) {
      Event& e = events.front();
      if (e.kind == Event::Linear || e.kind == Event::Exp) {
        if (t < e.time) {
          const double span = e.time - from;
          const double k = span > 0 ? std::min(1.0, std::max(0.0, (t - from) / span)) : 1;
          if (e.kind == Event::Linear) return static_cast<float>(value + (e.value - value) * k);
          if (value <= 0 || e.value <= 0) return value;
          return static_cast<float>(value * std::pow(e.value / value, k));
        }
      } else if (t < e.time) {
        return value;
      } else if (e.kind == Event::Target) {
        const double end = events.size() > 1 ? events[1].time : INFINITY;
        const bool ramp = events.size() > 1 && events[1].kind != Event::Set && events[1].kind != Event::Target;
        const double until = std::min(t, end);
        const float v = e.constant > 0 ? static_cast<float>(e.value + (value - e.value) * std::exp(-(until - e.time) / e.constant)) : e.value;
        if (t < end && !ramp) {
          if (std::fabs(v - e.value) > 1e-6f) return v;
          value = e.value;
          from = t;
          events.erase(events.begin());
          continue;
        }
        value = v;
        from = until;
        events.erase(events.begin());
        continue;
      }
      value = e.value;
      from = e.time;
      events.erase(events.begin());
    }
    return value;
  }

  // `values` from time t on, a stretch between two events at once
  void fill(double t, double step) {
    for (int i = 0; i < kBlock;) {
      const double now = t + i * step;
      const float v = at(now);
      const Event* e = events.empty() ? nullptr : &events.front();
      const bool target = e && e->kind == Event::Target && e->time <= now;
      const double end = !e ? INFINITY : target ? (events.size() > 1 ? events[1].time : INFINITY) : e->time;
      const int until = end >= now + (kBlock - i) * step ? kBlock : std::max(i + 1, std::min(kBlock, i + static_cast<int>(std::ceil((end - now) / step - 1e-9))));
      values[i] = v;
      if (target && e->constant > 0) {
        const float k = static_cast<float>(std::exp(-step / e->constant));
        for (float d = v - e->value; ++i < until;) values[i] = e->value + (d *= k);
      } else if (e && e->kind == Event::Linear && end > from) {
        const float d = static_cast<float>((e->value - value) * (step / (end - from)));
        for (int first = i; ++i < until;) values[i] = v + d * static_cast<float>(i - first);
      } else if (e && e->kind == Event::Exp && end > from && value > 0 && e->value > 0) {
        const double k = std::pow(static_cast<double>(e->value) / value, step / (end - from));
        for (double x = v; ++i < until;) values[i] = static_cast<float>(x *= k);
      } else {
        while (++i < until) values[i] = v;
      }
    }
  }

};

enum class Type { Destination, Gain, Source, Oscillator, Biquad, Panner, Shaper, Convolver, Compressor, Delay };

struct Node {
  int id = 0;
  Type type = Type::Gain;
  bool orphan = false; // JS has dropped it
  uint64_t rendered = 0;
  std::vector<Node*> inputs;
  std::vector<std::pair<Node*, int>> outputs; // with the parameter, or -1
  std::vector<Param> params;
  float out[2][kBlock] = {};
  bool silent = true;
  bool mono = true; // both channels are the same one: it counts for the panner

  // sources
  BufferRef buffer;
  bool loop = false, started = false, finished = false, pitchCorrection = false;
  double loopStart = 0, loopEnd = 0, when = 0, stopAt = INFINITY, offset = 0, duration = INFINITY, position = 0, played = 0;
  double phase = 0;
  int wave = 0; // sine square sawtooth triangle
  // pitch correction: overlapping grains
  std::vector<float> grain[2];
  size_t grainAt = 0;
  double grainSource = -1;

  // filters
  int filter = 0;
  float z[2][2] = {};
  float coef[5] = {1, 0, 0, 0, 0};
  double made[5] = {-1, -1, -1, -1, -1}; // what `coef` was made from
  std::vector<float> curve;
  std::vector<float> line[2]; // delay
  size_t lineAt = 0;
  float envelope = 0; // compressor
  size_t quiet = 0;   // frames since something went in
  struct Conv;
  std::shared_ptr<Conv> conv;

  bool isSource() const { return type == Type::Source || type == Type::Oscillator; }
};

// In place, size 2048; the inverse isn't scaled.
class Fft {
 public:
  static constexpr size_t kSize = 2048;
  Fft() {
    for (size_t i = 0, j = 0; i < kSize; i++) {
      reversed_[i] = static_cast<uint16_t>(j);
      size_t bit = kSize >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
    }
    // those of a stage one after another
    for (size_t half = 1; half < kSize; half *= 2)
      for (size_t k = 0; k < half; k++) {
        const double w = kPiD * static_cast<double>(k) / static_cast<double>(half);
        cos_[half + k] = static_cast<float>(std::cos(w));
        sin_[half + k] = static_cast<float>(std::sin(w));
      }
  }
  void run(float* re, float* im, bool inverse) const {
    for (size_t i = 0; i < kSize; i++)
      if (reversed_[i] > i) {
        std::swap(re[i], re[reversed_[i]]);
        std::swap(im[i], im[reversed_[i]]);
      }
    if (inverse) std::swap(re, im); // the same, with the parts exchanged
    for (size_t at = 0; at < kSize; at += 2) {
      const float x = re[at + 1], y = im[at + 1];
      re[at + 1] = re[at] - x;
      im[at + 1] = im[at] - y;
      re[at] += x;
      im[at] += y;
    }
    for (size_t half = 2; half < kSize; half *= 2)
      for (size_t at = 0; at < kSize; at += half * 2) stage(re + at, im + at, re + at + half, im + at + half, cos_ + half, sin_ + half, half);
  }

 private:
  static void stage(float* __restrict ar, float* __restrict ai, float* __restrict br, float* __restrict bi, const float* __restrict c, const float* __restrict s, size_t n) {
    for (size_t k = 0; k < n; k++) {
      const float x = br[k] * c[k] + bi[k] * s[k], y = bi[k] * c[k] - br[k] * s[k];
      br[k] = ar[k] - x;
      bi[k] = ai[k] - y;
      ar[k] += x;
      ai[k] += y;
    }
  }
  uint16_t reversed_[kSize];
  float cos_[kSize], sin_[kSize];
};

// Partitioned convolution, in parts of 1024 frames (it is meant for reverb: it is late by a part and two blocks). The work
// is spread: a part goes to its spectrum in the first block after it, comes back in the second one, and the other blocks
// prepare what the older parts add to the next one.
struct Node::Conv {
  static constexpr size_t kPart = 1024, kSize = Fft::kSize, kBins = kPart + 1, kBlocks = kPart / kBlock;
  struct Spectrum {
    std::vector<float> re, im; // a row of kBins for each part
    explicit Spectrum(size_t parts) : re(parts * kBins), im(parts * kBins) {}
  };
  size_t parts, filled = 0, head = 0;
  std::vector<Spectrum> ir, history, sum; // per channel
  std::vector<float> zr, zi;              // what comes in, left and right
  std::vector<float> wr, wi;              // the part that is being worked on
  std::vector<float> yr, yi;
  std::vector<float> out[2], overlap[2];

  static const Fft& fft() {
    static const Fft f;
    return f;
  }

  Conv(const Buffer& b, bool normalize) : zr(kPart), zi(kPart), wr(kSize), wi(kSize), yr(kSize), yi(kSize) {
    double power = 0;
    for (auto& ch : b.data)
      for (float x : ch) power += x * x;
    power = std::sqrt(power / std::max<size_t>(1, b.data.size() * b.frames));
    const float scale = normalize ? static_cast<float>(0.00125 / std::max(0.000125, power)) : 1;
    parts = std::max<size_t>(1, (b.frames + kPart - 1) / kPart);
    for (int c = 0; c < 2; c++) {
      ir.emplace_back(parts);
      history.emplace_back(parts);
      sum.emplace_back(1);
      out[c].assign(kPart, 0);
      overlap[c].assign(kPart, 0);
      const auto& src = b.data[std::min<size_t>(c, b.data.size() - 1)];
      std::vector<float> re(kSize), im(kSize);
      for (size_t p = 0; p < parts; p++) {
        std::fill(re.begin(), re.end(), 0.0f);
        std::fill(im.begin(), im.end(), 0.0f);
        for (size_t i = 0; i < kPart && p * kPart + i < b.frames; i++) re[i] = src[p * kPart + i] * scale;
        fft().run(re.data(), im.data(), false);
        std::copy_n(re.begin(), kBins, ir[c].re.begin() + static_cast<long>(p * kBins));
        std::copy_n(im.begin(), kBins, ir[c].im.begin() + static_cast<long>(p * kBins));
      }
    }
  }

  // after so many frames of silence nothing sounds any more
  size_t tail() const { return (parts + 4) * kPart; }

  // adds what came `from` to `to` (without it) parts before the one that is being filled
  void add(size_t from, size_t to) {
    for (int c = 0; c < 2; c++)
      for (size_t p = from; p < to; p++) {
        const size_t slot = (head + parts - 1 + p) % parts;
        add(&history[c].re[slot * kBins], &history[c].im[slot * kBins], &ir[c].re[p * kBins], &ir[c].im[p * kBins], sum[c].re.data(), sum[c].im.data());
      }
  }
  static void add(const float* __restrict hr, const float* __restrict hi, const float* __restrict fr, const float* __restrict fi, float* __restrict sr, float* __restrict si) {
    // (a cache line each time; small cores wait for the memory most of the time, unless they are told what comes)
    constexpr size_t kLine = 16, kAhead = 96;
    static_assert(kBins % kLine == 1);
    for (size_t at = 0; at + kLine <= kBins; at += kLine) {
#if defined(__GNUC__)
      for (const float* x : {hr, hi, fr, fi}) __builtin_prefetch(x + at + kAhead);
#endif
      for (size_t k = at; k < at + kLine; k++) {
        sr[k] += hr[k] * fr[k] - hi[k] * fi[k];
        si[k] += hr[k] * fi[k] + hi[k] * fr[k];
      }
    }
    sr[kPart] += hr[kPart] * fr[kPart] - hi[kPart] * fi[kPart];
    si[kPart] += hr[kPart] * fi[kPart] + hi[kPart] * fr[kPart];
  }

  void forward() {
    // both channels at once: left is the real part, right the imaginary one
    fft().run(wr.data(), wi.data(), false);
    const size_t slot = (head + parts - 1) % parts;
    for (size_t k = 0; k < kBins; k++) {
      const size_t m = (kSize - k) % kSize;
      history[0].re[slot * kBins + k] = (wr[k] + wr[m]) / 2;
      history[0].im[slot * kBins + k] = (wi[k] - wi[m]) / 2;
      history[1].re[slot * kBins + k] = (wi[k] + wi[m]) / 2;
      history[1].im[slot * kBins + k] = (wr[m] - wr[k]) / 2;
    }
  }

  void backward() {
    add(0, 1);
    head = (head + parts - 1) % parts;
    for (size_t k = 0; k < kBins; k++) {
      const float lr = sum[0].re[k], li = sum[0].im[k], rr = sum[1].re[k], ri = sum[1].im[k];
      yr[k] = lr - ri;
      yi[k] = li + rr;
      if (k > 0 && k < kPart) {
        yr[kSize - k] = lr + ri;
        yi[kSize - k] = rr - li;
      }
    }
    for (auto& s : sum) {
      std::fill(s.re.begin(), s.re.end(), 0.0f);
      std::fill(s.im.begin(), s.im.end(), 0.0f);
    }
    fft().run(yr.data(), yi.data(), true);
    for (size_t i = 0; i < kPart; i++) {
      out[0][i] = yr[i] / kSize + overlap[0][i];
      out[1][i] = yi[i] / kSize + overlap[1][i];
      overlap[0][i] = yr[i + kPart] / kSize;
      overlap[1][i] = yi[i + kPart] / kSize;
    }
  }

  void process(const float input[2][kBlock], float output[2][kBlock]) {
    std::memcpy(&zr[filled], input[0], sizeof(float) * kBlock);
    std::memcpy(&zi[filled], input[1], sizeof(float) * kBlock);
    for (int c = 0; c < 2; c++) std::memcpy(output[c], &out[c][(filled + kPart - 2 * kBlock) % kPart], sizeof(float) * kBlock);
    const size_t n = filled / kBlock, old = parts - 1;
    if (n == 0) forward();
    else if (n == 1) backward();
    else add(1 + old * (n - 2) / (kBlocks - 2), 1 + old * (n - 1) / (kBlocks - 2));
    filled += kBlock;
    if (filled < kPart) return;
    filled = 0;
    std::copy(zr.begin(), zr.end(), wr.begin());
    std::copy(zi.begin(), zi.end(), wi.begin());
    std::fill(wr.begin() + kPart, wr.end(), 0.0f);
    std::fill(wi.begin() + kPart, wi.end(), 0.0f);
  }
};

// The graph belongs to the audio thread, which never waits: the others hand it tasks with `post`, and it takes them
// before its next block. What it is done with goes back, so that it frees nothing big.
class Audio {
 public:
  explicit Audio(Modules& modules) : modules_(modules) {}
  // one without a device (OfflineAudioContext); its nodes have other numbers
  Audio(Modules& modules, double rate, int firstId) : rate_(rate), modules_(modules), nextId_(firstId) { destination_ = make(Type::Destination); }

  using Task = std::function<void()>;
  void post(Task task) {
    std::vector<Task> done;
    std::vector<std::unique_ptr<Node>> trash;
    std::lock_guard<std::mutex> lock(mutex_);
    if (live_) {
      tasks_.push_back(std::move(task));
    } else {
      take();
      runTaken();
      task();
    }
    // (freed after the lock)
    done.swap(done_);
    trash.swap(trashed_);
  }
  void postTo(const Value& id, std::function<void(Node&)> fn) {
    post([this, id = toInt(id), fn = std::move(fn)] {
      if (Node* n = find(id)) fn(*n);
    });
  }

  BufferRef renderAll(size_t frames, int channels) {
    auto b = std::make_shared<Buffer>();
    b->rate = static_cast<int>(rate_);
    b->frames = frames;
    b->data.assign(static_cast<size_t>(channels), std::vector<float>(frames));
    live(true);
    for (size_t at = 0; at < frames; at += kBlock) {
      block();
      for (int c = 0; c < channels; c++) std::copy_n(mixed_[c], std::min<size_t>(kBlock, frames - at), b->data[c].begin() + static_cast<long>(at));
    }
    return b;
  }

  // ambient (iOS): silent when the phone is, and other apps go on playing
  double open(bool ambient = false) {
    if (destination_) return rate_;
    useSession(ambient ? ma_ios_session_category_ambient : ma_ios_session_category_playback, 0);
    makeDevice(0);
    rate_ = device_->sampleRate;
    destination_ = make(Type::Destination);
    running(true);
    return rate_;
  }

  Node* make(Type type) {
    auto node = std::make_shared<std::unique_ptr<Node>>(std::make_unique<Node>());
    Node* n = node->get();
    n->id = nextId_++;
    n->type = type;
    static const std::map<Type, std::vector<float>> defaults = {
        {Type::Gain, {1}}, {Type::Source, {1, 0}}, {Type::Oscillator, {440, 0}}, {Type::Biquad, {350, 1, 0, 0}},
        {Type::Panner, {0}}, {Type::Compressor, {-24, 30, 12, 0.003f, 0.25f}}, {Type::Delay, {0}}};
    auto it = defaults.find(type);
    if (it != defaults.end())
      for (float v : it->second) {
        n->params.emplace_back();
        n->params.back().value = v;
      }
    if (type == Type::Delay)
      for (auto& l : n->line) l.assign(static_cast<size_t>(rate_) * 2 + kBlock, 0);
    post([this, node] { nodes_[(*node)->id] = std::move(*node); });
    return n;
  }

  // audio thread (in tasks)
  Node* find(int id) {
    auto it = nodes_.find(id);
    return it == nodes_.end() ? nullptr : it->second.get();
  }

  BufferRef buffer(const Value& id) {
    std::lock_guard<std::mutex> lock(buffersMutex_);
    auto it = buffers_.find(toInt(id));
    if (it == buffers_.end()) throw std::runtime_error("audio: no such buffer");
    return it->second;
  }
  int addBuffer(BufferRef b) {
    const int id = nextId_++;
    std::lock_guard<std::mutex> lock(buffersMutex_);
    buffers_[id] = std::move(b);
    return id;
  }

  // JS has no reference any more. Called from the collector, on any thread.
  void release(int id) {
    BufferRef buffer;
    {
      std::lock_guard<std::mutex> lock(buffersMutex_);
      auto it = buffers_.find(id);
      if (it != buffers_.end()) {
        buffer = std::move(it->second);
        buffers_.erase(it);
        return;
      }
    }
    post([this, id] {
      if (Node* n = find(id)) n->orphan = true;
    });
  }

  static BufferRef split(const float* in, size_t frames, int channels, int rate) {
    auto b = std::make_shared<Buffer>();
    b->rate = rate;
    b->frames = frames;
    b->data.resize(channels);
    for (int c = 0; c < channels; c++) {
      b->data[c].resize(frames);
      for (size_t i = 0; i < frames; i++) b->data[c][i] = in[i * channels + c];
    }
    return b;
  }

  // What an encoder put before and after the sound of an mp3 file, in frames: browsers leave it out, too.
  static std::pair<size_t, size_t> padding(const std::vector<uint8_t>& d) {
    size_t at = 0;
    while (at + 10 < d.size() && std::memcmp(&d[at], "ID3", 3) == 0)
      at += 10 + (d[at + 6] << 21 | d[at + 7] << 14 | d[at + 8] << 7 | d[at + 9]) + (d[at + 5] & 0x10 ? 10 : 0);
    if (at + 200 > d.size() || d[at] != 0xFF || (d[at + 1] & 0xE6) != 0xE2) return {0, 0}; // layer 3
    const bool mpeg1 = (d[at + 1] & 0x18) == 0x18, mono = (d[at + 3] & 0xC0) == 0xC0;
    const size_t frame = mpeg1 ? 1152 : 576;
    at += 4 + (d[at + 1] & 1 ? 0 : 2) + (mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    if (std::memcmp(&d[at], "Xing", 4) != 0 && std::memcmp(&d[at], "Info", 4) != 0) return {0, 0};
    const int flags = d[at + 7];
    at += 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
    if (at + 24 > d.size() || d[at] == 0) return {frame, 0}; // only that frame, which is no sound
    const size_t before = d[at + 21] << 4 | d[at + 22] >> 4, after = (d[at + 22] & 15) << 8 | d[at + 23];
    return {frame + before + 529, after > 529 ? after - 529 : 0}; // 529: the delay of a decoder
  }

  // What a file says of itself is not trusted: a few bytes can say 1 Hz or 384 MHz, or hold hours of silence.
  static constexpr size_t kMaxSamples = 64'000'000; // of all channels, 256 MB: 11 minutes of stereo at 48 kHz
  static void checkSound(uint64_t frames, int channels, int from, int to) {
    if (channels < 1 || channels > 8 || from < 4000 || from > 384000) throw std::runtime_error("audio decode: not a sound that can be played (" + std::to_string(channels) + " channels, " + std::to_string(from) + " Hz)");
    const double longest = std::max(1.0, static_cast<double>(to) / from) * static_cast<double>(frames) * channels;
    if (longest > static_cast<double>(kMaxSamples)) throw std::runtime_error("audio decode: the sound is too long, stream it instead");
  }

  // To another rate, with a windowed sinc.
  static BufferRef resample(BufferRef b, int rate) {
    if (b->rate == rate || b->rate <= 0 || rate <= 0 || !b->frames) return b;
    const int g = std::gcd(b->rate, rate);
    const size_t up = static_cast<size_t>(rate / g), down = static_cast<size_t>(b->rate / g);
    const double cut = std::min(1.0, static_cast<double>(rate) / b->rate) * 0.95;
    const int half = static_cast<int>(std::ceil(8 / cut)) * 2, taps = half * 2; // (a multiple of 4)
    const size_t phases = std::min<size_t>(up, 1024);
    std::vector<float> table(phases * static_cast<size_t>(taps));
    for (size_t p = 0; p < phases; p++) {
      double sum = 0;
      float* t = &table[p * static_cast<size_t>(taps)];
      for (int k = 0; k < taps; k++) {
        const double x = k - half + 1 - static_cast<double>(p) / static_cast<double>(phases), y = x / half;
        const double window = std::fabs(y) < 1 ? 0.42 + 0.5 * std::cos(kPiD * y) + 0.08 * std::cos(2 * kPiD * y) : 0; // Blackman
        const double sinc = x == 0 ? 1 : std::sin(kPiD * cut * x) / (kPiD * cut * x);
        sum += t[k] = static_cast<float>(window * sinc);
      }
      for (int k = 0; k < taps; k++) t[k] = static_cast<float>(t[k] / sum);
    }
    auto r = std::make_shared<Buffer>();
    r->rate = rate;
    r->frames = static_cast<size_t>((static_cast<uint64_t>(b->frames) * up + down - 1) / down);
    for (auto& from : b->data) {
      std::vector<float> in(b->frames + static_cast<size_t>(taps) * 2, 0); // with silence around it
      std::copy(from.begin(), from.end(), in.begin() + taps);
      std::vector<float> out(r->frames);
      for (size_t i = 0; i < out.size(); i++) {
        const uint64_t at = static_cast<uint64_t>(i) * down;
        const float* x = &in[static_cast<size_t>(at / up) + static_cast<size_t>(taps - half + 1)];
        const float* t = &table[static_cast<size_t>((at % up) * phases / up) * static_cast<size_t>(taps)];
        float sum[4] = {};
        for (int k = 0; k < taps; k += 4)
          for (int j = 0; j < 4; j++) sum[j] += x[k + j] * t[k + j];
        out[i] = sum[0] + sum[1] + sum[2] + sum[3];
      }
      r->data.push_back(std::move(out));
    }
    return r;
  }

  BufferRef decode(const std::vector<uint8_t>& data, double rate) {
    const ma_decoder_config config = ma_decoder_config_init(ma_format_f32, 0, 0);
    ma_decoder decoder;
    const ma_result result = ma_decoder_init_memory(data.data(), data.size(), &config, &decoder);
    if (result != MA_SUCCESS) throw std::runtime_error(std::string("audio decode: ") + ma_result_description(result));
    struct End {
      ma_decoder& decoder;
      ~End() { ma_decoder_uninit(&decoder); }
    } end{decoder};
    const int channels = static_cast<int>(decoder.outputChannels), from = static_cast<int>(decoder.outputSampleRate), to = static_cast<int>(rate);
    checkSound(0, channels, from, to);
    // in parts, so that one that never ends stops at the limit
    std::vector<float> pcm;
    size_t frames = 0;
    for (;;) {
      constexpr size_t kPart = 65536;
      pcm.resize((frames + kPart) * static_cast<size_t>(channels));
      ma_uint64 read = 0;
      const ma_result r = ma_decoder_read_pcm_frames(&decoder, pcm.data() + frames * static_cast<size_t>(channels), kPart, &read);
      frames += static_cast<size_t>(read);
      checkSound(frames, channels, from, to);
      if (r != MA_SUCCESS || read == 0) break;
    }
    if (!frames) throw std::runtime_error("audio decode: no sound in it");
    auto [before, after] = padding(data);
    if (before + after >= frames) before = after = 0;
    auto b = split(pcm.data() + before * static_cast<size_t>(channels), frames - before - after, channels, from);
    std::vector<float>().swap(pcm);
    return resample(b, to);
  }

  // iOS has one session for the whole app, and the last one wins
  void useSession(ma_ios_session_category category, ma_uint32 options) {
    ma_context_config config = ma_context_config_init();
    config.coreaudio.sessionCategory = category;
    config.coreaudio.sessionCategoryOptions = options;
    config.coreaudio.noAudioSessionDeactivate = MA_TRUE;
#if defined(__APPLE__)
    if (hasContext_) {
      ma_context other; // only for its session
      if (ma_context_init(nullptr, 0, &config, &other) == MA_SUCCESS) ma_context_uninit(&other);
      return;
    }
#endif
#if defined(__OHOS__)
    // audio_ohos.cpp
    config.custom.onContextInit = lupineOhosAudio;
    const ma_backend backends[] = {ma_backend_custom};
    if (!hasContext_) hasContext_ = ma_context_init(backends, 1, &config, &context_) == MA_SUCCESS;
#else
    if (!hasContext_) hasContext_ = ma_context_init(nullptr, 0, &config, &context_) == MA_SUCCESS;
#endif
    if (!hasContext_) throw std::runtime_error("no audio");
  }

  void record(int rate, int hop) {
    stopRecording();
    useSession(ma_ios_session_category_play_and_record, ma_ios_session_category_option_default_to_speaker | ma_ios_session_category_option_allow_bluetooth_a2dp);
    ma_device_config config = ma_device_config_init(ma_device_type_capture);
    config.capture.format = ma_format_f32;
    config.capture.channels = 1;
    config.sampleRate = static_cast<ma_uint32>(rate);
    config.periodSizeInFrames = static_cast<ma_uint32>(hop);
    config.pUserData = this;
    config.aaudio.inputPreset = ma_aaudio_input_preset_voice_recognition;
    config.dataCallback = [](ma_device* d, void*, const void* in, ma_uint32 frames) {
      static_cast<Audio*>(d->pUserData)->recorded(static_cast<const float*>(in), frames);
    };
    hop_ = static_cast<size_t>(hop);
    recording_.clear();
    auto device = std::make_unique<ma_device>();
    const ma_result result = ma_device_init(&context_, &config, device.get());
    if (result != MA_SUCCESS) throw std::runtime_error(std::string("microphone: ") + ma_result_description(result));
    microphone_ = std::move(device);
    ma_device_start(microphone_.get());
  }

  void stopRecording() {
    if (!microphone_) return;
    ma_device_uninit(microphone_.get());
    microphone_.reset();
  }

#if LUPINE_DEV
  // lupine-native dev loads the app again: nothing of the old one sounds any more (the nodes go when they are swept)
  void reset() {
    stopRecording();
    post([this] {
      for (auto& entry : nodes_) {
        Node* n = entry.second.get();
        if (n == destination_) continue;
        n->orphan = true;
        if (n->isSource()) n->finished = true;
        disconnect(*n, nullptr, -1);
      }
    });
  }
#endif

  void running(bool on) {
    if (!destination_ || on == running_) return;
    if (asleep_) catchUp();
    else if (!on) {
      ma_device_stop(device_.get()); // it has returned from its last block
      live(false);
    }
    running_ = on;
    if (on) startDevice();
  }

  // A device that is open takes power, keeps computers from sleeping, and after hours of silence that of some phones
  // (AAudio MMAP) doesn't sound any more, for other apps, too. So without sound it is stopped; the time goes on.
  void sleep() {
    asked_ = false;
    if (!running_ || asleep_) return;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      if (!tasks_.empty()) return;
    }
    sleptAt_ = std::chrono::steady_clock::now();
    asleep_ = true;
    stopping_ = std::thread([this] { // it takes a while
      ma_device_stop(device_.get());
      live(false);
    });
  }
  // something is about to sound
  void wake() {
    if (!asleep_) return;
    catchUp();
    startDevice();
  }

  double time() const { return static_cast<double>(frame_.load()) / rate_ + (asleep_ ? slept() : 0); }
  std::atomic<double> idleSeconds_{20};
  bool asleep() const { return asleep_; }
  double latency() const { return device_ ? static_cast<double>(device_->playback.internalPeriodSizeInFrames) * device_->playback.internalPeriods / device_->playback.internalSampleRate : 0; }

  double rate_ = 48000;
#if LUPINE_TESTING
  std::atomic<float> peak_{0};
  // calls of the device that took nearly as long as what they played lasts, and the longest one (of its time)
  std::atomic<int> late_{0};
  std::atomic<float> longest_{0};
#endif

  // audio thread
  void connect(Node& from, Node& to, int param) {
    if (param >= static_cast<int>(to.params.size())) return;
    auto& list = param < 0 ? to.inputs : to.params[param].inputs;
    if (std::find(list.begin(), list.end(), &from) != list.end()) return;
    list.push_back(&from);
    from.outputs.emplace_back(&to, param);
  }
  // to nullptr: all
  void disconnect(Node& from, Node* to, int param) {
    auto& out = from.outputs;
    out.erase(std::remove_if(out.begin(), out.end(), [&](const std::pair<Node*, int>& o) {
      if (to && (o.first != to || (param >= 0 && o.second != param))) return false;
      auto& list = o.second < 0 ? o.first->inputs : o.first->params[o.second].inputs;
      list.erase(std::remove(list.begin(), list.end(), &from), list.end());
      return true;
    }), out.end());
  }

 private:
  // rate: 0, or what it was before
  void makeDevice(ma_uint32 rate) {
    ma_device_config config = ma_device_config_init(ma_device_type_playback);
    config.playback.format = ma_format_f32;
    config.playback.channels = 2;
    config.sampleRate = rate;
    config.periodSizeInFrames = 512;
#if defined(__ANDROID__)
    // Calls of 512 frames, and room for four: without it many phones ask for 256 frames and give 5 ms for them, which is
    // too short when a slow core has to do it (Android up to 11 decides itself: miniaudio's workaround for its errors).
    config.periods = 4;
    config.aaudio.allowSetBufferCapacity = MA_TRUE;
    config.aaudio.enableCompatibilityWorkarounds = MA_TRUE;
#endif
    config.pUserData = this;
    config.dataCallback = [](ma_device* d, void* out, const void*, ma_uint32 frames) {
      static_cast<Audio*>(d->pUserData)->render(static_cast<float*>(out), frames);
    };
    auto device = std::make_unique<ma_device>();
    const ma_result result = ma_device_init(&context_, &config, device.get());
    if (result != MA_SUCCESS) throw std::runtime_error(std::string("audio device: ") + ma_result_description(result));
    device_ = std::move(device);
#if defined(__ANDROID__)
    if (context_.backend == ma_backend_aaudio) aaudio_.load(context_.aaudio.hAAudio);
#endif
  }
  void startDevice() {
    silent_ = 0;
    live(true);
    if (device_) {
      if (ma_device_start(device_.get()) == MA_SUCCESS) return;
      // it has gone while it was stopped
      ma_device_uninit(device_.get());
      device_.reset();
    }
    try {
      makeDevice(static_cast<ma_uint32>(rate_));
      if (ma_device_start(device_.get()) == MA_SUCCESS) return;
    } catch (const std::exception&) {
    }
    // perhaps there is one with the next sound
    live(false);
    sleptAt_ = std::chrono::steady_clock::now();
    stopping_ = std::thread([] {});
    asleep_ = true;
  }
  double slept() const { return std::chrono::duration<double>(std::chrono::steady_clock::now() - sleptAt_).count(); }
  void catchUp() {
    stopping_.join();
    frame_ += static_cast<uint64_t>(std::ceil(slept() * rate_ / kBlock)) * kBlock;
    asleep_ = false;
  }

  void recorded(const float* in, ma_uint32 frames) {
    recording_.insert(recording_.end(), in, in + frames);
    while (recording_.size() >= hop_) {
      std::vector<uint8_t> bytes(hop_ * sizeof(float));
      std::memcpy(bytes.data(), recording_.data(), bytes.size());
      recording_.erase(recording_.begin(), recording_.begin() + static_cast<long>(hop_));
      Value payload = makeBytes(std::move(bytes));
      modules_.host.post([this, payload] { modules_.emit("mic", payload); });
    }
  }

  // ---- audio thread

#if defined(__ANDROID__)
  // How much AAudio holds ready. It begins with as little as two bursts (4 to 10 ms), and then each delay is heard as
  // a crackle: from 32 ms on, and more for each time that it was late.
  struct AAudio {
    int32_t (*size)(void*) = nullptr, (*capacity)(void*) = nullptr, (*burst)(void*) = nullptr, (*missed)(void*) = nullptr;
    int32_t (*setSize)(void*, int32_t) = nullptr;
    void* stream = nullptr;
    int32_t before = 0;

    void load(void* library) {
      const auto get = [&](auto& fn, const char* name) { fn = reinterpret_cast<std::remove_reference_t<decltype(fn)>>(dlsym(library, name)); };
      get(size, "AAudioStream_getBufferSizeInFrames");
      get(capacity, "AAudioStream_getBufferCapacityInFrames");
      get(burst, "AAudioStream_getFramesPerBurst");
      get(missed, "AAudioStream_getXRunCount");
      get(setSize, "AAudioStream_setBufferSizeInFrames");
    }
    // in each call: another way out (headphones) is another stream
    void tune(void* now, double rate) {
      if (!now || !size || !capacity || !burst || !missed || !setSize) return;
      const int32_t late = missed(now);
      const bool fresh = now != stream || late < before;
      if (!fresh && late == before) return;
      stream = now;
      before = late;
      const int32_t least = static_cast<int32_t>(rate * 0.032), step = std::max(1, burst(now));
      const int32_t want = fresh ? least : size(now) + std::max(step, static_cast<int32_t>(rate * 0.005));
      const int32_t most = std::min(capacity(now), static_cast<int32_t>(rate * 0.12));
      if (want > size(now)) setSize(now, std::min(most, (want + step - 1) / step * step));
    }
  } aaudio_;
#endif

  void render(float* out, ma_uint32 frames) {
#if defined(__ANDROID__)
    if (device_ && context_.backend == ma_backend_aaudio) aaudio_.tune(device_->aaudio.pStreamPlayback, rate_);
#endif
#if defined(__aarch64__) && !defined(_MSC_VER)
    // numbers next to nothing count as nothing: the end of an echo is full of them, and some processors are slow with them
    // (miniaudio does it on the others)
    uint64_t mode;
    __asm__ __volatile__("mrs %0, fpcr" : "=r"(mode));
    if (!(mode & (1u << 24))) __asm__ __volatile__("msr fpcr, %0" : : "r"(mode | (1u << 24)));
#endif
#if LUPINE_TESTING
    const auto begin = std::chrono::steady_clock::now();
    const float lasts = static_cast<float>(frames) / static_cast<float>(rate_);
#endif
    if (asleep_) {
      std::memset(out, 0, sizeof(float) * 2 * frames);
      frames = 0;
    }
    while (frames > 0) {
      if (left_ == 0) {
        block();
        left_ = kBlock;
      }
      const ma_uint32 n = std::min<ma_uint32>(frames, static_cast<ma_uint32>(left_));
      const int at = kBlock - left_;
      for (ma_uint32 i = 0; i < n; i++) {
        *out++ = mixed_[0][at + i];
        *out++ = mixed_[1][at + i];
      }
      left_ -= static_cast<int>(n);
      frames -= n;
    }
#if LUPINE_TESTING
    const float took = std::chrono::duration<float>(std::chrono::steady_clock::now() - begin).count() / lasts;
    if (took > 0.9f) late_++;
    if (took > longest_) longest_ = took;
#endif
  }

  void live(bool on) {
    std::lock_guard<std::mutex> lock(mutex_);
    live_ = on;
  }

  // with the lock: the tasks that are waiting, and back with what is done
  void take() {
    if (done_.empty()) done_.swap(executed_);
    if (trashed_.empty()) trashed_.swap(trash_);
    taken_.swap(tasks_);
  }
  void runTaken() {
    for (auto& t : taken_) t();
    if (executed_.empty()) executed_.swap(taken_);
    for (auto& t : taken_) executed_.push_back(std::move(t));
    taken_.clear();
  }

  void block() {
    if (std::unique_lock<std::mutex> lock{mutex_, std::try_to_lock}) {
      take();
      lock.unlock();
      runTaken();
    }
    renderId_++;
    process(*destination_);
    if (destination_->silent) std::memset(destination_->out, 0, sizeof destination_->out);
    for (int c = 0; c < 2; c++)
      for (int i = 0; i < kBlock; i++) mixed_[c][i] = std::max(-1.0f, std::min(1.0f, destination_->out[c][i]));
    frame_ += kBlock;
    // what ended isn't needed any more
    for (Node* n : ended_) disconnect(*n, nullptr, -1);
    ended_.clear();
    if (renderId_ % 64 == 0) sweep();
    if (device_) rest();
#if LUPINE_TESTING
    float peak = peak_;
    for (int c = 0; c < 2; c++)
      for (int i = 0; i < kBlock; i++) peak = std::isfinite(destination_->out[c][i]) ? std::max(peak, std::fabs(destination_->out[c][i])) : INFINITY;
    peak_ = peak;
#endif
  }

  void rest() {
    silent_ = destination_->silent ? silent_ + kBlock : 0;
    if (static_cast<double>(silent_) < idleSeconds_ * rate_) return;
    silent_ = 0;
    for (auto& [id, n] : nodes_)
      if (n->isSource() && n->started && !n->finished && !n->outputs.empty()) return; // it waits for its time
    if (!asked_.exchange(true)) modules_.host.post([this] { sleep(); });
  }

  // Nodes that JS has dropped and that can't sound any more; not too many at once.
  void sweep() {
    size_t left = 256;
    for (auto it = nodes_.begin(); it != nodes_.end() && left > 0;) {
      Node* n = it->second.get();
      const bool idle = n->isSource() ? n->finished || !n->started : n->inputs.empty() && (n->silent || n->outputs.empty());
      if (!n->orphan || !idle) {
        ++it;
        continue;
      }
      disconnect(*n, nullptr, -1);
      for (auto& p : n->params)
        for (Node* from : std::vector<Node*>(p.inputs)) disconnect(*from, n, -1);
      trash_.push_back(std::move(it->second));
      it = nodes_.erase(it);
      left--;
    }
  }

  void compute(Param& p) {
    const double t = time(), step = 1 / rate_;
    if (p.events.empty() && p.inputs.empty()) {
      p.constant = true;
      p.values[0] = p.value;
      return;
    }
    p.constant = false;
    p.fill(t, step);
    for (Node* n : p.inputs) {
      process(*n);
      if (n->silent) continue;
      for (int i = 0; i < kBlock; i++) p.values[i] += (n->out[0][i] + n->out[1][i]) * 0.5f;
    }
  }
  static float value(const Param& p, int i) { return p.constant ? p.values[0] : p.values[i]; }

  void process(Node& n) {
    if (n.rendered == renderId_) return;
    n.rendered = renderId_;
    float in[2][kBlock];
    bool silent = true;
    n.mono = true;
    for (size_t k = 0; k < n.inputs.size(); k++) {
      Node& input = *n.inputs[k];
      process(input);
      if (input.silent) continue;
      n.mono = n.mono && input.mono;
      if (silent) std::memcpy(in, input.out, sizeof in);
      else
        for (int c = 0; c < 2; c++)
          for (int i = 0; i < kBlock; i++) in[c][i] += input.out[c][i];
      silent = false;
    }
    n.quiet = silent ? n.quiet + kBlock : 0;
    if (silent && asleep(n)) {
      n.silent = true;
      return;
    }
    if (silent) std::memset(in, 0, sizeof in);
    for (auto& p : n.params) compute(p);
    switch (n.type) {
      case Type::Destination:
        if (!silent) std::memcpy(n.out, in, sizeof in);
        n.silent = silent;
        break;
      case Type::Gain: {
        n.silent = silent;
        const Param& p = n.params[0];
        for (int c = 0; c < 2 && !silent; c++)
          if (p.constant)
            for (int i = 0; i < kBlock; i++) n.out[c][i] = in[c][i] * p.values[0];
          else
            for (int i = 0; i < kBlock; i++) n.out[c][i] = in[c][i] * p.values[i];
        break;
      }
      case Type::Source: source(n); break;
      case Type::Oscillator: oscillator(n); break;
      case Type::Biquad: biquad(n, in); break;
      case Type::Panner: {
        n.silent = silent;
        if (n.params[0].constant && !silent) {
          const float pan = std::max(-1.0f, std::min(1.0f, n.params[0].values[0]));
          const float x = n.mono ? (pan + 1) * kPi / 4 : pan <= 0 ? (pan + 1) * kPi / 2 : pan * kPi / 2;
          const float cs = std::cos(x), sn = std::sin(x);
          if (n.mono)
            for (int i = 0; i < kBlock; i++) n.out[0][i] = in[0][i] * cs, n.out[1][i] = in[0][i] * sn;
          else if (pan <= 0)
            for (int i = 0; i < kBlock; i++) n.out[0][i] = in[0][i] + in[1][i] * cs, n.out[1][i] = in[1][i] * sn;
          else
            for (int i = 0; i < kBlock; i++) n.out[0][i] = in[0][i] * cs, n.out[1][i] = in[1][i] + in[0][i] * sn;
          n.mono = false;
          break;
        }
        for (int i = 0; i < kBlock && !silent; i++) {
          const float pan = std::max(-1.0f, std::min(1.0f, value(n.params[0], i)));
          const float l = in[0][i], r = in[1][i];
          if (n.mono) {
            const float x = (pan + 1) * kPi / 4;
            n.out[0][i] = l * std::cos(x);
            n.out[1][i] = l * std::sin(x);
          } else if (pan <= 0) {
            const float x = (pan + 1) * kPi / 2;
            n.out[0][i] = l + r * std::cos(x);
            n.out[1][i] = r * std::sin(x);
          } else {
            const float x = pan * kPi / 2;
            n.out[0][i] = l * std::cos(x);
            n.out[1][i] = r + l * std::sin(x);
          }
        }
        n.mono = false;
        break;
      }
      case Type::Shaper: {
        n.silent = silent;
        const size_t size = n.curve.size();
        for (int c = 0; c < 2 && !silent; c++)
          for (int i = 0; i < kBlock; i++) {
            if (size < 2) {
              n.out[c][i] = in[c][i];
              continue;
            }
            const float x = std::max(0.0f, std::min(1.0f, (in[c][i] + 1) / 2)) * (size - 1);
            const size_t k = std::min(static_cast<size_t>(x), size - 2);
            n.out[c][i] = n.curve[k] + (n.curve[k + 1] - n.curve[k]) * (x - k);
          }
        break;
      }
      case Type::Convolver:
        n.silent = !n.conv;
        n.mono = false;
        if (n.conv) n.conv->process(in, n.out);
        break;
      case Type::Compressor: compressor(n, in); break;
      case Type::Delay: {
        n.silent = false;
        const size_t size = n.line[0].size();
        for (int i = 0; i < kBlock; i++) {
          const double d = std::max(0.0, std::min(2.0, static_cast<double>(value(n.params[0], i)))) * rate_;
          const double at = static_cast<double>(n.lineAt + size) - d;
          const size_t k = static_cast<size_t>(at);
          const float f = static_cast<float>(at - k);
          for (int c = 0; c < 2; c++) {
            n.line[c][n.lineAt] = in[c][i];
            n.out[c][i] = n.line[c][k % size] * (1 - f) + n.line[c][(k + 1) % size] * f;
          }
          n.lineAt = (n.lineAt + 1) % size;
        }
        break;
      }
    }
  }

  // Nothing goes in: does nothing come out?
  bool asleep(Node& n) {
    switch (n.type) {
      // (unless something else is to be heard through its parameter)
      case Type::Gain: return n.params[0].inputs.empty();
      case Type::Panner: case Type::Destination: return true;
      case Type::Biquad:
        for (auto& z : n.z)
          if (std::fabs(z[0]) > 1e-7f || std::fabs(z[1]) > 1e-7f) return false;
        std::memset(n.z, 0, sizeof n.z);
        return true;
      case Type::Compressor:
        if (n.quiet <= rate_) return false;
        n.envelope = 0;
        return true;
      case Type::Delay: return n.quiet > n.line[0].size() + kBlock;
      case Type::Convolver: return !n.conv || n.quiet > n.conv->tail();
      default: return false;
    }
  }

  void finish(Node& n) {
    if (n.finished) return;
    n.finished = true;
    ended_.push_back(&n);
    if (!device_) return;
    const int id = n.id;
    modules_.host.post([this, id] { modules_.emit("audioEnded", static_cast<double>(id)); });
  }

  // between four samples
  static float sample(const std::vector<float>& data, double at, bool loop, double start, double end) {
    const long i = static_cast<long>(at);
    const float f = static_cast<float>(at - static_cast<double>(i));
    const auto get = [&](long k) {
      if (loop && static_cast<double>(k) >= end) k = static_cast<long>(start) + (k - static_cast<long>(std::ceil(end)));
      return k >= 0 && k < static_cast<long>(data.size()) ? data[k] : 0.0f;
    };
    const float b = get(i);
    if (f == 0) return b;
    const float a = get(i - 1), c = get(i + 1), d = get(i + 2);
    return b + 0.5f * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }

  // the same for `count` samples, all of them inside of the recording -> where it is then
  static double run(const float* __restrict data, double at, double by, float* __restrict out, int count) {
    if (by == 1 && at == std::floor(at)) {
      std::copy_n(data + static_cast<long>(at), count, out);
      return at + count;
    }
    for (int k = 0; k < count; k++, at += by) {
      const long i = static_cast<long>(at);
      const float f = static_cast<float>(at - static_cast<double>(i));
      const float a = data[i - 1], b = data[i], c = data[i + 1], d = data[i + 2];
      out[k] = b + 0.5f * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    }
    return at;
  }

  void source(Node& n) {
    n.silent = true;
    if (!n.started || n.finished || !n.buffer || n.buffer->data.empty()) {
      if (n.started && !n.buffer) finish(n);
      return;
    }
    const double t = time(), step = 1 / rate_;
    if (t + kBlock * step <= n.when) return;
    std::memset(n.out, 0, sizeof n.out);
    const Buffer& b = *n.buffer;
    const double start = n.loopStart * b.rate;
    const double end = n.loopEnd > n.loopStart ? std::min(n.loopEnd * b.rate, static_cast<double>(b.frames)) : static_cast<double>(b.frames);
    const auto& left = b.data[0];
    const auto& right = b.data[b.data.size() > 1 ? 1 : 0];
    n.mono = b.data.size() == 1;
    const double detune = n.params[1].constant ? std::pow(2.0, n.params[1].values[0] / 1200.0) : 1;
    // one speed for the whole block: nearly always
    const double steady = n.params[0].constant && n.params[1].constant ? n.params[0].values[0] * detune * b.rate / rate_ : 0;
    const bool quick = steady > 0 && (!n.pitchCorrection || std::fabs(steady - 1) <= 0.001) && n.played + (kBlock + 1) * steady / b.rate < n.duration;
    for (int i = 0; i < kBlock; i++) {
      const double now = t + i * step;
      if (now < n.when) continue;
      if (now >= n.stopAt || n.played >= n.duration) return finish(n);
      n.silent = false;
      if (quick) {
        // as far as it doesn't end or begin again, and all four samples are there
        const long last = static_cast<long>(std::min(static_cast<double>(b.frames), n.loop ? end : INFINITY)) - 2;
        const double room = (static_cast<double>(last) - n.position) / steady - 1, stay = (n.stopAt - now) * rate_ - 1;
        const int count = n.position < 1 ? 0 : static_cast<int>(std::min({room, stay, static_cast<double>(kBlock - i)}));
        if (count > 0) {
          const double from = n.position;
          n.position = run(left.data(), from, steady, n.out[0] + i, count);
          if (n.mono) std::copy_n(n.out[0] + i, count, n.out[1] + i);
          else run(right.data(), from, steady, n.out[1] + i, count);
          n.played += count * steady / b.rate;
          i += count - 1;
          continue;
        }
      }
      const double rate = value(n.params[0], i) * (n.params[1].constant ? detune : std::pow(2.0, n.params[1].values[i] / 1200.0)) * b.rate / rate_;
      if (n.loop && n.position >= end) n.position = start + std::fmod(n.position - start, std::max(1.0, end - start));
      if (!n.loop && n.position >= static_cast<double>(b.frames)) return finish(n);
      if (n.pitchCorrection && std::fabs(rate - 1) > 0.001) {
        n.out[0][i] = stretched(n, left, right, n.out[1][i]);
      } else {
        n.out[0][i] = sample(left, n.position, n.loop, start, end);
        n.out[1][i] = &left == &right ? n.out[0][i] : sample(right, n.position, n.loop, start, end);
      }
      n.position += rate;
      n.played += rate / b.rate;
    }
  }

  // Another speed at the same pitch: grains of the recording, each placed where it fits the one before (WSOLA).
  float stretched(Node& n, const std::vector<float>& left, const std::vector<float>& right, float& second) {
    constexpr size_t kGrain = 2048, kHop = 1024, kSearch = 400;
    if (n.grain[0].empty() || n.grainAt >= kHop) {
      const bool first = n.grain[0].empty();
      std::vector<float> tail[2];
      for (int c = 0; c < 2; c++) {
        tail[c].assign(kHop, 0);
        if (!first) std::copy(n.grain[c].begin() + kHop, n.grain[c].end(), tail[c].begin());
        n.grain[c].assign(kGrain, 0);
      }
      double best = n.position;
      if (!first && n.grainSource >= 0) {
        // what would come next if the speed were 1
        const size_t next = static_cast<size_t>(n.grainSource) + kHop;
        float top = -1e30f;
        for (long d = -static_cast<long>(kSearch); d <= static_cast<long>(kSearch); d += 8) {
          const long at = static_cast<long>(n.position) + d;
          if (at < 0 || at + kHop >= left.size() || next + kHop >= left.size()) continue;
          float sum = 0;
          for (size_t i = 0; i < kHop; i += 8) sum += left[at + i] * left[next + i];
          if (sum > top) {
            top = sum;
            best = static_cast<double>(at);
          }
        }
      }
      n.grainSource = best;
      const size_t at = static_cast<size_t>(std::max(0.0, best));
      for (size_t i = 0; i < kGrain; i++) {
        const float w = 0.5f - 0.5f * std::cos(2 * kPi * i / kGrain);
        const float l = at + i < left.size() ? left[at + i] : 0, r = at + i < right.size() ? right[at + i] : 0;
        n.grain[0][i] = l * w + (i < kHop ? tail[0][i] : 0);
        n.grain[1][i] = r * w + (i < kHop ? tail[1][i] : 0);
      }
      n.grainAt = 0;
    }
    second = n.grain[1][n.grainAt];
    return n.grain[0][n.grainAt++];
  }

  void oscillator(Node& n) {
    n.silent = true;
    if (!n.started || n.finished) return;
    const double t = time(), step = 1 / rate_;
    if (t + kBlock * step <= n.when) return;
    std::memset(n.out, 0, sizeof n.out);
    auto blep = [](double phase, double dt) {
      if (phase < dt) {
        const double x = phase / dt;
        return x + x - x * x - 1;
      }
      if (phase > 1 - dt) {
        const double x = (phase - 1) / dt;
        return x * x + x + x + 1;
      }
      return 0.0;
    };
    const double detune = n.params[1].constant ? std::pow(2.0, n.params[1].values[0] / 1200.0) : 1;
    for (int i = 0; i < kBlock; i++) {
      const double now = t + i * step;
      if (now < n.when) continue;
      if (now >= n.stopAt) return finish(n);
      n.silent = false;
      const double dt = std::min(0.5, std::fabs(value(n.params[0], i) * (n.params[1].constant ? detune : std::pow(2.0, n.params[1].values[i] / 1200.0))) / rate_);
      double v;
      if (n.wave == 0) v = std::sin(2 * kPi * n.phase);
      else if (n.wave == 1) v = (n.phase < 0.5 ? 1 : -1) + blep(n.phase, dt) - blep(std::fmod(n.phase + 0.5, 1.0), dt);
      else if (n.wave == 2) v = 2 * n.phase - 1 - blep(n.phase, dt);
      else v = 4 * std::fabs(std::fmod(n.phase + 0.75, 1.0) - 0.5) - 1;
      n.out[0][i] = n.out[1][i] = static_cast<float>(v);
      n.phase += dt;
      if (n.phase >= 1) n.phase -= 1;
    }
  }

  void coefficients(Node& n, int at) {
    const double made[5] = {value(n.params[0], at), value(n.params[1], at), value(n.params[2], at), value(n.params[3], at), static_cast<double>(n.filter)};
    if (std::equal(made, made + 5, n.made)) return;
    std::copy(made, made + 5, n.made);
    const double f = std::max(1.0, std::min(rate_ / 2 * 0.999, made[0] * std::pow(2.0, made[2] / 1200)));
    const double q = made[1], gain = made[3];
    const double w = 2 * kPi * f / rate_, cs = std::cos(w), sn = std::sin(w), A = std::pow(10.0, gain / 40);
    double b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    // lowpass highpass: Q in dB
    const double alpha = n.filter <= 1 ? sn / (2 * std::pow(10.0, q / 20)) : sn / (2 * std::max(0.0001, q));
    const double shelf = sn / 2 * std::sqrt(2.0), root = 2 * std::sqrt(A) * shelf;
    switch (n.filter) {
      case 0: b1 = 1 - cs; b0 = b2 = b1 / 2; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha; break;                       // lowpass
      case 1: b1 = -(1 + cs); b0 = b2 = -b1 / 2; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha; break;                   // highpass
      case 2: b0 = alpha; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha; break;                             // bandpass
      case 3: b0 = b2 = 1; b1 = -2 * cs; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha; break;                           // notch
      case 4: b0 = 1 + alpha * A; b1 = -2 * cs; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cs; a2 = 1 - alpha / A; break; // peaking
      case 5:                                                                                                            // lowshelf
        b0 = A * ((A + 1) - (A - 1) * cs + root); b1 = 2 * A * ((A - 1) - (A + 1) * cs); b2 = A * ((A + 1) - (A - 1) * cs - root);
        a0 = (A + 1) + (A - 1) * cs + root; a1 = -2 * ((A - 1) + (A + 1) * cs); a2 = (A + 1) + (A - 1) * cs - root;
        break;
      case 6:                                                                                                            // highshelf
        b0 = A * ((A + 1) + (A - 1) * cs + root); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - root);
        a0 = (A + 1) - (A - 1) * cs + root; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - root;
        break;
      case 7: b0 = 1 - alpha; b1 = -2 * cs; b2 = 1 + alpha; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha; break;        // allpass
    }
    const double all[5] = {b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0};
    for (int k = 0; k < 5; k++) n.coef[k] = static_cast<float>(all[k]);
  }

  void biquad(Node& n, const float in[2][kBlock]) {
    n.silent = false;
    bool constant = true;
    for (auto& p : n.params) constant = constant && p.constant;
    // moving parameters: new coefficients for every four samples
    for (int from = 0, to; from < kBlock; from = to) {
      to = constant ? kBlock : from + 4;
      coefficients(n, from);
      const float *k = n.coef;
      for (int c = 0; c < 2; c++) {
        float z0 = n.z[c][0], z1 = n.z[c][1];
        for (int i = from; i < to; i++) {
          const float x = in[c][i], y = k[0] * x + z0;
          z0 = k[1] * x - k[3] * y + z1;
          z1 = k[2] * x - k[4] * y;
          n.out[c][i] = y;
        }
        n.z[c][0] = std::fabs(z0) < 1e-20f ? 0 : z0;
        n.z[c][1] = std::fabs(z1) < 1e-20f ? 0 : z1;
      }
    }
  }

  void compressor(Node& n, const float in[2][kBlock]) {
    n.silent = false;
    const float threshold = value(n.params[0], 0), knee = value(n.params[1], 0), ratio = std::max(1.0f, value(n.params[2], 0));
    const float attack = std::exp(-1.0f / std::max(1.0f, value(n.params[3], 0) * static_cast<float>(rate_)));
    const float release = std::exp(-1.0f / std::max(1.0f, value(n.params[4], 0) * static_cast<float>(rate_)));
    auto reduce = [&](float db) { // gain change in dB
      const float over = db - threshold;
      if (over <= 0) return 0.0f;
      return (1 / ratio - 1) * (over < knee ? over * over / (2 * knee) : over - knee / 2);
    };
    const float makeup = std::pow(10.0f, -reduce(0) * 0.6f / 20);
    // what is below the threshold needs no logarithm
    const float quiet = std::pow(10.0f, threshold / 20) * 0.9999f;
    for (int i = 0; i < kBlock; i++) {
      const float level = std::max(std::fabs(in[0][i]), std::fabs(in[1][i]));
      const float want = level <= quiet ? 0 : reduce(20 * std::log10(std::max(level, 1e-6f)));
      const float k = want < n.envelope ? attack : release;
      n.envelope = want + (n.envelope - want) * k;
      if (n.envelope > -1e-5f) n.envelope = 0;
      const float g = n.envelope == 0 ? makeup : std::pow(10.0f, n.envelope / 20) * makeup;
      n.out[0][i] = in[0][i] * g;
      n.out[1][i] = in[1][i] * g;
    }
  }

  Modules& modules_;
  ma_context context_{};
  bool hasContext_ = false;
  std::unique_ptr<ma_device> device_, microphone_;
  std::mutex buffersMutex_;
  std::unordered_map<int, BufferRef> buffers_;
  std::atomic<int> nextId_{1};
  // between the threads
  std::mutex mutex_;
  bool live_ = false; // there is an audio thread
  bool running_ = false;
  std::atomic<bool> asleep_{false}, asked_{false};
  std::chrono::steady_clock::time_point sleptAt_;
  std::thread stopping_;
  std::vector<Task> tasks_, done_;
  std::vector<std::unique_ptr<Node>> trashed_;
  // the audio thread's
  std::vector<Task> taken_, executed_;
  std::vector<std::unique_ptr<Node>> trash_;
  std::vector<Node*> ended_;
  std::unordered_map<int, std::unique_ptr<Node>> nodes_;
  Node* destination_ = nullptr;
  size_t silent_ = 0; // frames
  int left_ = 0;
  uint64_t renderId_ = 0;
  std::atomic<uint64_t> frame_{0};
  float mixed_[2][kBlock] = {};
  std::vector<float> recording_;
  size_t hop_ = 1024;
};

int indexOf(std::initializer_list<const char*> names, const std::string& name) {
  int i = 0;
  for (auto* n : names) {
    if (name == n) return i;
    i++;
  }
  return 0;
}

} // namespace

void registerAudio(Modules& m) {
  // they live as long as the app
  auto* audio = new Audio(m);
  // offline contexts; the nodes of number n are n << kShift and up
  constexpr int kShift = 25;
  auto* offline = new std::map<int, std::shared_ptr<Audio>>;
  auto* mutex = new std::mutex;
  const auto context = [=](const Value& id) -> std::shared_ptr<Audio> {
    const int n = toInt(id) >> kShift;
    if (!n) return std::shared_ptr<Audio>(std::shared_ptr<Audio>(), audio);
    std::lock_guard<std::mutex> lock(*mutex);
    auto it = offline->find(n);
    if (it == offline->end()) throw std::runtime_error("audio: this context is done");
    return it->second;
  };
  // (rate) -> the number of its destination
  m.add("audio.offline", [=, &m](const Args& a) -> Value {
    std::lock_guard<std::mutex> lock(*mutex);
    int n = 1;
    while (offline->count(n)) n++;
    if (n > 31) throw std::runtime_error("audio: too many offline contexts");
    (*offline)[n] = std::make_shared<Audio>(m, toNumber(arg(a, 0), 48000), n << kShift);
    return static_cast<double>(n << kShift);
  });
  // (destination, frames, channels) -> buffer; the context is done then
  m.addAsync("audio.render", [=](const Args& a, const Modules::Answer& answer) {
    auto c = context(arg(a, 0));
    std::thread([=, n = toInt(arg(a, 0)) >> kShift, frames = static_cast<size_t>(toNumber(arg(a, 1))), channels = std::clamp(toInt(arg(a, 2)), 1, 2)] {
      const int id = audio->addBuffer(c->renderAll(frames, channels));
      {
        std::lock_guard<std::mutex> lock(*mutex);
        offline->erase(n);
      }
      answer(true, static_cast<double>(id));
    }).detach();
  });

#if LUPINE_DEV
  m.atReload.push_back([audio] { audio->reset(); });
#endif
  m.add("audio.open", [audio](const Args& a) -> Value { return audio->open(toBool(arg(a, 0))); });
  m.add("audio.time", [context](const Args& a) -> Value { return context(arg(a, 0))->time(); });
  m.add("audio.latency", [audio](const Args&) -> Value { return audio->latency(); });
#if LUPINE_TESTING
  // the loudest sample since the last call; infinite if there was a bad one
  m.add("audio.peak", [audio](const Args&) -> Value { return static_cast<double>(audio->peak_.exchange(0)); });
  // (after how many seconds without sound the device sleeps) -> whether it does
  m.add("audio.idle", [audio](const Args& a) -> Value {
    if (!isNull(arg(a, 0))) audio->idleSeconds_ = toNumber(arg(a, 0));
    return audio->asleep();
  });
  // "calls that were late,the longest one" (1: as long as it lasts) since the last call
  m.add("audio.late", [audio](const Args&) -> Value { return std::to_string(audio->late_.exchange(0)) + "," + std::to_string(audio->longest_.exchange(0)); });
#endif
  m.add("audio.running", [audio](const Args& a) -> Value { return audio->running(toBool(arg(a, 0))), Value(); });
  // (type, destination)
  m.add("audio.node", [context](const Args& a) -> Value {
    auto audio = context(arg(a, 1));
    audio->open();
    const std::string& t = toString(arg(a, 0));
    static const std::map<std::string, Type> types = {
        {"gain", Type::Gain}, {"source", Type::Source}, {"oscillator", Type::Oscillator}, {"biquad", Type::Biquad},
        {"panner", Type::Panner}, {"shaper", Type::Shaper}, {"convolver", Type::Convolver}, {"compressor", Type::Compressor},
        {"delay", Type::Delay}};
    auto it = types.find(t);
    if (it == types.end()) throw std::runtime_error("audio: no such node type: " + t);
    return static_cast<double>(audio->make(it->second)->id);
  });
  m.add("audio.release", [context](const Args& a) -> Value {
    try {
      context(arg(a, 0))->release(toInt(arg(a, 0)));
    } catch (const std::exception&) {
      // the context is done
    }
    return {};
  });
  // (from, to, parameter or -1); node 1 is the destination
  m.add("audio.connect", [context](const Args& a) -> Value {
    auto c = context(arg(a, 0));
    c->post([c = c.get(), from = toInt(arg(a, 0)), to = toInt(arg(a, 1)), param = toInt(arg(a, 2))] {
      Node *f = c->find(from), *t = c->find(to);
      if (f && t) c->connect(*f, *t, param);
    });
    return {};
  });
  m.add("audio.disconnect", [context](const Args& a) -> Value {
    auto c = context(arg(a, 0));
    c->post([c = c.get(), from = toInt(arg(a, 0)), to = toInt(arg(a, 1)), param = toInt(arg(a, 2))] {
      Node *f = c->find(from), *t = to ? c->find(to) : nullptr;
      if (f && (t || !to)) c->disconnect(*f, t, param);
    });
    return {};
  });
  // (node, parameter, set | linear | exp | target | cancel | hold | value, value, time, constant)
  m.add("audio.param", [context](const Args& a) -> Value {
    auto audio = context(arg(a, 0));
    const int index = toInt(arg(a, 1));
    enum Op { Value_, Cancel, Hold, Set, Linear, Exp, Target };
    const Op op = static_cast<Op>(indexOf({"value", "cancel", "hold", "set", "linear", "exp", "target"}, toString(arg(a, 2))));
    audio->postTo(arg(a, 0), [audio = audio.get(), index, op, value = static_cast<float>(toNumber(arg(a, 3))), at = toNumber(arg(a, 4)), constant = toNumber(arg(a, 5))](Node& n) {
      if (index >= static_cast<int>(n.params.size())) return;
      Param& p = n.params[index];
      const double now = audio->time(), time = std::max(at, now);
      if (op == Value_) {
        p.value = value;
        p.from = now;
      } else if (op == Cancel || op == Hold) {
        const float held = op == Hold ? p.at(time) : 0;
        p.events.erase(std::remove_if(p.events.begin(), p.events.end(), [&](const Param::Event& e) { return e.time >= time; }), p.events.end());
        if (op == Hold) p.insert({Param::Event::Set, time, held, 0});
      } else {
        // a ramp starts now if nothing is scheduled before it
        if (p.events.empty()) p.from = now;
        p.insert({op == Set ? Param::Event::Set : op == Linear ? Param::Event::Linear : op == Exp ? Param::Event::Exp : Param::Event::Target, time, value, constant});
      }
    });
    return {};
  });
  m.add("audio.start", [context](const Args& a) -> Value {
    auto audio = context(arg(a, 0));
    audio->wake();
    audio->postTo(arg(a, 0), [audio = audio.get(), when = toNumber(arg(a, 1)), offset = toNumber(arg(a, 2)), duration = toNumber(arg(a, 3), INFINITY)](Node& n) {
      n.started = true;
      n.when = std::max(when, audio->time());
      n.offset = offset;
      n.duration = duration;
      if (n.buffer) n.position = n.offset * n.buffer->rate;
    });
    return {};
  });
  m.add("audio.stop", [context](const Args& a) -> Value {
    auto audio = context(arg(a, 0));
    audio->postTo(arg(a, 0), [audio = audio.get(), at = toNumber(arg(a, 1))](Node& n) { n.stopAt = std::max(at, audio->time()); });
    return {};
  });
  m.add("audio.set", [audio, context](const Args& a) -> Value {
    const std::string& name = toString(arg(a, 1));
    const Value& v = arg(a, 2);
    auto c = context(arg(a, 0));
    if (name == "buffer") {
      BufferRef buffer = isNull(v) ? nullptr : audio->buffer(v); // the same ones for all
      // for a convolver; here, as it takes a while
      std::shared_ptr<Node::Conv> conv = buffer && toBool(arg(a, 3)) ? std::make_shared<Node::Conv>(*buffer, true) : nullptr;
      // (what it had goes with the task)
      c->postTo(arg(a, 0), [held = std::make_shared<std::pair<BufferRef, std::shared_ptr<Node::Conv>>>(std::move(buffer), std::move(conv))](Node& n) {
        if (n.type == Type::Convolver) return n.conv.swap(held->second);
        n.buffer.swap(held->first);
        if (n.buffer) n.position = n.offset * n.buffer->rate;
      });
    } else if (name == "curve") {
      auto curve = std::make_shared<std::vector<float>>();
      if (!isNull(v)) {
        const auto& bytes = toBytes(v);
        curve->resize(bytes.size() / sizeof(float));
        std::memcpy(curve->data(), bytes.data(), curve->size() * sizeof(float));
      }
      c->postTo(arg(a, 0), [curve](Node& n) { n.curve.swap(*curve); });
    } else if (name == "type") {
      const int wave = indexOf({"sine", "square", "sawtooth", "triangle"}, toString(v));
      const int filter = indexOf({"lowpass", "highpass", "bandpass", "notch", "peaking", "lowshelf", "highshelf", "allpass"}, toString(v));
      c->postTo(arg(a, 0), [wave, filter](Node& n) {
        if (n.type == Type::Oscillator) n.wave = wave;
        else n.filter = filter;
      });
    } else {
      const int what = indexOf({"loop", "loopStart", "loopEnd", "pitchCorrection"}, name);
      const double number = std::holds_alternative<bool>(v) ? (toBool(v) ? 1 : 0) : toNumber(v);
      c->postTo(arg(a, 0), [what, number](Node& n) {
        if (what == 0) n.loop = number != 0;
        else if (what == 1) n.loopStart = number;
        else if (what == 2) n.loopEnd = number;
        else n.pitchCorrection = number != 0;
      });
    }
    return {};
  });
  m.add("audio.buffer", [audio](const Args& a) -> Value {
    auto b = std::make_shared<Buffer>();
    b->frames = static_cast<size_t>(toNumber(arg(a, 1)));
    b->rate = toInt(arg(a, 2));
    b->data.assign(static_cast<size_t>(std::max(1, toInt(arg(a, 0)))), std::vector<float>(b->frames, 0));
    return static_cast<double>(audio->addBuffer(b));
  });
  m.add("audio.write", [audio](const Args& a) -> Value {
    auto b = audio->buffer(arg(a, 0));
    const auto& bytes = toBytes(arg(a, 2));
    auto& ch = b->data.at(toInt(arg(a, 1)));
    std::memcpy(ch.data(), bytes.data(), std::min(bytes.size(), ch.size() * sizeof(float)));
    return {};
  });
  m.add("audio.read", [audio](const Args& a) -> Value {
    auto b = audio->buffer(arg(a, 0));
    const auto& ch = b->data.at(toInt(arg(a, 1)));
    std::vector<uint8_t> bytes(ch.size() * sizeof(float));
    std::memcpy(bytes.data(), ch.data(), bytes.size());
    return makeBytes(std::move(bytes));
  });
  // (bytes of a file, or its path; rate) -> "buffer,channels,frames,rate"
  m.add("audio.decode", [audio, &m](const Args& a) -> Value {
    std::vector<uint8_t> data;
    if (auto* path = std::get_if<std::string>(&arg(a, 0))) data = toBytes((*m.find("fs.read"))({*path}));
    else data = toBytes(arg(a, 0));
    BufferRef b;
    try {
      b = audio->decode(data, toNumber(arg(a, 1), audio->rate_));
    } catch (const std::exception&) {
      // the decoders of the platform read files
      const std::string file = m.host.directory("cache") + "/decode.tmp";
      (*m.find("fs.write"))({file, makeBytes(std::move(data))});
      Sound sound;
      if (!m.host.decodeSound(file, sound) || sound.channels < 1) throw;
      Audio::checkSound(sound.samples.size() / static_cast<size_t>(sound.channels), sound.channels, sound.rate, static_cast<int>(toNumber(arg(a, 1), audio->rate_)));
      b = Audio::split(sound.samples.data(), sound.samples.size() / sound.channels, sound.channels, sound.rate);
      b = Audio::resample(b, static_cast<int>(toNumber(arg(a, 1), audio->rate_)));
    }
    const std::string info = "," + std::to_string(b->data.size()) + "," + std::to_string(b->frames) + "," + std::to_string(b->rate);
    return std::to_string(audio->addBuffer(b)) + info;
  });
  m.add("audio.record", [audio](const Args& a) -> Value { return audio->record(toInt(arg(a, 0)), toInt(arg(a, 1))), Value(); });
  m.add("audio.stopRecording", [audio](const Args&) -> Value { return audio->stopRecording(), Value(); });
}

} // namespace lupine
