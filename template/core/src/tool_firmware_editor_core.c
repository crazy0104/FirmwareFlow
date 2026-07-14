#include "tool_firmware_editor_core.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define LINE_BUFFER_SIZE 1024U
#define RECORD_DATA_SIZE 16U

/**
 * @file tool_firmware_editor_core.c
 * @brief Core image storage plus
 * HEX/SREC/BIN parsing and writing.
 */

typedef struct ImageCursor {
  size_t segment_index;
} ImageCursor;

/**
 * @brief Stores an error message in a fixed-size buffer.
 * @param error Target buffer.
 * @param error_size Size of the target buffer.
 * @param message Message to write.
 */
static void set_error(char *error, size_t error_size, const char *message) {
  if ((error == NULL) || (error_size == 0U)) {
    return;
  }

  (void)snprintf(error, error_size, "%s", message);
}

/**
 * @brief Appends a copied segment and merges contiguous ranges.
 * @param image Destination image.
 * @param start Segment start address.
 * @param data Segment bytes.
 * @param length Segment length.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success, false on allocation or range failure.
 */
static bool image_append_copy(Image *image, uint32_t start, const uint8_t *data,
                              size_t length, char *error, size_t error_size) {
  Segment *last_segment = NULL;
  uint8_t *new_data = NULL;

  if (length == 0U) {
    return true;
  }

  if (image->count > 0U) {
    last_segment = &image->segments[image->count - 1U];
    if ((uint64_t)last_segment->start + (uint64_t)last_segment->length ==
        (uint64_t)start) {
      uint8_t *merged_data =
          (uint8_t *)realloc(last_segment->data, last_segment->length + length);
      if (merged_data == NULL) {
        set_error(error, error_size, "Failed to grow merged segment buffer.");
        return false;
      }

      memcpy(merged_data + last_segment->length, data, length);
      last_segment->data = merged_data;
      last_segment->length += length;
      return true;
    }
  }

  if (image->count == image->capacity) {
    size_t new_capacity = (image->capacity == 0U) ? 8U : image->capacity * 2U;
    Segment *new_segments = (Segment *)realloc(
        image->segments, new_capacity * sizeof(*new_segments));
    if (new_segments == NULL) {
      set_error(error, error_size, "Failed to grow segment table.");
      return false;
    }

    image->segments = new_segments;
    image->capacity = new_capacity;
  }

  new_data = (uint8_t *)malloc(length);
  if (new_data == NULL) {
    set_error(error, error_size, "Failed to allocate segment buffer.");
    return false;
  }

  memcpy(new_data, data, length);
  image->segments[image->count].start = start;
  image->segments[image->count].data = new_data;
  image->segments[image->count].length = length;
  image->count++;
  return true;
}

/**
 * @brief Releases all segment buffers in an image.
 * @param image Image to clear.
 */
static void image_clear(Image *image) {
  size_t index = 0U;

  if (image == NULL) {
    return;
  }

  for (index = 0U; index < image->count; ++index) {
    free(image->segments[index].data);
    image->segments[index].data = NULL;
    image->segments[index].length = 0U;
  }

  free(image->segments);
  image->segments = NULL;
  image->count = 0U;
  image->capacity = 0U;
}

/**
 * @brief Returns a lowercase pointer to a file extension.
 * @param path Input file path.
 * @return Pointer to the extension without the dot, or NULL.
 */
static const char *get_extension(const char *path) {
  const char *last_dot = NULL;
  const char *cursor = path;

  while (*cursor != '\0') {
    if ((*cursor == '.') && (cursor[1] != '\0')) {
      last_dot = cursor + 1;
    }
    cursor++;
  }

  return last_dot;
}

/**
 * @brief Compares two ASCII strings ignoring case.
 * @param left Left string.
 * @param right Right string.
 * @return true when both strings are equal.
 */
static bool equals_ignore_case(const char *left, const char *right) {
  while ((*left != '\0') && (*right != '\0')) {
    char lc = *left;
    char rc = *right;

    if ((lc >= 'A') && (lc <= 'Z')) {
      lc = (char)(lc - 'A' + 'a');
    }
    if ((rc >= 'A') && (rc <= 'Z')) {
      rc = (char)(rc - 'A' + 'a');
    }
    if (lc != rc) {
      return false;
    }

    left++;
    right++;
  }

  return (*left == '\0') && (*right == '\0');
}

/**
 * @brief Converts one hexadecimal digit to its integer value.
 * @param character Character to convert.
 * @param value Parsed numeric value.
 * @return true when the character is a valid hexadecimal digit.
 */
static bool parse_hex_digit(char character, uint8_t *value) {
  if ((character >= '0') && (character <= '9')) {
    *value = (uint8_t)(character - '0');
    return true;
  }

  if ((character >= 'a') && (character <= 'f')) {
    *value = (uint8_t)(character - 'a' + 10);
    return true;
  }

  if ((character >= 'A') && (character <= 'F')) {
    *value = (uint8_t)(character - 'A' + 10);
    return true;
  }

  return false;
}

