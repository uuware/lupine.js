#include "embedded.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <commctrl.h>
#include <mfapi.h>
#include <mfplay.h>
#include <shlwapi.h>

#include <WebView2.h>

// llvm-mingw has it in the library only
extern "C" HRESULT STDAPICALLTYPE MFCreateMFByteStreamOnStream(IStream* stream, IMFByteStream** bytes);

#include "pack.h"
#include "services.h"
#include "text.h"

namespace lupine {

namespace {

constexpr wchar_t kAssets[] = L"https://asset.lupine/"; // what a web page is given for asset:/

bool isAsset(const std::string& src) { return src.compare(0, 7, "asset:/") == 0; }

// "asset:/x", a path or a link, for what wants a URL
std::wstring toUrl(const std::string& src) {
  std::wstring path = toWide(src);
  if (isAsset(src)) return kAssets + path.substr(7);
  if (src.find("://") != std::string::npos || src.compare(0, 6, "about:") == 0 || src.compare(0, 5, "data:") == 0) return path;
  std::replace(path.begin(), path.end(), L'\\', L'/');
  return L"file:///" + path;
}

// an asset is read from the program itself or from what is next to it
ComPtr<IStream> assetStream(const std::string& name) {
  ComPtr<IStream> stream;
  std::vector<uint8_t> data;
  if (Packed file; packed(name, file)) stream.Attach(SHCreateMemStream(file.data, static_cast<UINT>(file.size)));
  else if (readFile(programFolder() + toWide(name), data)) stream.Attach(SHCreateMemStream(data.data(), static_cast<UINT>(data.size())));
  return stream;
}

std::wstring contentType(const std::string& name) {
  static const std::pair<const char*, const wchar_t*> types[] = {
      {".html", L"text/html; charset=utf-8"}, {".js", L"text/javascript"}, {".css", L"text/css"}, {".json", L"application/json"}, {".svg", L"image/svg+xml"}, {".png", L"image/png"}, {".jpg", L"image/jpeg"}, {".webp", L"image/webp"}, {".gif", L"image/gif"}, {".woff2", L"font/woff2"}, {".ttf", L"font/ttf"}, {".wasm", L"application/wasm"}, {".mp3", L"audio/mpeg"}, {".m4a", L"audio/mp4"}, {".wav", L"audio/wav"}, {".mp4", L"video/mp4"}, {".m4v", L"video/mp4"}, {".mov", L"video/quicktime"}, {".wmv", L"video/x-ms-wmv"}, {".avi", L"video/avi"}, {".webm", L"video/webm"}, {".pdf", L"application/pdf"}};
  const size_t dot = name.rfind('.');
  for (auto& [end, type] : types)
    if (dot != std::string::npos && _stricmp(name.c_str() + dot, end) == 0) return type;
  return L"application/octet-stream";
}

// A video or a web page is shown in here. It paints nothing itself.
HWND makeWindow(HWND parent) {
  return CreateWindowExW(0, L"STATIC", L"", WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | SS_CENTER | SS_NOPREFIX, 0, 0, 0, 0, parent, nullptr, GetModuleHandleW(nullptr), nullptr);
}

// Media Foundation's simple player (mfplay.dll isn't there on the N editions of Windows)
class Video : public Embedded, public IMFPMediaPlayerCallback {
 public:
  Video(HWND parent, Emit emit) : window_(makeWindow(parent)), parent_(parent), emit_(std::move(emit)) {
    SetWindowLongPtrW(window_, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(this));
    SetWindowSubclass(window_, keys, 1, 0);
  }
  ~Video() override {
    KillTimer(window_, kTimer);
    RemoveWindowSubclass(window_, keys, 1);
    if (player_) player_->Shutdown();
    DestroyWindow(window_);
  }

