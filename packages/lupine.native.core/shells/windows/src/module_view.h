#pragma once
#include <lupine/value.h>

#include <functional>
#include <memory>
#include <string>

#include "painter.h"

namespace lupine {

// A view of a module (its type has a dot in it): it makes a picture, which the host shows like an image. UI thread.
class ModuleView {
 public:
  struct Host {
    std::function<void(const char* event, Value payload)> emit;
    std::function<void()> redraw;                     // the picture has changed
    std::function<void(std::function<void()>)> post; // later, if the view is still there
    float scale;                                      // pixels per unit
  };
  using Make = std::function<std::unique_ptr<ModuleView>(Host host)>;
  virtual ~ModuleView() = default;
  virtual void setProp(const std::string& name, const Value& value) = 0;
  virtual void listen(const std::string& event) {}
  virtual void command(const std::string& name, const Value& value) {}
  virtual void resize(int width, int height) {} // pixels
  BitmapRef picture;                            // fills the view; may be missing
};

// WinHost calls these for its own views; an app module may add others in lupineRegisterModules
void addModuleView(const std::string& type, ModuleView::Make make);

std::unique_ptr<ModuleView> makeGLView(ModuleView::Host host);

} // namespace lupine
