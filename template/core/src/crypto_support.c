#include "crypto_support.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/**
 * @brief Stores an error message in a fixed-size buffer.
 * @param[out] error Target error buffer.
 * @param[in] error_size Size of the error buffer.
 * @param[in] message Null-terminated message to copy.
 */
static void set_error(char *error, size_t error_size, const char *message) {
  if ((error == NULL) || (error_size == 0U)) {
    return;
  }

  (void)snprintf(error, error_size, "%s", message);
}

/**
 * @brief Case-insensitive ASCII string comparison.
 * @param[in] left First string to compare.
 * @param[in] right Second string to compare.
 * @return true when both strings are equal ignoring case.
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
 * @brief Skips leading whitespace in a string.
 * @param[in] text Input string (modified in-place by caller).
 * @return Pointer to the first non-whitespace character.
 */
static char *trim_left(char *text) {
  while ((*text != '\0') && isspace((unsigned char)*text)) {
    text++;
  }

  return text;
}

/**
 * @brief Trims trailing whitespace from a string in-place.
 * @param[in,out] text Null-terminated string to trim.
 */
static void trim_right(char *text) {
  size_t length = strlen(text);

  while ((length > 0U) && isspace((unsigned char)text[length - 1U])) {
    text[length - 1U] = '\0';
    length--;
  }
}

/**
 * @brief Converts a hexadecimal character to its integer value.
 * @param[in] character ASCII character ('0'-'9', 'a'-'f', 'A'-'F').
 * @return Integer value 0-15, or -1 when the character is not hexadecimal.
 */
static int hex_digit_value(char character) {
  if ((character >= '0') && (character <= '9')) {
    return character - '0';
  }
  if ((character >= 'a') && (character <= 'f')) {
    return character - 'a' + 10;
  }
  if ((character >= 'A') && (character <= 'F')) {
    return character - 'A' + 10;
  }

  return -1;
}

/**
 * @brief Parses a hexadecimal text string into raw bytes.
 * @details Skips whitespace and separator characters (',', ':', '-', '_',
 * '{', '}'). Handles optional leading "0x" prefixes.
 * @param[in] text Null-terminated hexadecimal text.
 * @param[out] bytes Destination byte buffer.
 * @param[in] bytes_size Capacity of the destination buffer.
 * @param[out] bytes_length Number of bytes parsed.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the entire text is valid hexadecimal and fits in the buffer.
 */
static bool parse_hex_value(const char *text, uint8_t *bytes, size_t bytes_size,
                            size_t *bytes_length, char *error,
                            size_t error_size) {
  int high_nibble = -1;
  size_t count = 0U;

  if ((text == NULL) || (bytes == NULL) || (bytes_length == NULL)) {
    set_error(error, error_size, "Invalid hex parse arguments.");
    return false;
  }

  *bytes_length = 0U;
  while (*text != '\0') {
    int digit = hex_digit_value(*text);

    if (digit >= 0) {
      if (high_nibble < 0) {
        high_nibble = digit;
      } else {
        if (count >= bytes_size) {
          set_error(error, error_size, "Hex value is too long.");
          return false;
        }
        bytes[count] = (uint8_t)((uint8_t)(high_nibble << 4U) | (uint8_t)digit);
        count++;
        high_nibble = -1;
      }
    } else if (((*text == 'x') || (*text == 'X')) && (high_nibble == 0)) {
      high_nibble = -1;
    } else if (!isspace((unsigned char)*text) && (*text != ',') &&
               (*text != ':') && (*text != '-') && (*text != '_') &&
               (*text != '{') && (*text != '}')) {
      set_error(error, error_size, "Hex value contains an invalid character.");
      return false;
    }

    text++;
  }

  if (high_nibble >= 0) {
    set_error(error, error_size, "Hex value has an odd number of digits.");
    return false;
  }

  *bytes_length = count;
  return true;
}

bool crypto_parse_hex_value(const char *text, uint8_t *bytes,
                            size_t bytes_size, size_t *bytes_length,
                            char *error, size_t error_size) {
  return parse_hex_value(text, bytes, bytes_size, bytes_length, error,
                         error_size);
}

/**
 * @brief Parses and appends hexadecimal text to an existing byte buffer.
 * @param[in] text Null-terminated hexadecimal text.
 * @param[in,out] bytes Destination byte buffer.
 * @param[in] bytes_size Capacity of the destination buffer.
 * @param[in,out] bytes_length Current byte count, updated after append.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true on success.
 */
