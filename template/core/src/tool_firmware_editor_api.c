#include "tool_firmware_editor_api.h"

#include "crypto_support.h"
#include "tool_firmware_editor_core.h"
#include "tool_firmware_editor_version.h"

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define TOOL_FIRMWARE_EDITOR_SIGNATURE_REGION_MAX_SIZE (512U)

struct ToolFirmwareEditorImage {
  Image image;
};

/**
 * @brief Stores an error message in a fixed-size buffer.
 * @param[out] error Target error buffer.
 * @param[in] error_size Size of the error buffer.
 * @param[in] message Null-terminated message to copy.
 */
static void api_set_error(char *error, size_t error_size, const char *message) {
  if ((error != NULL) && (error_size > 0U)) {
    (void)snprintf(error, error_size, "%s", message);
  }
}

/**
 * @brief Parses a decimal or hexadecimal unsigned 32-bit integer from text.
 * @param[in] text Null-terminated number string.
 * @param[out] value Receives the parsed unsigned 32-bit value.
 * @return true on success.
 */
static bool api_parse_u32(const char *text, uint32_t *value) {
  char *end = NULL;
  unsigned long parsed = 0UL;
  int base = 10;
  const char *cursor = text;

  if ((text == NULL) || (value == NULL) || (*text == '\0')) {
    return false;
  }

  if ((text[0] == '0') && ((text[1] == 'x') || (text[1] == 'X'))) {
    base = 0;
  } else {
    while (*cursor != '\0') {
      if (((*cursor >= 'a') && (*cursor <= 'f')) ||
          ((*cursor >= 'A') && (*cursor <= 'F'))) {
        base = 16;
        break;
      }
      cursor++;
    }
  }

  parsed = strtoul(text, &end, base);
  if ((*end != '\0') || (parsed > 0xFFFFFFFFUL)) {
    return false;
  }

  *value = (uint32_t)parsed;
  return true;
}

/**
 * @brief Parses an address range string in "start:end" format.
 * @param[in] text Range string (e.g. "0x4000:0x1FFFF").
 * @param[out] start Receives the start address.
 * @param[out] end Receives the end address.
 * @return true when both addresses are valid and start <= end.
 */
static bool api_parse_range(const char *text, uint32_t *start, uint32_t *end) {
  const char *separator = (text == NULL) ? NULL : strchr(text, ':');
  char left[32];
  char right[32];
  size_t left_length = 0U;
  size_t right_length = 0U;

  if (separator == NULL) {
    return false;
  }

  left_length = (size_t)(separator - text);
  right_length = strlen(separator + 1U);
  if ((left_length == 0U) || (right_length == 0U) ||
      (left_length >= sizeof(left)) || (right_length >= sizeof(right))) {
    return false;
  }

  memcpy(left, text, left_length);
  left[left_length] = '\0';
  memcpy(right, separator + 1U, right_length + 1U);

  return api_parse_u32(left, start) && api_parse_u32(right, end) &&
         (*start <= *end);
}

/**
 * @brief Prepares an InputSpec from a file path and optional address range.
 * @param[in] path Input file path.
 * @param[in] range Optional inclusive address range string, or NULL for all data.
 * @param[out] input Receives the populated input specification.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true on success.
 */
static bool api_prepare_input(const char *path, const char *range,
                              InputSpec *input, char *error,
                              size_t error_size) {
  if ((path == NULL) || (input == NULL)) {
    api_set_error(error, error_size, "Invalid input arguments.");
    return false;
  }

  memset(input, 0, sizeof(*input));
  input->path = path;
  if (range != NULL) {
    if (!api_parse_range(range, &input->range_start, &input->range_end)) {
      api_set_error(error, error_size, "Input range is invalid.");
      return false;
    }
  } else {
    input->range_start = 0U;
    input->range_end = UINT32_MAX;
  }

  if (!detect_file_format(path, &input->format)) {
    api_set_error(error, error_size, "Failed to detect input file format.");
    return false;
  }

  return true;
}

/**
 * @brief Prepares an OutputSpec from a file path with safe defaults.
 * @param[in] path Output file path.
 * @param[out] output Receives the populated output specification.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true on success.
 */
static bool api_prepare_output(const char *path, OutputSpec *output,
                               char *error, size_t error_size) {
  if ((path == NULL) || (output == NULL)) {
    api_set_error(error, error_size, "Invalid output arguments.");
    return false;
  }

  memset(output, 0, sizeof(*output));
  output->path = path;
  output->fill_value = 0xFFU;
  output->patch_fill_value = 0xFFU;
  output->crc_endian = CRC_ENDIAN_LITTLE;
  if (!detect_file_format(path, &output->format)) {
    output->format = FILE_FORMAT_HEX;
  }

  return true;
}

/**
 * @brief Finds the minimum and maximum addresses stored in an image.
 * @param[in] image Source image.
 * @param[out] start Receives the lowest address.
 * @param[out] end Receives the highest address.
 * @return true when the image is non-empty.
 */
static bool api_image_bounds(const Image *image, uint32_t *start,
                             uint32_t *end) {
  size_t index = 0U;

  if ((image == NULL) || (start == NULL) || (end == NULL) ||
      (image->count == 0U)) {
    return false;
  }

  *start = image->segments[0].start;
  *end = (uint32_t)((uint64_t)image->segments[0].start +
                    image->segments[0].length - 1U);

  for (index = 1U; index < image->count; ++index) {
    uint32_t segment_start = image->segments[index].start;
    uint32_t segment_end = (uint32_t)((uint64_t)image->segments[index].start +
                                      image->segments[index].length - 1U);

    if (segment_start < *start) {
      *start = segment_start;
    }
    if (segment_end > *end) {
      *end = segment_end;
    }
  }

  return true;
}

/**
 * @brief Sets the output address range from image bounds when not yet specified.
 * @param[in] image Source image.
 * @param[in,out] output Output specification to update.
 * @return true when the image is non-empty or was already empty.
 */
static bool api_update_output_range_from_image(const Image *image,
                                               OutputSpec *output) {
  uint32_t image_start = 0U;
  uint32_t image_end = 0U;

  if (!api_image_bounds(image, &image_start, &image_end)) {
    output->range_start = 0U;
    output->range_end = 0U;
    output->fill_gaps = false;
    return false;
  }

  output->range_start = image_start;
  output->range_end = image_end;

  if (output->patch_fill_enabled) {
    if (output->patch_fill_start < output->range_start) {
      output->range_start = output->patch_fill_start;
    }
    if (output->patch_fill_end > output->range_end) {
      output->range_end = output->patch_fill_end;
    }
  }

  if (output->crc_enabled) {
    uint32_t crc_end = output->crc_insert_address + 3U;

    if (output->crc_insert_address < output->range_start) {
      output->range_start = output->crc_insert_address;
    }
    if (crc_end > output->range_end) {
      output->range_end = crc_end;
    }
  }

  return true;
}