/**
 * @brief Parses two hexadecimal characters into a byte.
 * @param text Pointer to two hexadecimal characters.
 * @param value Parsed byte.
 * @return true when the byte is valid.
 */
static bool parse_hex_byte(const char *text, uint8_t *value) {
  uint8_t high = 0U;
  uint8_t low = 0U;

  if ((!parse_hex_digit(text[0], &high)) || (!parse_hex_digit(text[1], &low))) {
    return false;
  }

  *value = (uint8_t)((high << 4U) | low);
  return true;
}

/**
 * @brief Detects whether a text line only contains whitespace.
 * @param line Input text line.
 * @return true when the line can be ignored.
 */
static bool line_is_blank(const char *line) {
  while (*line != '\0') {
    if (!isspace((unsigned char)*line)) {
      return false;
    }
    line++;
  }

  return true;
}

/**
 * @brief Copies the part of a record that falls inside the requested address
 * range.
 * @param image Destination image.
 * @param range_start Requested lower address.
 * @param range_end Requested upper address.
 * @param address Record start address.
 * @param data Record bytes.
 * @param length Record length.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool write_clipped_span(Image *image, uint32_t range_start,
                               uint32_t range_end, uint32_t address,
                               const uint8_t *data, size_t length, char *error,
                               size_t error_size) {
  uint64_t data_end = 0U;
  uint32_t clipped_start = 0U;
  uint32_t clipped_end = 0U;
  size_t offset = 0U;
  size_t clipped_length = 0U;

  if (length == 0U) {
    return true;
  }

  data_end = (uint64_t)address + (uint64_t)length - 1U;
  if ((data_end < (uint64_t)range_start) ||
      ((uint64_t)address > (uint64_t)range_end)) {
    return true;
  }

  clipped_start = (address < range_start) ? range_start : address;
  clipped_end =
      ((uint64_t)range_end < data_end) ? range_end : (uint32_t)data_end;
  offset = (size_t)((uint64_t)clipped_start - (uint64_t)address);
  clipped_length =
      (size_t)((uint64_t)clipped_end - (uint64_t)clipped_start + 1U);

  return image_write(image, clipped_start, data + offset, clipped_length, error,
                     error_size);
}

/**
 * @brief Parses one Intel HEX line.
 * @param line Source text line.
 * @param bytes Output byte array.
 * @param count Parsed byte count.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true when the line is syntactically valid and checksum-correct.
 */
static bool parse_hex_line(const char *line, uint8_t *bytes, size_t *count,
                           char *error, size_t error_size) {
  size_t line_length = strlen(line);
  size_t hex_length = 0U;
  size_t byte_index = 0U;
  uint32_t checksum = 0U;

  if ((line_length < 11U) || (line[0] != ':')) {
    set_error(error, error_size, "Invalid Intel HEX line.");
    return false;
  }

  while ((line[line_length - 1U] == '\n') || (line[line_length - 1U] == '\r')) {
    line_length--;
  }

  hex_length = line_length - 1U;
  if ((hex_length % 2U) != 0U) {
    set_error(error, error_size, "Intel HEX line has an odd number of digits.");
    return false;
  }

  *count = hex_length / 2U;
  for (byte_index = 0U; byte_index < *count; ++byte_index) {
    if (!parse_hex_byte(line + 1U + (byte_index * 2U), &bytes[byte_index])) {
      set_error(error, error_size,
                "Intel HEX line contains a non-hex character.");
      return false;
    }
    checksum += bytes[byte_index];
  }

  if ((checksum & 0xFFU) != 0U) {
    set_error(error, error_size, "Intel HEX checksum mismatch.");
    return false;
  }

  return true;
}

/**
 * @brief Loads an Intel HEX file into an image.
 * @param input Input specification.
 * @param image Destination image.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool load_hex_file(const InputSpec *input, Image *image, char *error,
                          size_t error_size) {
  FILE *file = NULL;
  char line[LINE_BUFFER_SIZE];
  uint8_t bytes[300];
  size_t count = 0U;
  uint32_t base = 0U;
  unsigned int line_number = 0U;
  bool success = true;

  file = fopen(input->path, "r");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open Intel HEX file.");
    return false;
  }

  while (fgets(line, (int)sizeof(line), file) != NULL) {
    uint8_t byte_count = 0U;
    uint16_t address = 0U;
    uint8_t record_type = 0U;
    uint32_t absolute_address = 0U;

    line_number++;
    if (line_is_blank(line)) {
      continue;
    }
    if (!parse_hex_line(line, bytes, &count, error, error_size)) {
      char message[256];
      (void)snprintf(message, sizeof(message), "HEX parse error at line %u: %s",
                     line_number, error);
      set_error(error, error_size, message);
      success = false;
      break;
    }

    if (count < 5U) {
      set_error(error, error_size, "Intel HEX line is too short.");
      success = false;
      break;
    }

    byte_count = bytes[0];
    address = (uint16_t)(((uint16_t)bytes[1] << 8U) | bytes[2]);
    record_type = bytes[3];
    if (count != (size_t)byte_count + 5U) {
      set_error(error, error_size,
                "Intel HEX byte count does not match record length.");
      success = false;
      break;
    }

    switch (record_type) {
    case 0x00U:
      absolute_address = base + address;
      if (!write_clipped_span(image, input->range_start, input->range_end,
                              absolute_address, &bytes[4], byte_count, error,
                              error_size)) {
        success = false;
      }
      break;
    case 0x01U:
      goto done;
    case 0x02U:
      if (byte_count != 2U) {
        set_error(error, error_size,
                  "HEX extended segment address length is invalid.");
        success = false;
        goto done;
      }
      base = (uint32_t)((((uint32_t)bytes[4] << 8U) | bytes[5]) << 4U);
      break;
    case 0x04U:
      if (byte_count != 2U) {
        set_error(error, error_size,
                  "HEX extended linear address length is invalid.");
        success = false;
        goto done;
      }
      base = (uint32_t)((((uint32_t)bytes[4] << 8U) | bytes[5]) << 16U);
      break;
    case 0x03U:
    case 0x05U:
      break;
    default:
      set_error(error, error_size, "Unsupported Intel HEX record type.");
      success = false;
      goto done;
    }

    if (!success) {
      break;
    }
  }

done:
  (void)fclose(file);
  return success;
}

/**
 * @brief Parses one Motorola S-record line.
 * @param line Source text line.
 * @param bytes Output byte array.
 * @param count Parsed byte count.
 * @param type Parsed record type character.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true when the line is valid.
 */