  void place(const RECT& r, bool visible) override {
    visible_ = visible;
    if (full_) {
      place_ = r;
      return;
    }
    if (!EqualRect(&r, &place_)) {
      place_ = r;
      SetWindowPos(window_, nullptr, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
      fit();
    }
    if ((IsWindowVisible(window_) != FALSE) != visible) ShowWindow(window_, visible ? SW_SHOWNA : SW_HIDE);
    if (player_ && visible) player_->UpdateVideo();
  }

  void setProp(const std::string& name, const Value& value) override {
    if (name == "src") open(toString(value));
    else if (name == "paused") {
      paused_ = toBool(value);
      if (player_) paused_ ? player_->Pause() : player_->Play();
    } else if (name == "muted") {
      muted_ = toBool(value);
      if (player_) player_->SetMute(muted_);
    } else if (name == "loop") loop_ = toBool(value);
    else if (name == "resizeMode") {
      cover_ = toString(value) == "cover";
      fit();
    }
  }

  void command(const std::string& name, const Value& value) override {
    if (!player_) return;
    if (name == "play") player_->Play();
    else if (name == "pause") player_->Pause();
    else if (name == "seek") seek(toNumber(value));
    else if (name == "fullscreen") fullscreen(isNull(value) || toBool(value));
  }

  void STDMETHODCALLTYPE OnMediaPlayerEvent(MFP_EVENT_HEADER* e) override {
    if (FAILED(e->hrEvent)) return emit_("error", "error " + std::to_string(static_cast<unsigned long>(e->hrEvent)));
    if (e->eEventType == MFP_EVENT_TYPE_MEDIAITEM_SET) {
      SIZE size = {}, aspect = {};
      player_->GetNativeVideoSize(&size, &aspect);
      size_ = size;
      fit();
      player_->SetMute(muted_);
      if (!paused_) player_->Play();
      emit_("load", std::to_string(size.cx) + "," + std::to_string(size.cy) + "," + number(duration()));
      progress();
      SetTimer(window_, kTimer, 250, tick);
    } else if (e->eEventType == MFP_EVENT_TYPE_POSITION_SET) {
      progress();
    } else if (e->eEventType == MFP_EVENT_TYPE_PLAY || e->eEventType == MFP_EVENT_TYPE_PAUSE || e->eEventType == MFP_EVENT_TYPE_STOP) {
      still_ = 0;
      buffering(false);
    } else if (e->eEventType == MFP_EVENT_TYPE_MF) {
      const MediaEventType type = reinterpret_cast<MFP_MF_EVENT*>(e)->MFEventType;
      if (type == MEBufferingStarted || type == MEBufferingStopped) buffering(type == MEBufferingStarted);
    } else if (e->eEventType == MFP_EVENT_TYPE_PLAYBACK_ENDED) {
      // at its end (Media Foundation goes back to 0), as on the other platforms
      emit_("progress", number(duration()) + "," + number(duration()));
      if (loop_) {
        seek(0);
        player_->Play();
      }
      emit_("end", {});
    }
  }
  // owned by its view
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
    if (!IsEqualIID(id, IID_IUnknown) && !IsEqualIID(id, __uuidof(IMFPMediaPlayerCallback))) return E_NOINTERFACE;
    *out = static_cast<IMFPMediaPlayerCallback*>(this);
    return S_OK;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return 1; }
  ULONG STDMETHODCALLTYPE Release() override { return 1; }

