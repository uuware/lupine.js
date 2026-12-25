// notifications.*: see src/device.ts. Balloons of an icon next to the clock, which Windows shows as notifications,
// while the program runs. (Toasts that Windows keeps need an installed program.)
#include "device.h"

#include <shellapi.h>

#include <ctime>
#include <map>
#include <mutex>

namespace lupine {

namespace {

struct Item {
  std::wstring title, body;
  double at = 0; // ms
  std::string repeat, data;
};

double now() {
  FILETIME t;
  GetSystemTimeAsFileTime(&t);
  return ((static_cast<uint64_t>(t.dwHighDateTime) << 32 | t.dwLowDateTime) - 116444736000000000ull) / 10000.0;
}

// on the clock of the computer, also when it is changed in between
double nextTime(double at, const std::string& repeat) {
  time_t seconds = static_cast<time_t>(at / 1000);
  std::tm day = *std::localtime(&seconds);
  while (seconds * 1000.0 <= now()) {
    day.tm_mday += repeat == "week" ? 7 : 1;
    day.tm_isdst = -1;
    seconds = std::mktime(&day);
  }
  return seconds * 1000.0;
}

class Tray {
 public:
  Tray(Modules& m, HWND window) : modules_(m), window_(window) {}

  void set(const std::string& id, Item item) {
    if (!item.repeat.empty()) item.at = nextTime(item.at, item.repeat);
    {
      std::lock_guard<std::mutex> lock(mutex_);
      items_[id] = std::move(item);
    }
    modules_.host.post([this] { open(); });
  }
  // '' all
  void remove(const std::string& id) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (id.empty()) items_.clear();
    else items_.erase(id);
  }
  std::string pending() {
    std::lock_guard<std::mutex> lock(mutex_);
    std::string text;
    for (auto& [id, i] : items_) text += (text.empty() ? "" : "\x1e") + id + "\x1f" + toUtf8(i.title) + "\x1f" + toUtf8(i.body) + "\x1f" + std::to_string(static_cast<long long>(i.at));
    return text;
  }

  void remove() {
    if (!tray_) return;
    NOTIFYICONDATAW data = icon();
    Shell_NotifyIconW(NIM_DELETE, &data);
  }

 private:
  static constexpr UINT kIcon = WM_APP + 1;

  // UI thread
  void open() {
    if (!tray_) {
      WNDCLASSW cls = {};
      cls.lpfnWndProc = proc;
      cls.hInstance = GetModuleHandleW(nullptr);
      cls.lpszClassName = L"LupineTray";
      RegisterClassW(&cls);
      tray_ = CreateWindowExW(0, cls.lpszClassName, L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, cls.hInstance, nullptr);
      SetWindowLongPtrW(tray_, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(this));
    }
    SetTimer(tray_, 1, 500, nullptr);
  }

  void tick() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (items_.empty()) KillTimer(tray_, 1);
    for (auto it = items_.begin(); it != items_.end(); ++it) {
      Item& item = it->second;
      if (item.at > now()) continue;
      show(item);
      shown_ = it->first + "\n" + item.data;
      if (item.repeat.empty()) items_.erase(it);
      else item.at = nextTime(item.at, item.repeat);
      break; // one at a time
    }
  }

  void show(const Item& item) {
    NOTIFYICONDATAW data = icon();
    data.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_INFO;
    data.uCallbackMessage = kIcon;
    data.hIcon = reinterpret_cast<HICON>(GetClassLongPtrW(window_, GCLP_HICON));
    if (!data.hIcon) data.hIcon = LoadIcon(nullptr, IDI_APPLICATION);
    GetWindowTextW(window_, data.szTip, ARRAYSIZE(data.szTip));
    lstrcpynW(data.szInfoTitle, item.title.c_str(), ARRAYSIZE(data.szInfoTitle));
    // nothing shows without a text
    lstrcpynW(data.szInfo, item.body.empty() ? item.title.c_str() : item.body.c_str(), ARRAYSIZE(data.szInfo));
    if (!Shell_NotifyIconW(NIM_MODIFY, &data)) Shell_NotifyIconW(NIM_ADD, &data);
  }

  NOTIFYICONDATAW icon() const {
    NOTIFYICONDATAW data = {};
    data.cbSize = sizeof data;
    data.hWnd = tray_;
    data.uID = 1;
    return data;
  }

  static LRESULT CALLBACK proc(HWND window, UINT message, WPARAM w, LPARAM l) {
    auto* tray = reinterpret_cast<Tray*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (tray && message == WM_TIMER) tray->tick();
    if (tray && message == kIcon && (l == NIN_BALLOONUSERCLICK || l == NIN_BALLOONTIMEOUT || l == WM_LBUTTONUP)) {
      NOTIFYICONDATAW data = tray->icon();
      Shell_NotifyIconW(NIM_DELETE, &data);
      if (l != NIN_BALLOONTIMEOUT) {
        if (IsIconic(tray->window_)) ShowWindow(tray->window_, SW_RESTORE);
        SetForegroundWindow(tray->window_);
        tray->modules_.emit("notification", "\x01" "local\n" + tray->shown_);
      }
      return 0;
    }
    return DefWindowProcW(window, message, w, l);
  }

  Modules& modules_;
  HWND window_, tray_ = nullptr;
  std::mutex mutex_;
  std::map<std::string, Item> items_;
  std::string shown_; // id \n data
};

} // namespace

void registerNotifications(Modules& m, HWND window) {
  auto tray = std::make_shared<Tray>(m, window);
  m.atEnd.push_back([tray] { tray->remove(); });
  m.add("notifications.permission", [](const Args&) -> Value { return std::string("granted"); });
  m.add("notifications.schedule", [tray](const Args& a) -> Value {
    return tray->set(toString(arg(a, 0)), {toWide(toString(arg(a, 1))), toWide(toString(arg(a, 2))), toNumber(arg(a, 3)), toString(arg(a, 4)), toString(arg(a, 5))}), Value();
  });
  m.add("notifications.cancel", [tray](const Args& a) -> Value { return tray->remove(toString(arg(a, 0))), Value(); });
  m.add("notifications.cancelAll", [tray](const Args&) -> Value { return tray->remove(""), Value(); });
  m.add("notifications.pending", [tray](const Args&) -> Value { return tray->pending(); });
}

} // namespace lupine