/**
 * @brief Writes an image to an output file after updating the address range.
 * @param[in] image Source image.
 * @param[in,out] output Output specification.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 on success; non-zero on failure.
 */
static int api_write_output(const Image *image, OutputSpec *output, char *error,
                            size_t error_size) {
  if (!api_update_output_range_from_image(image, output)) {
    if (image_has_data(image)) {
      api_set_error(error, error_size,
                    "Failed to determine output address range.");
      return 1;
    }
  }
  if (!image_write_file(output, image, error, error_size)) {
    return 1;
  }
  return 0;
}

/**
 * @brief Writes binary data to a file or returns an error if no path is given.
 * @param[in] data Binary data buffer.
 * @param[in] length Number of bytes.
 * @param[in] path Output file path.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 on success; non-zero on failure.
 */
static int api_save_binary(const uint8_t *data, uint32_t length,
                           const char *path, char *error, size_t error_size) {
  if (path == NULL) {
    api_set_error(error, error_size,
                  "Binary output path is required for DLL API.");
    return 1;
  }
  return crypto_write_binary_file(path, data, length, error, error_size) ? 0
                                                                         : 1;
}

static bool api_parse_hex_bytes(const char *text, uint8_t *bytes,
                                size_t bytes_size, uint32_t *length,
                                char *error, size_t error_size) {
  size_t parsed_length = 0U;

  if ((text == NULL) || (bytes == NULL) || (length == NULL)) {
    api_set_error(error, error_size, "Invalid hex argument.");
    return false;
  }
  if (!crypto_parse_hex_value(text, bytes, bytes_size, &parsed_length, error,
                              error_size)) {
    return false;
  }
  if ((parsed_length == 0U) || (parsed_length > 0xFFFFFFFFULL)) {
    api_set_error(error, error_size, "Hex argument length is invalid.");
    return false;
  }

  *length = (uint32_t)parsed_length;
  return true;
}

static bool api_read_image_range_alloc(const Image *image, const char *range,
                                       uint8_t **buffer, uint32_t *length,
                                       char *error, size_t error_size) {
  uint32_t start = 0U;
  uint32_t end = 0U;
  uint64_t range_length = 0U;
  uint8_t *bytes = NULL;

  if ((image == NULL) || (range == NULL) || (buffer == NULL) ||
      (length == NULL)) {
    api_set_error(error, error_size, "Invalid image range arguments.");
    return false;
  }
  if (!api_parse_range(range, &start, &end)) {
    api_set_error(error, error_size, "MAC range is invalid.");
    return false;
  }

  range_length = (uint64_t)end - (uint64_t)start + 1U;
  if (range_length > 0xFFFFFFFFULL) {
    api_set_error(error, error_size, "MAC range is too large.");
    return false;
  }

  bytes = (uint8_t *)malloc((size_t)range_length);
  if (bytes == NULL) {
    api_set_error(error, error_size, "Failed to allocate MAC input buffer.");
    return false;
  }

  if (!crypto_read_image_range(image, start, end, 0xFFU, bytes,
                               (size_t)range_length, length, error,
                               error_size)) {
    free(bytes);
    return false;
  }

  *buffer = bytes;
  return true;
}

static bool api_read_binary_alloc(const char *path, uint8_t **buffer,
                                  uint32_t *length, char *error,
                                  size_t error_size) {
  FILE *file = NULL;
  long file_size = 0L;
  uint8_t *bytes = NULL;
  size_t bytes_read = 0U;

  if ((path == NULL) || (buffer == NULL) || (length == NULL)) {
    api_set_error(error, error_size, "Invalid binary input arguments.");
    return false;
  }

  file = fopen(path, "rb");
  if (file == NULL) {
    api_set_error(error, error_size, "Failed to open binary input file.");
    return false;
  }
  if ((fseek(file, 0L, SEEK_END) != 0) ||
      ((file_size = ftell(file)) < 0L) || (fseek(file, 0L, SEEK_SET) != 0)) {
    (void)fclose(file);
    api_set_error(error, error_size, "Failed to measure binary input file.");
    return false;
  }
  if ((unsigned long)file_size > 0xFFFFFFFFUL) {
    (void)fclose(file);
    api_set_error(error, error_size, "Binary input file is too large.");
    return false;
  }

  bytes = (uint8_t *)malloc((file_size > 0L) ? (size_t)file_size : 1U);
  if (bytes == NULL) {
    (void)fclose(file);
    api_set_error(error, error_size, "Failed to allocate binary input buffer.");
    return false;
  }

  bytes_read = fread(bytes, 1U, (size_t)file_size, file);
  (void)fclose(file);
  if (bytes_read != (size_t)file_size) {
    free(bytes);
    api_set_error(error, error_size, "Failed to read binary input file.");
    return false;
  }

  *buffer = bytes;
  *length = (uint32_t)bytes_read;
  return true;
}

static int api_image_mac(const ToolFirmwareEditorImage *image,
                         const char *range, const char *key_hex,
                         bool use_hmac, uint8_t *output, size_t output_size,
                         size_t *actual_size, char *error,
                         size_t error_size) {
  uint8_t key[256];
  uint32_t key_length = 0U;
  uint8_t *input = NULL;
  uint32_t input_length = 0U;
  uint32_t mac_length = (uint32_t)output_size;
  bool status = false;

  if ((image == NULL) || (output == NULL) || (actual_size == NULL) ||
      (output_size > 0xFFFFFFFFULL)) {
    api_set_error(error, error_size, "Invalid MAC arguments.");
    return 1;
  }
  if (!api_parse_hex_bytes(key_hex, key, sizeof(key), &key_length, error,
                           error_size)) {
    return 1;
  }
  if (!api_read_image_range_alloc(&image->image, range, &input, &input_length,
                                  error, error_size)) {
    return 1;
  }

  status = use_hmac ? Crypto_Hmac_Sha256_Calculate(key, key_length, input,
                                                   input_length, output,
                                                   &mac_length)
                    : Crypto_Aes_Cmac_Calculate(key, key_length, input,
                                                input_length, output,
                                                &mac_length);
  free(input);
  if (status != true) {
    api_set_error(error, error_size,
                  use_hmac ? "HMAC-SHA256 calculation failed."
                           : "AES-CMAC calculation failed.");
    return 1;
  }

  *actual_size = (size_t)mac_length;
  return 0;
}

