// qjsbc <app.js> <app.qbc>: JavaScript -> bytecode of the same QuickJS. Positions and source are left out, names of functions stay.
#include <quickjs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  FILE* in = fopen(argv[1], "rb");
  if (!in) return 2;
  fseek(in, 0, SEEK_END);
  const size_t length = (size_t)ftell(in);
  rewind(in);
  char* code = calloc(length + 1, 1);
  if (fread(code, 1, length, in) != length) return 2;
  fclose(in);

  JSContext* ctx = JS_NewContext(JS_NewRuntime());
  JSValue fn = JS_Eval(ctx, code, length, "app.js", JS_EVAL_TYPE_GLOBAL | JS_EVAL_FLAG_COMPILE_ONLY);
  if (JS_IsException(fn)) {
    fprintf(stderr, "%s\n", JS_ToCString(ctx, JS_GetException(ctx)));
    return 1;
  }
  size_t size = 0;
  uint8_t* bytes = JS_WriteObject(ctx, &size, fn, JS_WRITE_OBJ_BYTECODE | JS_WRITE_OBJ_STRIP_SOURCE | (argc > 3 && !strcmp(argv[3], "--positions") ? 0 : JS_WRITE_OBJ_STRIP_DEBUG));
  FILE* out = bytes ? fopen(argv[2], "wb") : NULL;
  if (!out || fwrite(bytes, 1, size, out) != size) return 1;
  return fclose(out) != 0;
}