static bool parse_srec_line(const char *line, uint8_t *bytes, size_t *count,
                            char *type, char *error, size_t error_size) {
  size_t line_length = strlen(line);
  size_t hex_length = 0U;
  size_t index = 0U;
  uint32_t checksum = 0U;

  if ((line_length < 4U) || (line[0] != 'S')) {
    set_error(error, error_size, "Invalid S-record line.");
    return false;
  }

  while ((line[line_length - 1U] == '\n') || (line[line_length - 1U] == '\r')) {
    line_length--;
  }

  *type = line[1];
  hex_length = line_length - 2U;
  if ((hex_length % 2U) != 0U) {
    set_error(error, error_size, "S-record line has an odd number of digits.");
    return false;
  }

  *count = hex_length / 2U;
  for (index = 0U; index < *count; ++index) {
    if (!parse_hex_byte(line + 2U + (index * 2U), &bytes[index])) {
      set_error(error, error_size,
                "S-record line contains a non-hex character.");
      return false;
    }
    checksum += bytes[index];
  }

  if ((checksum & 0xFFU) != 0xFFU) {
    set_error(error, error_size, "S-record checksum mismatch.");
    return false;
  }

  return true;
}

/**
 * @brief Loads a Motorola S-record file into an image.
 * @param input Input specification.
 * @param image Destination image.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool load_srec_file(const InputSpec *input, Image *image, char *error,
                           size_t error_size) {
  FILE *file = NULL;
  char line[LINE_BUFFER_SIZE];
  uint8_t bytes[300];
  size_t count = 0U;
  char type = '\0';
  unsigned int line_number = 0U;
  bool success = true;

  file = fopen(input->path, "r");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open S-record file.");
    return false;
  }

  while (fgets(line, (int)sizeof(line), file) != NULL) {
    uint8_t byte_count = 0U;
    uint32_t address = 0U;
    size_t address_size = 0U;
    size_t index = 0U;
    size_t data_length = 0U;

    line_number++;
    if (line_is_blank(line)) {
      continue;
    }
    if (!parse_srec_line(line, bytes, &count, &type, error, error_size)) {
      char message[256];
      (void)snprintf(message, sizeof(message),
                     "S-record parse error at line %u: %s", line_number, error);
      set_error(error, error_size, message);
      success = false;
      break;
    }

    if (count < 2U) {
      set_error(error, error_size, "S-record line is too short.");
      success = false;
      break;
    }

    byte_count = bytes[0];
    if (count != (size_t)byte_count + 1U) {
      set_error(error, error_size,
                "S-record byte count does not match record length.");
      success = false;
      break;
    }

    switch (type) {
    case '0':
    case '5':
    case '6':
    case '7':
    case '8':
    case '9':
      break;
    case '1':
      address_size = 2U;
      break;
    case '2':
      address_size = 3U;
      break;
    case '3':
      address_size = 4U;
      break;
    default:
      set_error(error, error_size, "Unsupported S-record type.");
      success = false;
      goto done;
    }

    if ((type == '1') || (type == '2') || (type == '3')) {
      if ((size_t)byte_count < address_size + 1U) {
        set_error(error, error_size,
                  "S-record payload is shorter than address length.");
        success = false;
        goto done;
      }

      for (index = 0U; index < address_size; ++index) {
        address = (address << 8U) | bytes[1U + index];
      }

      data_length = (size_t)byte_count - address_size - 1U;
      if (!write_clipped_span(image, input->range_start, input->range_end,
                              address, &bytes[1U + address_size], data_length,
                              error, error_size)) {
        success = false;
        goto done;
      }
    }
  }

done:
  (void)fclose(file);
  return success;
}

/**
 * @brief Loads a binary file into an image.
 * @param input Input specification.
 * @param image Destination image.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool load_bin_file(const InputSpec *input, Image *image, char *error,
                          size_t error_size) {
  FILE *file = NULL;
  long file_size = 0L;
  uint8_t *buffer = NULL;
  size_t bytes_read = 0U;
  uint64_t max_length =
      (uint64_t)input->range_end - (uint64_t)input->range_start + 1U;
  bool success = false;

  file = fopen(input->path, "rb");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open BIN file.");
    return false;
  }

  if ((fseek(file, 0L, SEEK_END) != 0) || ((file_size = ftell(file)) < 0L) ||
      (fseek(file, 0L, SEEK_SET) != 0)) {
    set_error(error, error_size, "Failed to query BIN file size.");
    goto done;
  }

  if ((uint64_t)file_size > max_length) {
    set_error(error, error_size,
              "BIN file is larger than the selected address range.");
    goto done;
  }

  if (file_size == 0L) {
    success = true;
    goto done;
  }

  buffer = (uint8_t *)malloc((size_t)file_size);
  if (buffer == NULL) {
    set_error(error, error_size, "Failed to allocate BIN buffer.");
    goto done;
  }

  bytes_read = fread(buffer, 1U, (size_t)file_size, file);
  if (bytes_read != (size_t)file_size) {
    set_error(error, error_size, "Failed to read BIN payload.");
    goto done;
  }

  if (!image_write(image, input->range_start, buffer, (size_t)file_size, error,
                   error_size)) {
    goto done;
  }

  success = true;

done:
  free(buffer);
  (void)fclose(file);
  return success;
}

/**
 * @brief Writes one Intel HEX record.
 * @param file Destination stream.
 * @param address 16-bit record address.
 * @param type Record type.
 * @param data Payload bytes.
 * @param count Payload length.
 * @return true on success.
 */