static bool append_hex_value(const char *text, uint8_t *bytes,
                             size_t bytes_size, size_t *bytes_length,
                             char *error, size_t error_size) {
  uint8_t parsed[RSA_MAX_MODULUS_LEN + 8U];
  size_t parsed_length = 0U;

  if (!parse_hex_value(text, parsed, sizeof(parsed), &parsed_length, error,
                       error_size)) {
    return false;
  }
  if ((*bytes_length + parsed_length) > bytes_size) {
    set_error(error, error_size, "Hex value is too long.");
    return false;
  }

  memcpy(bytes + *bytes_length, parsed, parsed_length);
  *bytes_length += parsed_length;
  return true;
}

/**
 * @brief Copies source bytes to the right side of a destination buffer.
 * @details Zero-fills the left portion when the source is shorter than the
 * destination. Truncates the left side when the source is longer.
 * @param[out] destination Destination buffer, zero-filled first.
 * @param[in] destination_size Size of the destination buffer.
 * @param[in] source Source bytes.
 * @param[in] source_size Number of source bytes.
 */
static void copy_right_aligned(uint8_t *destination, size_t destination_size,
                               const uint8_t *source, size_t source_size) {
  memset(destination, 0, destination_size);
  if (source_size > destination_size) {
    source += source_size - destination_size;
    source_size = destination_size;
  }

  memcpy(destination + destination_size - source_size, source, source_size);
}

/**
 * @brief Parses a decimal or hexadecimal unsigned 32-bit integer from text.
 * @details Accepts strings like "65537", "0x10001", or plain hex without
 * prefix (when containing a-f digits).
 * @param[in] text Null-terminated number string.
 * @param[out] value Receives the parsed unsigned 32-bit value.
 * @return true on success.
 */
static bool parse_decimal_or_hex_u32(const char *text, uint32_t *value) {
  const char *hex_start = strstr(text, "0x");
  const char *number_start = text;
  char *end = NULL;
  unsigned long parsed = 0UL;

  if (hex_start == NULL) {
    hex_start = strstr(text, "0X");
  }
  if (hex_start == NULL) {
    while ((*number_start != '\0') && !isdigit((unsigned char)*number_start)) {
      number_start++;
    }
  }
  parsed = strtoul((hex_start != NULL) ? hex_start : number_start, &end, 0);
  if ((parsed == 0UL) || (parsed > 0xFFFFFFFFUL)) {
    return false;
  }

  *value = (uint32_t)parsed;
  return true;
}

/**
 * @brief Reads an RSA key from an OpenSSL-style text file.
 * @details Parses key fields such as modulus, publicExponent, and
 * privateExponent line by line. If require_private is false, only the
 * public-key fields are required.
 * @param[in] path Key text file path.
 * @param[out] public_key Destination RSA public key, or NULL.
 * @param[out] private_key Destination RSA private key, or NULL.
 * @param[in] require_private Whether a private exponent field is required.
 * @param[out] error Target error buffer.
 * @param[in] error_size Error buffer size.
 * @return true when the key is loaded successfully.
 */
