#include "http.h"

#include <RemoteCommunicationKit/rcp.h>

#include <algorithm>
#include <stdexcept>

namespace lupine {

HttpReply httpFetch(const std::string& method, const std::string& url, const std::string& headers, const std::vector<uint8_t>& body,
                    uint32_t timeoutMs, bool follow) {
  uint32_t error = 0;
  Rcp_Session* session = HMS_Rcp_CreateSession(nullptr, &error);
  if (!session) throw std::runtime_error("network: no session (" + std::to_string(error) + ")");
  Rcp_Request* request = HMS_Rcp_CreateRequest(url.c_str());
  if (!request) {
    HMS_Rcp_CloseSession(&session);
    throw std::runtime_error("network: bad address " + url);
  }
  request->method = method.c_str();
  Rcp_Headers* list = HMS_Rcp_CreateHeaders();
  for (size_t at = 0; at < headers.size();) {
    size_t end = headers.find('\n', at);
    if (end == std::string::npos) end = headers.size();
    const std::string line = headers.substr(at, end - at);
    const size_t colon = line.find(':');
    if (colon != std::string::npos) {
      const size_t from = line.find_first_not_of(' ', colon + 1);
      HMS_Rcp_SetHeaderValue(list, line.substr(0, colon).c_str(), from == std::string::npos ? "" : line.c_str() + from);
    }
    at = end + 1;
  }
  request->headers = list;
  Rcp_RequestContent content = {};
  if (!body.empty()) {
    content.type = RCP_CONTENT_TYPE_STRING;
    content.data.contentStr.buffer = reinterpret_cast<const char*>(body.data());
    content.data.contentStr.length = static_cast<uint32_t>(body.size());
    request->content = &content;
  }
  Rcp_Configuration configuration = {};
  configuration.transferConfiguration.autoRedirect = follow;
  configuration.transferConfiguration.timeout.connectMs = std::min<uint32_t>(timeoutMs, 30000);
  configuration.transferConfiguration.timeout.transferMs = timeoutMs;
  request->configuration = &configuration;

  Rcp_Response* response = HMS_Rcp_FetchSync(session, request, &error);
  HttpReply reply;
  std::string failure;
  if (!response) {
    failure = "network error " + std::to_string(error);
  } else {
    reply.status = static_cast<int>(response->statusCode);
    reply.url = response->effectiveUrl ? response->effectiveUrl : url;
    if (response->headers) {
      Rcp_HeaderEntry* entries = HMS_Rcp_GetHeaderEntries(response->headers);
      for (Rcp_HeaderEntry* e = entries; e; e = e->next)
        for (Rcp_HeaderValue* v = e->value; v; v = v->next) reply.headers += std::string(e->key ? e->key : "") + ": " + (v->value ? v->value : "") + "\n";
      if (entries) HMS_Rcp_DestroyHeaderEntries(entries);
    }
    if (response->body.buffer && response->body.length) reply.body.assign(response->body.buffer, response->body.buffer + response->body.length);
    if (response->destroyResponse) response->destroyResponse(response);
  }
  request->headers = nullptr;
  request->content = nullptr;
  request->configuration = nullptr;
  HMS_Rcp_DestroyHeaders(list);
  HMS_Rcp_DestroyRequest(request);
  HMS_Rcp_CloseSession(&session);
  if (!failure.empty()) throw std::runtime_error(failure);
  return reply;
}

std::vector<uint8_t> packReply(const HttpReply& reply) {
  std::string head = std::to_string(reply.status) + "\n" + reply.url + "\n" + reply.headers;
  while (!head.empty() && head.back() == '\n') head.pop_back();
  std::vector<uint8_t> out(4);
  const uint32_t size = static_cast<uint32_t>(head.size());
  for (int i = 0; i < 4; i++) out[i] = static_cast<uint8_t>(size >> (8 * i));
  out.insert(out.end(), head.begin(), head.end());
  out.insert(out.end(), reply.body.begin(), reply.body.end());
  return out;
}

} // namespace lupine