static bool write_hex_record(FILE *file, uint16_t address, uint8_t type,
                             const uint8_t *data, uint8_t count) {
  uint32_t checksum = 0U;
  uint8_t address_high = (uint8_t)((address >> 8U) & 0xFFU);
  uint8_t address_low = (uint8_t)(address & 0xFFU);
  uint8_t final_checksum = 0U;
  uint8_t index = 0U;

  checksum = (uint32_t)count + address_high + address_low + type;
  for (index = 0U; index < count; ++index) {
    checksum += data[index];
  }
  final_checksum = (uint8_t)((0x100U - (checksum & 0xFFU)) & 0xFFU);

  if (fprintf(file, ":%02X%04X%02X", count, address, type) < 0) {
    return false;
  }
  for (index = 0U; index < count; ++index) {
    if (fprintf(file, "%02X", data[index]) < 0) {
      return false;
    }
  }
  if (fprintf(file, "%02X\n", final_checksum) < 0) {
    return false;
  }

  return true;
}

/**
 * @brief Returns the S-record address length for a given range.
 * @param range_end Upper output address.
 * @return Address length in bytes.
 */
static size_t srec_address_size(uint32_t range_end) {
  if (range_end <= 0xFFFFU) {
    return 2U;
  }
  if (range_end <= 0xFFFFFFU) {
    return 3U;
  }
  return 4U;
}

/**
 * @brief Writes one S-record line.
 * @param file Destination stream.
 * @param type Record type character.
 * @param address Record address.
 * @param address_size Address length in bytes.
 * @param data Payload bytes.
 * @param data_length Payload length.
 * @return true on success.
 */
static bool write_srec_record(FILE *file, char type, uint32_t address,
                              size_t address_size, const uint8_t *data,
                              size_t data_length) {
  uint8_t count = (uint8_t)(address_size + data_length + 1U);
  uint32_t checksum = count;
  size_t index = 0U;
  uint8_t final_checksum = 0U;

  if (fprintf(file, "S%c%02X", type, count) < 0) {
    return false;
  }

  for (index = 0U; index < address_size; ++index) {
    uint8_t value =
        (uint8_t)((address >> ((address_size - 1U - index) * 8U)) & 0xFFU);
    checksum += value;
    if (fprintf(file, "%02X", value) < 0) {
      return false;
    }
  }

  for (index = 0U; index < data_length; ++index) {
    checksum += data[index];
    if (fprintf(file, "%02X", data[index]) < 0) {
      return false;
    }
  }

  final_checksum = (uint8_t)(~checksum & 0xFFU);
  if (fprintf(file, "%02X\n", final_checksum) < 0) {
    return false;
  }

  return true;
}

/**
 * @brief Reads one byte from a sorted image while iterating forward.
 * @param image Source image.
 * @param cursor Mutable cursor.
 * @param address Address to query.
 * @param value Output byte value.
 * @return true when the address exists in the image.
 */