static bool read_rsa_key_text(const char *path, rsa_pk_t *public_key,
                              rsa_sk_t *private_key, bool require_private,
                              char *error, size_t error_size) {
  FILE *file = NULL;
  char line[2048];
  uint8_t modulus[RSA_MAX_MODULUS_LEN + 1U];
  uint8_t public_exponent[RSA_MAX_MODULUS_LEN];
  uint8_t private_exponent[RSA_MAX_MODULUS_LEN];
  uint8_t prime1[RSA_MAX_PRIME_LEN + 1U];
  uint8_t prime2[RSA_MAX_PRIME_LEN + 1U];
  uint8_t exponent1[RSA_MAX_PRIME_LEN + 1U];
  uint8_t exponent2[RSA_MAX_PRIME_LEN + 1U];
  uint8_t coefficient[RSA_MAX_PRIME_LEN + 1U];
  size_t modulus_length = 0U;
  size_t public_exponent_length = 0U;
  size_t private_exponent_length = 0U;
  size_t prime1_length = 0U;
  size_t prime2_length = 0U;
  size_t exponent1_length = 0U;
  size_t exponent2_length = 0U;
  size_t coefficient_length = 0U;
  uint8_t *current_bytes = NULL;
  size_t *current_length = NULL;
  size_t current_capacity = 0U;
  char current_field[32];
  bool has_modulus = false;
  bool has_public_exponent = false;
  bool has_private_exponent = false;
  bool has_prime1 = false;
  bool has_prime2 = false;
  bool has_exponent1 = false;
  bool has_exponent2 = false;
  bool has_coefficient = false;
  bool has_bits = false;
  bool success = false;
  uint32_t bits = RSA_MAX_MODULUS_BITS;

  if ((path == NULL) || (public_key == NULL)) {
    set_error(error, error_size, "Invalid RSA key arguments.");
    return false;
  }

  file = fopen(path, "r");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open RSA public key text file.");
    return false;
  }

  memset(public_key, 0, sizeof(*public_key));
  if (private_key != NULL) {
    memset(private_key, 0, sizeof(*private_key));
  }
  memset(current_field, 0, sizeof(current_field));

  while (fgets(line, (int)sizeof(line), file) != NULL) {
    char *name = trim_left(line);
    char *value = NULL;
    char *comment = strchr(name, '#');
    char *slash_comment = strstr(name, "//");

    if ((slash_comment != NULL) &&
        ((comment == NULL) || (slash_comment < comment))) {
      comment = slash_comment;
    }
    if (comment != NULL) {
      *comment = '\0';
    }

    trim_right(name);
    if (*name == '\0') {
      continue;
    }

    if (isspace((unsigned char)line[0]) && (current_bytes != NULL)) {
      if (!append_hex_value(name, current_bytes, current_capacity,
                            current_length, error, error_size)) {
        goto done;
      }
      continue;
    }

    value = strchr(name, '=');
    if (value == NULL) {
      value = strchr(name, ':');
    }
    if (value == NULL) {
      if (strstr(name, "Private-Key") != NULL) {
        continue;
      }
      set_error(error, error_size,
                "RSA key line must use name=value or name:.");
      goto done;
    }

    *value = '\0';
    value++;
    trim_right(name);
    value = trim_left(value);
    trim_right(value);
    current_bytes = NULL;
    current_length = NULL;
    current_capacity = 0U;
    memset(current_field, 0, sizeof(current_field));

    if (equals_ignore_case(name, "bits") ||
        equals_ignore_case(name, "Private-Key") ||
        equals_ignore_case(name, "Public-Key")) {
      if (!parse_decimal_or_hex_u32(value, &bits) ||
          (bits > RSA_MAX_MODULUS_BITS)) {
        set_error(error, error_size, "RSA public key bits value is invalid.");
        goto done;
      }
      has_bits = true;
    } else if (equals_ignore_case(name, "modulus") ||
               equals_ignore_case(name, "n")) {
      current_bytes = modulus;
      current_length = &modulus_length;
      current_capacity = sizeof(modulus);
      (void)snprintf(current_field, sizeof(current_field), "modulus");
      if (!append_hex_value(value, modulus, sizeof(modulus), &modulus_length,
                            error, error_size)) {
        goto done;
      }
      has_modulus = true;
    } else if (equals_ignore_case(name, "exponent") ||
               equals_ignore_case(name, "e") ||
               equals_ignore_case(name, "publicExponent")) {
      uint32_t parsed_exponent = 0U;

      if ((equals_ignore_case(name, "publicExponent") ||
           (strchr(value, '(') != NULL)) &&
          parse_decimal_or_hex_u32(value, &parsed_exponent)) {
        public_exponent[0] = (uint8_t)((parsed_exponent >> 16U) & 0xFFU);
        public_exponent[1] = (uint8_t)((parsed_exponent >> 8U) & 0xFFU);
        public_exponent[2] = (uint8_t)(parsed_exponent & 0xFFU);
        public_exponent_length = (public_exponent[0] == 0U) ? 2U : 3U;
        if (public_exponent_length == 2U) {
          public_exponent[0] = public_exponent[1];
          public_exponent[1] = public_exponent[2];
        }
      } else if (!append_hex_value(
                     value, public_exponent, sizeof(public_exponent),
                     &public_exponent_length, error, error_size)) {
        goto done;
      }
      has_public_exponent = true;
    } else if (equals_ignore_case(name, "privateExponent") ||
               equals_ignore_case(name, "d")) {
      current_bytes = private_exponent;
      current_length = &private_exponent_length;
      current_capacity = sizeof(private_exponent);
      if (!append_hex_value(value, private_exponent, sizeof(private_exponent),
                            &private_exponent_length, error, error_size)) {
        goto done;
      }
      has_private_exponent = true;
    } else if (equals_ignore_case(name, "prime1") ||
               equals_ignore_case(name, "p")) {
      current_bytes = prime1;
      current_length = &prime1_length;
      current_capacity = sizeof(prime1);
      if (!append_hex_value(value, prime1, sizeof(prime1), &prime1_length,
                            error, error_size)) {
        goto done;
      }
      has_prime1 = true;
    } else if (equals_ignore_case(name, "prime2") ||
               equals_ignore_case(name, "q")) {
      current_bytes = prime2;
      current_length = &prime2_length;
      current_capacity = sizeof(prime2);
      if (!append_hex_value(value, prime2, sizeof(prime2), &prime2_length,
                            error, error_size)) {
        goto done;
      }
      has_prime2 = true;
    } else if (equals_ignore_case(name, "exponent1") ||
               equals_ignore_case(name, "primeExponent1")) {
      current_bytes = exponent1;
      current_length = &exponent1_length;
      current_capacity = sizeof(exponent1);
      if (!append_hex_value(value, exponent1, sizeof(exponent1),
                            &exponent1_length, error, error_size)) {
        goto done;
      }
      has_exponent1 = true;
    } else if (equals_ignore_case(name, "exponent2") ||
               equals_ignore_case(name, "primeExponent2")) {
      current_bytes = exponent2;
      current_length = &exponent2_length;
      current_capacity = sizeof(exponent2);
      if (!append_hex_value(value, exponent2, sizeof(exponent2),
                            &exponent2_length, error, error_size)) {
        goto done;
      }
      has_exponent2 = true;
    } else if (equals_ignore_case(name, "coefficient")) {
      current_bytes = coefficient;
      current_length = &coefficient_length;
      current_capacity = sizeof(coefficient);
      if (!append_hex_value(value, coefficient, sizeof(coefficient),
                            &coefficient_length, error, error_size)) {
        goto done;
      }
      has_coefficient = true;
    }
  }

  if (!has_modulus || !has_public_exponent) {
    set_error(error, error_size,
              "RSA key requires modulus and public exponent.");
    goto done;
  }

  if (!has_bits) {
    bits = (uint32_t)(((modulus_length > 0U) && (modulus[0] == 0U))
                        ? ((modulus_length - 1U) * 8U)
                        : (modulus_length * 8U));
  }
  if ((bits == 0U) || (bits > RSA_MAX_MODULUS_BITS)) {
    set_error(error, error_size, "RSA public key bit length is invalid.");
    goto done;
  }

  public_key->bits = bits;
  copy_right_aligned(public_key->modulus, sizeof(public_key->modulus), modulus,
                     modulus_length);
  copy_right_aligned(public_key->exponent, sizeof(public_key->exponent),
                     public_exponent, public_exponent_length);

  if (require_private) {
    if ((private_key == NULL) || !has_private_exponent || !has_prime1 ||
        !has_prime2 || !has_exponent1 || !has_exponent2 || !has_coefficient) {
      set_error(error, error_size,
                "RSA private key requires all private CRT parameters.");
      goto done;
    }

    private_key->bits = bits;
    copy_right_aligned(private_key->modulus, sizeof(private_key->modulus),
                       modulus, modulus_length);
    copy_right_aligned(private_key->public_exponet,
                       sizeof(private_key->public_exponet), public_exponent,
                       public_exponent_length);
    copy_right_aligned(private_key->exponent, sizeof(private_key->exponent),
                       private_exponent, private_exponent_length);
    copy_right_aligned(private_key->prime1, sizeof(private_key->prime1), prime1,
                       prime1_length);
    copy_right_aligned(private_key->prime2, sizeof(private_key->prime2), prime2,
                       prime2_length);
    copy_right_aligned(private_key->prime_exponent1,
                       sizeof(private_key->prime_exponent1), exponent1,
                       exponent1_length);
    copy_right_aligned(private_key->prime_exponent2,
                       sizeof(private_key->prime_exponent2), exponent2,
                       exponent2_length);
    copy_right_aligned(private_key->coefficient,
                       sizeof(private_key->coefficient), coefficient,
                       coefficient_length);
  }

  success = true;