static int api_file_mac(const char *file, const char *range,
                        const char *key_hex, const char *output_bin,
                        bool use_hmac, char *error, size_t error_size) {
  ToolFirmwareEditorImage *image = NULL;
  uint8_t mac[HMAC_SHA256_SIZE];
  size_t actual_size = 0U;
  int status = 1;

  if (tool_firmware_editor_image_create(&image, error, error_size) != 0) {
    return 1;
  }
  if (tool_firmware_editor_image_load_file(image, file, NULL, error,
                                           error_size) != 0) {
    goto done;
  }
  status = api_image_mac(image, range, key_hex, use_hmac, mac, sizeof(mac),
                         &actual_size, error, error_size);
  if (status == 0) {
    status = api_save_binary(mac, (uint32_t)actual_size, output_bin, error,
                             error_size);
  }

done:
  tool_firmware_editor_image_destroy(image);
  return status;
}

static int api_aes_ctr_data(const uint8_t *input, size_t input_size,
                            const char *key_hex, const char *iv_hex,
                            uint8_t *output, size_t output_size,
                            size_t *actual_size, char *error,
                            size_t error_size) {
  uint8_t key[32];
  uint8_t iv[AES_CTR_IV_SIZE];
  uint32_t key_length = 0U;
  uint32_t iv_length = 0U;
  uint32_t written = 0U;

  if (((input == NULL) && (input_size > 0U)) || (output == NULL) ||
      (actual_size == NULL) || (input_size > 0xFFFFFFFFULL) ||
      (output_size > 0xFFFFFFFFULL)) {
    api_set_error(error, error_size, "Invalid AES-CTR arguments.");
    return 1;
  }
  if (!api_parse_hex_bytes(key_hex, key, sizeof(key), &key_length, error,
                           error_size)) {
    return 1;
  }
  if (!api_parse_hex_bytes(iv_hex, iv, sizeof(iv), &iv_length, error,
                           error_size)) {
    return 1;
  }
  if (iv_length != AES_CTR_IV_SIZE) {
    api_set_error(error, error_size, "AES-CTR IV must be 16 bytes.");
    return 1;
  }
  if (Crypto_Aes_Ctr_Crypt(key, key_length, iv, input, (uint32_t)input_size,
                           output, (uint32_t)output_size, &written) != true) {
    api_set_error(error, error_size, "AES-CTR operation failed.");
    return 1;
  }

  *actual_size = (size_t)written;
  return 0;
}

static int api_aes_block_data(const uint8_t *input, size_t input_size,
                              const char *key_hex, const char *iv_hex,
                              bool use_cbc, bool decrypt, uint8_t *output,
                              size_t output_size, size_t *actual_size,
                              char *error, size_t error_size) {
  uint8_t key[32];
  uint8_t iv[AES_BLOCK_SIZE];
  uint32_t key_length = 0U;
  uint32_t iv_length = 0U;
  uint32_t written = 0U;
  bool crypto_status = false;
  const char *algorithm = use_cbc ? "AES-CBC" : "AES-ECB";

  if (((input == NULL) && (input_size > 0U)) || (output == NULL) ||
      (actual_size == NULL) || (input_size > 0xFFFFFFFFULL) ||
      (output_size > 0xFFFFFFFFULL)) {
    api_set_error(error, error_size, "Invalid AES block cipher arguments.");
    return 1;
  }
  if ((input_size % AES_BLOCK_SIZE) != 0U) {
    api_set_error(error, error_size,
                  "AES-CBC/ECB input size must be a multiple of 16 bytes.");
    return 1;
  }
  if (!api_parse_hex_bytes(key_hex, key, sizeof(key), &key_length, error,
                           error_size)) {
    return 1;
  }
  if (use_cbc) {
    if (!api_parse_hex_bytes(iv_hex, iv, sizeof(iv), &iv_length, error,
                             error_size)) {
      return 1;
    }
    if (iv_length != AES_BLOCK_SIZE) {
      api_set_error(error, error_size, "AES-CBC IV must be 16 bytes.");
      return 1;
    }
    crypto_status = Crypto_Aes_Cbc_Crypt(
        key, key_length, iv, input, (uint32_t)input_size,
        decrypt ? true : false, output, (uint32_t)output_size, &written);
  } else {
    crypto_status = Crypto_Aes_Ecb_Crypt(
        key, key_length, input, (uint32_t)input_size,
        decrypt ? true : false, output, (uint32_t)output_size, &written);
  }
  if (crypto_status != true) {
    char message[64];
    (void)snprintf(message, sizeof(message), "%s operation failed.", algorithm);
    api_set_error(error, error_size, message);
    return 1;
  }

  *actual_size = (size_t)written;
  return 0;
}

/**
 * @brief Rebases a source image to a target address and overlays it on a destination.
 * @param[in,out] destination Destination image.
 * @param[in] source Source image to rebase.
 * @param[in] insert_address New base address for the source data.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true on success.
 */
static bool api_insert_rebased(Image *destination, const Image *source,
                               uint32_t insert_address, char *error,
                               size_t error_size) {
  size_t segment_index = 0U;
  uint32_t source_start = 0U;
  uint32_t source_end = 0U;

  if (!api_image_bounds(source, &source_start, &source_end)) {
    api_set_error(error, error_size, "Insert source image is empty.");
    return false;
  }

  for (segment_index = 0U; segment_index < source->count; ++segment_index) {
    const Segment *segment = &source->segments[segment_index];
    uint64_t relative_address =
        (uint64_t)segment->start - (uint64_t)source_start;
    uint64_t target_address = (uint64_t)insert_address + relative_address;

    if (target_address + (uint64_t)segment->length >
        ((uint64_t)UINT32_MAX + 1U)) {
      api_set_error(error, error_size,
                    "Insert address range exceeds 32-bit storage.");
      return false;
    }
    if (!image_write(destination, (uint32_t)target_address, segment->data,
                     segment->length, error, error_size)) {
      return false;
    }
  }

  (void)source_end;
  return true;
}

/**
 * @brief Writes signature bytes into a fixed-size reserved image region.
 * @param[in,out] image Target image.
 * @param[in] signature Signature bytes to write at the region start.
 * @param[in] signature_size Number of signature bytes.
 * @param[in] address Region start address text.
 * @param[in] region_size_text Reserved region length text.
 * @param[in] fill_value_text Byte used to pad the remaining region.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true on success.
 */
static bool api_embed_signature(Image *image, const uint8_t *signature,
                                size_t signature_size, const char *address,
                                const char *region_size_text,
                                const char *fill_value_text, char *error,
                                size_t error_size) {
  uint8_t region[TOOL_FIRMWARE_EDITOR_SIGNATURE_REGION_MAX_SIZE];
  uint32_t insert_address = 0U;
  uint32_t region_size = 0U;
  uint32_t fill_value = 0U;

  if ((image == NULL) || (signature == NULL) || (signature_size == 0U)) {
    api_set_error(error, error_size,
                  "Signature embedding arguments are invalid.");
    return false;
  }
  if (!api_parse_u32(address, &insert_address) ||
      !api_parse_u32(region_size_text, &region_size) ||
      !api_parse_u32(fill_value_text, &fill_value)) {
    api_set_error(error, error_size,
                  "Signature region address, size, or fill byte is invalid.");
    return false;
  }
  if ((region_size == 0U) || (region_size > sizeof(region))) {
    api_set_error(error, error_size,
                  "Signature region size must be between 1 and 512 bytes.");
    return false;
  }
  if (fill_value > 0xFFU) {
    api_set_error(error, error_size,
                  "Signature region fill byte exceeds 0xFF.");
    return false;
  }
  if (signature_size > (size_t)region_size) {
    api_set_error(error, error_size,
                  "Signature is larger than the reserved region.");
    return false;
  }

  memset(region, (int)fill_value, (size_t)region_size);
  memcpy(region, signature, signature_size);
  return image_write(image, insert_address, region, (size_t)region_size, error,
                     error_size);
}

