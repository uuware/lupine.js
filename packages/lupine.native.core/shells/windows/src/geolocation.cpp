// geolocation.*: see src/device.ts.
#include "device.h"

#include <windows.devices.geolocation.h>

#include <atomic>
#include <thread>

namespace lupine {

namespace {

using namespace ABI::Windows::Devices::Geolocation;
using ABI::Windows::Foundation::IAsyncOperation;
using ABI::Windows::Foundation::IReference;

ComPtr<IGeolocator> open(bool high) {
  ComPtr<IInspectable> object;
  ComPtr<IGeolocator> locator;
  check(RoActivateInstance(RtText(L"Windows.Devices.Geolocation.Geolocator"), &object), "location");
  check(object.As(&locator), "location");
  locator->put_DesiredAccuracy(high ? PositionAccuracy_High : PositionAccuracy_Default);
  return locator;
}

std::string number(double v) {
  char text[32];
  snprintf(text, sizeof text, "%.8f", v);
  return text;
}
std::string optional(ComPtr<IReference<DOUBLE>> v) {
  double value = 0;
  return v && SUCCEEDED(v->get_Value(&value)) && value == value ? number(value) : "";
}

// latitude,longitude,accuracy,altitude,heading,speed,time
std::string position(IGeolocator* locator) {
  ComPtr<IAsyncOperation<Geoposition*>> operation;
  ComPtr<IGeoposition> found;
  ComPtr<IGeocoordinate> at;
  check(locator->GetGeopositionAsync(&operation), "location");
  wait(operation.Get(), "location");
  check(operation->GetResults(&found), "location");
  check(found->get_Coordinate(&at), "location");
  double latitude = 0, longitude = 0, accuracy = 0;
  ABI::Windows::Foundation::DateTime time = {};
  ComPtr<IReference<DOUBLE>> altitude, heading, speed;
  at->get_Latitude(&latitude);
  at->get_Longitude(&longitude);
  at->get_Accuracy(&accuracy);
  at->get_Altitude(&altitude);
  at->get_Heading(&heading);
  at->get_Speed(&speed);
  at->get_Timestamp(&time);
  return number(latitude) + "," + number(longitude) + "," + number(accuracy) + "," + optional(altitude) + "," + optional(heading) + "," + optional(speed) + "," + std::to_string((time.UniversalTime - 116444736000000000ll) / 10000);
}

} // namespace

void registerGeolocation(Modules& m) {
  // a later start or stop ends the thread of the one before
  auto turn = std::make_shared<std::atomic<int>>(0);
  m.add("geolocation.permission", [](const Args&) -> Value {
    Com com;
    PositionStatus status = PositionStatus_Disabled;
    open(false)->get_LocationStatus(&status);
    return std::string(status == PositionStatus_Disabled || status == PositionStatus_NotAvailable ? "denied" : "granted");
  });
  m.add("geolocation.get", [](const Args& a) -> Value {
    Com com;
    return position(open(toBool(arg(a, 0))).Get());
  });
  m.add("geolocation.start", [&m, turn](const Args& a) -> Value {
    Com com;
    open(true);
    std::thread([&m, &host = m.host, turn, mine = ++*turn, high = toBool(arg(a, 0))] { // the host outlives the modules
      Com com;
      std::string last;
      try {
        auto locator = open(high);
        while (mine == *turn) {
          const std::string text = position(locator.Get());
          if (text != last) host.post([&m, turn, mine, text] {
            if (mine == *turn) m.emit("geolocation", text);
          });
          last = text;
          Sleep(1000);
        }
      } catch (const std::exception&) {} // switched off meanwhile
    }).detach();
    return {};
  });
  m.add("geolocation.stop", [turn](const Args&) -> Value { return ++*turn, Value(); });
}

} // namespace lupine
