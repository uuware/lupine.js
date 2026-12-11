#pragma once
// The pasteboard of the system, as plain text. Reading needs ohos.permission.READ_PASTEBOARD (or the user's consent):
// without it getClipboard throws with the reason.
#include <string>

namespace lupine {

void setClipboard(const std::string& text);
std::string getClipboard();

} // namespace lupine
