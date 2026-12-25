#pragma once
// HTTP with the Remote Communication Kit (RCP) of HarmonyOS. Blocks: call it on a thread of its own.
#include <cstdint>
#include <string>
#include <vector>

namespace lupine {

struct HttpReply {
  int status = 0;
  std::string url;     // after redirects
  std::string headers; // "name: value" lines
  std::vector<uint8_t> body;
};

// headers: "Name: value" lines. Throws std::runtime_error when there is no answer.
// follow: goes on to where a redirect points, with the same headers (pictures, fonts); fetch does that itself
HttpReply httpFetch(const std::string& method, const std::string& url, const std::string& headers, const std::vector<uint8_t>& body,
                    uint32_t timeoutMs = 60000, bool follow = true);

// for fetch in src/polyfills.ts: 4 bytes (the size of the head), the head (status \n final url \n name: value ...), the body
std::vector<uint8_t> packReply(const HttpReply& reply);

} // namespace lupine
