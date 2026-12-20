#pragma once
#include <chrono>
#include <condition_variable>
#include <deque>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include "engine.h"
#include "host.h"

namespace lupine {

// One thread that runs its tasks in order. The thread may outlive the queue, so what they share belongs to both.
class SerialQueue {
 public:
  SerialQueue() {
    std::thread([s = state_] { s->run(); }).detach();
  }
  ~SerialQueue() {
    std::lock_guard<std::mutex> lock(state_->mutex);
    state_->stop = true;
    state_->changed.notify_all();
  }
  void add(std::function<void()> task) {
    std::lock_guard<std::mutex> lock(state_->mutex);
    state_->tasks.push_back(std::move(task));
    state_->changed.notify_all();
  }
  // waits until everything is done, but not for ever
  void finish(std::chrono::steady_clock::time_point until) {
    std::unique_lock<std::mutex> lock(state_->mutex);
    state_->changed.wait_until(lock, until, [this] { return state_->tasks.empty() && !state_->busy; });
  }

 private:
  struct State {
    void run() {
      std::unique_lock<std::mutex> lock(mutex);
      for (;;) {
        changed.wait(lock, [this] { return stop || !tasks.empty(); });
        if (stop) return;
        auto task = std::move(tasks.front());
        tasks.pop_front();
        busy = true;
        lock.unlock();
        task();
        task = nullptr;
        lock.lock();
        busy = false;
        changed.notify_all();
      }
    }
    std::mutex mutex;
    std::condition_variable changed;
    std::deque<std::function<void()>> tasks;
    bool busy = false, stop = false;
  };
  std::shared_ptr<State> state_ = std::make_shared<State>();
};

// Native functions by name ("area.function"). JS calls them with native.call (answered later, run on a thread of the
// area) or native.callSync (on the UI thread).
class Modules {
 public:
  using Function = std::function<Value(const Args& args)>;
  // any thread, once
  using Answer = std::function<void(bool ok, Value value)>;
  using Async = std::function<void(const Args& args, const Answer& answer)>;

  Modules(Host& host, std::function<void(const std::string& event, Value payload)> emit) : host(host), emit(std::move(emit)) {}

  void add(const std::string& name, Function fn) { functions_[name] = std::move(fn); }
  const Function* find(const std::string& name) const {
    auto it = functions_.find(name);
    return it == functions_.end() ? nullptr : &it->second;
  }
  // called on the UI thread (only with native.call); it has threads of its own, or waits for something
  void addAsync(const std::string& name, Async fn) { async_[name] = std::move(fn); }
  const Async* findAsync(const std::string& name) const {
    auto it = async_.find(name);
    return it == async_.end() ? nullptr : &it->second;
  }
  SerialQueue& queue(const std::string& name) {
    auto& q = queues_[name.substr(0, name.find('.'))];
    if (!q) q = std::make_unique<SerialQueue>();
    return *q;
  }

  // before the process ends: what is being written should be complete
  void finish(std::chrono::milliseconds time) {
    for (auto& fn : atEnd) fn();
    const auto until = std::chrono::steady_clock::now() + time;
    for (auto& q : queues_) q.second->finish(until);
  }

  Host& host;
  // UI thread: event of the app (node 0)
  const std::function<void(const std::string& event, Value payload)> emit;
  // UI thread: globalThis[object] = functions, see engine.h
  std::function<void(const std::string& object, const std::vector<JsEngine::Fast>& functions, std::shared_ptr<void> self)> setFast;
  // UI thread: called when JS is done for now
  std::vector<std::function<void()>> afterJs;
  // UI thread: the app ends
  std::vector<std::function<void()>> atEnd;
  // UI thread: lupine-native dev loads the app again (hot reload): what it plays or runs stops
  std::vector<std::function<void()>> atReload;

 private:
  std::map<std::string, Function> functions_;
  std::map<std::string, Async> async_;
  std::map<std::string, std::unique_ptr<SerialQueue>> queues_;
};

void registerFiles(Modules& modules);
void registerAudio(Modules& modules);
void registerGL(Modules& modules);
void registerProcess(Modules& modules);
void registerPack(Modules& modules);

} // namespace lupine

// What an app brings along: "lupineNative": { "modules": "native" } in its package.json names a folder with a
// CMakeLists.txt that builds a static library lupine_app_modules, which defines this function.
void lupineRegisterModules(lupine::Modules& modules);
// The C++ of the plugins ("cpp" in their package.json); lupine-native writes it.
void lupineRegisterPlugins(lupine::Modules& modules);
