#pragma once
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <asyncinfo.h>
#include <roapi.h>
#include <winstring.h>
#include <wrl/client.h>

#include <lupine/modules.h>
#include <stdexcept>
#include <string>
#include "text.h"

namespace lupine {

// What the device can do, see src/device.ts. window: of the app
void registerPictures(Modules& m);
void registerDevice(Modules& m, HWND window, float scale);
void registerDesktop(Modules& m, HWND window); // src/desktop.ts
void registerNotifications(Modules& m, HWND window);
void registerGeolocation(Modules& m);
void addCameraView(const std::string& folder); // of its files

// COM, for the functions that run on threads of their own
struct Com {
  Com() { CoInitializeEx(nullptr, COINIT_MULTITHREADED); }
  ~Com() { CoUninitialize(); }
};

inline void check(HRESULT result, const char* what) {
  if (FAILED(result)) throw std::runtime_error(result == E_ACCESSDENIED ? std::string(what) + ": denied" : std::string(what) + " is not available on this computer");
}

// a string of WinRT
class RtText {
 public:
  explicit RtText(const std::wstring& text) { WindowsCreateString(text.c_str(), static_cast<UINT32>(text.size()), &text_); }
  ~RtText() { WindowsDeleteString(text_); }
  operator HSTRING() const { return text_; }

 private:
  HSTRING text_ = nullptr;
};

// until it is done; then GetResults
inline void wait(IUnknown* operation, const char* what) {
  ComPtr<IAsyncInfo> info;
  check(operation->QueryInterface(IID_PPV_ARGS(&info)), what);
  AsyncStatus status;
  HRESULT error = S_OK;
  while (SUCCEEDED(info->get_Status(&status)) && status == AsyncStatus::Started) Sleep(30);
  if (status == AsyncStatus::Error) info->get_ErrorCode(&error);
  check(status == AsyncStatus::Canceled ? E_ABORT : error, what);
}

} // namespace lupine
