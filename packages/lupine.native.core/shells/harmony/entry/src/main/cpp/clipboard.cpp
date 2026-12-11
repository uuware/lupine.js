#include "clipboard.h"

#include <database/pasteboard/oh_pasteboard.h>
#include <database/pasteboard/oh_pasteboard_err_code.h>
#include <database/udmf/udmf.h>
#include <database/udmf/uds.h>

#include <stdexcept>

namespace lupine {

void setClipboard(const std::string& text) {
  OH_Pasteboard* board = OH_Pasteboard_Create();
  OH_UdsPlainText* plain = OH_UdsPlainText_Create();
  OH_UdsPlainText_SetContent(plain, text.c_str());
  OH_UdmfRecord* record = OH_UdmfRecord_Create();
  OH_UdmfRecord_AddPlainText(record, plain);
  OH_UdmfData* data = OH_UdmfData_Create();
  OH_UdmfData_AddRecord(data, record);
  const int result = OH_Pasteboard_SetData(board, data);
  OH_UdmfData_Destroy(data);
  OH_UdmfRecord_Destroy(record);
  OH_UdsPlainText_Destroy(plain);
  OH_Pasteboard_Destroy(board);
  if (result != ERR_OK) throw std::runtime_error("clipboard: can't set it (" + std::to_string(result) + ")");
}

std::string getClipboard() {
  OH_Pasteboard* board = OH_Pasteboard_Create();
  if (!OH_Pasteboard_HasData(board)) {
    OH_Pasteboard_Destroy(board);
    return "";
  }
  int status = 0;
  OH_UdmfData* data = OH_Pasteboard_GetData(board, &status);
  std::string text;
  if (data) {
    OH_UdsPlainText* plain = OH_UdsPlainText_Create();
    if (OH_UdmfData_GetPrimaryPlainText(data, plain) == 0 && OH_UdsPlainText_GetContent(plain)) text = OH_UdsPlainText_GetContent(plain);
    OH_UdsPlainText_Destroy(plain);
    OH_UdmfData_Destroy(data);
  }
  OH_Pasteboard_Destroy(board);
  if (!data) throw std::runtime_error(status == ERR_PERMISSION_ERROR ? "clipboard: reading it needs ohos.permission.READ_PASTEBOARD" : "clipboard: can't read it (" + std::to_string(status) + ")");
  return text;
}

} // namespace lupine
