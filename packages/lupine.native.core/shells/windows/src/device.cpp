// device.*, network.*, secure.*, biometrics.*, speech.*: see src/device.ts.
// windows.h comes with the old version of this
#include <winsock2.h>
#include "device.h"

#include <ws2ipdef.h>
#include <iphlpapi.h>
#include <netioapi.h>
#include <sapi.h>
#include <wincrypt.h>
#include <windows.security.credentials.ui.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <stdexcept>
#include <vector>
#include "services.h"

namespace lupine {

namespace {

std::wstring registryText(const wchar_t* path, const wchar_t* name) {
  wchar_t text[256] = L"";
  DWORD size = sizeof text;
  RegGetValueW(HKEY_LOCAL_MACHINE, path, name, RRF_RT_REG_SZ, nullptr, text, &size);
  return text;
}

template <typename T>
T function(const wchar_t* library, const char* name) {
  HMODULE module = LoadLibraryW(library);
  return module ? reinterpret_cast<T>(reinterpret_cast<void*>(GetProcAddress(module, name))) : nullptr;
}

// such as Europe/Berlin
std::string timezone() {
  DYNAMIC_TIME_ZONE_INFORMATION zone = {};
  GetDynamicTimeZoneInformation(&zone);
  // ICU is part of Windows; in newer versions in one library
  using ToId = int32_t(__cdecl*)(const wchar_t* windows, int32_t size, const char* region, wchar_t* id, int32_t capacity, int* error);
  static const ToId toId = [] {
    ToId fn = function<ToId>(L"icu.dll", "ucal_getTimeZoneIDForWindowsID");
    return fn ? fn : function<ToId>(L"icuin.dll", "ucal_getTimeZoneIDForWindowsID");
  }();
  wchar_t id[64] = L"";
  int error = 0;
  if (toId && toId(zone.TimeZoneKeyName, -1, nullptr, id, 64, &error) > 0 && error <= 0) return toUtf8(id);
  return toUtf8(zone.TimeZoneKeyName[0] ? zone.TimeZoneKeyName : zone.StandardName);
}

std::string info(float scale) {
  RTL_OSVERSIONINFOW version = {sizeof version};
  if (auto get = function<LONG(WINAPI*)(RTL_OSVERSIONINFOW*)>(L"ntdll.dll", "RtlGetVersion")) get(&version);
  const wchar_t* bios = L"HARDWARE\\DESCRIPTION\\System\\BIOS";
  std::wstring model = registryText(bios, L"SystemProductName"), maker = registryText(bios, L"SystemManufacturer");
  DWORD clock24 = 0, textScale = 100, size = sizeof textScale;
  GetLocaleInfoEx(LOCALE_NAME_USER_DEFAULT, LOCALE_ITIME | LOCALE_RETURN_NUMBER, reinterpret_cast<LPWSTR>(&clock24), sizeof clock24 / sizeof(wchar_t));
  RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Accessibility", L"TextScaleFactor", RRF_RT_REG_DWORD, nullptr, &textScale, &size);
  BOOL animations = TRUE; // Settings, Accessibility, Visual effects, Animation effects
  SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &animations, 0);
  return std::to_string(version.dwMajorVersion) + "." + std::to_string(version.dwMinorVersion) + "." + std::to_string(version.dwBuildNumber) + "\n" + (model.empty() ? "PC" : toUtf8(model)) + "\n" + toUtf8(maker) + "\n" LUPINE_APP_VERSION "\n" LUPINE_APP_ID "\n0\n" +
         std::to_string(scale) + "\n" + timezone() + "\n" + (clock24 ? "1" : "0") + "\n" + std::to_string(textScale / 100.0) + (animations ? "\n0" : "\n1");
}

// of the connected adapter that Windows prefers
std::string networkKind() {
  ULONG size = 32768, result;
  std::vector<uint8_t> buffer;
  do {
    buffer.resize(size);
    result = GetAdaptersAddresses(AF_UNSPEC, GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER, nullptr, reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buffer.data()), &size);
  } while (result == ERROR_BUFFER_OVERFLOW);
  if (result != NO_ERROR) return "none";
  const IP_ADAPTER_ADDRESSES* best = nullptr;
  for (auto* a = reinterpret_cast<const IP_ADAPTER_ADDRESSES*>(buffer.data()); a; a = a->Next)
    if (a->OperStatus == IfOperStatusUp && a->IfType != IF_TYPE_SOFTWARE_LOOPBACK && a->FirstGatewayAddress && (!best || a->Ipv4Metric < best->Ipv4Metric)) best = a;
  if (!best) return "none";
  return best->IfType == IF_TYPE_IEEE80211 ? "wifi" : best->IfType == IF_TYPE_ETHERNET_CSMACD ? "ethernet" : best->IfType == 243 || best->IfType == 244 ? "cellular" : "unknown";
}