 private:
  static constexpr UINT_PTR kTimer = 1;
  static std::string number(double v) {
    char text[32];
    std::snprintf(text, sizeof text, "%.3f", v);
    return text;
  }
  // seconds, 0: not known
  double duration() {
    if (duration_ > 0 || !player_) return duration_;
    // the item knows it from the start, the player once it plays
    const auto read = [](auto* from) {
      PROPVARIANT v;
      PropVariantInit(&v);
      const double seconds = from && SUCCEEDED(from->GetDuration(GUID_NULL, &v)) && (v.vt == VT_UI8 || v.vt == VT_I8) ? v.uhVal.QuadPart / 1e7 : 0;
      PropVariantClear(&v);
      return seconds;
    };
    ComPtr<IMFPMediaItem> item;
    if (SUCCEEDED(player_->GetMediaItem(&item))) duration_ = read(item.Get());
    if (duration_ <= 0) duration_ = read(player_.Get());
    return duration_;
  }
  double position() {
    PROPVARIANT v;
    PropVariantInit(&v);
    const double seconds = player_ && SUCCEEDED(player_->GetPosition(GUID_NULL, &v)) && (v.vt == VT_I8 || v.vt == VT_UI8) ? v.hVal.QuadPart / 1e7 : 0;
    PropVariantClear(&v);
    return seconds;
  }
  void progress() {
    if (player_) emit_("progress", number(position()) + "," + number(duration()));
  }
  void buffering(bool on) {
    if (on == buffering_) return;
    buffering_ = on;
    emit_("buffering", on);
  }
  // a few times a second while it plays; it stalls if the position stands still
  static void CALLBACK tick(HWND window, UINT, UINT_PTR, DWORD) {
    auto* me = reinterpret_cast<Video*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    MFP_MEDIAPLAYER_STATE state = MFP_MEDIAPLAYER_STATE_EMPTY;
    if (!me || !me->player_ || FAILED(me->player_->GetState(&state)) || state != MFP_MEDIAPLAYER_STATE_PLAYING) return;
    const double at = me->position();
    me->still_ = std::fabs(at - me->last_) < 1e-4 ? me->still_ + 1 : 0;
    me->last_ = at;
    if (me->still_ >= 3) me->buffering(true);
    else if (me->still_ == 0) me->buffering(false);
    me->progress();
  }
  // full screen: the window of the video becomes one of its own over the whole screen; Esc ends it
  void fullscreen(bool on) {
    if (on == full_) return;
    full_ = on;
    if (on) {
      MONITORINFO screen = {sizeof screen};
      GetMonitorInfoW(MonitorFromWindow(parent_, MONITOR_DEFAULTTONEAREST), &screen);
      SetParent(window_, nullptr);
      SetWindowLongPtrW(window_, GWL_STYLE, WS_POPUP | WS_CLIPCHILDREN | SS_CENTER | SS_NOPREFIX);
      SetWindowLongPtrW(window_, GWLP_HWNDPARENT, reinterpret_cast<LONG_PTR>(GetAncestor(parent_, GA_ROOT)));
      const RECT& r = screen.rcMonitor;
      SetWindowPos(window_, HWND_TOP, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
      SetFocus(window_);
    } else {
      SetWindowLongPtrW(window_, GWL_STYLE, WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | SS_CENTER | SS_NOPREFIX);
      SetParent(window_, parent_);
      SetWindowPos(window_, nullptr, place_.left, place_.top, place_.right - place_.left, place_.bottom - place_.top, SWP_NOZORDER | SWP_FRAMECHANGED | (visible_ ? SWP_SHOWWINDOW : SWP_HIDEWINDOW));
      SetFocus(parent_);
    }
    RECT inside;
    GetClientRect(window_, &inside);
    const RECT before = place_;
    place_ = inside; // (fit with the size it has now)
    fit();
    place_ = before;
    if (player_) player_->UpdateVideo();
  }
  static LRESULT CALLBACK keys(HWND window, UINT message, WPARAM w, LPARAM l, UINT_PTR, DWORD_PTR) {
    if (message == WM_KEYDOWN && w == VK_ESCAPE)
      if (auto* me = reinterpret_cast<Video*>(GetWindowLongPtrW(window, GWLP_USERDATA)); me && me->full_) return me->fullscreen(false), 0;
    if (message == WM_GETDLGCODE) return DLGC_WANTALLKEYS;
    return DefSubclassProc(window, message, w, l);
  }

  void open(const std::string& src) {
    KillTimer(window_, kTimer);
    duration_ = 0;
    still_ = 0;
    last_ = -1;
    buffering(false);
    if (player_) player_->Shutdown();
    player_ = nullptr;
    if (src.empty()) return;
    using Create = HRESULT(STDAPICALLTYPE*)(LPCWSTR, BOOL, MFP_CREATION_OPTIONS, IMFPMediaPlayerCallback*, HWND, IMFPMediaPlayer**);
    HMODULE library = LoadLibraryW(L"mfplay.dll");
    auto create = library ? reinterpret_cast<Create>(reinterpret_cast<void*>(GetProcAddress(library, "MFPCreateMediaPlayer"))) : nullptr;
    // a file of its own is read as bytes too (a file:/// link of a path isn't opened everywhere, Wine for one)
    const bool file = !isAsset(src) && src.find("://") == std::string::npos && src.compare(0, 5, "data:") != 0;
    const bool bytes = isAsset(src) || file;
    if (!create || FAILED(create(bytes ? nullptr : toUrl(src).c_str(), FALSE, MFP_OPTION_NONE, this, window_, &player_)) || (isAsset(src) && !openAsset(src.substr(7))) || (file && !openFile(src)))
      emit_("error", std::string("cannot play ") + src);
  }
  bool openAsset(const std::string& name) {
    ComPtr<IStream> data = assetStream(name);
    ComPtr<IMFByteStream> bytes;
    return data && SUCCEEDED(MFCreateMFByteStreamOnStream(data.Get(), &bytes)) && openBytes(bytes.Get(), name);
  }
  // (shared: the app may write the file again while it is open here)
  bool openFile(const std::string& path) {
    ComPtr<IStream> data;
    ComPtr<IMFByteStream> bytes;
    return SUCCEEDED(SHCreateStreamOnFileEx(toWide(path).c_str(), STGM_READ | STGM_SHARE_DENY_NONE, FILE_ATTRIBUTE_NORMAL, FALSE, nullptr, &data)) && SUCCEEDED(MFCreateMFByteStreamOnStream(data.Get(), &bytes)) && openBytes(bytes.Get(), path);
  }
  bool openBytes(IMFByteStream* bytes, const std::string& name) {
    ComPtr<IMFAttributes> about;
    ComPtr<IMFPMediaItem> item;
    if (SUCCEEDED(bytes->QueryInterface(IID_PPV_ARGS(&about)))) about->SetString(MF_BYTESTREAM_CONTENT_TYPE, contentType(name).c_str());
    return SUCCEEDED(player_->CreateMediaItemFromObject(bytes, TRUE, 0, &item)) && SUCCEEDED(player_->SetMediaItem(item.Get()));
  }
  void seek(double seconds) {
    PROPVARIANT v = {};
    v.vt = VT_I8;
    v.hVal.QuadPart = static_cast<LONGLONG>(seconds * 1e7);
    // in 100 ns; where it is now is told at once (not every player tells it again when it stands at its end)
    if (SUCCEEDED(player_->SetPosition(GUID_NULL, &v))) emit_("progress", number(seconds) + "," + number(duration()));
  }
  // cover: only the part that has the shape of the window
  void fit() {
    const float w = static_cast<float>(place_.right - place_.left), h = static_cast<float>(place_.bottom - place_.top);
    if (!player_ || !size_.cx || !size_.cy || w <= 0 || h <= 0) return;
    const float k = std::max(w / size_.cx, h / size_.cy), x = cover_ ? (1 - w / (size_.cx * k)) / 2 : 0, y = cover_ ? (1 - h / (size_.cy * k)) / 2 : 0;
    const MFVideoNormalizedRect part = {x, y, 1 - x, 1 - y};
    player_->SetVideoSourceRect(&part);
  }

  HWND window_, parent_;
  Emit emit_;
  ComPtr<IMFPMediaPlayer> player_;
  RECT place_ = {};
  SIZE size_ = {};
  bool paused_ = false, muted_ = false, loop_ = false, cover_ = false, full_ = false, visible_ = false, buffering_ = false;
  int still_ = 0; // ticks without moving on
  double last_ = -1, duration_ = 0;
};

template <typename I, typename... A>
class Handler : public I {
 public:
  explicit Handler(std::function<void(A...)> fn) : fn_(std::move(fn)) {}
  HRESULT STDMETHODCALLTYPE Invoke(A... a) override {
    fn_(a...);
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID, void**) override { return E_NOINTERFACE; }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&count_); }
  ULONG STDMETHODCALLTYPE Release() override {
    const LONG n = InterlockedDecrement(&count_);
    if (!n) delete this;
    return n;
  }

