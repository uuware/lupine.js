// desktop.*: folders, dialogs, files that are dropped on the window. See src/desktop.ts.
#include "device.h"

#include <commctrl.h>
#include <knownfolders.h>
#include <shellapi.h>
#include <shlobj.h>

#include <algorithm>
#include <stdexcept>

#include "services.h"

namespace lupine {
namespace {

std::string toPath(std::wstring path) {
  std::replace(path.begin(), path.end(), L'\\', L'/');
  while (path.size() > 3 && path.back() == L'/') path.pop_back();
  return toUtf8(path);
}

std::wstring fromPath(const std::string& path) {
  std::wstring w = toWide(path);
  std::replace(w.begin(), w.end(), L'/', L'\\');
  return w;
}

std::string knownFolder(const std::string& kind) {
  if (kind == "program") return toPath(programFolder());
  if (kind == "temp") {
    wchar_t path[MAX_PATH] = L"";
    GetTempPathW(MAX_PATH, path);
    return toPath(path);
  }
  PWSTR path = nullptr;
  SHGetKnownFolderPath(kind == "home" ? FOLDERID_Profile : kind == "videos" ? FOLDERID_Videos : FOLDERID_Downloads, 0, nullptr, &path);
  const std::string result = path ? toPath(path) : "";
  CoTaskMemFree(path);
  return result;
}

std::string choose(HWND window, const std::wstring& saveAs) {
  ComPtr<IFileDialog> dialog;
  if (FAILED(CoCreateInstance(saveAs.empty() ? CLSID_FileOpenDialog : CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dialog)))) throw std::runtime_error("no file dialog");
  dialog->SetOptions(FOS_FORCEFILESYSTEM | (saveAs.empty() ? FOS_PICKFOLDERS : FOS_OVERWRITEPROMPT));
  if (!saveAs.empty()) dialog->SetFileName(saveAs.c_str());
  ComPtr<IShellItem> item;
  PWSTR path = nullptr;
  if (FAILED(dialog->Show(window)) || FAILED(dialog->GetResult(&item)) || FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &path))) return "";
  const std::string result = toPath(path);
  CoTaskMemFree(path);
  return result;
}

LRESULT CALLBACK onDrop(HWND window, UINT message, WPARAM w, LPARAM l, UINT_PTR, DWORD_PTR modules) {
  if (message != WM_DROPFILES) return DefSubclassProc(window, message, w, l);
  const HDROP drop = reinterpret_cast<HDROP>(w);
  POINT at;
  DragQueryPoint(drop, &at);
  const float scale = GetDeviceCaps(GetDC(nullptr), LOGPIXELSX) / 96.0f;
  std::string text = std::to_string(at.x / scale) + "," + std::to_string(at.y / scale);
  for (UINT i = 0, n = DragQueryFileW(drop, 0xffffffff, nullptr, 0); i < n; i++) {
    std::wstring path(DragQueryFileW(drop, i, nullptr, 0) + 1, L'\0');
    path.resize(DragQueryFileW(drop, i, path.data(), static_cast<UINT>(path.size())));
    text += "\n" + toPath(path);
  }
  DragFinish(drop);
  reinterpret_cast<Modules*>(modules)->emit("drop", text);
  return 0;
}

} // namespace

void registerDesktop(Modules& m, HWND window) {
  m.add("desktop.folder", [](const Args& a) -> Value { return knownFolder(toString(arg(a, 0))); });
  // the title of the window: setTitle of lupine.native.core (title: for the checks)
  m.add("desktop.setTitle", [window](const Args& a) -> Value { return SetWindowTextW(window, toWide(toString(arg(a, 0))).c_str()), Value(); });
  m.add("desktop.title", [window](const Args&) -> Value {
    std::wstring title(GetWindowTextLengthW(window) + 1, L'\0');
    title.resize(GetWindowTextW(window, title.data(), static_cast<int>(title.size())));
    return toUtf8(title);
  });
  m.add("desktop.acceptDrops", [window, &m](const Args&) -> Value {
    SetWindowSubclass(window, onDrop, 1, reinterpret_cast<DWORD_PTR>(&m));
    DragAcceptFiles(window, TRUE);
    return {};
  });
  // a dialog has a message loop of its own: not inside of the JS call
  const auto later = [&m](const char* name, std::function<Value(const std::string& path)> fn) {
    m.addAsync(name, [&m, fn](const Args& a, const Modules::Answer& answer) {
      m.host.post([fn, answer, path = toString(arg(a, 0))] {
        try {
          answer(true, fn(path));
        } catch (const std::exception& e) {
          answer(false, std::string(e.what()));
        }
      });
    });
  };
  later("desktop.pickFolder", [window](const std::string&) -> Value { return choose(window, L""); });
  later("desktop.saveFile", [window](const std::string& name) -> Value { return choose(window, toWide(name)); });
  later("desktop.reveal", [](const std::string& path) -> Value {
    ShellExecuteW(nullptr, L"open", L"explorer.exe", (L"/select,\"" + fromPath(path) + L"\"").c_str(), nullptr, SW_SHOWNORMAL);
    return {};
  });
  later("desktop.open", [](const std::string& path) -> Value { return openLink(fromPath(path)), Value(); });
}

} // namespace lupine
