// process.*: other programs (macOS and Windows). Every stream of a program has a thread of its own, so that a full or an
// empty pipe only holds up those who wait for it.
#include <atomic>
#include <cstring>
#include <stdexcept>

#include "modules.h"

#if defined(__APPLE__)
#include <TargetConditionals.h>
#endif

#if defined(_WIN32) || (defined(__APPLE__) && TARGET_OS_OSX)
#define LUPINE_PROCESS 1
#endif

#if LUPINE_PROCESS
#if defined(_WIN32)
#define NOMINMAX
#include <windows.h>
#else
#include <crt_externs.h>
#include <fcntl.h>
#include <signal.h>
#include <spawn.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>
#endif

namespace lupine {
namespace {

std::vector<std::string> split(const std::string& text) {
  std::vector<std::string> list;
  for (size_t from = 0; from < text.size();) {
    const size_t at = std::min(text.find('\x1f', from), text.size());
    list.push_back(text.substr(from, at - from));
    from = at + 1;
  }
  return list;
}

#if defined(_WIN32)
using Pipe = HANDLE;
const Pipe kNoPipe = nullptr;

std::wstring wide(const std::string& s) {
  std::wstring w(MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), static_cast<int>(w.size()));
  return w;
}

// as CommandLineToArgvW reads it
std::wstring quoted(const std::wstring& a) {
  if (!a.empty() && a.find_first_of(L" \t\"") == std::wstring::npos) return a;
  std::wstring out = L"\"";
  size_t slashes = 0;
  for (wchar_t c : a) {
    if (c == L'"') out.append(slashes + 1, L'\\');
    slashes = c == L'\\' ? slashes + 1 : 0;
    out += c;
  }
  return out.append(slashes, L'\\') + L"\"";
}

size_t readPipe(Pipe p, uint8_t* to, size_t size) {
  DWORD n = 0;
  return ReadFile(p, to, static_cast<DWORD>(std::min<size_t>(size, 1 << 20)), &n, nullptr) ? n : 0;
}
size_t writePipe(Pipe p, const uint8_t* from, size_t size) {
  DWORD n = 0;
  return WriteFile(p, from, static_cast<DWORD>(std::min<size_t>(size, 1 << 20)), &n, nullptr) ? n : 0;
}
void closePipe(Pipe& p) {
  if (p) CloseHandle(p);
  p = nullptr;
}
#else
using Pipe = int;
const Pipe kNoPipe = -1;

size_t again(const std::function<ssize_t()>& fn) {
  for (;;) {
    const ssize_t n = fn();
    if (n >= 0 || errno != EINTR) return n > 0 ? static_cast<size_t>(n) : 0;
  }
}
size_t readPipe(Pipe p, uint8_t* to, size_t size) {
  return again([&] { return ::read(p, to, size); });
}
size_t writePipe(Pipe p, const uint8_t* from, size_t size) {
  return again([&] { return ::write(p, from, size); });
}
void closePipe(Pipe& p) {
  if (p >= 0) ::close(p);
  p = -1;
}
#endif

// Tasks on its threads hold it, so it lives until all of them are done.
struct Process {
  Pipe input = kNoPipe, output = kNoPipe, errors = kNoPipe;
  SerialQueue toInput, fromOutput, fromErrors, atExit;
  std::string line; // of fromErrors
  std::mutex mutex;
  bool ended = false;
#if defined(_WIN32)
  HANDLE handle = nullptr;
#else
  pid_t pid = 0;
#endif

  ~Process() {
    closePipe(input);
    closePipe(output);
    closePipe(errors);
#if defined(_WIN32)
    if (handle) CloseHandle(handle);
#endif
  }

  void kill() {
    std::lock_guard<std::mutex> lock(mutex);
    if (ended) return;
#if defined(_WIN32)
    TerminateProcess(handle, 1);
#else
    ::kill(pid, SIGKILL);
#endif
  }

  int wait() {
#if defined(_WIN32)
    WaitForSingleObject(handle, INFINITE);
    DWORD code = 0;
    GetExitCodeProcess(handle, &code);
    std::lock_guard<std::mutex> lock(mutex);
    ended = true;
    return static_cast<int>(code);
#else
    // its number is free again once it has been waited for
    siginfo_t info;
    while (waitid(P_PID, static_cast<id_t>(pid), &info, WEXITED | WNOWAIT) < 0 && errno == EINTR) {}
    std::lock_guard<std::mutex> lock(mutex);
    ended = true;
    int status = 0;
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}
    return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
#endif
  }
};
using ProcessRef = std::shared_ptr<Process>;

#if defined(_WIN32)
// ends with this program, however that ends
HANDLE job() {
  static const HANDLE all = [] {
    HANDLE j = CreateJobObjectW(nullptr, nullptr);
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = {};
    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    SetInformationJobObject(j, JobObjectExtendedLimitInformation, &info, sizeof info);
    return j;
  }();
  return all;
}

