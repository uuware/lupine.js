// launch.exe <program> <times>: time until the window is there (it is shown after the first layout and painted at once),
// memory and CPU 5 s after the start. One line of JSON for each start.
#include <windows.h>
#include <psapi.h>
#include <stdio.h>
#include <stdlib.h>

static double ms(void) {
  LARGE_INTEGER a, b;
  QueryPerformanceCounter(&a);
  QueryPerformanceFrequency(&b);
  return a.QuadPart * 1000.0 / b.QuadPart;
}

static DWORD wanted;
static BOOL CALLBACK look(HWND w, LPARAM found) {
  DWORD pid = 0;
  GetWindowThreadProcessId(w, &pid);
  if (pid == wanted && IsWindowVisible(w)) *(int*)found = 1;
  return TRUE;
}

int main(int argc, char** argv) {
  const int times = argc > 2 ? atoi(argv[2]) : 8;
  for (int k = 0; k < times; k++) {
    STARTUPINFOA si = {sizeof si};
    PROCESS_INFORMATION p;
    char cmd[600];
    snprintf(cmd, sizeof cmd, "\"%s\"", argv[1]);
    const double start = ms();
    if (!CreateProcessA(0, cmd, 0, 0, FALSE, 0, 0, 0, &si, &p)) return printf("cannot start %lu\n", GetLastError()), 1;
    wanted = p.dwProcessId;
    int found = 0;
    while (!found && ms() - start < 15000) {
      EnumWindows(look, (LPARAM)&found);
      if (!found) Sleep(1);
    }
    const double shown = found ? ms() - start : -1;
    while (ms() - start < 5000) Sleep(20);
    PROCESS_MEMORY_COUNTERS_EX m = {sizeof m};
    GetProcessMemoryInfo(p.hProcess, (void*)&m, sizeof m);
    FILETIME a, b, c, d;
    GetProcessTimes(p.hProcess, &a, &b, &c, &d);
    printf("{\"shown\":%.0f,\"private\":%.1f,\"workingSet\":%.1f,\"cpu\":%.0f}\n", shown, m.PrivateUsage / 1048576.0, m.WorkingSetSize / 1048576.0, (c.dwLowDateTime + d.dwLowDateTime) / 1e4);
    fflush(stdout);
    TerminateProcess(p.hProcess, 0);
    WaitForSingleObject(p.hProcess, 5000);
    CloseHandle(p.hProcess);
    CloseHandle(p.hThread);
    Sleep(1000);
  }
  return 0;
}
