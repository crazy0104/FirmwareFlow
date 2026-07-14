#include "platform_port.h"

#include <stdlib.h>

void Platform_WdgFeed(void) {}

bool Platform_GetRandomNumber(uint8_t *o_pRandomDataBuf,
                                 uint32_t i_randomDataLen) {
  uint32_t index = 0U;

  if ((o_pRandomDataBuf == NULL) && (i_randomDataLen > 0U)) {
    return false;
  }

  for (index = 0U; index < i_randomDataLen; ++index) {
    o_pRandomDataBuf[index] = (uint8_t)(rand() & 0xFF);
  }
  return true;
}
