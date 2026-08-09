#ifndef TOOL_FIRMWARE_EDITOR_API_H
#define TOOL_FIRMWARE_EDITOR_API_H

#include <stddef.h>
#include <stdint.h>

#if defined(TOOL_FIRMWARE_EDITOR_STATIC)
#define TOOL_FIRMWARE_EDITOR_API
#elif defined(_WIN32)
#if defined(TOOL_FIRMWARE_EDITOR_API_EXPORTS)
#define TOOL_FIRMWARE_EDITOR_API __declspec(dllexport)
#else
#define TOOL_FIRMWARE_EDITOR_API __declspec(dllimport)
#endif
#else
#define TOOL_FIRMWARE_EDITOR_API
#endif

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Opaque image object used by image-level APIs.
 * @details Stores sparse firmware image data in memory across operations.
 */
typedef struct ToolFirmwareEditorImage ToolFirmwareEditorImage;

/**
 * @brief RSA operation selected for file-level RSA processing.
 * @details Defines the RSA mode used by file-level RSA APIs.
 */
typedef enum ToolFirmwareEditorRsaOperation {
  TOOL_FIRMWARE_EDITOR_RSA_ENCRYPT = 1, /*!< Encrypt with a public key. */
  TOOL_FIRMWARE_EDITOR_RSA_DECRYPT = 2, /*!< Decrypt with a private key. */
  TOOL_FIRMWARE_EDITOR_RSA_SIGN = 3,    /*!< Sign with a private key. */
  TOOL_FIRMWARE_EDITOR_RSA_VERIFY = 4   /*!< Verify with a public key. */
} ToolFirmwareEditorRsaOperation;

/**
 * @brief Gets the tool firmware editor version string.
 * @details Returns the version generated from the CMake project version.
 * @return Null-terminated version string owned by the library.
 */
TOOL_FIRMWARE_EDITOR_API const char *tool_firmware_editor_version(void);

/**
 * @brief Creates an empty in-memory image.
 * @details Allocates an image handle for image-level operations.
 * @param[out] image Receives the created image handle.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_image_create(ToolFirmwareEditorImage **image, char *error,
                                  size_t error_size);

/**
 * @brief Releases an in-memory image.
 * @details Frees all data owned by the image handle.
 * @param[in,out] image Image handle to release.
 */
TOOL_FIRMWARE_EDITOR_API void
tool_firmware_editor_image_destroy(ToolFirmwareEditorImage *image);

