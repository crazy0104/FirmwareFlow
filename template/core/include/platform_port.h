#ifndef PLATFORM_PORT_H
#define PLATFORM_PORT_H

#include <stdbool.h>
#include <stdint.h>

/**
 * @brief Feeds the watchdog in embedded builds.
 */
void Platform_WdgFeed(void);

/**
 * @brief Fills a buffer with random data in embedded builds.
 * @param[out] o_pRandomDataBuf Destination random data buffer.
 * @param[in] i_randomDataLen Number of random bytes requested.
 * @return true when random bytes are available; otherwise false.
 */
bool Platform_GetRandomNumber(uint8_t *o_pRandomDataBuf,
                              uint32_t i_randomDataLen);

#endif