done:
  (void)fclose(file);
  return success;
}

/**
 * @brief Checks whether a key file uses an encoded PEM or DER format.
 * @details Detects the "-----BEGIN" PEM marker or non-text binary content
 * (DER). Plain text key dumps return false.
 * @param[in] path Key file path to probe.
 * @return true when the file should be decoded through the OpenSSL loaders.
 */
static bool key_file_is_pem_or_der(const char *path) {
  FILE *file = NULL;
  uint8_t probe[256];
  size_t probe_length = 0U;
  size_t index = 0U;
  bool encoded = false;

  if (path == NULL) {
    return false;
  }

  file = fopen(path, "rb");
  if (file == NULL) {
    return false;
  }
  probe_length = fread(probe, 1U, sizeof(probe) - 1U, file);
  (void)fclose(file);
  probe[probe_length] = '\0';

  for (index = 0U; index < probe_length; ++index) {
    if (!isprint((unsigned char)probe[index]) &&
        !isspace((unsigned char)probe[index])) {
      encoded = true;
      break;
    }
  }
  if (!encoded && (probe_length >= 10U) &&
      (strstr((const char *)probe, "-----BEGIN") != NULL)) {
    encoded = true;
  }

  return encoded;
}

bool crypto_load_rsa_public_key(const char *path, rsa_pk_t *key, char *error,
                                size_t error_size) {
  if (key_file_is_pem_or_der(path)) {
    if (Crypto_Rsa_LoadPublicKey(path, key)) {
      return true;
    }
    set_error(error, error_size,
              "Failed to decode RSA public key PEM/DER file.");
    return false;
  }

  return read_rsa_key_text(path, key, NULL, false, error, error_size);
}

