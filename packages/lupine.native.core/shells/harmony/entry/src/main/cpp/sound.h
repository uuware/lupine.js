#pragma once
// Sound files that miniaudio doesn't know (aac, m4a ...), decoded by the system: AVSource, AVDemuxer, AudioCodec. Any thread.
#include <lupine/host.h>

#include <string>

namespace lupine {

bool decodeSoundFile(const std::string& file, Sound& sound);

} // namespace lupine