Modules* networkModules = nullptr;
Host* networkHost = nullptr; // it outlives the modules
void WINAPI networkChanged(void*, MIB_IPINTERFACE_ROW*, MIB_NOTIFICATION_TYPE) {
  networkHost->post([kind = networkKind()] { networkModules->emit("network", kind); });
}

// encrypted for the user of Windows
const wchar_t kSecrets[] = L"Software\\Lupine\\Secure\\" LUPINE_APP_ID;

Value getSecret(const std::wstring& name) {
  DWORD size = 0;
  if (RegGetValueW(HKEY_CURRENT_USER, kSecrets, name.c_str(), RRF_RT_REG_BINARY, nullptr, nullptr, &size) != ERROR_SUCCESS) return {};
  std::vector<BYTE> data(size);
  RegGetValueW(HKEY_CURRENT_USER, kSecrets, name.c_str(), RRF_RT_REG_BINARY, nullptr, data.data(), &size);
  DATA_BLOB in = {size, data.data()}, out = {};
  if (!CryptUnprotectData(&in, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) throw std::runtime_error("cannot decrypt");
  const std::string text(reinterpret_cast<char*>(out.pbData), out.cbData);
  LocalFree(out.pbData);
  return text;
}

void setSecret(const std::wstring& name, std::string text) {
  DATA_BLOB in = {static_cast<DWORD>(text.size()), reinterpret_cast<BYTE*>(text.data())}, out = {};
  if (!CryptProtectData(&in, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) throw std::runtime_error("cannot encrypt");
  const LSTATUS status = RegSetKeyValueW(HKEY_CURRENT_USER, kSecrets, name.c_str(), REG_BINARY, out.pbData, out.cbData);
  LocalFree(out.pbData);
  if (status != ERROR_SUCCESS) throw std::runtime_error("cannot store");
}

// Windows Hello. The interface for programs with a window of their own isn't in all headers.
using namespace ABI::Windows::Security::Credentials::UI;
using Verification = ABI::Windows::Foundation::IAsyncOperation<UserConsentVerificationResult>;
using Availability = ABI::Windows::Foundation::IAsyncOperation<UserConsentVerifierAvailability>;
const wchar_t kVerifier[] = L"Windows.Security.Credentials.UI.UserConsentVerifier";
const IID kInterop = {0x39e050c3, 0x4e74, 0x441a, {0x8d, 0xc0, 0xb8, 0x11, 0x04, 0xdf, 0x94, 0x9c}};
struct VerifierInterop : IInspectable {
  virtual HRESULT STDMETHODCALLTYPE RequestVerificationForWindowAsync(HWND window, HSTRING message, REFIID iid, void** operation) = 0;
};

bool helloAvailable() {
  ComPtr<IUserConsentVerifierStatics> verifier;
  ComPtr<Availability> operation;
  UserConsentVerifierAvailability result;
  check(RoGetActivationFactory(RtText(kVerifier), IID_PPV_ARGS(&verifier)), "Windows Hello");
  check(verifier->CheckAvailabilityAsync(&operation), "Windows Hello");
  wait(operation.Get(), "Windows Hello");
  check(operation->GetResults(&result), "Windows Hello");
  return result == UserConsentVerifierAvailability_Available;
}

bool authenticate(HWND window, const std::wstring& reason) {
  ComPtr<VerifierInterop> verifier;
  ComPtr<Verification> operation;
  UserConsentVerificationResult result;
  check(RoGetActivationFactory(RtText(kVerifier), kInterop, reinterpret_cast<void**>(verifier.GetAddressOf())), "Windows Hello");
  check(verifier->RequestVerificationForWindowAsync(window, RtText(reason), __uuidof(Verification), reinterpret_cast<void**>(operation.GetAddressOf())), "Windows Hello");
  wait(operation.Get(), "Windows Hello");
  check(operation->GetResults(&result), "Windows Hello");
  if (result == UserConsentVerificationResult_Verified) return true;
  if (result == UserConsentVerificationResult_Canceled || result == UserConsentVerificationResult_RetriesExhausted) return false;
  throw std::runtime_error("Windows Hello is not available on this computer");
}

// number, text, language, rate, pitch, volume; until it has been spoken or a later number is stopped
void speak(const Args& a, const std::atomic<double>& stopped) {
  const double number = toNumber(arg(a, 0));
  if (number <= stopped) return;
  Com com;
  ComPtr<ISpVoice> voice;
  if (FAILED(CoCreateInstance(__uuidof(SpVoice), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&voice)))) throw std::runtime_error("no speech engine");
  voice->SetRate(static_cast<long>(std::lround(10 * std::log(std::max(0.1, toNumber(arg(a, 3), 1))) / std::log(3.0))));
  voice->SetVolume(static_cast<USHORT>(std::lround(100 * std::min(1.0, toNumber(arg(a, 5), 1)))));
  std::wstring xml = L"<pitch absmiddle=\"" + std::to_wstring(std::lround(24 * std::log2(std::max(0.1, toNumber(arg(a, 4), 1))))) + L"\"/>";
  if (const LCID language = LocaleNameToLCID(toWide(toString(arg(a, 2))).c_str(), 0); language && toString(arg(a, 2)).size()) {
    wchar_t id[32];
    swprintf(id, 32, L"<lang langid=\"%x\"/>", static_cast<unsigned>(language));
    xml += id;
  }
  for (wchar_t c : toWide(toString(arg(a, 1)))) xml += c == L'<' ? std::wstring(L"&lt;") : c == L'&' ? std::wstring(L"&amp;") : std::wstring(1, c);
  // what starts with a tag is taken for XML
  if (FAILED(voice->Speak(xml.c_str(), SPF_ASYNC, nullptr))) throw std::runtime_error("no speech engine");
  while (voice->WaitUntilDone(100) == S_FALSE)
    if (number <= stopped) {
      voice->Speak(nullptr, SPF_PURGEBEFORESPEAK, nullptr);
      return;
    }
}

} // namespace