void start(Process& p, const std::string& program, const std::vector<std::string>& args, const std::vector<std::string>& env, const std::string& cwd, bool output) {
  SECURITY_ATTRIBUTES inherited = {sizeof inherited, nullptr, TRUE};
  HANDLE theirs[3] = {};
  HANDLE* ours[3] = {&p.input, &p.output, &p.errors};
  for (int i = 0; i < 3; i++) {
    if (i == 1 && !output) {
      theirs[i] = CreateFileW(L"NUL", GENERIC_WRITE, FILE_SHARE_WRITE, &inherited, OPEN_EXISTING, 0, nullptr);
      continue;
    }
    HANDLE read = nullptr, write = nullptr;
    if (!CreatePipe(&read, &write, &inherited, 1 << 20)) throw std::runtime_error("no pipe");
    theirs[i] = i ? write : read;
    *ours[i] = i ? read : write;
    SetHandleInformation(*ours[i], HANDLE_FLAG_INHERIT, 0);
  }
  std::wstring line = quoted(wide(program));
  for (auto& a : args) line += L" " + quoted(wide(a));
  std::wstring block;
  if (!env.empty()) {
    wchar_t* all = GetEnvironmentStringsW();
    for (const wchar_t* e = all; *e; e += wcslen(e) + 1) {
      const std::wstring entry = e;
      const std::wstring name = entry.substr(0, entry.find(L'=', 1) + 1);
      bool replaced = false;
      for (auto& other : env) replaced = replaced || _wcsnicmp(wide(other).c_str(), name.c_str(), name.size()) == 0;
      if (!replaced) block += entry + L'\0';
    }
    FreeEnvironmentStringsW(all);
    for (auto& e : env) block += wide(e) + L'\0';
    block += L'\0';
  }
  // only these three, not what is being opened for another program at the same time
  STARTUPINFOEXW info = {};
  info.StartupInfo.cb = sizeof info;
  info.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  info.StartupInfo.hStdInput = theirs[0];
  info.StartupInfo.hStdOutput = theirs[1];
  info.StartupInfo.hStdError = theirs[2];
  SIZE_T size = 0;
  InitializeProcThreadAttributeList(nullptr, 1, 0, &size);
  std::vector<uint8_t> list(size);
  info.lpAttributeList = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(list.data());
  InitializeProcThreadAttributeList(info.lpAttributeList, 1, 0, &size);
  UpdateProcThreadAttribute(info.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, theirs, sizeof theirs, nullptr, nullptr);
  PROCESS_INFORMATION made = {};
  const BOOL ok = CreateProcessW(wide(program).c_str(), line.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW | CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | EXTENDED_STARTUPINFO_PRESENT,
                                 block.empty() ? nullptr : block.data(), cwd.empty() ? nullptr : wide(cwd).c_str(), &info.StartupInfo, &made);
  const DWORD error = GetLastError();
  DeleteProcThreadAttributeList(info.lpAttributeList);
  for (HANDLE h : theirs) CloseHandle(h);
  if (!ok) throw std::runtime_error("cannot start " + program + " (" + std::to_string(error) + ")");
  AssignProcessToJobObject(job(), made.hProcess);
  ResumeThread(made.hThread);
  CloseHandle(made.hThread);
  p.handle = made.hProcess;
}
#else
// like a pipe, but with more room: a frame of a film is 8 MB, a pipe has 64 KB
int stream(int fds[2]) {
  if (::socketpair(AF_UNIX, SOCK_STREAM, 0, fds)) return -1;
  const int size = 4 << 20;
  for (int i = 0; i < 2; i++) {
    setsockopt(fds[i], SOL_SOCKET, SO_SNDBUF, &size, sizeof size);
    setsockopt(fds[i], SOL_SOCKET, SO_RCVBUF, &size, sizeof size);
  }
  return 0;
}

void start(Process& p, const std::string& program, const std::vector<std::string>& args, const std::vector<std::string>& env, const std::string& cwd, bool output) {
  int in[2], out[2], err[2];
  if (stream(in) || ::pipe(err)) throw std::runtime_error("no pipe");
  if (!output) out[0] = kNoPipe, out[1] = ::open("/dev/null", O_WRONLY);
  else if (stream(out)) throw std::runtime_error("no pipe");
  p.input = in[1];
  p.output = out[0];
  p.errors = err[0];
  fcntl(p.input, F_SETNOSIGPIPE, 1);

  std::vector<std::string> variables;
  for (char** e = *_NSGetEnviron(); *e; e++) {
    const std::string entry = *e, name = entry.substr(0, entry.find('=') + 1);
    bool replaced = false;
    for (auto& other : env) replaced = replaced || other.compare(0, name.size(), name) == 0;
    if (!replaced) variables.push_back(entry);
  }
  variables.insert(variables.end(), env.begin(), env.end());
  std::vector<char*> argv{const_cast<char*>(program.c_str())}, envp;
  for (auto& a : args) argv.push_back(const_cast<char*>(a.c_str()));
  for (auto& v : variables) envp.push_back(const_cast<char*>(v.c_str()));
  argv.push_back(nullptr);
  envp.push_back(nullptr);

  posix_spawn_file_actions_t files;
  posix_spawn_file_actions_init(&files);
  posix_spawn_file_actions_adddup2(&files, in[0], 0);
  posix_spawn_file_actions_adddup2(&files, out[1], 1);
  posix_spawn_file_actions_adddup2(&files, err[1], 2);
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations" // the other one needs macOS 26
  if (!cwd.empty()) posix_spawn_file_actions_addchdir_np(&files, cwd.c_str());
#pragma clang diagnostic pop
  posix_spawnattr_t attributes;
  posix_spawnattr_init(&attributes);
  posix_spawnattr_setflags(&attributes, POSIX_SPAWN_CLOEXEC_DEFAULT);
  const int error = posix_spawn(&p.pid, program.c_str(), &files, &attributes, argv.data(), envp.data());
  posix_spawn_file_actions_destroy(&files);
  posix_spawnattr_destroy(&attributes);
  ::close(in[0]);
  ::close(out[1]);
  ::close(err[1]);
  if (error) throw std::runtime_error("cannot start " + program + ": " + std::strerror(error));
}
#endif

} // namespace