static bool image_cursor_get(const Image *image, ImageCursor *cursor,
                             uint32_t address, uint8_t *value) {
  while ((cursor->segment_index < image->count) &&
         ((uint64_t)image->segments[cursor->segment_index].start +
              (uint64_t)image->segments[cursor->segment_index].length <=
          (uint64_t)address)) {
    cursor->segment_index++;
  }

  if (cursor->segment_index >= image->count) {
    return false;
  }

  if ((address < image->segments[cursor->segment_index].start) ||
      ((uint64_t)address >=
       (uint64_t)image->segments[cursor->segment_index].start +
           (uint64_t)image->segments[cursor->segment_index].length)) {
    return false;
  }

  *value = image->segments[cursor->segment_index].data[(
      size_t)((uint64_t)address -
              (uint64_t)image->segments[cursor->segment_index].start)];
  return true;
}

/**
 * @brief Updates a reflected CRC32/IEEE accumulator with one byte.
 *
 * @param crc Current CRC accumulator.
 * @param value Input byte.
 * @return
 * Updated accumulator.
 */
static uint32_t crc32_ieee_update(uint32_t crc, uint8_t value) {
  uint32_t work = crc ^ value;
  unsigned int bit = 0U;

  for (bit = 0U; bit < 8U; ++bit) {
    work = ((work & 1U) != 0U) ? ((work >> 1U) ^ 0xEDB88320U) : (work >> 1U);
  }

  return work;
}

/**
 * @brief Returns one image byte or the configured fill value when absent.

 * * @param image Source image.
 * @param cursor Mutable cursor for forward
 * access.
 * @param address Address to read.
 * @param fill_value Fallback byte
 * when the address is not present.
 * @return Byte value to use.
 */
static uint8_t image_get_or_fill(const Image *image, ImageCursor *cursor,
                                 uint32_t address, uint8_t fill_value) {
  uint8_t value = fill_value;
  (void)image_cursor_get(image, cursor, address, &value);
  return value;
}

/**
 * @brief Writes an output image as Intel HEX.
 * @param output Output specification.
 * @param image Source image.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool write_hex_file(const OutputSpec *output, const Image *image,
                           char *error, size_t error_size) {
  FILE *file = NULL;
  uint32_t address = output->range_start;
  uint32_t current_upper = 0xFFFFFFFFU;
  ImageCursor cursor = {0U};
  bool success = true;

  file = fopen(output->path, "w");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open output HEX file.");
    return false;
  }

  while (address <= output->range_end) {
    uint8_t data[RECORD_DATA_SIZE];
    size_t count = 0U;
    uint32_t upper = 0U;
    uint32_t chunk_start = address;

    if (!output->fill_gaps) {
      uint8_t probe = 0U;
      while ((address <= output->range_end) &&
             (!image_cursor_get(image, &cursor, address, &probe))) {
        if (address == UINT32_MAX) {
          break;
        }
        address++;
      }
      if (address > output->range_end) {
        break;
      }
      chunk_start = address;
    }

    upper = chunk_start >> 16U;
    if (upper != current_upper) {
      uint8_t ext[2];
      ext[0] = (uint8_t)((upper >> 8U) & 0xFFU);
      ext[1] = (uint8_t)(upper & 0xFFU);
      if (!write_hex_record(file, 0U, 0x04U, ext, 2U)) {
        set_error(error, error_size,
                  "Failed to write HEX extended address record.");
        success = false;
        break;
      }
      current_upper = upper;
    }

    while ((count < RECORD_DATA_SIZE) && (address <= output->range_end) &&
           ((address >> 16U) == upper)) {
      uint8_t value = output->fill_value;
      bool present = image_cursor_get(image, &cursor, address, &value);

      if (!output->fill_gaps && !present) {
        break;
      }

      data[count] = present ? value : output->fill_value;
      count++;

      if (address == UINT32_MAX) {
        break;
      }
      address++;
    }

    if (!write_hex_record(file, (uint16_t)(chunk_start & 0xFFFFU), 0x00U, data,
                          (uint8_t)count)) {
      set_error(error, error_size, "Failed to write HEX data record.");
      success = false;
      break;
    }
  }

  if (success && !write_hex_record(file, 0U, 0x01U, NULL, 0U)) {
    set_error(error, error_size, "Failed to write HEX EOF record.");
    success = false;
  }

  (void)fclose(file);
  return success;
}

/**
 * @brief Writes an output image as Motorola S-record.
 * @param output Output specification.
 * @param image Source image.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool write_srec_file(const OutputSpec *output, const Image *image,
                            char *error, size_t error_size) {
  FILE *file = NULL;
  size_t address_size = srec_address_size(output->range_end);
  char data_type =
      (address_size == 2U) ? '1' : ((address_size == 3U) ? '2' : '3');
  char term_type =
      (address_size == 2U) ? '9' : ((address_size == 3U) ? '8' : '7');
  uint32_t address = output->range_start;
  ImageCursor cursor = {0U};
  bool success = true;

  file = fopen(output->path, "w");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open output S-record file.");
    return false;
  }

  if (!write_srec_record(file, '0', 0U, 2U, (const uint8_t *)"HDR", 3U)) {
    set_error(error, error_size, "Failed to write S-record header.");
    success = false;
  }

  while (success && (address <= output->range_end)) {
    uint8_t data[RECORD_DATA_SIZE];
    size_t count = 0U;
    uint32_t chunk_start = address;

    if (!output->fill_gaps) {
      uint8_t probe = 0U;
      while ((address <= output->range_end) &&
             (!image_cursor_get(image, &cursor, address, &probe))) {
        if (address == UINT32_MAX) {
          break;
        }
        address++;
      }
      if (address > output->range_end) {
        break;
      }
      chunk_start = address;
    }

    while ((count < RECORD_DATA_SIZE) && (address <= output->range_end)) {
      uint8_t value = output->fill_value;
      bool present = image_cursor_get(image, &cursor, address, &value);

      if (!output->fill_gaps && !present) {
        break;
      }

      data[count] = present ? value : output->fill_value;
      count++;

      if (address == UINT32_MAX) {
        break;
      }
      address++;
    }

    if (!write_srec_record(file, data_type, chunk_start, address_size, data,
                           count)) {
      set_error(error, error_size, "Failed to write S-record data line.");
      success = false;
      break;
    }
  }

  if (success &&
      !write_srec_record(file, term_type, 0U, address_size, NULL, 0U)) {
    set_error(error, error_size, "Failed to write S-record terminator.");
    success = false;
  }

  (void)fclose(file);
  return success;
}

/**
 * @brief Writes an output image as binary data.
 * @param output Output specification.
 * @param image Source image.
 * @param error Target error buffer.
 * @param error_size Error buffer size.
 * @return true on success.
 */