void registerDevice(Modules& m, HWND window, float scale) {
  m.add("device.info", [scale](const Args&) -> Value { return info(scale); });
  m.add("device.openSettings", [](const Args&) -> Value { return openLink(L"ms-settings:privacy"), Value(); });

  m.add("network.watch", [&m](const Args&) -> Value { // called once
    networkModules = &m;
    networkHost = &m.host;
    HANDLE handle;
    NotifyIpInterfaceChange(AF_UNSPEC, networkChanged, nullptr, FALSE, &handle);
    return networkKind();
  });

  m.add("secure.get", [](const Args& a) { return getSecret(toWide(toString(arg(a, 0)))); });
  m.add("secure.set", [](const Args& a) -> Value { return setSecret(toWide(toString(arg(a, 0))), toString(arg(a, 1))), Value(); });
  m.add("secure.remove", [](const Args& a) -> Value { return RegDeleteKeyValueW(HKEY_CURRENT_USER, kSecrets, toWide(toString(arg(a, 0))).c_str()), Value(); });

  m.add("biometrics.available", [](const Args&) -> Value {
    Com com;
    try {
      return std::string(helloAvailable() ? "other" : "none");
    } catch (const std::exception&) {
      return std::string("none");
    }
  });
  m.add("biometrics.authenticate", [window](const Args& a) -> Value {
    Com com;
    return authenticate(window, toWide(toString(arg(a, 0))));
  });

  auto stopped = std::make_shared<std::atomic<double>>(0);
  m.add("speech.speak", [stopped](const Args& a) -> Value { return speak(a, *stopped), Value(); });
  m.add("speech.stop", [stopped](const Args& a) -> Value { return *stopped = toNumber(arg(a, 0)), Value(); }); // on the UI thread
}

} // namespace lupine
