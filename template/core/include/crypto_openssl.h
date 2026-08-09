#ifndef CRYPTO_OPENSSL_H
#define CRYPTO_OPENSSL_H

#include "platform_port.h"

#ifdef __cplusplus
extern "C" {
#endif

#define SHA256_BLOCK_SIZE  64U
#define SHA256_DIGEST_SIZE 32U
#define AES_CMAC_SIZE      16U
#define HMAC_SHA256_SIZE   32U
#define AES_CTR_IV_SIZE    16U
#define AES_BLOCK_SIZE     16U
#define ECDSA_P256_COMPONENT_SIZE     32U
#define ECDSA_P256_RAW_SIGNATURE_SIZE (ECDSA_P256_COMPONENT_SIZE * 2U)

#define RSA_MIN_MODULUS_BITS 508U
#define RSA_MAX_MODULUS_BITS 3072U
#define RSA_MAX_MODULUS_LEN  ((RSA_MAX_MODULUS_BITS + 7U) / 8U)
#define RSA_MAX_PRIME_BITS   ((RSA_MAX_MODULUS_BITS + 1U) / 2U)
#define RSA_MAX_PRIME_LEN    ((RSA_MAX_PRIME_BITS + 7U) / 8U)

/**
 * @brief SHA-256 digest context.
 */
typedef struct
{
  void *ctx; /*!< OpenSSL EVP_MD_CTX owned by the digest operation. */
} Crypto_Sha256_Context;

/**
 * @brief RSA public key.
 */
typedef struct
{
  uint32_t bits;                         /*!< Modulus bit length. */
  uint8_t modulus[RSA_MAX_MODULUS_LEN];  /*!< Public modulus n. */
  uint8_t exponent[RSA_MAX_MODULUS_LEN]; /*!< Public exponent e. */
} rsa_pk_t;

/**
 * @brief RSA private key.
 */
typedef struct
{
  uint32_t bits;                                    /*!< Modulus bit length. */
  uint8_t modulus[RSA_MAX_MODULUS_LEN];            /*!< Modulus n. */
  uint8_t public_exponet[RSA_MAX_MODULUS_LEN];     /*!< Public exponent e. */
  uint8_t exponent[RSA_MAX_MODULUS_LEN];           /*!< Private exponent d. */
  uint8_t prime1[RSA_MAX_PRIME_LEN];               /*!< CRT prime p. */
  uint8_t prime2[RSA_MAX_PRIME_LEN];               /*!< CRT prime q. */
  uint8_t prime_exponent1[RSA_MAX_PRIME_LEN];      /*!< CRT exponent d mod (p-1). */
  uint8_t prime_exponent2[RSA_MAX_PRIME_LEN];      /*!< CRT exponent d mod (q-1). */
  uint8_t coefficient[RSA_MAX_PRIME_LEN];          /*!< CRT coefficient q^-1 mod p. */
} rsa_sk_t;

/**
 * @brief Initializes a SHA-256 context.
 * @param[out] ctx SHA-256 context.
 */
void Crypto_Sha256_Init(Crypto_Sha256_Context *ctx);

/**
 * @brief Updates a SHA-256 context.
 * @param[in,out] ctx SHA-256 context.
 * @param[in] input Input bytes.
 * @param[in] ilen Input byte length.
 * @return true on success, otherwise false.
 */
bool Crypto_Sha256_Update(Crypto_Sha256_Context *ctx,
                                    const uint8_t *input, uint32_t ilen);

/**
 * @brief Finalizes a SHA-256 context.
 * @param[out] digest Destination digest.
 * @param[in,out] ctx SHA-256 context.
 * @return true on success, otherwise false.
 */
bool Crypto_Sha256_Final(uint8_t digest[SHA256_DIGEST_SIZE],
                                   Crypto_Sha256_Context *ctx);

/**
 * @brief Calculates SHA-256 for one input buffer.
 * @param[in] input Input bytes.
 * @param[in] ilen Input byte length.
 * @param[out] digest Destination digest.
 * @return true on success, otherwise false.
 */
bool Crypto_Sha256_Calculate(const uint8_t *input, uint32_t ilen,
                                       uint8_t digest[SHA256_DIGEST_SIZE]);

/**
 * @brief Calculates SHA-256 over address metadata followed by input bytes.
 * @param[in] input Input bytes.
 * @param[in] ilen Input byte length.
 * @param[in] addr_info Eight-byte address metadata block.
 * @param[out] digest Destination digest.
 * @return true on success, otherwise false.
 */
bool Crypto_Sha256_Calculate_Combine(
    const uint8_t *input, uint32_t ilen, const uint8_t *addr_info,
    uint8_t digest[SHA256_DIGEST_SIZE]);

/**
 * @brief Encrypts a message block with an RSA public key.
 * @details Uses PKCS#1 v1.5 encryption padding through OpenSSL EVP APIs.
 * @param[out] out Destination output buffer.
 * @param[in,out] out_len Output buffer capacity on input, output length on success.
 * @param[in] in Source input bytes.
 * @param[in] in_len Source input byte length.
 * @param[in] pk RSA public key.
 * @return true on success, otherwise false.
 */
bool Crypto_Rsa_PublicEncrypt(uint8_t *out, uint32_t *out_len,
                                        const uint8_t *in, uint32_t in_len,
                                        const rsa_pk_t *pk);

/**
 * @brief Recovers a PKCS#1 v1.5 private-key operation with an RSA public key.
 * @details Matches the legacy public-decrypt primitive used by rsa_file APIs.
 * @param[out] out Destination output buffer.
 * @param[in,out] out_len Output buffer capacity on input, output length on success.
 * @param[in] in Source input bytes.
 * @param[in] in_len Source input byte length.
 * @param[in] pk RSA public key.
 * @return true on success, otherwise false.
 */
bool Crypto_Rsa_PublicDecrypt(uint8_t *out, uint32_t *out_len,
                                        const uint8_t *in, uint32_t in_len,
                                        const rsa_pk_t *pk);

/**
 * @brief Applies an RSA private-key operation with PKCS#1 v1.5 padding.
 * @details Matches the legacy private-encrypt primitive used by rsa_file APIs.
 * @param[out] out Destination output buffer.
 * @param[in,out] out_len Output buffer capacity on input, output length on success.
 * @param[in] in Source input bytes.
 * @param[in] in_len Source input byte length.
 * @param[in] sk RSA private key.
 * @return true on success, otherwise false.
 */
bool Crypto_Rsa_PrivateEncrypt(uint8_t *out, uint32_t *out_len,
                                         const uint8_t *in, uint32_t in_len,
                                         const rsa_sk_t *sk);

/**
 * @brief Decrypts a message block with an RSA private key.
 * @details Uses PKCS#1 v1.5 encryption padding through OpenSSL EVP APIs.
 * @param[out] out Destination output buffer.
 * @param[in,out] out_len Output buffer capacity on input, output length on success.
 * @param[in] in Source input bytes.
 * @param[in] in_len Source input byte length.
 * @param[in] sk RSA private key.
 * @return true on success, otherwise false.
 */
bool Crypto_Rsa_PrivateDecrypt(uint8_t *out, uint32_t *out_len,
                                         const uint8_t *in, uint32_t in_len,
                                         const rsa_sk_t *sk);

/**
 * @brief Signs a precomputed SHA-256 digest using RSASSA-PKCS1-v1_5.
 * @details The input must be a 32-byte digest, matching the legacy API contract.
 * @param[out] sig Destination signature buffer.
 * @param[in,out] sig_len Signature buffer capacity on input, signature length on success.
 * @param[in] msg_hash Precomputed SHA-256 digest.
 * @param[in] hash_len Digest byte length, must be SHA256_DIGEST_SIZE.
 * @param[in] sk RSA private key.
 * @return true on success, otherwise false.
 */
bool Crypto_Rsa_Rsassa_Pkcs1_v15_Sign(
    uint8_t *sig, uint32_t *sig_len, const uint8_t *msg_hash, uint32_t hash_len,
    const rsa_sk_t *sk);

/**
 * @brief Signs a precomputed SHA-256 digest using RSASSA-PSS.
 * @details Uses SHA-256 MGF1 and digest-length random salt through OpenSSL EVP APIs.
 * @param[out] sig Destination signature buffer.
 * @param[in,out] sig_len Signature buffer capacity on input, signature length on success.
 * @param[in] msg_hash Precomputed SHA-256 digest.
 * @param[in] hash_len Digest byte length, must be SHA256_DIGEST_SIZE.
 * @param[in] sk RSA private key.
 * @return true on success, otherwise false.
 */
bool Crypto_Rsa_Rsassa_Pss_Sign(uint8_t *sig, uint32_t *sig_len,
                                          const uint8_t *msg_hash,
                                          uint32_t hash_len,
                                          const rsa_sk_t *sk);

/**
 * @brief Verifies an RSASSA-PKCS1-v1_5 signature over a SHA-256 digest.
 * @details The digest must be 32 bytes, matching the sign primitive contract.
 * @param[in] sig Signature bytes to verify.
 * @param[in] sig_len Signature byte length.
 * @param[in] msg_hash Precomputed SHA-256 digest.
 * @param[in] hash_len Digest byte length, must be SHA256_DIGEST_SIZE.
 * @param[in] pk RSA public key.
 * @return true when the signature is valid, otherwise false.
 */
bool Crypto_Rsa_Rsassa_Pkcs1_v15_Verify(
    const uint8_t *sig, uint32_t sig_len, const uint8_t *msg_hash,
    uint32_t hash_len, const rsa_pk_t *pk);

/**
 * @brief Verifies an RSASSA-PSS signature over a SHA-256 digest.
 * @details Uses SHA-256 MGF1 and digest-length salt through OpenSSL EVP APIs.
 * @param[in] sig Signature bytes to verify.
 * @param[in] sig_len Signature byte length.
 * @param[in] msg_hash Precomputed SHA-256 digest.
 * @param[in] hash_len Digest byte length, must be SHA256_DIGEST_SIZE.
 * @param[in] pk RSA public key.
 * @return true when the signature is valid, otherwise false.
 */
bool Crypto_Rsa_Rsassa_Pss_Verify(const uint8_t *sig, uint32_t sig_len,
                                            const uint8_t *msg_hash,
                                            uint32_t hash_len,
                                            const rsa_pk_t *pk);

/**
 * @brief Loads an RSA public key from a PEM or DER file.
 * @details Accepts SubjectPublicKeyInfo PEM ("BEGIN PUBLIC KEY") and DER
 * encodings through the OpenSSL decoders.
 * @param[in] path Key file path.
 * @param[out] key Destination RSA public key.
 * @return true when the key is loaded successfully, otherwise false.
 */
bool Crypto_Rsa_LoadPublicKey(const char *path, rsa_pk_t *key);

/**
 * @brief Loads an RSA private key from a PEM or DER file.
 * @details Accepts PKCS#8 and traditional "RSA PRIVATE KEY" PEM encodings as
 * well as DER encodings through the OpenSSL decoders.
 * @param[in] path Key file path.
 * @param[out] key Destination RSA private key with CRT parameters.
 * @return true when the key is loaded successfully, otherwise false.
 */
bool Crypto_Rsa_LoadPrivateKey(const char *path, rsa_sk_t *key);

/**
 * @brief Signs a precomputed SHA-256 digest using ECDSA P-256.
 * @details Loads a prime256v1 private key from PEM or DER and writes the
 * fixed-size big-endian raw signature as r followed by s.
 * @param[out] signature Destination raw signature buffer.
 * @param[in,out] signature_length Buffer capacity on input and signature
 * length on success.
 * @param[in] msg_hash Precomputed SHA-256 digest.
 * @param[in] hash_length Digest byte length, must be SHA256_DIGEST_SIZE.
 * @param[in] private_key_path prime256v1 private key file path.
 * @return true on success, otherwise false.
 */
bool Crypto_Ecdsa_P256_SignRaw(uint8_t *signature,
                               uint32_t *signature_length,
                               const uint8_t *msg_hash,
                               uint32_t hash_length,
                               const char *private_key_path);

/**
 * @brief Calculates AES-CMAC over a byte buffer.
 * @details Accepts 128-bit, 192-bit, or 256-bit AES keys.
 * @param[in] key AES key bytes.
 * @param[in] key_len AES key length in bytes.
 * @param[in] input Input bytes.
 * @param[in] input_len Input byte length.
 * @param[out] mac Destination MAC buffer.
 * @param[in,out] mac_len MAC buffer capacity on input, MAC length on success.
 * @return true on success, otherwise false.
 */
bool Crypto_Aes_Cmac_Calculate(const uint8_t *key, uint32_t key_len,
                                         const uint8_t *input, uint32_t input_len,
                                         uint8_t *mac, uint32_t *mac_len);

/**
 * @brief Calculates HMAC-SHA256 over a byte buffer.
 * @details Uses OpenSSL EVP_MAC with SHA-256 digest.
 * @param[in] key HMAC key bytes.
 * @param[in] key_len HMAC key length in bytes.
 * @param[in] input Input bytes.
 * @param[in] input_len Input byte length.
 * @param[out] mac Destination MAC buffer.
 * @param[in,out] mac_len MAC buffer capacity on input, MAC length on success.
 * @return true on success, otherwise false.
 */
bool Crypto_Hmac_Sha256_Calculate(const uint8_t *key, uint32_t key_len,
                                            const uint8_t *input,
                                            uint32_t input_len, uint8_t *mac,
                                            uint32_t *mac_len);

/**
 * @brief Applies AES-CTR to a byte buffer.
 * @details AES-CTR uses the same operation for encryption and decryption.
 * @param[in] key AES key bytes.
 * @param[in] key_len AES key length in bytes.
 * @param[in] iv Initial 16-byte counter block.
 * @param[in] input Input bytes.
 * @param[in] input_len Input byte length.
 * @param[out] output Destination output buffer.
 * @param[in] output_size Destination output capacity in bytes.
 * @param[out] actual_size Number of bytes written.
 * @return true on success, otherwise false.
 */
bool Crypto_Aes_Ctr_Crypt(const uint8_t *key, uint32_t key_len,
                                    const uint8_t iv[AES_CTR_IV_SIZE],
                                    const uint8_t *input, uint32_t input_len,
                                    uint8_t *output, uint32_t output_size,
                                    uint32_t *actual_size);

/**
 * @brief Encrypts or decrypts AES-CBC data without padding.
 * @param[in] key AES key bytes.
 * @param[in] key_len AES key length in bytes.
 * @param[in] iv Initial 16-byte chaining value.
 * @param[in] input Input bytes; length must be a multiple of 16 bytes.
 * @param[in] input_len Input byte length.
 * @param[in] decrypt Non-zero selects decryption; zero selects encryption.
 * @param[out] output Destination output buffer.
 * @param[in] output_size Destination output capacity in bytes.
 * @param[out] actual_size Number of bytes written.
 * @return true on success, otherwise false.
 */
bool Crypto_Aes_Cbc_Crypt(const uint8_t *key, uint32_t key_len,
                                    const uint8_t iv[AES_BLOCK_SIZE],
                                    const uint8_t *input, uint32_t input_len,
                                    bool decrypt, uint8_t *output,
                                    uint32_t output_size,
                                    uint32_t *actual_size);

/**
 * @brief Encrypts or decrypts AES-ECB data without padding.
 * @param[in] key AES key bytes.
 * @param[in] key_len AES key length in bytes.
 * @param[in] input Input bytes; length must be a multiple of 16 bytes.
 * @param[in] input_len Input byte length.
 * @param[in] decrypt Non-zero selects decryption; zero selects encryption.
 * @param[out] output Destination output buffer.
 * @param[in] output_size Destination output capacity in bytes.
 * @param[out] actual_size Number of bytes written.
 * @return true on success, otherwise false.
 */
bool Crypto_Aes_Ecb_Crypt(const uint8_t *key, uint32_t key_len,
                                    const uint8_t *input, uint32_t input_len,
                                    bool decrypt, uint8_t *output,
                                    uint32_t output_size,
                                    uint32_t *actual_size);

#ifdef __cplusplus
}
#endif

#endif
