#ifndef TOOL_FIRMWARE_EDITOR_CORE_H
#define TOOL_FIRMWARE_EDITOR_CORE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/**
 * @brief File format detected from extension.
 * @details Determines the parser used for input files and writer used for
 * output files.
 */
typedef enum FileFormat {
  FILE_FORMAT_UNKNOWN = 0, /*!< Unknown or unsupported format. */
  FILE_FORMAT_BIN,         /*!< Raw binary (.bin). */
  FILE_FORMAT_HEX,         /*!< Intel HEX (.hex). */
  FILE_FORMAT_SREC         /*!< Motorola S-record (.s19 / .srec). */
} FileFormat;

/**
 * @brief CRC-32 byte order for the inserted checksum.
 */
typedef enum CrcEndian {
  CRC_ENDIAN_LITTLE = 0, /*!< Little-endian (default). */
  CRC_ENDIAN_BIG         /*!< Big-endian. */
} CrcEndian;

/**
 * @brief Contiguous data segment in an in-memory image.
 * @details Each segment owns a heap-allocated byte buffer and represents one
 * contiguous address range.
 */
typedef struct Segment {
  uint32_t start;  /*!< Start address of the segment. */
  uint8_t *data;   /*!< Heap-allocated segment bytes. */
  size_t length;   /*!< Number of bytes in the segment. */
} Segment;

/**
 * @brief Sparse in-memory firmware image.
 * @details Holds a dynamic table of segments. Segments are kept in
 * ascending address order and adjacent segments are merged on write.
 */
typedef struct Image {
  Segment *segments; /*!< Dynamic array of data segments. */
  size_t count;      /*!< Number of populated segments. */
  size_t capacity;   /*!< Allocated capacity of the segments array. */
} Image;

/**
 * @brief Input file specification for image loading.
 * @details Describes a source file plus an optional address range filter.
 */
typedef struct InputSpec {
  const char *path;    /*!< File path on disk. */
  FileFormat format;   /*!< Detected file format. */
  uint32_t range_start; /*!< Inclusive start address of load range. */
  uint32_t range_end;   /*!< Inclusive end address of load range. */
} InputSpec;

/**
 * @brief Output file specification with post-processing options.
 * @details Describes the destination file and optional operations applied
 * before writing: gap filling, CRC insertion, and address range selection.
 */
typedef struct OutputSpec {
  const char *path;          /*!< Output file path on disk. */
  FileFormat format;         /*!< Output file format. */
  uint32_t range_start;      /*!< Inclusive start address of output range. */
  uint32_t range_end;        /*!< Inclusive end address of output range. */
  bool fill_gaps;            /*!< Whether to fill missing addresses. */
  uint8_t fill_value;        /*!< Byte value used to fill missing addresses. */
  bool patch_fill_enabled;   /*!< Whether per-range gap fill is enabled. */
  uint32_t patch_fill_start; /*!< Gap fill range start address. */
  uint32_t patch_fill_end;   /*!< Gap fill range end address. */
  uint8_t patch_fill_value;  /*!< Gap fill byte value. */
  bool crc_enabled;          /*!< Whether CRC insertion is enabled. */
  uint32_t crc_range_start;  /*!< CRC calculation range start address. */
  uint32_t crc_range_end;    /*!< CRC calculation range end address. */
  uint32_t crc_insert_address; /*!< Address where the CRC is written. */
  CrcEndian crc_endian;      /*!< Byte order for the CRC value. */
} OutputSpec;

/**
 * @brief Returns a human-readable name for a file format.
 * @param[in] format File format enumeration value.
 * @return String literal describing the format.
 */
const char *file_format_name(FileFormat format);

/**
 * @brief Detects the file format from a file extension.
 * @param[in] path File path on disk.
 * @param[out] format Receives the detected format.
 * @return true when the format was detected successfully.
 */
bool detect_file_format(const char *path, FileFormat *format);

/**
 * @brief Initializes an Image to an empty state.
 * @param[in,out] image Image handle to initialize.
 * @return true on success.
 */
bool image_init(Image *image);

/**
 * @brief Frees all memory owned by an Image.
 * @param[in,out] image Image handle to release.
 */
void image_free(Image *image);

/**
 * @brief Writes bytes into an image at a given address.
 * @details Overwrites existing data at overlapping addresses. Adjacent
 * segments are merged automatically.
 * @param[in,out] image Destination image.
 * @param[in] address Start address for the write.
 * @param[in] data Source bytes.
 * @param[in] length Number of bytes to write.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_write(Image *image, uint32_t address, const uint8_t *data,
                 size_t length, char *error, size_t error_size);

/**
 * @brief Deletes data in an address range without shifting subsequent data.
 * @param[in,out] image Image to modify.
 * @param[in] range_start Inclusive start address of the delete range.
 * @param[in] range_end Inclusive end address of the delete range.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_delete_range(Image *image, uint32_t range_start, uint32_t range_end,
                        char *error, size_t error_size);

/**
 * @brief Overlays a source image onto a destination image.
 * @details Overwrites destination data with source data at matching addresses.
 * @param[in,out] destination Destination image.
 * @param[in] source Source image.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_overlay(Image *destination, const Image *source, char *error,
                   size_t error_size);

/**
 * @brief Reads a single byte from an image at a given address.
 * @param[in] image Source image.
 * @param[in] address Address to read.
 * @param[out] value Receives the byte value if the address is present.
 * @return true when the address is present in the image.
 */
bool image_get(const Image *image, uint32_t address, uint8_t *value);

/**
 * @brief Checks whether an image contains any data.
 * @param[in] image Image to inspect.
 * @return true when at least one segment has data.
 */
bool image_has_data(const Image *image);

/**
 * @brief Loads a file into an Image.
 * @param[in] input Input file specification.
 * @param[in,out] image Destination image.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_load_file(const InputSpec *input, Image *image, char *error,
                     size_t error_size);

/**
 * @brief Fills missing addresses in a single output range with a fill value.
 * @param[in] output Output specification defining the fill range and value.
 * @param[in,out] image Image to fill.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_fill_range(const OutputSpec *output, Image *image, char *error,
                      size_t error_size);

/**
 * @brief Fills all gaps in a range by collecting spans and filling each.
 * @param[in] output Output specification defining the gap fill range and value.
 * @param[in,out] image Image to fill.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_fill_gaps_range(const OutputSpec *output, Image *image, char *error,
                           size_t error_size);

/**
 * @brief Calculates CRC32 over a range and writes it into the image.
 * @details Computes CRC32/IEEE over the range specified in the output spec,
 * using the output fill value for missing addresses, then writes the result
 * at the configured insert address.
 * @param[in] output Output specification defining the CRC range, endianness,
 * and insert address.
 * @param[in,out] image Image to calculate CRC for and write into.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_insert_crc32(const OutputSpec *output, Image *image, char *error,
                        size_t error_size);

/**
 * @brief Writes an Image to an output file.
 * @param[in] output Output file specification.
 * @param[in] image Source image.
 * @param[out] error Error buffer that receives a failure message.
 * @param[in] error_size Size of the error buffer.
 * @return true on success.
 */
bool image_write_file(const OutputSpec *output, const Image *image, char *error,
                      size_t error_size);

#endif