static bool write_bin_file(const OutputSpec *output, const Image *image,
                           char *error, size_t error_size) {
  FILE *file = NULL;
  uint32_t address = output->range_start;
  ImageCursor cursor = {0U};

  file = fopen(output->path, "wb");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open output BIN file.");
    return false;
  }

  if (!image_has_data(image)) {
    (void)fclose(file);
    return true;
  }

  while (address <= output->range_end) {
    uint8_t value = output->fill_value;
    (void)image_cursor_get(image, &cursor, address, &value);
    if (fwrite(&value, 1U, 1U, file) != 1U) {
      set_error(error, error_size, "Failed to write BIN data.");
      (void)fclose(file);
      return false;
    }

    if (address == UINT32_MAX) {
      break;
    }
    address++;
  }

  (void)fclose(file);
  return true;
}

const char *file_format_name(FileFormat format) {
  switch (format) {
  case FILE_FORMAT_BIN:
    return "bin";
  case FILE_FORMAT_HEX:
    return "hex";
  case FILE_FORMAT_SREC:
    return "srec";
  default:
    return "unknown";
  }
}

bool detect_file_format(const char *path, FileFormat *format) {
  const char *extension = get_extension(path);

  if ((path == NULL) || (format == NULL) || (extension == NULL)) {
    return false;
  }

  if (equals_ignore_case(extension, "bin")) {
    *format = FILE_FORMAT_BIN;
    return true;
  }

  if (equals_ignore_case(extension, "hex") ||
      equals_ignore_case(extension, "ihx")) {
    *format = FILE_FORMAT_HEX;
    return true;
  }

  if (equals_ignore_case(extension, "s19") ||
      equals_ignore_case(extension, "srec") ||
      equals_ignore_case(extension, "mot") ||
      equals_ignore_case(extension, "s28") ||
      equals_ignore_case(extension, "s37")) {
    *format = FILE_FORMAT_SREC;
    return true;
  }

  return false;
}

bool image_init(Image *image) {
  if (image == NULL) {
    return false;
  }

  image->segments = NULL;
  image->count = 0U;
  image->capacity = 0U;
  return true;
}

void image_free(Image *image) { image_clear(image); }

