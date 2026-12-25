#include "host.h"

#include <cstdio>
#include <cstdlib>
#include <memory>
#include <string>

#include <shellapi.h>

#include "pack.h"
#include "services.h"

namespace {

std::unique_ptr<lupine::WinHost> host;
std::unique_ptr<lupine::Runtime> runtime;
float scale = 1;

void resize(HWND window) {
  RECT r;
  GetClientRect(window, &r);
  host->resize(r.right, r.bottom);
  DWORD light = 1, size = sizeof light;
  RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme", RRF_RT_REG_DWORD, nullptr, &light, &size);
  runtime->setWindow({r.right / scale, r.bottom / scale, {}, light == 0});
}

// one for each app: the running one is found by it (its title may change, setTitle)
const wchar_t kClass[] = L"LupineWindow " LUPINE_APP_TITLE;
constexpr ULONG_PTR kLink = 0x4c4e;

bool isLink(const std::wstring& text) {
  const std::wstring start = L"" LUPINE_APP_SCHEME L":";
  return CompareStringOrdinal(text.c_str(), static_cast<int>(std::min(text.size(), start.size())), start.c_str(), static_cast<int>(start.size()), TRUE) == CSTR_EQUAL;
}

// the link with which the program was started
std::wstring startLink() {
  int count = 0;
  std::wstring link;
  LPWSTR* list = CommandLineToArgvW(GetCommandLineW(), &count);
  for (int i = 1; i < count && link.empty(); i++)
    if (isLink(list[i])) link = list[i];
  LocalFree(list);
  return link;
}

// scheme: links start this program
void registerScheme() {
  wchar_t program[MAX_PATH];
  GetModuleFileNameW(nullptr, program, MAX_PATH);
  const std::wstring key = L"Software\\Classes\\" LUPINE_APP_SCHEME, command = L"\"" + std::wstring(program) + L"\" \"%1\"";
  const auto write = [](const std::wstring& path, const wchar_t* name, const std::wstring& value) {
    wchar_t old[1024] = L"";
    DWORD size = sizeof old;
    if (RegGetValueW(HKEY_CURRENT_USER, path.c_str(), name, RRF_RT_REG_SZ, nullptr, old, &size) == ERROR_SUCCESS && value == old) return;
    RegSetKeyValueW(HKEY_CURRENT_USER, path.c_str(), name, REG_SZ, value.c_str(), static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t)));
  };
  write(key, nullptr, L"URL:" LUPINE_APP_TITLE);
  write(key, L"URL Protocol", L"");
  write(key + L"\\shell\\open\\command", nullptr, command);
}

LRESULT CALLBACK windowProc(HWND window, UINT message, WPARAM w, LPARAM l) {
  switch (message) {
    case WM_SIZE:
      if (!runtime) return 0;
      if (w != SIZE_MINIMIZED) resize(window);
      if (static bool away = false; away != (w == SIZE_MINIMIZED)) {
        away = !away;
        host->post([state = std::string(away ? "background" : "active")] {
          if (runtime) runtime->dispatchEvent(0, "appState", state);
        });
      }
      return 0;
    case WM_SETTINGCHANGE: // dark mode
      if (runtime) resize(window);
      return 0;
    case WM_SETFOCUS:
      if (host) host->onActivate();
      return 0;
    case WM_COPYDATA: { // a link that another instance was started with
      const auto* data = reinterpret_cast<COPYDATASTRUCT*>(l);
      // (any program can send this)
      if (!data || data->dwData != kLink || !data->lpData || data->cbData > 16384 || !host) break;
      const std::wstring link(static_cast<const wchar_t*>(data->lpData), data->cbData / sizeof(wchar_t));
      if (!isLink(link)) break;
      host->post([url = lupine::toUtf8(link)] {
        if (runtime) runtime->dispatchEvent(0, "url", url);
      });
      if (IsIconic(window)) ShowWindow(window, SW_RESTORE);
      SetForegroundWindow(window);
      return TRUE;
    }
    case WM_DPICHANGED: { // on another screen
      if (!runtime) break;
      scale = HIWORD(w) / 96.0f;
      host->setScale(scale);
      runtime->setPointScale(scale);
      const RECT& r = *reinterpret_cast<RECT*>(l);
      SetWindowPos(window, nullptr, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
      resize(window);
      runtime->dispatchEvent(0, "looks", {}); // canvases are painted again
      return 0;
    }
    case WM_DESTROY:
      if (WINDOWPLACEMENT at = {sizeof at}; host && GetWindowPlacement(window, &at)) {
        const RECT& r = at.rcNormalPosition;
        host->setItem("lupine.window", std::to_string(r.left) + "," + std::to_string(r.top) + "," + std::to_string(r.right) + "," + std::to_string(r.bottom));
      }
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(window, message, w, l);
}

} // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int show) {
  // per monitor v2, where available (Windows 10 1703+)
  using SetAwareness = BOOL(WINAPI*)(HANDLE);
  using GetDpi = UINT(WINAPI*)(HWND);
  HMODULE user32 = GetModuleHandleW(L"user32.dll");
  if (auto fn = reinterpret_cast<SetAwareness>(reinterpret_cast<void*>(GetProcAddress(user32, "SetProcessDpiAwarenessContext"))))
    fn(reinterpret_cast<HANDLE>(static_cast<INT_PTR>(-4)));

  const std::wstring link = startLink();
  if (HWND other = link.empty() ? nullptr : FindWindowW(kClass, nullptr)) {
    DWORD process = 0;
    GetWindowThreadProcessId(other, &process);
    AllowSetForegroundWindow(process);
    COPYDATASTRUCT data = {kLink, static_cast<DWORD>(link.size() * sizeof(wchar_t)), const_cast<wchar_t*>(link.data())};
    SendMessageW(other, WM_COPYDATA, 0, reinterpret_cast<LPARAM>(&data));
    return 0;
  }
  registerScheme();

  WNDCLASSW cls = {};
  cls.lpfnWndProc = windowProc;
  cls.hInstance = instance;
  cls.hCursor = LoadCursor(nullptr, IDC_ARROW);
  cls.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1)); // of the app, if it has one
  cls.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
  cls.lpszClassName = kClass;
  RegisterClassW(&cls);

  const int size[] = {LUPINE_WINDOW};
  HWND window = CreateWindowExW(0, cls.lpszClassName, L"" LUPINE_APP_TITLE, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                                CW_USEDEFAULT, CW_USEDEFAULT, size[0], size[1], nullptr, nullptr, instance, nullptr);
  if (auto fn = reinterpret_cast<GetDpi>(reinterpret_cast<void*>(GetProcAddress(user32, "GetDpiForWindow")))) {
    const UINT dpi = fn(window);
    if (dpi) scale = dpi / 96.0f;
  }
  if (scale != 1) SetWindowPos(window, nullptr, 0, 0, static_cast<int>(size[0] * scale), static_cast<int>(size[1] * scale), SWP_NOMOVE | SWP_NOZORDER);