const char *tool_firmware_editor_version(void) {
  return TOOL_FIRMWARE_EDITOR_VERSION;
}

int tool_firmware_editor_image_create(ToolFirmwareEditorImage **image,
                                      char *error, size_t error_size) {
  ToolFirmwareEditorImage *handle = NULL;

  if (image == NULL) {
    api_set_error(error, error_size, "Image output argument is invalid.");
    return 1;
  }

  handle = (ToolFirmwareEditorImage *)malloc(sizeof(*handle));
  if (handle == NULL) {
    api_set_error(error, error_size, "Failed to allocate image handle.");
    return 1;
  }
  if (!image_init(&handle->image)) {
    free(handle);
    api_set_error(error, error_size, "Failed to initialize image handle.");
    return 1;
  }

  *image = handle;
  return 0;
}

void tool_firmware_editor_image_destroy(ToolFirmwareEditorImage *image) {
  if (image != NULL) {
    image_free(&image->image);
    free(image);
  }
}

int tool_firmware_editor_image_load_file(ToolFirmwareEditorImage *image,
                                         const char *file, const char *range,
                                         char *error, size_t error_size) {
  InputSpec input;

  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  if (!api_prepare_input(file, range, &input, error, error_size)) {
    return 1;
  }

  image_free(&image->image);
  (void)image_init(&image->image);
  return image_load_file(&input, &image->image, error, error_size) ? 0 : 1;
}

int tool_firmware_editor_image_write_file(const ToolFirmwareEditorImage *image,
                                          const char *output, const char *range,
                                          int fill_gaps, uint8_t fill_value,
                                          char *error, size_t error_size) {
  OutputSpec out;

  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  if (!api_prepare_output(output, &out, error, error_size)) {
    return 1;
  }
  out.fill_gaps = fill_gaps != 0;
  out.fill_value = fill_value;
  if (range != NULL) {
    if (!api_parse_range(range, &out.range_start, &out.range_end)) {
      api_set_error(error, error_size, "Output range is invalid.");
      return 1;
    }
    return image_write_file(&out, &image->image, error, error_size) ? 0 : 1;
  }

  return api_write_output(&image->image, &out, error, error_size);
}

int tool_firmware_editor_image_merge(ToolFirmwareEditorImage *destination,
                                     const ToolFirmwareEditorImage *source,
                                     char *error, size_t error_size) {
  if ((destination == NULL) || (source == NULL)) {
    api_set_error(error, error_size, "Image merge arguments are invalid.");
    return 1;
  }
  return image_overlay(&destination->image, &source->image, error, error_size)
             ? 0
             : 1;
}

int tool_firmware_editor_image_fill_gaps(ToolFirmwareEditorImage *image,
                                         const char *fill_range,
                                         uint8_t fill_value, char *error,
                                         size_t error_size) {
  OutputSpec out;

  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  memset(&out, 0, sizeof(out));
  out.patch_fill_enabled = true;
  out.patch_fill_value = fill_value;
  if (!api_parse_range(fill_range, &out.patch_fill_start,
                       &out.patch_fill_end)) {
    api_set_error(error, error_size, "Fill range is invalid.");
    return 1;
  }

  return image_fill_gaps_range(&out, &image->image, error, error_size) ? 0 : 1;
}

int tool_firmware_editor_image_delete_range(ToolFirmwareEditorImage *image,
                                            const char *delete_range,
                                            char *error, size_t error_size) {
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;

  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  if (!api_parse_range(delete_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "Delete range is invalid.");
    return 1;
  }

  return image_delete_range(&image->image, range_start, range_end, error,
                            error_size)
             ? 0
             : 1;
}

int tool_firmware_editor_image_crc(ToolFirmwareEditorImage *image,
                                   const char *crc_range,
                                   const char *crc_address, char *error,
                                   size_t error_size) {
  OutputSpec out;

  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  memset(&out, 0, sizeof(out));
  out.fill_value = 0xFFU;
  out.crc_endian = CRC_ENDIAN_LITTLE;
  out.crc_enabled = true;
  if (!api_parse_range(crc_range, &out.crc_range_start, &out.crc_range_end) ||
      !api_parse_u32(crc_address, &out.crc_insert_address)) {
    api_set_error(error, error_size, "CRC arguments are invalid.");
    return 1;
  }

  return image_insert_crc32(&out, &image->image, error, error_size) ? 0 : 1;
}

int tool_firmware_editor_image_sha256_insert(ToolFirmwareEditorImage *image,
                                             const char *hash_range,
                                             const char *hash_address,
                                             char *error, size_t error_size) {
  SHA256_HASH digest;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  uint32_t address = 0U;

  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  if (!api_parse_range(hash_range, &range_start, &range_end) ||
      !api_parse_u32(hash_address, &address)) {
    api_set_error(error, error_size, "SHA256 arguments are invalid.");
    return 1;
  }
  if (!crypto_sha256_image_range(&image->image, range_start, range_end, 0xFFU,
                                 &digest, error, error_size)) {
    return 1;
  }

  return image_write(&image->image, address, digest.bytes, sizeof(digest.bytes),
                     error, error_size)
             ? 0
             : 1;
}

int tool_firmware_editor_image_sha256(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    uint8_t *output, size_t output_size, size_t *actual_size, char *error,
    size_t error_size) {
  SHA256_HASH digest;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;

  if ((image == NULL) || (output == NULL) || (actual_size == NULL)) {
    api_set_error(error, error_size, "SHA256 arguments are invalid.");
    return 1;
  }
  if (output_size < sizeof(digest.bytes)) {
    api_set_error(error, error_size,
                  "SHA256 output buffer is too small.");
    return 1;
  }
  if (!api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "SHA256 range is invalid.");
    return 1;
  }
  if (!crypto_sha256_image_range(&image->image, range_start, range_end, 0xFFU,
                                 &digest, error, error_size)) {
    return 1;
  }

  memcpy(output, digest.bytes, sizeof(digest.bytes));
  *actual_size = sizeof(digest.bytes);
  return 0;
}