void registerProcess(Modules& m) {
  // of the UI thread
  auto all = std::make_shared<std::map<int, ProcessRef>>();
  auto next = std::make_shared<int>(1);
  const auto of = [all](const Args& a) {
    auto it = all->find(toInt(arg(a, 0)));
    if (it == all->end()) throw std::runtime_error("no such program");
    return it->second;
  };
  // an answer from a thread of the program
  const auto later = [](SerialQueue& queue, const Modules::Answer& answer, std::function<Value()> task) {
    queue.add([answer, task] {
      try {
        answer(true, task());
      } catch (const std::exception& e) {
        answer(false, std::string(e.what()));
      }
    });
  };

  // (program, arguments, "NAME=value", folder, is its output read); lists are separated by U+001F
  m.add("process.start", [all, next](const Args& a) -> Value {
    auto p = std::make_shared<Process>();
    start(*p, toString(arg(a, 0)), split(toString(arg(a, 1))), split(toString(arg(a, 2))), toString(arg(a, 3)), toBool(arg(a, 4)));
    (*all)[*next] = p;
    return static_cast<double>((*next)++);
  });
  // JS is done with it
  m.add("process.release", [all](const Args& a) -> Value { return all->erase(toInt(arg(a, 0))), Value(); });
  m.add("process.kill", [of](const Args& a) -> Value { return of(a)->kill(), Value(); });
  m.addAsync("process.write", [of, later](const Args& a, const Modules::Answer& answer) {
    auto p = of(a);
    later(p->toInput, answer, [p, data = std::get_if<Bytes>(&arg(a, 1)) ? std::get<Bytes>(arg(a, 1)) : nullptr]() -> Value {
      if (!data) return closePipe(p->input), Value();
      for (size_t at = 0; at < data->size();) {
        const size_t n = p->input == kNoPipe ? 0 : writePipe(p->input, data->data() + at, data->size() - at);
        if (!n) throw std::runtime_error("the program has closed its input");
        at += n;
      }
      return {};
    });
  });
  // that many bytes, fewer before the end, null at the end
  m.addAsync("process.read", [of, later](const Args& a, const Modules::Answer& answer) {
    auto p = of(a);
    later(p->fromOutput, answer, [p, size = static_cast<size_t>(toNumber(arg(a, 1)))]() -> Value {
      std::vector<uint8_t> data(size);
      size_t at = 0;
      while (at < size) {
        const size_t n = p->output == kNoPipe ? 0 : readPipe(p->output, data.data() + at, size - at);
        if (!n) break;
        at += n;
      }
      data.resize(at);
      return at ? makeBytes(std::move(data)) : Value();
    });
  });
  // a line of the error output, null at the end
  m.addAsync("process.readLine", [of, later](const Args& a, const Modules::Answer& answer) {
    auto p = of(a);
    later(p->fromErrors, answer, [p]() -> Value {
      for (;;) {
        const size_t end = p->line.find_first_of("\r\n");
        if (end != std::string::npos) {
          std::string line = p->line.substr(0, end);
          p->line.erase(0, end + 1);
          if (!line.empty()) return line;
          continue;
        }
        char block[4096];
        const size_t n = readPipe(p->errors, reinterpret_cast<uint8_t*>(block), sizeof block);
        if (n) p->line.append(block, n);
        else if (p->line.empty()) return {};
        else p->line += '\n';
      }
    });
  });
  m.addAsync("process.wait", [of, later](const Args& a, const Modules::Answer& answer) {
    auto p = of(a);
    later(p->atExit, answer, [p]() -> Value { return static_cast<double>(p->wait()); });
  });
  m.atEnd.push_back([all] {
    for (auto& p : *all) p.second->kill();
  });
#if LUPINE_DEV
  m.atReload.push_back([all] {
    for (auto& p : *all) p.second->kill();
  });
#endif
}

} // namespace lupine
#else
namespace lupine {
void registerProcess(Modules&) {}
} // namespace lupine
#endif