#if LUPINE_TESTING
  int width, height; // lupine-native test --size
  if (const char* wanted = std::getenv("LUPINE_TEST_SIZE"); wanted && std::sscanf(wanted, "%dx%d", &width, &height) == 2) {
    RECT outer, inner;
    GetWindowRect(window, &outer);
    GetClientRect(window, &inner);
    SetWindowPos(window, nullptr, 0, 0, static_cast<int>(width * scale) + (outer.right - outer.left) - inner.right, static_cast<int>(height * scale) + (outer.bottom - outer.top) - inner.bottom, SWP_NOMOVE | SWP_NOZORDER);
  }
#endif

  host = std::make_unique<lupine::WinHost>(instance, window, scale);
  runtime = std::make_unique<lupine::Runtime>(*host, scale);
  host->attach(runtime.get());
#if !LUPINE_TESTING
  const lupine::Value last = host->getItem("lupine.window"); // where it was the last time
  RECT at;
  if (std::sscanf(lupine::toString(last).c_str(), "%ld,%ld,%ld,%ld", &at.left, &at.top, &at.right, &at.bottom) == 4 && MonitorFromRect(&at, MONITOR_DEFAULTTONULL))
    SetWindowPos(window, nullptr, at.left, at.top, at.right - at.left, at.bottom - at.top, SWP_NOZORDER);
#endif
  resize(window);

  bool started = false;
  std::vector<uint8_t> code;
  for (const char* name : {"app.qbc", "app.hbc", "app.js"}) {
    if (started || !host->readAsset(name, code)) continue;
    started = true;
    runtime->run(std::string(code.begin(), code.end()), name);
  }
  if (!started) host->log(3, "app.js / app.hbc / app.qbc not found");

  if (!link.empty()) runtime->dispatchEvent(0, "url", lupine::toUtf8(link));

  ShowWindow(window, show);
  UpdateWindow(window);

  MSG msg;
  const auto handle = [&](const MSG& m) {
    if (m.message == WM_KEYDOWN || m.message == WM_SYSKEYDOWN) host->keyPressed(m);
    if (m.message == WM_KEYDOWN && m.wParam == VK_TAB && host->focusNext(GetKeyState(VK_SHIFT) < 0)) return;
    if (m.message == WM_KEYDOWN && m.wParam == VK_ESCAPE) return runtime->dispatchEvent(0, "back", std::string("key"));
    TranslateMessage(&m);
    DispatchMessageW(&m);
  };
  while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
    handle(msg);
    // What is posted comes before input, timers and painting: tasks that post tasks (setTimeout 0) must not keep them waiting.
    if (msg.message != WM_APP + 1) continue; // kTaskMessage
    for (const UINT kind : {QS_INPUT, QS_TIMER, QS_PAINT}) {
      MSG next;
      if (!PeekMessageW(&next, nullptr, 0, 0, PM_REMOVE | kind << 16)) continue;
      if (next.message == WM_QUIT) {
        PostQuitMessage(static_cast<int>(next.wParam));
        break;
      }
      handle(next);
    }
  }
  // Threads (network, sound, ...) still use the runtime and the host, so nothing is taken down: the process just ends.
  host->attach(nullptr);
  runtime->finish();
  fflush(nullptr);
  TerminateProcess(GetCurrentProcess(), 0);
  return 0;
}
