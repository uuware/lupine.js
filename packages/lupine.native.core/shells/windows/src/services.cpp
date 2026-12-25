#include "services.h"

#include <cstdlib>
#include <knownfolders.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <shellapi.h>
#include <shlobj.h>
#include <winhttp.h>

#include <cstdio>
#include <cstring>
#include <stdexcept>
#include "text.h"

namespace lupine {

namespace {

[[noreturn]] void fail(const std::string& what) { throw std::runtime_error(what + " (error " + std::to_string(GetLastError()) + ")"); }

struct Internet {
  HINTERNET handle;
  ~Internet() {
    if (handle) WinHttpCloseHandle(handle);
  }
};

std::wstring query(HINTERNET request, DWORD what) {
  DWORD size = 0;
  WinHttpQueryHeaders(request, what, WINHTTP_HEADER_NAME_BY_INDEX, nullptr, &size, WINHTTP_NO_HEADER_INDEX);
  std::wstring text(size / sizeof(wchar_t), L'\0');
  if (!size || !WinHttpQueryHeaders(request, what, WINHTTP_HEADER_NAME_BY_INDEX, text.data(), &size, WINHTTP_NO_HEADER_INDEX)) return L"";
  text.resize(size / sizeof(wchar_t));
  return text;
}

} // namespace

std::vector<uint8_t> httpFetch(const std::string& method, const std::string& url, const std::string& headers, const std::vector<uint8_t>& body, bool follow, double max, const std::string& file) {
  const std::wstring wide = toWide(url);
  wchar_t host[256], path[4096], extra[4096];
  URL_COMPONENTS parts = {};
  parts.dwStructSize = sizeof parts;
  parts.lpszHostName = host;
  parts.dwHostNameLength = 256;
  parts.lpszUrlPath = path;
  parts.dwUrlPathLength = 4096;
  parts.lpszExtraInfo = extra;
  parts.dwExtraInfoLength = 4096;
  if (!WinHttpCrackUrl(wide.c_str(), 0, 0, &parts)) throw std::runtime_error("bad url: " + url);
  std::wstring target = std::wstring(path) + extra;
  target = target.substr(0, target.find(L'#'));
  if (target.empty() || target[0] != L'/') target.insert(0, L"/");

  static HINTERNET session = [] {
    HINTERNET s = WinHttpOpen(L"Lupine", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!s) s = WinHttpOpen(L"Lupine", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    return s;
  }();
  Internet connection{WinHttpConnect(session, host, parts.nPort, 0)};
  if (!connection.handle) fail("cannot connect");
  Internet request{WinHttpOpenRequest(connection.handle, toWide(method).c_str(), target.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, parts.nScheme == INTERNET_SCHEME_HTTPS ? WINHTTP_FLAG_SECURE : 0)};
  if (!request.handle) fail("cannot open " + url);
  WinHttpSetTimeouts(request.handle, 30000, 30000, 60000, 60000);
  // cookies are up to the app, and redirects of fetch (src/polyfills.ts)
  DWORD off = WINHTTP_DISABLE_COOKIES | (follow ? 0 : WINHTTP_DISABLE_REDIRECTS);
  WinHttpSetOption(request.handle, WINHTTP_OPTION_DISABLE_FEATURE, &off, sizeof off);
  DWORD unpack = WINHTTP_DECOMPRESSION_FLAG_ALL;
  WinHttpSetOption(request.handle, WINHTTP_OPTION_DECOMPRESSION, &unpack, sizeof unpack);
  std::wstring list = toWide(headers);
  for (size_t at = 0; (at = list.find(L'\n', at)) != std::wstring::npos; at += 2) list.replace(at, 1, L"\r\n");
  if (!list.empty()) WinHttpAddRequestHeaders(request.handle, list.c_str(), static_cast<DWORD>(-1), WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE);
  if (!WinHttpSendRequest(request.handle, WINHTTP_NO_ADDITIONAL_HEADERS, 0, body.empty() ? WINHTTP_NO_REQUEST_DATA : const_cast<uint8_t*>(body.data()), static_cast<DWORD>(body.size()), static_cast<DWORD>(body.size()), 0) ||
      !WinHttpReceiveResponse(request.handle, nullptr))
    fail("no answer from " + toUtf8(host));

  // a good answer goes into the file as it comes, its size is the body then
  const int code = std::atoi(toUtf8(query(request.handle, WINHTTP_QUERY_STATUS_CODE)).c_str());
  const std::wstring target_file = toWide(file), part = target_file + L".part";
  FILE* saved = nullptr;
  if (!file.empty() && code >= 200 && code < 300 && !(saved = _wfopen(part.c_str(), L"wb"))) throw std::runtime_error("can't write " + file);
  struct Closer {
    FILE*& f;
    const std::wstring& part;
    ~Closer() {
      if (f) std::fclose(f), DeleteFileW(part.c_str());
    }
  } closer{saved, part};
  double total = 0;
  std::vector<uint8_t> content;
  for (;;) {
    DWORD size = 0, done = 0;
    if (!WinHttpQueryDataAvailable(request.handle, &size)) {
      if (!follow && code >= 300 && code < 400) break; // (Wine gives no body of a redirect that it doesn't follow)
      fail("connection lost");
    }
    if (!size) break;
    const size_t at = content.size();
    content.resize(at + size);
    if (!WinHttpReadData(request.handle, content.data() + at, size, &done)) fail("connection lost");
    content.resize(at + done);
    total += done;
    if (max > 0 && total > max) throw std::runtime_error("the answer is larger than " + std::to_string(static_cast<long long>(max)) + " bytes");
    if (saved) {
      if (std::fwrite(content.data(), 1, content.size(), saved) != content.size()) throw std::runtime_error("can't write " + file);
      content.clear();
    }
  }
  if (saved) {
    const bool written = std::fclose(saved) == 0;
    saved = nullptr;
    if (!written || !MoveFileExW(part.c_str(), target_file.c_str(), MOVEFILE_REPLACE_EXISTING)) throw std::runtime_error("can't write " + file);
    const std::string size = std::to_string(static_cast<long long>(total));
    content.assign(size.begin(), size.end());
  }

  wchar_t final[4096] = L"";
  DWORD size = sizeof final;
  WinHttpQueryOption(request.handle, WINHTTP_OPTION_URL, final, &size);
  std::string head = toUtf8(query(request.handle, WINHTTP_QUERY_STATUS_CODE)) + "\n" + (final[0] ? toUtf8(final) : url);
  const std::string raw = toUtf8(query(request.handle, WINHTTP_QUERY_RAW_HEADERS_CRLF));
  // the first line is the status
  for (size_t at = raw.find("\r\n"); at != std::string::npos;) {
    const size_t next = raw.find("\r\n", at + 2);
    const std::string line = raw.substr(at + 2, next == std::string::npos ? std::string::npos : next - at - 2);
    if (line.find(": ") != std::string::npos) head += "\n" + line;
    at = next;
  }
  const uint32_t headSize = static_cast<uint32_t>(head.size());
  std::vector<uint8_t> out(4 + head.size() + content.size());
  std::memcpy(out.data(), &headSize, 4);
  std::memcpy(out.data() + 4, head.data(), head.size());
  if (!content.empty()) std::memcpy(out.data() + 4 + head.size(), content.data(), content.size());
  return out;
}

bool readFile(const std::wstring& path, std::vector<uint8_t>& data) {
  FILE* f = _wfopen(path.c_str(), L"rb");
  if (!f) return false;
  uint8_t buffer[65536];
  data.clear();
  for (size_t n; (n = fread(buffer, 1, sizeof buffer, f)) > 0;) data.insert(data.end(), buffer, buffer + n);
  fclose(f);
  return true;
}

std::wstring programFolder() {
  wchar_t path[MAX_PATH];
  GetModuleFileNameW(nullptr, path, MAX_PATH);
  const std::wstring file = path;
  return file.substr(0, file.find_last_of(L"\\/") + 1);
}

void setClipboard(HWND window, const std::string& text) {
  const std::wstring wide = toWide(text);
  if (!OpenClipboard(window)) fail("the clipboard is busy");
  EmptyClipboard();
  if (HGLOBAL memory = GlobalAlloc(GMEM_MOVEABLE, (wide.size() + 1) * sizeof(wchar_t))) {
    std::memcpy(GlobalLock(memory), wide.c_str(), (wide.size() + 1) * sizeof(wchar_t));
    GlobalUnlock(memory);
    SetClipboardData(CF_UNICODETEXT, memory);
  }
  CloseClipboard();
}

std::string getClipboard(HWND window) {
  std::string text;
  if (!OpenClipboard(window)) return text;
  if (HANDLE data = GetClipboardData(CF_UNICODETEXT)) {
    if (auto* p = static_cast<const wchar_t*>(GlobalLock(data))) text = toUtf8(p);
    GlobalUnlock(data);
  }
  CloseClipboard();
  return text;
}

void openLink(const std::wstring& link, const wchar_t* verb) {
  if (reinterpret_cast<INT_PTR>(ShellExecuteW(nullptr, verb, link.c_str(), nullptr, nullptr, SW_SHOWNORMAL)) <= 32) fail("cannot open " + toUtf8(link));
}

bool decodeSound(const std::wstring& file, Sound& sound) {
  CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  if (FAILED(MFStartup(MF_VERSION, MFSTARTUP_LITE))) return false;
  ComPtr<IMFSourceReader> reader;
  ComPtr<IMFMediaType> type, actual;
  const DWORD stream = static_cast<DWORD>(MF_SOURCE_READER_FIRST_AUDIO_STREAM);
  bool ok = SUCCEEDED(MFCreateSourceReaderFromURL(file.c_str(), nullptr, &reader)) && SUCCEEDED(MFCreateMediaType(&type)) &&
            SUCCEEDED(type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio)) && SUCCEEDED(type->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_Float)) &&
            SUCCEEDED(reader->SetCurrentMediaType(stream, nullptr, type.Get())) && SUCCEEDED(reader->GetCurrentMediaType(stream, &actual));
  if (ok) {
    UINT32 rate = 0, channels = 0;
    actual->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, &rate);
    actual->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS, &channels);
    sound.rate = static_cast<int>(rate);
    sound.channels = static_cast<int>(channels);
  }
  while (ok) {
    DWORD flags = 0;
    ComPtr<IMFSample> sample;
    ok = SUCCEEDED(reader->ReadSample(stream, 0, nullptr, &flags, nullptr, &sample));
    if (!ok || (flags & MF_SOURCE_READERF_ENDOFSTREAM)) break;
    ComPtr<IMFMediaBuffer> buffer;
    BYTE* data = nullptr;
    DWORD size = 0;
    if (!sample || FAILED(sample->ConvertToContiguousBuffer(&buffer)) || FAILED(buffer->Lock(&data, nullptr, &size))) continue;
    const float* from = reinterpret_cast<const float*>(data);
    sound.samples.insert(sound.samples.end(), from, from + size / sizeof(float));
    buffer->Unlock();
  }
  MFShutdown();
  return ok;
}