 private:
  virtual ~Handler() = default;
  std::function<void(A...)> fn_;
  LONG count_ = 0;
};

// Edge, part of Windows 11
class Web : public Embedded {
 public:
  Web(HWND parent, Emit emit) : window_(makeWindow(parent)), emit_(std::move(emit)) {
    using Create = HRESULT(STDAPICALLTYPE*)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions*, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*);
    HMODULE library = LoadLibraryW(L"WebView2Loader.dll");
    auto create = library ? reinterpret_cast<Create>(reinterpret_cast<void*>(GetProcAddress(library, "CreateCoreWebView2EnvironmentWithOptions"))) : nullptr;
    wchar_t temp[MAX_PATH] = L"";
    GetTempPathW(MAX_PATH, temp);
    ComPtr<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler> ready = new Handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, HRESULT, ICoreWebView2Environment*>([this, alive = alive_](HRESULT result, ICoreWebView2Environment* environment) {
      if (!*alive) return;
      if (FAILED(result)) return missing();
      environment_ = environment;
      ComPtr<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler> made = new Handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>([this, alive](HRESULT result, ICoreWebView2Controller* controller) {
        if (!*alive) return;
        if (FAILED(result)) return missing();
        start(controller);
      });
      environment->CreateCoreWebView2Controller(window_, made.Get());
    });
    if (!create || FAILED(create(nullptr, (std::wstring(temp) + L"LupineWebView").c_str(), nullptr, ready.Get()))) missing();
  }
  ~Web() override {
    *alive_ = false;
    if (controller_) controller_->Close();
    DestroyWindow(window_);
  }