/**
 * @brief Loads a file into an in-memory image.
 * @details Replaces current image contents with data loaded from the selected
 * range.
 * @param[in,out] image Destination image handle.
 * @param[in] file Input file path.
 * @param[in] range Optional inclusive address range, or NULL for all data.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_image_load_file(ToolFirmwareEditorImage *image,
                                     const char *file, const char *range,
                                     char *error, size_t error_size);

/**
 * @brief Writes an in-memory image to a file.
 * @details Saves either the selected range or the current image bounds.
 * @param[in] image Source image handle.
 * @param[in] output Output file path.
 * @param[in] range Optional inclusive output range, or NULL for image bounds.
 * @param[in] fill_gaps Non-zero fills missing addresses in the output range.
 * @param[in] fill_value Byte value used when filling missing addresses.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_write_file(
    const ToolFirmwareEditorImage *image, const char *output, const char *range,
    int fill_gaps, uint8_t fill_value, char *error, size_t error_size);

/**
 * @brief Merges one in-memory image into another.
 * @details Overwrites destination data with source data at matching addresses.
 * @param[in,out] destination Destination image handle.
 * @param[in] source Source image handle.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_image_merge(ToolFirmwareEditorImage *destination,
                                 const ToolFirmwareEditorImage *source,
                                 char *error, size_t error_size);

/**
 * @brief Fills missing addresses in an in-memory image.
 * @details Writes fill bytes only where data is absent in the selected range.
 * @param[in,out] image Target image handle.
 * @param[in] fill_range Inclusive address range to fill.
 * @param[in] fill_value Byte value written to missing addresses.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_image_fill_gaps(ToolFirmwareEditorImage *image,
                                     const char *fill_range, uint8_t fill_value,
                                     char *error, size_t error_size);

/**
 * @brief Removes data from an in-memory image.
 * @details Deletes data in the selected range without shifting other
 * addresses.
 * @param[in,out] image Target image handle.
 * @param[in] delete_range Inclusive address range to remove.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_image_delete_range(ToolFirmwareEditorImage *image,
                                        const char *delete_range, char *error,
                                        size_t error_size);

/**
 * @brief Inserts CRC32 bytes into an in-memory image.
 * @details Calculates CRC32 over a range and writes the result at an address.
 * @param[in,out] image Target image handle.
 * @param[in] crc_range Inclusive address range used for CRC32 calculation.
 * @param[in] crc_address Address where the CRC32 bytes are inserted.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_image_crc(ToolFirmwareEditorImage *image,
                               const char *crc_range, const char *crc_address,
                               char *error, size_t error_size);

/**
 * @brief Inserts SHA256 digest bytes into an in-memory image.
 * @details Calculates SHA256 over a range and writes the digest at an address.
 * @param[in,out] image Target image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] hash_address Address where the SHA256 digest is inserted.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_sha256_insert(
    ToolFirmwareEditorImage *image, const char *hash_range,
    const char *hash_address, char *error, size_t error_size);

/**
 * @brief Calculates SHA256 over an in-memory image range.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[out] output Digest output buffer.
 * @param[in] output_size Size of the digest output buffer in bytes.
 * @param[out] actual_size Number of digest bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_sha256(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    uint8_t *output, size_t output_size, size_t *actual_size, char *error,
    size_t error_size);

/**
 * @brief Signs an in-memory image range with ECDSA P-256 and SHA-256.
 * @details Produces a fixed 64-byte big-endian raw signature in r || s format.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] private_key prime256v1 private key file path in PEM or DER format.
 * @param[out] output Signature output buffer.
 * @param[in] output_size Size of the signature output buffer in bytes.
 * @param[out] actual_size Number of signature bytes written; always 64 on
 * success.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_ecdsa_p256_sign_raw(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *private_key, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Signs an in-memory image range with RSASSA-PKCS1-v1_5.
 * @details Calculates SHA256 over a range and signs the digest with an RSA
 * private key.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] private_key RSA private key text file path.
 * @param[out] output Signature output buffer.
 * @param[in] output_size Size of the signature output buffer in bytes.
 * @param[out] actual_size Number of signature bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_rsa_sign_pkcs1_v15(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *private_key, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Signs an in-memory image range with RSASSA-PSS.
 * @details Calculates SHA256 over a range and signs the digest with an RSA
 * private key.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] private_key RSA private key text file path.
 * @param[out] output Signature output buffer.
 * @param[in] output_size Size of the signature output buffer in bytes.
 * @param[out] actual_size Number of signature bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_rsa_sign_pss(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *private_key, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Verifies an in-memory image range signature with RSASSA-PKCS1-v1_5.
 * @details Calculates SHA256 over a range and verifies the digest signature
 * with an RSA public key.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] public_key RSA public key file path (PEM/DER or key text).
 * @param[in] signature Signature bytes to verify.
 * @param[in] signature_size Number of signature bytes.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 when the signature is valid; non-zero otherwise.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_rsa_verify_pkcs1_v15(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *public_key, const uint8_t *signature, size_t signature_size,
    char *error, size_t error_size);

/**
 * @brief Verifies an in-memory image range signature with RSASSA-PSS.
 * @details Calculates SHA256 over a range and verifies the digest signature
 * with an RSA public key.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] public_key RSA public key file path (PEM/DER or key text).
 * @param[in] signature Signature bytes to verify.
 * @param[in] signature_size Number of signature bytes.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 when the signature is valid; non-zero otherwise.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_rsa_verify_pss(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *public_key, const uint8_t *signature, size_t signature_size,
    char *error, size_t error_size);

/**
 * @brief Calculates AES-CMAC over an in-memory image range.
 * @details Missing addresses in the selected range participate as 0xFF bytes.
 * @param[in] image Source image handle.
 * @param[in] range Inclusive address range used for MAC calculation.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[out] output MAC output buffer.
 * @param[in] output_size Size of the MAC output buffer in bytes.
 * @param[out] actual_size Number of MAC bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_aes_cmac(
    const ToolFirmwareEditorImage *image, const char *range,
    const char *key_hex, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Calculates HMAC-SHA256 over an in-memory image range.
 * @details Missing addresses in the selected range participate as 0xFF bytes.
 * @param[in] image Source image handle.
 * @param[in] range Inclusive address range used for MAC calculation.
 * @param[in] key_hex HMAC key as hexadecimal text.
 * @param[out] output MAC output buffer.
 * @param[in] output_size Size of the MAC output buffer in bytes.
 * @param[out] actual_size Number of MAC bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_hmac_sha256(
    const ToolFirmwareEditorImage *image, const char *range,
    const char *key_hex, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Applies AES-CTR to in-memory binary data.
 * @details AES-CTR uses the same operation for encryption and decryption.
 * @param[in] input Source bytes.
 * @param[in] input_size Number of source bytes.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] iv_hex Initial 16-byte counter block as hexadecimal text.
 * @param[out] output Destination output buffer.
 * @param[in] output_size Destination output capacity in bytes.
 * @param[out] actual_size Number of bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_aes_ctr_data(
    const uint8_t *input, size_t input_size, const char *key_hex,
    const char *iv_hex, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Encrypts or decrypts in-memory binary data using AES-CBC without padding.
 * @param[in] input Source bytes; length must be a multiple of 16 bytes.
 * @param[in] input_size Number of source bytes.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] iv_hex Initial 16-byte chaining value as hexadecimal text.
 * @param[in] decrypt Non-zero selects decryption; zero selects encryption.
 * @param[out] output Destination output buffer.
 * @param[in] output_size Destination output capacity in bytes.
 * @param[out] actual_size Number of bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_aes_cbc_data(
    const uint8_t *input, size_t input_size, const char *key_hex,
    const char *iv_hex, int decrypt, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size);

/**
 * @brief Encrypts or decrypts in-memory binary data using AES-ECB without padding.
 * @param[in] input Source bytes; length must be a multiple of 16 bytes.
 * @param[in] input_size Number of source bytes.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] decrypt Non-zero selects decryption; zero selects encryption.
 * @param[out] output Destination output buffer.
 * @param[in] output_size Destination output capacity in bytes.
 * @param[out] actual_size Number of bytes written.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_aes_ecb_data(
    const uint8_t *input, size_t input_size, const char *key_hex, int decrypt,
    uint8_t *output, size_t output_size, size_t *actual_size, char *error,
    size_t error_size);

/**
 * @brief Inserts raw bytes into an in-memory image.
 * @details Writes the supplied byte buffer at the selected address.
 * @param[in,out] image Target image handle.
 * @param[in] data Bytes to insert.
 * @param[in] data_size Number of bytes to insert.
 * @param[in] address Destination address.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_insert_bytes(
    ToolFirmwareEditorImage *image, const uint8_t *data, size_t data_size,
    const char *address, char *error, size_t error_size);

/**
 * @brief Writes signature bytes into a fixed-size in-memory image region.
 * @details Places the signature at the region start and pads remaining bytes
 * with the selected fill value. Regions are limited to 512 bytes.
 * @param[in,out] image Target image handle.
 * @param[in] signature Signature bytes to write.
 * @param[in] signature_size Number of signature bytes.
 * @param[in] address Reserved region start address.
 * @param[in] region_size Reserved region size in bytes.
 * @param[in] fill_value Byte used to pad unused region bytes.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_image_embed_signature(
    ToolFirmwareEditorImage *image, const uint8_t *signature,
    size_t signature_size, const char *address, const char *region_size,
    const char *fill_value, char *error, size_t error_size);

/**
 * @brief Merges two input files into one output file.
 * @details Loads both files, overlays the second image on the first image, and
 * writes the merged output file.
 * @param[in] file1 First input file path.
 * @param[in] range1 Inclusive address range for the first input file.
 * @param[in] file2 Second input file path.
 * @param[in] range2 Inclusive address range for the second input file.
 * @param[in] output Output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_merge_files(
    const char *file1, const char *range1, const char *file2,
    const char *range2, const char *output, char *error, size_t error_size);

/**
 * @brief Fills missing bytes in a selected address range.
 * @details Writes fill bytes only where addresses are absent in the input
 * image.
 * @param[in] file Input file path.
 * @param[in] fill_range Inclusive address range to fill.
 * @param[in] fill_value Byte value written to missing addresses.
 * @param[in] output Output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_fill_file(const char *file, const char *fill_range,
                               uint8_t fill_value, const char *output,
                               char *error, size_t error_size);

/**
 * @brief Removes data in a selected address range.
 * @details Deletes bytes from the selected address range without shifting
 * other addresses.
 * @param[in] file Input file path.
 * @param[in] delete_range Inclusive address range to remove.
 * @param[in] output Output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_delete_file(const char *file, const char *delete_range,
                                 const char *output, char *error,
                                 size_t error_size);

/**
 * @brief Calculates CRC32 over a range and writes it into the output image.
 * @details Uses CRC32/IEEE and writes the result in little-endian byte order.
 * @param[in] file Input file path.
 * @param[in] crc_range Inclusive address range used for the CRC32 calculation.
 * @param[in] crc_address Address where the CRC32 bytes are inserted.
 * @param[in] output Output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_crc_file(const char *file, const char *crc_range,
                              const char *crc_address, const char *output,
                              char *error, size_t error_size);

/**
 * @brief Calculates SHA256 over a range and writes the digest into the output
 * image.
 * @details Missing addresses in the hash range participate as 0xFF bytes.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range used for the SHA256
 * calculation.
 * @param[in] hash_address Address where the SHA256 digest is inserted.
 * @param[in] output Output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_sha256_file(const char *file, const char *hash_range,
                                 const char *hash_address, const char *output,
                                 char *error, size_t error_size);

/**
 * @brief Calculates SHA256 over a range and writes the digest to a binary file.
 * @details Missing addresses in the hash range participate as 0xFF bytes.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range used for the SHA256
 * calculation.
 * @param[in] output_bin Binary output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_sha256_bin_file(const char *file, const char *hash_range,
                                     const char *output_bin, char *error,
                                     size_t error_size);

/**
 * @brief Calculates AES-CMAC over a file range and writes the MAC to a binary file.
 * @details Missing addresses in the selected range participate as 0xFF bytes.
 * @param[in] file Input file path.
 * @param[in] range Inclusive address range used for MAC calculation.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] output_bin Binary MAC output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_aes_cmac_file(const char *file, const char *range,
                                   const char *key_hex, const char *output_bin,
                                   char *error, size_t error_size);

/**
 * @brief Calculates HMAC-SHA256 over a file range and writes the MAC to a binary file.
 * @details Missing addresses in the selected range participate as 0xFF bytes.
 * @param[in] file Input file path.
 * @param[in] range Inclusive address range used for MAC calculation.
 * @param[in] key_hex HMAC key as hexadecimal text.
 * @param[in] output_bin Binary MAC output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_hmac_sha256_file(
    const char *file, const char *range, const char *key_hex,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Applies AES-CTR to a binary file and writes the result to a binary file.
 * @details AES-CTR uses the same operation for encryption and decryption.
 * @param[in] input_bin Binary input file path.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] iv_hex Initial 16-byte counter block as hexadecimal text.
 * @param[in] output_bin Binary output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_aes_ctr_file(
    const char *input_bin, const char *key_hex, const char *iv_hex,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Encrypts or decrypts a binary file using AES-CBC without padding.
 * @param[in] input_bin Input binary file path.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] iv_hex Initial 16-byte chaining value as hexadecimal text.
 * @param[in] decrypt Non-zero selects decryption; zero selects encryption.
 * @param[in] output_bin Output binary file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_aes_cbc_file(
    const char *input_bin, const char *key_hex, const char *iv_hex, int decrypt,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Encrypts or decrypts a binary file using AES-ECB without padding.
 * @param[in] input_bin Input binary file path.
 * @param[in] key_hex AES key as hexadecimal text.
 * @param[in] decrypt Non-zero selects decryption; zero selects encryption.
 * @param[in] output_bin Output binary file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_aes_ecb_file(
    const char *input_bin, const char *key_hex, int decrypt,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Runs an RSA operation over bytes read from a file range.
 * @details Reads the selected range with 0xFF fill for missing addresses, then
 * applies the requested RSA operation.
 * @param[in] operation RSA operation to execute.
 * @param[in] file Input file path.
 * @param[in] range Inclusive address range read as RSA input.
 * @param[in] key RSA key text file path.
 * @param[in] output_bin Binary output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_rsa_file(ToolFirmwareEditorRsaOperation operation,
                              const char *file, const char *range,
                              const char *key, const char *output_bin,
                              char *error, size_t error_size);

/**
 * @brief Signs a file range with ECDSA P-256 and SHA-256.
 * @details Writes a fixed 64-byte big-endian raw signature in r || s format.
 * @param[in] file Input firmware file path.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] private_key prime256v1 private key file path in PEM or DER format.
 * @param[in] output_bin Binary signature output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_ecdsa_p256_sign_raw_file(
    const char *file, const char *hash_range, const char *private_key,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Signs a file range with RSASSA-PKCS1-v1_5.
 * @details Calculates SHA256 over a range and signs the digest with an RSA
 * private key.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] private_key RSA private key text file path.
 * @param[in] output_bin Binary signature output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_rsa_sign_pkcs1_v15_file(
    const char *file, const char *hash_range, const char *private_key,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Signs a file range with RSASSA-PSS.
 * @details Calculates SHA256 over a range and signs the digest with an RSA
 * private key.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] private_key RSA private key text file path.
 * @param[in] output_bin Binary signature output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_rsa_sign_pss_file(
    const char *file, const char *hash_range, const char *private_key,
    const char *output_bin, char *error, size_t error_size);

/**
 * @brief Verifies a file range signature with RSASSA-PKCS1-v1_5.
 * @details Calculates SHA256 over a range and verifies the digest signature
 * with an RSA public key.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] public_key RSA public key file path (PEM/DER or key text).
 * @param[in] signature_file Signature binary or hex text file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 when the signature is valid; non-zero otherwise.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_rsa_verify_pkcs1_v15_file(
    const char *file, const char *hash_range, const char *public_key,
    const char *signature_file, char *error, size_t error_size);

/**
 * @brief Verifies a file range signature with RSASSA-PSS.
 * @details Calculates SHA256 over a range and verifies the digest signature
 * with an RSA public key.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range used for SHA256 calculation.
 * @param[in] public_key RSA public key file path (PEM/DER or key text).
 * @param[in] signature_file Signature binary or hex text file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 when the signature is valid; non-zero otherwise.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_rsa_verify_pss_file(
    const char *file, const char *hash_range, const char *public_key,
    const char *signature_file, char *error, size_t error_size);

/**
 * @brief Inserts one file into another at a selected address.
 * @details Rebases the inserted file from its lowest address to the selected
 * address and overlays it on the base file.
 * @param[in] base_file Base input file path.
 * @param[in] insert_file File whose contents are inserted.
 * @param[in] insert_address Address where the inserted file is rebased.
 * @param[in] output Output file path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int
tool_firmware_editor_insert_file(const char *base_file, const char *insert_file,
                                 const char *insert_address, const char *output,
                                 char *error, size_t error_size);

/**
 * @brief Writes a signature file into a fixed-size reserved firmware region.
 * @details Loads the base image and binary or hexadecimal signature, pads the
 * reserved region, and writes the resulting image to the output path.
 * @param[in] base_file Base firmware image path.
 * @param[in] signature_file Binary or hexadecimal signature file path.
 * @param[in] address Reserved region start address.
 * @param[in] region_size Reserved region size in bytes.
 * @param[in] fill_value Byte used to pad unused region bytes.
 * @param[in] output Output firmware image path.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer in bytes.
 * @return 0 on success; non-zero on failure.
 */
TOOL_FIRMWARE_EDITOR_API int tool_firmware_editor_embed_signature_file(
    const char *base_file, const char *signature_file, const char *address,
    const char *region_size, const char *fill_value, const char *output,
    char *error, size_t error_size);

#ifdef __cplusplus
}
#endif

#endif