std::string pickFiles(HWND window, const std::string& mimeTypes, bool multiple) {
  ComPtr<IFileOpenDialog> dialog;
  if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dialog)))) fail("no file dialog");
  std::wstring patterns;
  for (size_t from = 0; from < mimeTypes.size();) {
    const size_t at = std::min(mimeTypes.find(',', from), mimeTypes.size());
    std::string type = mimeTypes.substr(from, at - from);
    type.erase(0, type.find_first_not_of(' '));
    patterns += patterns.empty() ? L"" : L";";
    if (type.find("image/") == 0) patterns += L"*.png;*.jpg;*.jpeg;*.gif;*.bmp;*.webp;*.heic";
    else if (type.find("audio/") == 0) patterns += L"*.mp3;*.m4a;*.aac;*.wav;*.flac;*.wma;*.ogg";
    else if (type.find("video/") == 0) patterns += L"*.mp4;*.mov;*.m4v;*.mkv;*.webm;*.avi;*.wmv";
    else patterns += type[0] == '.' ? L"*" + toWide(type) : L"*.*";
    from = at + 1;
  }
  const COMDLG_FILTERSPEC filter = {patterns.c_str(), patterns.c_str()};
  if (!patterns.empty()) dialog->SetFileTypes(1, &filter);
  dialog->SetOptions(FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST | (multiple ? FOS_ALLOWMULTISELECT : 0));
  ComPtr<IShellItemArray> items;
  if (FAILED(dialog->Show(window)) || FAILED(dialog->GetResults(&items))) return "";
  std::string out;
  DWORD count = 0;
  items->GetCount(&count);
  for (DWORD i = 0; i < count; i++) {
    ComPtr<IShellItem> item;
    PWSTR path = nullptr;
    if (FAILED(items->GetItemAt(i, &item)) || FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &path))) continue;
    out += (out.empty() ? "" : "\n") + toUtf8(path);
    CoTaskMemFree(path);
  }
  return out;
}

std::string saveToPictures(const std::wstring& file) {
  PWSTR folder = nullptr;
  if (FAILED(SHGetKnownFolderPath(FOLDERID_Pictures, 0, nullptr, &folder))) fail("no Pictures folder");
  const std::wstring to = std::wstring(folder) + L"\\" + file.substr(file.find_last_of(L"\\/") + 1);
  CoTaskMemFree(folder);
  if (!CopyFileW(file.c_str(), to.c_str(), FALSE)) fail("cannot save");
  return toUtf8(to);
}

} // namespace lupine