/**
 * @brief Signs an image hash range using ECDSA P-256 and SHA-256.
 * @param[in] image Source image.
 * @param[in] hash_range Inclusive address range for SHA256.
 * @param[in] private_key prime256v1 private key file path.
 * @param[out] output Destination buffer for the raw r || s signature.
 * @param[in] output_size Capacity of the output buffer.
 * @param[out] actual_size Number of signature bytes written.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 on success; non-zero on failure.
 */
static int api_ecdsa_p256_sign_raw(const Image *image,
                                   const char *hash_range,
                                   const char *private_key, uint8_t *output,
                                   size_t output_size, size_t *actual_size,
                                   char *error, size_t error_size) {
  SHA256_HASH digest;
  uint32_t signature_length = ECDSA_P256_RAW_SIGNATURE_SIZE;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;

  if ((image == NULL) || (private_key == NULL) || (output == NULL) ||
      (actual_size == NULL)) {
    api_set_error(error, error_size,
                  "ECC256 signature arguments are invalid.");
    return 1;
  }
  if (output_size < ECDSA_P256_RAW_SIGNATURE_SIZE) {
    api_set_error(error, error_size,
                  "ECC256 signature output buffer is too small.");
    return 1;
  }
  if (!api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "ECC256 signature range is invalid.");
    return 1;
  }
  if (!crypto_sha256_image_range(image, range_start, range_end, 0xFFU,
                                 &digest, error, error_size)) {
    return 1;
  }
  if (!Crypto_Ecdsa_P256_SignRaw(output, &signature_length, digest.bytes,
                                  sizeof(digest.bytes), private_key)) {
    api_set_error(error, error_size,
                  "ECC256 signature generation failed; expected a "
                  "prime256v1 PEM or DER private key.");
    return 1;
  }

  *actual_size = (size_t)signature_length;
  return 0;
}

int tool_firmware_editor_image_ecdsa_p256_sign_raw(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *private_key, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size) {
  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  return api_ecdsa_p256_sign_raw(&image->image, hash_range, private_key,
                                  output, output_size, actual_size, error,
                                  error_size);
}

/**
 * @brief Signs an image hash range using RSASSA-PKCS1-v1_5 or RSASSA-PSS.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range for SHA256.
 * @param[in] private_key RSA private key text file path.
 * @param[in] use_pss true for PSS, false for PKCS1-v1_5.
 * @param[out] output Destination buffer for the signature.
 * @param[in] output_size Capacity of the output buffer.
 * @param[out] output_length Number of signature bytes written.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 on success; non-zero on failure.
 */
static int api_image_rsa_sign(const ToolFirmwareEditorImage *image,
                              const char *hash_range, const char *private_key,
                              bool use_pss, uint8_t *output, size_t output_size,
                              size_t *actual_size, char *error,
                              size_t error_size) {
  rsa_sk_t key;
  SHA256_HASH digest;
  uint8_t signature[RSA_MAX_MODULUS_LEN];
  uint32_t signature_length = (uint32_t)RSA_MAX_MODULUS_LEN;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  bool sign_status = false;

  if ((image == NULL) || (output == NULL) || (actual_size == NULL)) {
    api_set_error(error, error_size, "RSA signature arguments are invalid.");
    return 1;
  }
  if (!api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "RSA signature range is invalid.");
    return 1;
  }
  if (!crypto_sha256_image_range(&image->image, range_start, range_end, 0xFFU,
                                 &digest, error, error_size) ||
      !crypto_load_rsa_private_key(private_key, &key, error, error_size)) {
    return 1;
  }
  sign_status =
      use_pss
          ? Crypto_Rsa_Rsassa_Pss_Sign(signature, &signature_length,
                                       digest.bytes, sizeof(digest.bytes), &key)
          : Crypto_Rsa_Rsassa_Pkcs1_v15_Sign(signature, &signature_length,
                                             digest.bytes, sizeof(digest.bytes),
                                             &key);
  if (sign_status != true) {
    api_set_error(error, error_size, "RSA signature generation failed.");
    return 1;
  }
  if (signature_length > output_size) {
    api_set_error(error, error_size,
                  "RSA signature output buffer is too small.");
    return 1;
  }

  memcpy(output, signature, signature_length);
  *actual_size = signature_length;
  return 0;
}

int tool_firmware_editor_image_rsa_sign_pkcs1_v15(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *private_key, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size) {
  return api_image_rsa_sign(image, hash_range, private_key, false, output,
                            output_size, actual_size, error, error_size);
}

int tool_firmware_editor_image_rsa_sign_pss(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *private_key, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size) {
  return api_image_rsa_sign(image, hash_range, private_key, true, output,
                            output_size, actual_size, error, error_size);
}

/**
 * @brief Verifies an image hash range signature using RSASSA-PKCS1-v1_5 or
 * RSASSA-PSS.
 * @param[in] image Source image handle.
 * @param[in] hash_range Inclusive address range for SHA256.
 * @param[in] public_key RSA public key file path (PEM/DER or key text).
 * @param[in] use_pss true for PSS, false for PKCS1-v1_5.
 * @param[in] signature Signature bytes to verify.
 * @param[in] signature_size Number of signature bytes.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 when the signature is valid; non-zero otherwise.
 */
static int api_image_rsa_verify(const ToolFirmwareEditorImage *image,
                                const char *hash_range, const char *public_key,
                                bool use_pss, const uint8_t *signature,
                                size_t signature_size, char *error,
                                size_t error_size) {
  rsa_pk_t key;
  SHA256_HASH digest;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  bool verify_status = false;

  if ((image == NULL) || (signature == NULL) || (signature_size == 0U)) {
    api_set_error(error, error_size,
                  "RSA signature verification arguments are invalid.");
    return 1;
  }
  if (!api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size,
                  "RSA signature verification range is invalid.");
    return 1;
  }
  if (!crypto_sha256_image_range(&image->image, range_start, range_end, 0xFFU,
                                 &digest, error, error_size) ||
      !crypto_load_rsa_public_key(public_key, &key, error, error_size)) {
    return 1;
  }
  verify_status =
      use_pss
          ? Crypto_Rsa_Rsassa_Pss_Verify(signature, (uint32_t)signature_size,
                                         digest.bytes, sizeof(digest.bytes),
                                         &key)
          : Crypto_Rsa_Rsassa_Pkcs1_v15_Verify(
                signature, (uint32_t)signature_size, digest.bytes,
                sizeof(digest.bytes), &key);
  if (verify_status != true) {
    api_set_error(error, error_size, "RSA signature verification failed.");
    return 1;
  }

  return 0;
}

int tool_firmware_editor_image_rsa_verify_pkcs1_v15(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *public_key, const uint8_t *signature, size_t signature_size,
    char *error, size_t error_size) {
  return api_image_rsa_verify(image, hash_range, public_key, false, signature,
                              signature_size, error, error_size);
}