  void place(const RECT& r, bool visible) override {
    if (!EqualRect(&r, &place_)) {
      place_ = r;
      SetWindowPos(window_, nullptr, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
      if (controller_) controller_->put_Bounds({0, 0, r.right - r.left, r.bottom - r.top});
    }
    if ((IsWindowVisible(window_) != FALSE) != visible) ShowWindow(window_, visible ? SW_SHOWNA : SW_HIDE);
  }

  void setProp(const std::string& name, const Value& value) override {
    html_ = name == "html";
    page_ = html_ ? toWide(toString(value)) : toUrl(toString(value));
    if (name == "src" && toString(value).empty()) page_.clear();
    open();
  }

  void command(const std::string& name, const Value& value) override {
    if (name == "eval" && web_) web_->ExecuteScript(toWide(toString(value)).c_str(), nullptr);
  }

 private:
  void missing() {
    SetWindowTextW(window_, L"Microsoft Edge WebView2 is not installed");
    emit_("error", std::string("no WebView2"));
  }
  void open() {
    if (!web_ || page_.empty()) return;
    if (html_) web_->NavigateToString(page_.c_str());
    else web_->Navigate(page_.c_str());
  }
  void start(ICoreWebView2Controller* controller) {
    controller_ = controller;
    controller->get_CoreWebView2(&web_);
    controller->put_Bounds({0, 0, place_.right - place_.left, place_.bottom - place_.top});
    web_->AddScriptToExecuteOnDocumentCreated(L"window.lupine={postMessage:t=>chrome.webview.postMessage(String(t))}", nullptr);
    EventRegistrationToken token;
    ComPtr<ICoreWebView2WebMessageReceivedEventHandler> message = new Handler<ICoreWebView2WebMessageReceivedEventHandler, ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs*>([this, alive = alive_](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) {
      LPWSTR text = nullptr;
      if (!*alive || FAILED(args->TryGetWebMessageAsString(&text))) return;
      const std::string copy = toUtf8(text);
      CoTaskMemFree(text);
      LPWSTR from = nullptr;
      std::string source;
      if (SUCCEEDED(args->get_Source(&from))) source = toUtf8(from);
      CoTaskMemFree(from);
      // where it comes from, in front (WebView in components.ts); frames in the page have events of their own
      emit_("message", "\x01" "1" + source + "\n" + copy);
    });
    web_->add_WebMessageReceived(message.Get(), &token);
    ComPtr<ICoreWebView2NavigationCompletedEventHandler> done = new Handler<ICoreWebView2NavigationCompletedEventHandler, ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs*>([this, alive = alive_](ICoreWebView2* web, ICoreWebView2NavigationCompletedEventArgs*) {
      LPWSTR url = nullptr;
      if (!*alive || FAILED(web->get_Source(&url))) return;
      const std::string copy = toUtf8(url);
      CoTaskMemFree(url);
      emit_("load", copy);
    });
    web_->add_NavigationCompleted(done.Get(), &token);
    ComPtr<ICoreWebView2WebResourceRequestedEventHandler> asset = new Handler<ICoreWebView2WebResourceRequestedEventHandler, ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs*>([this, alive = alive_](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* args) {
      ComPtr<ICoreWebView2WebResourceRequest> request;
      LPWSTR url = nullptr;
      if (!*alive || FAILED(args->get_Request(&request)) || FAILED(request->get_Uri(&url))) return;
      wchar_t path[2048] = L"";
      DWORD size = 2048;
      UrlUnescapeW(url + std::wcslen(kAssets), path, &size, 0);
      CoTaskMemFree(url);
      path[std::wcscspn(path, L"?#")] = 0;
      const std::string name = toUtf8(path);
      // only the files of the app: not the program, its settings or another drive
      const bool own = name.compare(0, 7, "assets/") == 0 && name.find("..") == std::string::npos && name.find_first_of("\\:") == std::string::npos;
      ComPtr<IStream> data = own ? assetStream(name) : nullptr;
      ComPtr<ICoreWebView2WebResourceResponse> response;
      if (SUCCEEDED(environment_->CreateWebResourceResponse(data.Get(), data ? 200 : 404, data ? L"OK" : L"Not Found", (L"Content-Type: " + contentType(name)).c_str(), &response))) args->put_Response(response.Get());
    });
    web_->AddWebResourceRequestedFilter((std::wstring(kAssets) + L"*").c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    web_->add_WebResourceRequested(asset.Get(), &token);
    open();
  }

  HWND window_;
  Emit emit_;
  std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
  ComPtr<ICoreWebView2Controller> controller_;
  ComPtr<ICoreWebView2> web_;
  ComPtr<ICoreWebView2Environment> environment_;
  std::wstring page_;
  bool html_ = false;
  RECT place_ = {};
};

} // namespace

std::unique_ptr<Embedded> makeVideo(HWND parent, Embedded::Emit emit) { return std::make_unique<Video>(parent, std::move(emit)); }
std::unique_ptr<Embedded> makeWeb(HWND parent, Embedded::Emit emit) { return std::make_unique<Web>(parent, std::move(emit)); }

} // namespace lupine
