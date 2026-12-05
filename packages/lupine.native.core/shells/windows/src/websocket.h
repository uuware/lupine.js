#pragma once
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>

#include <lupine/modules.h>

namespace lupine {

void registerWebSockets(Modules& modules);

} // namespace lupine