int tool_firmware_editor_image_rsa_verify_pss(
    const ToolFirmwareEditorImage *image, const char *hash_range,
    const char *public_key, const uint8_t *signature, size_t signature_size,
    char *error, size_t error_size) {
  return api_image_rsa_verify(image, hash_range, public_key, true, signature,
                              signature_size, error, error_size);
}

int tool_firmware_editor_image_aes_cmac(
    const ToolFirmwareEditorImage *image, const char *range,
    const char *key_hex, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size) {
  return api_image_mac(image, range, key_hex, false, output, output_size,
                       actual_size, error, error_size);
}

int tool_firmware_editor_image_hmac_sha256(
    const ToolFirmwareEditorImage *image, const char *range,
    const char *key_hex, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size) {
  return api_image_mac(image, range, key_hex, true, output, output_size,
                       actual_size, error, error_size);
}

int tool_firmware_editor_aes_ctr_data(const uint8_t *input, size_t input_size,
                                      const char *key_hex, const char *iv_hex,
                                      uint8_t *output, size_t output_size,
                                      size_t *actual_size, char *error,
                                      size_t error_size) {
  return api_aes_ctr_data(input, input_size, key_hex, iv_hex, output,
                          output_size, actual_size, error, error_size);
}

int tool_firmware_editor_aes_cbc_data(
    const uint8_t *input, size_t input_size, const char *key_hex,
    const char *iv_hex, int decrypt, uint8_t *output, size_t output_size,
    size_t *actual_size, char *error, size_t error_size) {
  return api_aes_block_data(input, input_size, key_hex, iv_hex, true,
                            decrypt != 0, output, output_size, actual_size,
                            error, error_size);
}

int tool_firmware_editor_aes_ecb_data(
    const uint8_t *input, size_t input_size, const char *key_hex, int decrypt,
    uint8_t *output, size_t output_size, size_t *actual_size, char *error,
    size_t error_size) {
  return api_aes_block_data(input, input_size, key_hex, NULL, false,
                            decrypt != 0, output, output_size, actual_size,
                            error, error_size);
}

int tool_firmware_editor_image_insert_bytes(ToolFirmwareEditorImage *image,
                                            const uint8_t *data,
                                            size_t data_size,
                                            const char *address, char *error,
                                            size_t error_size) {
  uint32_t insert_address = 0U;

  if ((image == NULL) || ((data == NULL) && (data_size > 0U))) {
    api_set_error(error, error_size, "Insert byte arguments are invalid.");
    return 1;
  }
  if (!api_parse_u32(address, &insert_address)) {
    api_set_error(error, error_size, "Insert address is invalid.");
    return 1;
  }

  return image_write(&image->image, insert_address, data, data_size, error,
                     error_size)
             ? 0
             : 1;
}

int tool_firmware_editor_image_embed_signature(
    ToolFirmwareEditorImage *image, const uint8_t *signature,
    size_t signature_size, const char *address, const char *region_size,
    const char *fill_value, char *error, size_t error_size) {
  if (image == NULL) {
    api_set_error(error, error_size, "Image handle is invalid.");
    return 1;
  }
  return api_embed_signature(&image->image, signature, signature_size, address,
                             region_size, fill_value, error, error_size)
             ? 0
             : 1;
}

int tool_firmware_editor_merge_files(const char *file1, const char *range1,
                                     const char *file2, const char *range2,
                                     const char *output, char *error,
                                     size_t error_size) {
  Image primary;
  Image secondary;
  InputSpec input1;
  InputSpec input2;
  OutputSpec out;
  int status = 1;

  (void)image_init(&primary);
  (void)image_init(&secondary);

  if (!api_prepare_input(file1, range1, &input1, error, error_size) ||
      !api_prepare_input(file2, range2, &input2, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size)) {
    goto done;
  }
  out.fill_gaps = true;
  if (!image_load_file(&input1, &primary, error, error_size) ||
      !image_load_file(&input2, &secondary, error, error_size) ||
      !image_overlay(&primary, &secondary, error, error_size)) {
    goto done;
  }
  status = api_write_output(&primary, &out, error, error_size);

done:
  image_free(&primary);
  image_free(&secondary);
  return status;
}