bool crypto_load_rsa_private_key(const char *path, rsa_sk_t *key, char *error,
                                 size_t error_size) {
  rsa_pk_t public_key;

  if (key_file_is_pem_or_der(path)) {
    if (Crypto_Rsa_LoadPrivateKey(path, key)) {
      return true;
    }
    set_error(error, error_size,
              "Failed to decode RSA private key PEM/DER file.");
    return false;
  }

  return read_rsa_key_text(path, &public_key, key, true, error, error_size);
}

bool crypto_load_signature_file(const char *path, uint8_t *signature,
                                size_t signature_size,
                                uint32_t *signature_length, char *error,
                                size_t error_size) {
  FILE *file = NULL;
  long file_size = 0L;
  uint8_t *content = NULL;
  size_t bytes_read = 0U;
  bool text_candidate = true;
  size_t index = 0U;

  if ((path == NULL) || (signature == NULL) || (signature_length == NULL)) {
    set_error(error, error_size, "Invalid signature file arguments.");
    return false;
  }

  *signature_length = 0U;
  file = fopen(path, "rb");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open signature file.");
    return false;
  }

  if ((fseek(file, 0L, SEEK_END) != 0) || ((file_size = ftell(file)) < 0L) ||
      (fseek(file, 0L, SEEK_SET) != 0)) {
    set_error(error, error_size, "Failed to query signature file size.");
    (void)fclose(file);
    return false;
  }

  content = (uint8_t *)malloc((size_t)file_size + 1U);
  if (content == NULL) {
    set_error(error, error_size, "Failed to allocate signature file buffer.");
    (void)fclose(file);
    return false;
  }

  bytes_read = fread(content, 1U, (size_t)file_size, file);
  (void)fclose(file);
  if (bytes_read != (size_t)file_size) {
    set_error(error, error_size, "Failed to read signature file.");
    free(content);
    return false;
  }
  content[bytes_read] = '\0';

  for (index = 0U; index < bytes_read; ++index) {
    if (!isprint((unsigned char)content[index]) &&
        !isspace((unsigned char)content[index])) {
      text_candidate = false;
      break;
    }
  }

  if (text_candidate) {
    size_t parsed_length = 0U;
    char parse_error[128];

    memset(parse_error, 0, sizeof(parse_error));
    if (parse_hex_value((const char *)content, signature, signature_size,
                        &parsed_length, parse_error, sizeof(parse_error)) &&
        (parsed_length > 0U)) {
      *signature_length = (uint32_t)parsed_length;
      free(content);
      return true;
    }
  }

  if (bytes_read > signature_size) {
    set_error(error, error_size, "Signature file is too large.");
    free(content);
    return false;
  }

  memcpy(signature, content, bytes_read);
  *signature_length = (uint32_t)bytes_read;
  free(content);
  return true;
}