bool image_write(Image *image, uint32_t address, const uint8_t *data,
                 size_t length, char *error, size_t error_size) {
  Image rebuilt;
  size_t index = 0U;
  uint64_t end_exclusive = 0U;
  bool inserted = false;

  if ((image == NULL) || ((length > 0U) && (data == NULL))) {
    set_error(error, error_size, "Invalid image write arguments.");
    return false;
  }

  if (length == 0U) {
    return true;
  }

  end_exclusive = (uint64_t)address + (uint64_t)length;
  if (end_exclusive > ((uint64_t)UINT32_MAX + 1U)) {
    set_error(error, error_size, "Address range exceeds 32-bit storage.");
    return false;
  }

  (void)image_init(&rebuilt);

  for (index = 0U; index < image->count; ++index) {
    const Segment *segment = &image->segments[index];
    uint64_t segment_start = segment->start;
    uint64_t segment_end = segment_start + segment->length;

    if (segment_end <= (uint64_t)address) {
      if (!image_append_copy(&rebuilt, segment->start, segment->data,
                             segment->length, error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
      continue;
    }

    if (segment_start >= end_exclusive) {
      if (!inserted) {
        if (!image_append_copy(&rebuilt, address, data, length, error,
                               error_size)) {
          image_clear(&rebuilt);
          return false;
        }
        inserted = true;
      }

      if (!image_append_copy(&rebuilt, segment->start, segment->data,
                             segment->length, error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
      continue;
    }

    if (segment_start < (uint64_t)address) {
      size_t prefix_length = (size_t)((uint64_t)address - segment_start);
      if (!image_append_copy(&rebuilt, segment->start, segment->data,
                             prefix_length, error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
    }

    if (!inserted) {
      if (!image_append_copy(&rebuilt, address, data, length, error,
                             error_size)) {
        image_clear(&rebuilt);
        return false;
      }
      inserted = true;
    }

    if (segment_end > end_exclusive) {
      size_t suffix_offset = (size_t)(end_exclusive - segment_start);
      size_t suffix_length = (size_t)(segment_end - end_exclusive);
      if (!image_append_copy(&rebuilt, (uint32_t)end_exclusive,
                             segment->data + suffix_offset, suffix_length,
                             error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
    }
  }

  if (!inserted) {
    if (!image_append_copy(&rebuilt, address, data, length, error,
                           error_size)) {
      image_clear(&rebuilt);
      return false;
    }
  }

  image_clear(image);
  *image = rebuilt;
  return true;
}

bool image_delete_range(Image *image, uint32_t range_start, uint32_t range_end,
                        char *error, size_t error_size) {
  Image rebuilt;
  size_t index = 0U;

  if (image == NULL) {
    set_error(error, error_size, "Invalid image delete arguments.");
    return false;
  }

  if (range_start > range_end) {
    set_error(error, error_size, "Delete address range is invalid.");
    return false;
  }

  (void)image_init(&rebuilt);

  for (index = 0U; index < image->count; ++index) {
    const Segment *segment = &image->segments[index];
    uint64_t segment_start = segment->start;
    uint64_t segment_end = segment_start + segment->length - 1U;

    if ((segment_end < (uint64_t)range_start) ||
        (segment_start > (uint64_t)range_end)) {
      if (!image_append_copy(&rebuilt, segment->start, segment->data,
                             segment->length, error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
      continue;
    }

    if (segment_start < (uint64_t)range_start) {
      size_t prefix_length = (size_t)((uint64_t)range_start - segment_start);

      if (!image_append_copy(&rebuilt, segment->start, segment->data,
                             prefix_length, error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
    }

    if (segment_end > (uint64_t)range_end) {
      uint64_t suffix_start = (uint64_t)range_end + 1U;
      size_t suffix_offset = (size_t)(suffix_start - segment_start);
      size_t suffix_length = (size_t)(segment_end - (uint64_t)range_end);

      if (!image_append_copy(&rebuilt, (uint32_t)suffix_start,
                             segment->data + suffix_offset, suffix_length,
                             error, error_size)) {
        image_clear(&rebuilt);
        return false;
      }
    }
  }

  image_clear(image);
  *image = rebuilt;
  return true;
}

bool image_overlay(Image *destination, const Image *source, char *error,
                   size_t error_size) {
  size_t index = 0U;

  if ((destination == NULL) || (source == NULL)) {
    set_error(error, error_size, "Invalid image overlay arguments.");
    return false;
  }

  for (index = 0U; index < source->count; ++index) {
    if (!image_write(destination, source->segments[index].start,
                     source->segments[index].data,
                     source->segments[index].length, error, error_size)) {
      return false;
    }
  }

  return true;
}

bool image_get(const Image *image, uint32_t address, uint8_t *value) {
  ImageCursor cursor = {0U};

  if ((image == NULL) || (value == NULL)) {
    return false;
  }

  return image_cursor_get(image, &cursor, address, value);
}

bool image_has_data(const Image *image) {
  return (image != NULL) && (image->count > 0U);
}

bool image_load_file(const InputSpec *input, Image *image, char *error,
                     size_t error_size) {
  if ((input == NULL) || (image == NULL) || (input->path == NULL)) {
    set_error(error, error_size, "Invalid input specification.");
    return false;
  }

  if (input->range_start > input->range_end) {
    set_error(error, error_size, "Input address range is invalid.");
    return false;
  }

  switch (input->format) {
  case FILE_FORMAT_BIN:
    return load_bin_file(input, image, error, error_size);
  case FILE_FORMAT_HEX:
    return load_hex_file(input, image, error, error_size);
  case FILE_FORMAT_SREC:
    return load_srec_file(input, image, error, error_size);
  default:
    set_error(error, error_size, "Unsupported input file format.");
    return false;
  }
}

bool image_fill_range(const OutputSpec *output, Image *image, char *error,
                      size_t error_size) {
  uint64_t length64 = 0U;
  size_t length = 0U;
  uint8_t *buffer = NULL;
  bool success = false;

  if ((output == NULL) || (image == NULL)) {
    set_error(error, error_size, "Invalid fill patch arguments.");
    return false;
  }

  if (!output->patch_fill_enabled) {
    return true;
  }

  if (output->patch_fill_start > output->patch_fill_end) {
    set_error(error, error_size, "Fill patch address range is invalid.");
    return false;
  }

  length64 = (uint64_t)output->patch_fill_end -
             (uint64_t)output->patch_fill_start + 1U;
  if (length64 > (uint64_t)SIZE_MAX) {
    set_error(error, error_size,
              "Fill patch range is too large for this platform.");
    return false;
  }

  length = (size_t)length64;
  buffer = (uint8_t *)malloc(length);
  if (buffer == NULL) {
    set_error(error, error_size, "Failed to allocate fill patch buffer.");
    return false;
  }

  memset(buffer, output->patch_fill_value, length);
  success = image_write(image, output->patch_fill_start, buffer, length, error,
                        error_size);
  free(buffer);
  return success;
}

bool image_fill_gaps_range(const OutputSpec *output, Image *image, char *error,
                           size_t error_size) {
  typedef struct FillSpan {
    uint32_t start;
    uint32_t end;
  } FillSpan;

  uint32_t address = 0U;
  uint32_t span_start = 0U;
  bool in_gap = false;
  ImageCursor cursor = {0U};
  FillSpan *spans = NULL;
  size_t span_count = 0U;
  size_t span_capacity = 0U;
  size_t index = 0U;

  if ((output == NULL) || (image == NULL)) {
    set_error(error, error_size, "Invalid gap fill arguments.");
    return false;
  }

  if (!output->patch_fill_enabled) {
    return true;
  }

  if (output->patch_fill_start > output->patch_fill_end) {
    set_error(error, error_size, "Gap fill address range is invalid.");
    return false;
  }

  for (address = output->patch_fill_start;; ++address) {
    uint8_t existing = 0U;
    bool present = image_cursor_get(image, &cursor, address, &existing);

    if (!present && !in_gap) {
      span_start = address;
      in_gap = true;
    }

    if ((present || (address == output->patch_fill_end)) && in_gap) {
      uint32_t span_end = present ? (address - 1U) : address;

      if (span_count == span_capacity) {
        size_t new_capacity = (span_capacity == 0U) ? 8U : (span_capacity * 2U);
        FillSpan *new_spans =
            (FillSpan *)realloc(spans, new_capacity * sizeof(*new_spans));
        if (new_spans == NULL) {
          free(spans);
          set_error(error, error_size,
                    "Failed to allocate gap fill span list.");
          return false;
        }
        spans = new_spans;
        span_capacity = new_capacity;
      }

      spans[span_count].start = span_start;
      spans[span_count].end = span_end;
      span_count++;
      in_gap = false;
    }

    if (address == output->patch_fill_end) {
      break;
    }
  }

  for (index = 0U; index < span_count; ++index) {
    OutputSpec patch = *output;

    patch.patch_fill_start = spans[index].start;
    patch.patch_fill_end = spans[index].end;
    if (!image_fill_range(&patch, image, error, error_size)) {
      free(spans);
      return false;
    }
  }

  free(spans);

  return true;
}

bool image_insert_crc32(const OutputSpec *output, Image *image, char *error,
                        size_t error_size) {
  uint32_t crc = 0xFFFFFFFFU;
  uint32_t address = 0U;
  uint32_t final_crc = 0U;
  uint8_t bytes[4];
  ImageCursor cursor = {0U};

  if ((output == NULL) || (image == NULL)) {
    set_error(error, error_size, "Invalid CRC arguments.");
    return false;
  }

  if (!output->crc_enabled) {
    return true;
  }

  if (output->crc_range_start > output->crc_range_end) {
    set_error(error, error_size, "CRC address range is invalid.");
    return false;
  }

  for (address = output->crc_range_start;; ++address) {
    crc = crc32_ieee_update(
        crc, image_get_or_fill(image, &cursor, address, output->fill_value));
    if (address == output->crc_range_end) {
      break;
    }
  }

  final_crc = crc ^ 0xFFFFFFFFU;
  if (output->crc_endian == CRC_ENDIAN_BIG) {
    bytes[0] = (uint8_t)((final_crc >> 24U) & 0xFFU);
    bytes[1] = (uint8_t)((final_crc >> 16U) & 0xFFU);
    bytes[2] = (uint8_t)((final_crc >> 8U) & 0xFFU);
    bytes[3] = (uint8_t)(final_crc & 0xFFU);
  } else {
    bytes[0] = (uint8_t)(final_crc & 0xFFU);
    bytes[1] = (uint8_t)((final_crc >> 8U) & 0xFFU);
    bytes[2] = (uint8_t)((final_crc >> 16U) & 0xFFU);
    bytes[3] = (uint8_t)((final_crc >> 24U) & 0xFFU);
  }

  return image_write(image, output->crc_insert_address, bytes, sizeof(bytes),
                     error, error_size);
}

bool image_write_file(const OutputSpec *output, const Image *image, char *error,
                      size_t error_size) {
  if ((output == NULL) || (image == NULL) || (output->path == NULL)) {
    set_error(error, error_size, "Invalid output specification.");
    return false;
  }

  if (output->range_start > output->range_end) {
    set_error(error, error_size, "Output address range is invalid.");
    return false;
  }

  switch (output->format) {
  case FILE_FORMAT_BIN:
    return write_bin_file(output, image, error, error_size);
  case FILE_FORMAT_HEX:
    return write_hex_file(output, image, error, error_size);
  case FILE_FORMAT_SREC:
    return write_srec_file(output, image, error, error_size);
  default:
    set_error(error, error_size, "Unsupported output file format.");
    return false;
  }
}