int tool_firmware_editor_fill_file(const char *file, const char *fill_range,
                                   uint8_t fill_value, const char *output,
                                   char *error, size_t error_size) {
  Image image;
  InputSpec input;
  OutputSpec out;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size) ||
      !api_parse_range(fill_range, &out.patch_fill_start,
                       &out.patch_fill_end)) {
    api_set_error(error, error_size, "Fill arguments are invalid.");
    goto done;
  }
  out.patch_fill_enabled = true;
  out.patch_fill_value = fill_value;
  if (!image_load_file(&input, &image, error, error_size) ||
      !image_fill_gaps_range(&out, &image, error, error_size)) {
    goto done;
  }
  status = api_write_output(&image, &out, error, error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_delete_file(const char *file, const char *delete_range,
                                     const char *output, char *error,
                                     size_t error_size) {
  Image image;
  InputSpec input;
  OutputSpec out;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size) ||
      !api_parse_range(delete_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "Delete arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !image_delete_range(&image, range_start, range_end, error, error_size)) {
    goto done;
  }
  status = api_write_output(&image, &out, error, error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_crc_file(const char *file, const char *crc_range,
                                  const char *crc_address, const char *output,
                                  char *error, size_t error_size) {
  Image image;
  InputSpec input;
  OutputSpec out;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size) ||
      !api_parse_range(crc_range, &out.crc_range_start, &out.crc_range_end) ||
      !api_parse_u32(crc_address, &out.crc_insert_address)) {
    api_set_error(error, error_size, "CRC arguments are invalid.");
    goto done;
  }
  out.crc_enabled = true;
  if (!image_load_file(&input, &image, error, error_size) ||
      !image_insert_crc32(&out, &image, error, error_size)) {
    goto done;
  }
  status = api_write_output(&image, &out, error, error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_sha256_file(const char *file, const char *hash_range,
                                     const char *hash_address,
                                     const char *output, char *error,
                                     size_t error_size) {
  Image image;
  InputSpec input;
  OutputSpec out;
  SHA256_HASH digest;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  uint32_t address = 0U;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size) ||
      !api_parse_range(hash_range, &range_start, &range_end) ||
      !api_parse_u32(hash_address, &address)) {
    api_set_error(error, error_size, "SHA256 arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !crypto_sha256_image_range(&image, range_start, range_end, out.fill_value,
                                 &digest, error, error_size) ||
      !image_write(&image, address, digest.bytes, sizeof(digest.bytes), error,
                   error_size)) {
    goto done;
  }
  status = api_write_output(&image, &out, error, error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_sha256_bin_file(const char *file,
                                         const char *hash_range,
                                         const char *output_bin, char *error,
                                         size_t error_size) {
  Image image;
  InputSpec input;
  SHA256_HASH digest;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "SHA256 arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !crypto_sha256_image_range(&image, range_start, range_end, 0xFFU, &digest,
                                 error, error_size)) {
    goto done;
  }
  status = api_save_binary(digest.bytes, sizeof(digest.bytes), output_bin,
                           error, error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_aes_cmac_file(const char *file, const char *range,
                                       const char *key_hex,
                                       const char *output_bin, char *error,
                                       size_t error_size) {
  return api_file_mac(file, range, key_hex, output_bin, false, error,
                      error_size);
}

int tool_firmware_editor_hmac_sha256_file(const char *file, const char *range,
                                          const char *key_hex,
                                          const char *output_bin, char *error,
                                          size_t error_size) {
  return api_file_mac(file, range, key_hex, output_bin, true, error,
                      error_size);
}

int tool_firmware_editor_aes_ctr_file(const char *input_bin,
                                      const char *key_hex, const char *iv_hex,
                                      const char *output_bin, char *error,
                                      size_t error_size) {
  uint8_t *input = NULL;
  uint8_t *output = NULL;
  uint32_t input_length = 0U;
  size_t actual_size = 0U;
  int status = 1;

  if (!api_read_binary_alloc(input_bin, &input, &input_length, error,
                             error_size)) {
    return 1;
  }

  output = (uint8_t *)malloc((input_length > 0U) ? input_length : 1U);
  if (output == NULL) {
    api_set_error(error, error_size, "Failed to allocate AES-CTR output.");
    goto done;
  }
  status = api_aes_ctr_data(input, input_length, key_hex, iv_hex, output,
                            input_length, &actual_size, error, error_size);
  if (status == 0) {
    status = api_save_binary(output, (uint32_t)actual_size, output_bin, error,
                             error_size);
  }

done:
  free(output);
  free(input);
  return status;
}

static int api_aes_block_file(const char *input_bin, const char *key_hex,
                              const char *iv_hex, bool use_cbc, bool decrypt,
                              const char *output_bin, char *error,
                              size_t error_size) {
  uint8_t *input = NULL;
  uint8_t *output = NULL;
  uint32_t input_length = 0U;
  size_t actual_size = 0U;
  int status = 1;

  if (!api_read_binary_alloc(input_bin, &input, &input_length, error,
                             error_size)) {
    return 1;
  }
  output = (uint8_t *)malloc((input_length > 0U) ? input_length : 1U);
  if (output == NULL) {
    api_set_error(error, error_size, "Failed to allocate AES output.");
    goto done;
  }
  status = api_aes_block_data(input, input_length, key_hex, iv_hex, use_cbc,
                              decrypt, output, input_length, &actual_size,
                              error, error_size);
  if (status == 0) {
    status = api_save_binary(output, (uint32_t)actual_size, output_bin, error,
                             error_size);
  }

done:
  free(output);
  free(input);
  return status;
}

int tool_firmware_editor_aes_cbc_file(
    const char *input_bin, const char *key_hex, const char *iv_hex, int decrypt,
    const char *output_bin, char *error, size_t error_size) {
  return api_aes_block_file(input_bin, key_hex, iv_hex, true, decrypt != 0,
                            output_bin, error, error_size);
}

int tool_firmware_editor_aes_ecb_file(
    const char *input_bin, const char *key_hex, int decrypt,
    const char *output_bin, char *error, size_t error_size) {
  return api_aes_block_file(input_bin, key_hex, NULL, false, decrypt != 0,
                            output_bin, error, error_size);
}

int tool_firmware_editor_rsa_file(ToolFirmwareEditorRsaOperation operation,
                                  const char *file, const char *range,
                                  const char *key, const char *output_bin,
                                  char *error, size_t error_size) {
  Image image;
  InputSpec input;
  rsa_pk_t public_key;
  rsa_sk_t private_key;
  uint8_t input_bytes[RSA_MAX_MODULUS_LEN];
  uint8_t output_bytes[RSA_MAX_MODULUS_LEN];
  uint32_t input_length = 0U;
  uint32_t output_length = 0U;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  int rsa_status = 0;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_parse_range(range, &range_start, &range_end)) {
    api_set_error(error, error_size, "RSA arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !crypto_read_image_range(&image, range_start, range_end, 0xFFU,
                               input_bytes, sizeof(input_bytes), &input_length,
                               error, error_size)) {
    goto done;
  }

  switch (operation) {
  case TOOL_FIRMWARE_EDITOR_RSA_DECRYPT:
  case TOOL_FIRMWARE_EDITOR_RSA_SIGN:
    if (!crypto_load_rsa_private_key(key, &private_key, error, error_size)) {
      goto done;
    }
    rsa_status =
        (operation == TOOL_FIRMWARE_EDITOR_RSA_SIGN)
            ? Crypto_Rsa_PrivateEncrypt(output_bytes, &output_length,
                                        input_bytes, input_length, &private_key)
            : Crypto_Rsa_PrivateDecrypt(output_bytes, &output_length,
                                        input_bytes, input_length,
                                        &private_key);
    break;
  case TOOL_FIRMWARE_EDITOR_RSA_ENCRYPT:
  case TOOL_FIRMWARE_EDITOR_RSA_VERIFY:
    if (!crypto_load_rsa_public_key(key, &public_key, error, error_size)) {
      goto done;
    }
    rsa_status =
        (operation == TOOL_FIRMWARE_EDITOR_RSA_ENCRYPT)
            ? Crypto_Rsa_PublicEncrypt(output_bytes, &output_length,
                                       input_bytes, input_length, &public_key)
            : Crypto_Rsa_PublicDecrypt(output_bytes, &output_length,
                                       input_bytes, input_length, &public_key);
    break;
  default:
    api_set_error(error, error_size, "RSA operation is invalid.");
    goto done;
  }

  if (rsa_status != 0) {
    api_set_error(error, error_size, "RSA operation failed.");
    goto done;
  }
  status = api_save_binary(output_bytes, output_length, output_bin, error,
                           error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_ecdsa_p256_sign_raw_file(
    const char *file, const char *hash_range, const char *private_key,
    const char *output_bin, char *error, size_t error_size) {
  Image image;
  InputSpec input;
  uint8_t signature[ECDSA_P256_RAW_SIGNATURE_SIZE];
  size_t signature_length = 0U;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size)) {
    api_set_error(error, error_size,
                  "ECC256 signature file arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      (api_ecdsa_p256_sign_raw(
           &image, hash_range, private_key, signature, sizeof(signature),
           &signature_length, error, error_size) != 0)) {
    goto done;
  }
  status = api_save_binary(signature, (uint32_t)signature_length, output_bin,
                           error, error_size);

done:
  image_free(&image);
  return status;
}

