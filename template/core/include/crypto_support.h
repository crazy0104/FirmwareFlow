#ifndef CRYPTO_SUPPORT_H
#define CRYPTO_SUPPORT_H

#include "crypto_openssl.h"
#include "tool_firmware_editor_core.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/**
 * @brief SHA-256 digest container used by firmware editor helpers.
 * @details Wraps a fixed-size 32-byte array matching SHA256_DIGEST_SIZE.
 */
typedef struct SHA256_HASH {
  uint8_t bytes[SHA256_DIGEST_SIZE]; /*!< Raw 32-byte digest. */
} SHA256_HASH;

/**
 * @brief Loads an RSA public key from a key file.
 * @details Auto-detects PEM/DER encodings and OpenSSL-style key text dumps.
 * @param[in] path Key file path.
 * @param[out] key Destination RSA public key.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the key is loaded successfully.
 */
bool crypto_load_rsa_public_key(const char *path, rsa_pk_t *key, char *error,
                                size_t error_size);

/**
 * @brief Loads an RSA private key from a key file.
 * @details Auto-detects PEM/DER encodings and OpenSSL-style key text dumps.
 * @param[in] path Key file path.
 * @param[out] key Destination RSA private key.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the key is loaded successfully.
 */
bool crypto_load_rsa_private_key(const char *path, rsa_sk_t *key, char *error,
                                 size_t error_size);

/**
 * @brief Reads an RSA signature from a binary or hexadecimal text file.
 * @param[in] path Signature file path.
 * @param[out] signature Destination signature buffer.
 * @param[in] signature_size Capacity of the destination buffer.
 * @param[out] signature_length Parsed signature length.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the signature is loaded successfully.
 */
bool crypto_load_signature_file(const char *path, uint8_t *signature,
                                size_t signature_size,
                                uint32_t *signature_length, char *error,
                                size_t error_size);

/**
 * @brief Parses hexadecimal text into bytes.
 * @details Accepts optional 0x prefixes and common separators such as spaces,
 * comma, colon, hyphen, and underscore.
 * @param[in] text Hexadecimal text.
 * @param[out] bytes Destination byte buffer.
 * @param[in] bytes_size Destination buffer capacity.
 * @param[out] bytes_length Number of parsed bytes.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the entire text is valid hexadecimal and fits in the buffer.
 */
bool crypto_parse_hex_value(const char *text, uint8_t *bytes,
                            size_t bytes_size, size_t *bytes_length,
                            char *error, size_t error_size);

/**
 * @brief Calculates SHA256 over an image address range.
 * @param[in] image Source image.
 * @param[in] start First address to hash.
 * @param[in] end Last address to hash.
 * @param[in] fill_value Value used for missing addresses.
 * @param[out] digest Destination SHA256 digest.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the digest is calculated successfully.
 */
bool crypto_sha256_image_range(const Image *image, uint32_t start, uint32_t end,
                               uint8_t fill_value, SHA256_HASH *digest,
                               char *error, size_t error_size);

/**
 * @brief Reads bytes from an image address range, filling missing addresses.
 * @param[in] image Source image.
 * @param[in] start First address to read.
 * @param[in] end Last address to read.
 * @param[in] fill_value Value used for missing addresses.
 * @param[out] buffer Destination buffer.
 * @param[in] buffer_size Destination buffer capacity.
 * @param[out] length Read byte count.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the range is read successfully.
 */
bool crypto_read_image_range(const Image *image, uint32_t start, uint32_t end,
                             uint8_t fill_value, uint8_t *buffer,
                             size_t buffer_size, uint32_t *length, char *error,
                             size_t error_size);

/**
 * @brief Reads bytes from a binary file.
 * @param[in] path Input path.
 * @param[out] data Destination byte buffer.
 * @param[in] data_size Destination buffer capacity.
 * @param[out] length Number of bytes read.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the file is read successfully.
 */
bool crypto_read_binary_file(const char *path, uint8_t *data, size_t data_size,
                             size_t *length, char *error, size_t error_size);

/**
 * @brief Writes bytes to a binary file.
 * @param[in] path Output path.
 * @param[in] data Source bytes.
 * @param[in] length Source byte length.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the file is written successfully.
 */
bool crypto_write_binary_file(const char *path, const uint8_t *data,
                              size_t length, char *error, size_t error_size);

/**
 * @brief Formats bytes as lowercase hexadecimal text.
 * @param[in] data Source bytes.
 * @param[in] length Source byte length.
 * @param[out] output Destination text buffer.
 * @param[in] output_size Destination text buffer size.
 * @return true when the text fits in the output buffer.
 */
bool crypto_bytes_to_hex(const uint8_t *data, size_t length, char *output,
                         size_t output_size);

#endif
