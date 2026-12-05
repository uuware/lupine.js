// WebSocket with WinHTTP, see src/websocket.ts
#include "websocket.h"

#include <winhttp.h>

#include <atomic>
#include <cstring>
#include <map>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <thread>

#include "text.h"

namespace lupine {

namespace {

struct Socket {
  int id = 0;
  std::mutex mutex; // of the handles
  HINTERNET connection = nullptr, request = nullptr, socket = nullptr;
  std::atomic<bool> closing{false}, ended{false};

  // whatever waits for the server stops waiting
  void abort() {
    std::lock_guard<std::mutex> lock(mutex);
    if (socket) WinHttpCloseHandle(socket);
    if (request) WinHttpCloseHandle(request);
    if (connection) WinHttpCloseHandle(connection);
    socket = request = connection = nullptr;
    ended = true;
  }
};
using SocketRef = std::shared_ptr<Socket>;

std::mutex listMutex;
std::map<int, SocketRef> sockets;

SocketRef find(int id) {
  std::lock_guard<std::mutex> lock(listMutex);
  auto it = sockets.find(id);
  return it == sockets.end() ? nullptr : it->second;
}

std::runtime_error failed(const char* what) { return std::runtime_error(std::string(what) + " (error " + std::to_string(GetLastError()) + ")"); }

// the protocol that the server has chosen
std::string connect(Socket& s, const std::string& url, const std::string& protocols) {
  std::wstring wide = toWide(url);
  // WinHttpCrackUrl only knows http
  const bool secure = wide.size() > 3 && (wide[2] == L's' || wide[2] == L'S');
  wide = (secure ? L"https" : L"http") + wide.substr(wide.find(L':'));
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
  if (target.empty() || target[0] != L'/') target.insert(0, L"/");

  static HINTERNET session = [] {
    HINTERNET h = WinHttpOpen(L"Lupine", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    return h ? h : WinHttpOpen(L"Lupine", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
  }();
  HINTERNET request = nullptr;
  {
    std::lock_guard<std::mutex> lock(s.mutex);
    if (s.ended) throw std::runtime_error("closed");
    s.connection = WinHttpConnect(session, host, parts.nPort, 0);
    if (s.connection) s.request = request = WinHttpOpenRequest(s.connection, L"GET", target.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, secure ? WINHTTP_FLAG_SECURE : 0);
  }
  if (!request) throw failed("cannot connect");
  WinHttpSetTimeouts(request, 30000, 30000, 30000, 30000);
  DWORD off = WINHTTP_DISABLE_COOKIES;
  WinHttpSetOption(request, WINHTTP_OPTION_DISABLE_FEATURE, &off, sizeof off);
  if (!WinHttpSetOption(request, WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, nullptr, 0)) throw failed("no WebSockets here");
  const std::wstring header = protocols.empty() ? L"" : L"Sec-WebSocket-Protocol: " + toWide(protocols);
  if (!WinHttpSendRequest(request, header.empty() ? WINHTTP_NO_ADDITIONAL_HEADERS : header.c_str(), header.empty() ? 0 : static_cast<DWORD>(-1), WINHTTP_NO_REQUEST_DATA, 0, 0, 0) || !WinHttpReceiveResponse(request, nullptr)) throw failed("no answer");
  DWORD status = 0, size = sizeof status;
  WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX);
  if (status != 101) throw std::runtime_error("no WebSocket: status " + std::to_string(status));
  wchar_t chosen[256] = L"";
  size = sizeof chosen;
  WinHttpQueryHeaders(request, WINHTTP_QUERY_CUSTOM, L"Sec-WebSocket-Protocol", chosen, &size, WINHTTP_NO_HEADER_INDEX);
  std::lock_guard<std::mutex> lock(s.mutex);
  if (s.ended) throw std::runtime_error("closed");
  s.socket = WinHttpWebSocketCompleteUpgrade(request, 0);
  if (!s.socket) throw failed("no WebSocket");
  WinHttpCloseHandle(s.request);
  s.request = nullptr;
  DWORD forever = 0; // a quiet connection isn't a lost one
  WinHttpSetOption(s.socket, WINHTTP_OPTION_RECEIVE_TIMEOUT, &forever, sizeof forever);
  return toUtf8(chosen);
}

// until the server closes: code, clean, reason
std::string receive(Socket& s, const std::function<void(Value)>& emit) {
  const std::string id = std::to_string(s.id);
  std::vector<uint8_t> message, part(65536);
  for (;;) {
    DWORD n = 0;
    WINHTTP_WEB_SOCKET_BUFFER_TYPE type = WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE;
    const DWORD error = WinHttpWebSocketReceive(s.socket, part.data(), static_cast<DWORD>(part.size()), &n, &type);
    if (error == ERROR_WINHTTP_TIMEOUT) continue;
    if (error) throw std::runtime_error("connection lost (error " + std::to_string(error) + ")");
    if (type == WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE) break;
    message.insert(message.end(), part.begin(), part.begin() + n);
    if (message.size() > 64 << 20) throw std::runtime_error("the message is too large");
    if (type == WINHTTP_WEB_SOCKET_UTF8_FRAGMENT_BUFFER_TYPE || type == WINHTTP_WEB_SOCKET_BINARY_FRAGMENT_BUFFER_TYPE) continue;
    if (type == WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE) {
      emit(id + ",text," + std::string(message.begin(), message.end()));
    } else {
      const uint32_t number = static_cast<uint32_t>(s.id);
      std::vector<uint8_t> bytes(4 + message.size());
      std::memcpy(bytes.data(), &number, 4);
      if (!message.empty()) std::memcpy(bytes.data() + 4, message.data(), message.size());
      emit(makeBytes(std::move(bytes)));
    }
    message.clear();
  }
  USHORT code = 1005;
  char reason[WINHTTP_WEB_SOCKET_MAX_CLOSE_REASON_LENGTH + 1] = "";
  DWORD length = 0;
  WinHttpWebSocketQueryCloseStatus(s.socket, &code, reason, WINHTTP_WEB_SOCKET_MAX_CLOSE_REASON_LENGTH, &length);
  if (!s.closing) WinHttpWebSocketClose(s.socket, WINHTTP_WEB_SOCKET_SUCCESS_CLOSE_STATUS, nullptr, 0);
  return std::to_string(code) + ",1," + std::string(reason, length);
}

} // namespace

void registerWebSockets(Modules& m) {
  const auto emit = [&m](Value payload) { m.host.post([&m, payload] { m.emit("ws", payload); }); };
  m.add("ws.open", [emit](const Args& a) -> Value {
    auto s = std::make_shared<Socket>();
    s->id = toInt(arg(a, 0));
    {
      std::lock_guard<std::mutex> lock(listMutex);
      sockets[s->id] = s;
    }
    std::thread([s, emit, url = toString(arg(a, 1)), protocols = toString(arg(a, 2))] {
      const std::string id = std::to_string(s->id);
      std::string end = "1006,0,";
      try {
        const std::string protocol = connect(*s, url, protocols);
        emit(id + ",open," + protocol);
        end = receive(*s, emit);
      } catch (const std::exception& e) {
        emit(id + ",error," + e.what());
      }
      s->abort();
      {
        std::lock_guard<std::mutex> lock(listMutex);
        sockets.erase(s->id);
      }
      emit(id + ",close," + end);
    }).detach();
    return {};
  });
  m.add("ws.send", [](const Args& a) -> Value {
    SocketRef s = find(toInt(arg(a, 0)));
    if (!s || !s->socket || s->closing) return {};
    const bool text = std::holds_alternative<std::string>(arg(a, 1));
    const std::string& words = toString(arg(a, 1));
    const auto& bytes = toBytes(arg(a, 1));
    void* data = text ? const_cast<char*>(words.data()) : reinterpret_cast<char*>(const_cast<uint8_t*>(bytes.data()));
    const DWORD error = WinHttpWebSocketSend(s->socket, text ? WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE : WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE, data, static_cast<DWORD>(text ? words.size() : bytes.size()));
    if (error) throw std::runtime_error("cannot send (error " + std::to_string(error) + ")");
    return {};
  });
  m.add("ws.close", [](const Args& a) -> Value {
    SocketRef s = find(toInt(arg(a, 0)));
    if (!s || s->closing) return {};
    s->closing = true;
    if (!s->socket) return s->abort(), Value();
    const std::string& reason = toString(arg(a, 2));
    WinHttpWebSocketShutdown(s->socket, static_cast<USHORT>(toInt(arg(a, 1))), reason.empty() ? nullptr : const_cast<char*>(reason.data()), static_cast<DWORD>(reason.size()));
    // a server that doesn't answer
    std::thread([s] {
      Sleep(5000);
      if (!s->ended) s->abort();
    }).detach();
    return {};
  });
}

} // namespace lupine