/**
 * @brief Signs a file's hash range using RSASSA-PKCS1-v1_5 or RSASSA-PSS.
 * @param[in] file Input file path.
 * @param[in] hash_range Inclusive address range for SHA256.
 * @param[in] private_key RSA private key text file path.
 * @param[in] use_pss true for PSS, false for PKCS1-v1_5.
 * @param[in] output_bin Binary signature output file path.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 on success; non-zero on failure.
 */
static int api_rsa_sign_file(const char *file, const char *hash_range,
                             const char *private_key, bool use_pss,
                             const char *output_bin, char *error,
                             size_t error_size) {
  Image image;
  InputSpec input;
  rsa_sk_t key;
  SHA256_HASH digest;
  uint8_t output[RSA_MAX_MODULUS_LEN];
  uint32_t output_length = (uint32_t)RSA_MAX_MODULUS_LEN;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  bool sign_status = false;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size, "RSA signature arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !crypto_sha256_image_range(&image, range_start, range_end, 0xFFU, &digest,
                                 error, error_size) ||
      !crypto_load_rsa_private_key(private_key, &key, error, error_size)) {
    goto done;
  }
  sign_status =
      use_pss ? Crypto_Rsa_Rsassa_Pss_Sign(output, &output_length, digest.bytes,
                                           sizeof(digest.bytes), &key)
              : Crypto_Rsa_Rsassa_Pkcs1_v15_Sign(output, &output_length,
                                                 digest.bytes,
                                                 sizeof(digest.bytes), &key);
  if (sign_status != true) {
    api_set_error(error, error_size, "RSA signature generation failed.");
    goto done;
  }
  status =
      api_save_binary(output, output_length, output_bin, error, error_size);

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_rsa_sign_pkcs1_v15_file(
    const char *file, const char *hash_range, const char *private_key,
    const char *output_bin, char *error, size_t error_size) {
  return api_rsa_sign_file(file, hash_range, private_key, false, output_bin,
                           error, error_size);
}

int tool_firmware_editor_rsa_sign_pss_file(const char *file,
                                           const char *hash_range,
                                           const char *private_key,
                                           const char *output_bin, char *error,
                                           size_t error_size) {
  return api_rsa_sign_file(file, hash_range, private_key, true, output_bin,
                           error, error_size);
}

/**
 * @brief Verifies a file hash range signature using RSASSA-PKCS1-v1_5 or
 * RSASSA-PSS.
 * @param[in] file Source image file path.
 * @param[in] hash_range Inclusive address range for SHA256.
 * @param[in] public_key RSA public key file path (PEM/DER or key text).
 * @param[in] use_pss true for PSS, false for PKCS1-v1_5.
 * @param[in] signature_file Signature binary or hex text file path.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return 0 when the signature is valid; non-zero otherwise.
 */
static int api_rsa_verify_file(const char *file, const char *hash_range,
                               const char *public_key, bool use_pss,
                               const char *signature_file, char *error,
                               size_t error_size) {
  Image image;
  InputSpec input;
  rsa_pk_t key;
  SHA256_HASH digest;
  uint8_t signature[RSA_MAX_MODULUS_LEN];
  uint32_t signature_length = 0U;
  uint32_t range_start = 0U;
  uint32_t range_end = 0U;
  bool verify_status = false;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(file, NULL, &input, error, error_size) ||
      !api_parse_range(hash_range, &range_start, &range_end)) {
    api_set_error(error, error_size,
                  "RSA signature verification arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !crypto_sha256_image_range(&image, range_start, range_end, 0xFFU, &digest,
                                 error, error_size) ||
      !crypto_load_rsa_public_key(public_key, &key, error, error_size) ||
      !crypto_load_signature_file(signature_file, signature,
                                  sizeof(signature), &signature_length, error,
                                  error_size)) {
    goto done;
  }
  verify_status =
      use_pss ? Crypto_Rsa_Rsassa_Pss_Verify(signature, signature_length,
                                             digest.bytes, sizeof(digest.bytes),
                                             &key)
              : Crypto_Rsa_Rsassa_Pkcs1_v15_Verify(
                    signature, signature_length, digest.bytes,
                    sizeof(digest.bytes), &key);
  if (verify_status != true) {
    api_set_error(error, error_size, "RSA signature verification failed.");
    goto done;
  }
  status = 0;

done:
  image_free(&image);
  return status;
}

int tool_firmware_editor_rsa_verify_pkcs1_v15_file(
    const char *file, const char *hash_range, const char *public_key,
    const char *signature_file, char *error, size_t error_size) {
  return api_rsa_verify_file(file, hash_range, public_key, false,
                             signature_file, error, error_size);
}

int tool_firmware_editor_rsa_verify_pss_file(const char *file,
                                             const char *hash_range,
                                             const char *public_key,
                                             const char *signature_file,
                                             char *error, size_t error_size) {
  return api_rsa_verify_file(file, hash_range, public_key, true, signature_file,
                             error, error_size);
}

int tool_firmware_editor_insert_file(const char *base_file,
                                     const char *insert_file,
                                     const char *insert_address,
                                     const char *output, char *error,
                                     size_t error_size) {
  Image primary;
  Image secondary;
  InputSpec input1;
  InputSpec input2;
  OutputSpec out;
  uint32_t address = 0U;
  int status = 1;

  (void)image_init(&primary);
  (void)image_init(&secondary);
  if (!api_prepare_input(base_file, NULL, &input1, error, error_size) ||
      !api_prepare_input(insert_file, NULL, &input2, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size) ||
      !api_parse_u32(insert_address, &address)) {
    api_set_error(error, error_size, "Insert arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input1, &primary, error, error_size) ||
      !image_load_file(&input2, &secondary, error, error_size) ||
      !api_insert_rebased(&primary, &secondary, address, error, error_size)) {
    goto done;
  }
  status = api_write_output(&primary, &out, error, error_size);

done:
  image_free(&primary);
  image_free(&secondary);
  return status;
}

int tool_firmware_editor_embed_signature_file(
    const char *base_file, const char *signature_file, const char *address,
    const char *region_size, const char *fill_value, const char *output,
    char *error, size_t error_size) {
  Image image;
  InputSpec input;
  OutputSpec out;
  uint8_t signature[RSA_MAX_MODULUS_LEN];
  uint32_t signature_length = 0U;
  int status = 1;

  (void)image_init(&image);
  if (!api_prepare_input(base_file, NULL, &input, error, error_size) ||
      !api_prepare_output(output, &out, error, error_size)) {
    api_set_error(error, error_size,
                  "Signature embedding file arguments are invalid.");
    goto done;
  }
  if (!image_load_file(&input, &image, error, error_size) ||
      !crypto_load_signature_file(signature_file, signature,
                                  sizeof(signature), &signature_length, error,
                                  error_size) ||
      !api_embed_signature(&image, signature, signature_length, address,
                           region_size, fill_value, error, error_size)) {
    goto done;
  }
  status = api_write_output(&image, &out, error, error_size);

done:
  image_free(&image);
  return status;
}
