#pragma once
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>

#include <lupine/host.h>
#include <string>
#include <vector>

namespace lupine {

// What an app can ask for besides views. Any thread; they throw std::runtime_error.

// [size of the head, u32] [status \n url \n Name: value ...] [body]
std::vector<uint8_t> httpFetch(const std::string& method, const std::string& url, const std::string& headers, const std::vector<uint8_t>& body, bool follow = true, double max = 0, const std::string& file = "");
bool decodeSound(const std::wstring& file, Sound& sound);
bool readFile(const std::wstring& path, std::vector<uint8_t>& data);
// the folder of the program, with a backslash at the end
std::wstring programFolder();

// UI thread
void setClipboard(HWND window, const std::string& text);
std::string getClipboard(HWND window);
void openLink(const std::wstring& link, const wchar_t* verb = L"open");
std::string pickFiles(HWND window, const std::string& mimeTypes, bool multiple);
std::string saveToPictures(const std::wstring& file);

} // namespace lupine