bool crypto_sha256_image_range(const Image *image, uint32_t start, uint32_t end,
                               uint8_t fill_value, SHA256_HASH *digest,
                               char *error, size_t error_size) {
  Crypto_Sha256_Context context;
  uint32_t address = 0U;

  if ((image == NULL) || (digest == NULL)) {
    set_error(error, error_size, "Invalid SHA256 arguments.");
    return false;
  }
  if (start > end) {
    set_error(error, error_size, "SHA256 address range is invalid.");
    return false;
  }

  Crypto_Sha256_Init(&context);
  for (address = start;; ++address) {
    uint8_t value = fill_value;

    (void)image_get(image, address, &value);
    if (Crypto_Sha256_Update(&context, &value, 1U) != true) {
      set_error(error, error_size, "SHA256 update failed.");
      return false;
    }
    if (address == end) {
      break;
    }
  }
  if (Crypto_Sha256_Final(digest->bytes, &context) != true) {
    set_error(error, error_size, "SHA256 finalization failed.");
    return false;
  }
  return true;
}

bool crypto_read_image_range(const Image *image, uint32_t start, uint32_t end,
                             uint8_t fill_value, uint8_t *buffer,
                             size_t buffer_size, uint32_t *length, char *error,
                             size_t error_size) {
  uint64_t length64 = 0U;
  uint32_t address = 0U;
  size_t index = 0U;

  if ((image == NULL) || (buffer == NULL) || (length == NULL)) {
    set_error(error, error_size, "Invalid image range read arguments.");
    return false;
  }
  if (start > end) {
    set_error(error, error_size, "Image read address range is invalid.");
    return false;
  }

  length64 = (uint64_t)end - (uint64_t)start + 1U;
  if ((length64 > buffer_size) || (length64 > 0xFFFFFFFFULL)) {
    set_error(error, error_size, "Image read range is too large.");
    return false;
  }

  for (address = start;; ++address) {
    uint8_t value = fill_value;

    (void)image_get(image, address, &value);
    buffer[index] = value;
    index++;
    if (address == end) {
      break;
    }
  }

  *length = (uint32_t)index;
  return true;
}

bool crypto_read_binary_file(const char *path, uint8_t *data, size_t data_size,
                             size_t *length, char *error, size_t error_size) {
  FILE *file = NULL;
  size_t bytes_read = 0U;
  int next = 0;

  if ((path == NULL) || (data == NULL) || (length == NULL)) {
    set_error(error, error_size, "Invalid binary read arguments.");
    return false;
  }

  file = fopen(path, "rb");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open binary input file.");
    return false;
  }

  bytes_read = fread(data, 1U, data_size, file);
  next = fgetc(file);
  if (ferror(file) != 0) {
    (void)fclose(file);
    set_error(error, error_size, "Failed to read binary input file.");
    return false;
  }
  if (next != EOF) {
    (void)fclose(file);
    set_error(error, error_size, "Binary input file is too large.");
    return false;
  }

  (void)fclose(file);
  *length = bytes_read;
  return true;
}

bool crypto_write_binary_file(const char *path, const uint8_t *data,
                              size_t length, char *error, size_t error_size) {
  FILE *file = NULL;

  if ((path == NULL) || ((length > 0U) && (data == NULL))) {
    set_error(error, error_size, "Invalid binary output arguments.");
    return false;
  }

  file = fopen(path, "wb");
  if (file == NULL) {
    set_error(error, error_size, "Failed to open binary output file.");
    return false;
  }

  if ((length > 0U) && (fwrite(data, 1U, length, file) != length)) {
    set_error(error, error_size, "Failed to write binary output file.");
    (void)fclose(file);
    return false;
  }

  (void)fclose(file);
  return true;
}

bool crypto_bytes_to_hex(const uint8_t *data, size_t length, char *output,
                         size_t output_size) {
  static const char digits[] = "0123456789abcdef";
  size_t index = 0U;

  if ((data == NULL) || (output == NULL) ||
      (output_size < ((length * 2U) + 1U))) {
    return false;
  }

  for (index = 0U; index < length; ++index) {
    output[index * 2U] = digits[(data[index] >> 4U) & 0x0FU];
    output[(index * 2U) + 1U] = digits[data[index] & 0x0FU];
  }

  output[length * 2U] = '\0';
  return true;
}
