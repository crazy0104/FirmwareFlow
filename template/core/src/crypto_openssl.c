#include "crypto_openssl.h"

#include <openssl/core_names.h>
#include <openssl/ec.h>
#include <openssl/err.h>
#include <openssl/evp.h>
#include <openssl/macros.h>
#include <openssl/param_build.h>
#include <openssl/pem.h>
#include <openssl/rsa.h>

#include <limits.h>
#include <stddef.h>
#include <string.h>

#define CRYPTO_OPENSSL_ECDSA_P256_DER_MAX_SIZE (72U)
#define CRYPTO_OPENSSL_GROUP_NAME_SIZE          (32U)

typedef enum
{
  CRYPTO_OPENSSL_KEY_PUBLIC,
  CRYPTO_OPENSSL_KEY_PRIVATE
} CryptoOpensslKeyKindType;

static size_t crypto_openssl_modulus_size(uint32_t i_bits)
{
  return (size_t)((i_bits + 7U) / 8U);
}

static BIGNUM *crypto_openssl_bn_from_bytes(const uint8_t *i_bytes,
                                            size_t i_size)
{
  if ((i_bytes == NULL) || (i_size == 0U)) {
    return NULL;
  }

  return BN_bin2bn(i_bytes, (int)i_size, NULL);
}

static int crypto_openssl_push_bn(OSSL_PARAM_BLD *io_builder,
                                  const char *i_name, BIGNUM *i_value)
{
  if ((io_builder == NULL) || (i_name == NULL) || (i_value == NULL)) {
    return 0;
  }

  return OSSL_PARAM_BLD_push_BN(io_builder, i_name, i_value);
}

static EVP_PKEY *crypto_openssl_build_key(
    CryptoOpensslKeyKindType i_kind, const rsa_pk_t *i_public_key,
    const rsa_sk_t *i_private_key)
{
  EVP_PKEY_CTX *context = NULL;
  EVP_PKEY *key = NULL;
  OSSL_PARAM_BLD *builder = NULL;
  OSSL_PARAM *params = NULL;
  BIGNUM *n = NULL;
  BIGNUM *e = NULL;
  BIGNUM *d = NULL;
  BIGNUM *p = NULL;
  BIGNUM *q = NULL;
  BIGNUM *dmp1 = NULL;
  BIGNUM *dmq1 = NULL;
  BIGNUM *iqmp = NULL;
  size_t modulus_size = 0U;
  size_t prime_size = 0U;
  int ok = 0;

  if ((i_kind == CRYPTO_OPENSSL_KEY_PUBLIC) && (i_public_key == NULL)) {
    return NULL;
  }
  if ((i_kind == CRYPTO_OPENSSL_KEY_PRIVATE) && (i_private_key == NULL)) {
    return NULL;
  }

  modulus_size = crypto_openssl_modulus_size(
      (i_kind == CRYPTO_OPENSSL_KEY_PRIVATE) ? i_private_key->bits
                                             : i_public_key->bits);
  prime_size = (modulus_size + 1U) / 2U;
  if ((modulus_size == 0U) || (modulus_size > RSA_MAX_MODULUS_LEN) ||
      (prime_size > RSA_MAX_PRIME_LEN)) {
    return NULL;
  }

  if (i_kind == CRYPTO_OPENSSL_KEY_PRIVATE) {
    n = crypto_openssl_bn_from_bytes(i_private_key->modulus,
                                     sizeof(i_private_key->modulus));
    e = crypto_openssl_bn_from_bytes(i_private_key->public_exponet,
                                     sizeof(i_private_key->public_exponet));
    d = crypto_openssl_bn_from_bytes(i_private_key->exponent,
                                     sizeof(i_private_key->exponent));
    p = crypto_openssl_bn_from_bytes(i_private_key->prime1,
                                     sizeof(i_private_key->prime1));
    q = crypto_openssl_bn_from_bytes(i_private_key->prime2,
                                     sizeof(i_private_key->prime2));
    dmp1 = crypto_openssl_bn_from_bytes(i_private_key->prime_exponent1,
                                        sizeof(i_private_key->prime_exponent1));
    dmq1 = crypto_openssl_bn_from_bytes(i_private_key->prime_exponent2,
                                        sizeof(i_private_key->prime_exponent2));
    iqmp = crypto_openssl_bn_from_bytes(i_private_key->coefficient,
                                        sizeof(i_private_key->coefficient));
  } else {
    n = crypto_openssl_bn_from_bytes(i_public_key->modulus,
                                     sizeof(i_public_key->modulus));
    e = crypto_openssl_bn_from_bytes(i_public_key->exponent,
                                     sizeof(i_public_key->exponent));
  }

  builder = OSSL_PARAM_BLD_new();
  if ((builder == NULL) || (n == NULL) || (e == NULL)) {
    goto done;
  }

  ok = crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_N, n) &&
       crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_E, e);
  if (ok != 0 && i_kind == CRYPTO_OPENSSL_KEY_PRIVATE) {
    ok = (d != NULL) && (p != NULL) && (q != NULL) && (dmp1 != NULL) &&
         (dmq1 != NULL) && (iqmp != NULL) &&
         crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_D, d) &&
         crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_FACTOR1, p) &&
         crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_FACTOR2, q) &&
         crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_EXPONENT1,
                                dmp1) &&
         crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_EXPONENT2,
                                dmq1) &&
         crypto_openssl_push_bn(builder, OSSL_PKEY_PARAM_RSA_COEFFICIENT1,
                                iqmp);
  }
  if (ok == 0) {
    goto done;
  }

  params = OSSL_PARAM_BLD_to_param(builder);
  context = EVP_PKEY_CTX_new_from_name(NULL, "RSA", NULL);
  if ((params == NULL) || (context == NULL) ||
      (EVP_PKEY_fromdata_init(context) <= 0)) {
    goto done;
  }
  if (EVP_PKEY_fromdata(context, &key,
                        (i_kind == CRYPTO_OPENSSL_KEY_PRIVATE)
                            ? EVP_PKEY_KEYPAIR
                            : EVP_PKEY_PUBLIC_KEY,
                        params) <= 0) {
    EVP_PKEY_free(key);
    key = NULL;
  }

done:
  EVP_PKEY_CTX_free(context);
  OSSL_PARAM_free(params);
  OSSL_PARAM_BLD_free(builder);
  BN_free(n);
  BN_free(e);
  BN_free(d);
  BN_free(p);
  BN_free(q);
  BN_free(dmp1);
  BN_free(dmq1);
  BN_free(iqmp);
  return key;
}

static bool crypto_openssl_finish_result(int i_result)
{
  if (i_result > 0) {
    return true;
  }

  ERR_clear_error();
  return false;
}

static const EVP_CIPHER *crypto_openssl_aes_ctr_cipher(uint32_t i_key_len)
{
  switch (i_key_len) {
  case 16U:
    return EVP_aes_128_ctr();
  case 24U:
    return EVP_aes_192_ctr();
  case 32U:
    return EVP_aes_256_ctr();
  default:
    return NULL;
  }
}

static const EVP_CIPHER *crypto_openssl_aes_cbc_cipher(uint32_t i_key_len)
{
  switch (i_key_len) {
  case 16U:
    return EVP_aes_128_cbc();
  case 24U:
    return EVP_aes_192_cbc();
  case 32U:
    return EVP_aes_256_cbc();
  default:
    return NULL;
  }
}

static const EVP_CIPHER *crypto_openssl_aes_ecb_cipher(uint32_t i_key_len)
{
  switch (i_key_len) {
  case 16U:
    return EVP_aes_128_ecb();
  case 24U:
    return EVP_aes_192_ecb();
  case 32U:
    return EVP_aes_256_ecb();
  default:
    return NULL;
  }
}

static const char *crypto_openssl_aes_cmac_cipher_name(uint32_t i_key_len)
{
  switch (i_key_len) {
  case 16U:
    return "AES-128-CBC";
  case 24U:
    return "AES-192-CBC";
  case 32U:
    return "AES-256-CBC";
  default:
    return NULL;
  }
}

static bool crypto_openssl_mac_calculate(const char *i_mac_name,
                                                   const OSSL_PARAM *i_params,
                                                   const uint8_t *i_key,
                                                   uint32_t i_key_len,
                                                   const uint8_t *i_input,
                                                   uint32_t i_input_len,
                                                   uint8_t *o_mac,
                                                   uint32_t *io_mac_len)
{
  EVP_MAC *mac = NULL;
  EVP_MAC_CTX *context = NULL;
  size_t output_length = 0U;
  bool status = false;

  if ((i_mac_name == NULL) || (i_key == NULL) || (i_key_len == 0U) ||
      ((i_input == NULL) && (i_input_len > 0U)) || (o_mac == NULL) ||
      (io_mac_len == NULL)) {
    return false;
  }

  mac = EVP_MAC_fetch(NULL, i_mac_name, NULL);
  context = (mac == NULL) ? NULL : EVP_MAC_CTX_new(mac);
  output_length = (size_t)*io_mac_len;
  if ((context != NULL) &&
      (EVP_MAC_init(context, i_key, (size_t)i_key_len, i_params) > 0) &&
      (EVP_MAC_update(context, i_input, (size_t)i_input_len) > 0) &&
      (EVP_MAC_final(context, o_mac, &output_length, output_length) > 0) &&
      (output_length <= (size_t)UINT_MAX)) {
    *io_mac_len = (uint32_t)output_length;
    status = true;
  } else {
    ERR_clear_error();
  }

  EVP_MAC_CTX_free(context);
  EVP_MAC_free(mac);
  return status;
}

void Crypto_Sha256_Init(Crypto_Sha256_Context *ctx)
{
  if (ctx == NULL) {
    return;
  }

  ctx->ctx = EVP_MD_CTX_new();
  if (ctx->ctx != NULL) {
    if (EVP_DigestInit_ex((EVP_MD_CTX *)ctx->ctx, EVP_sha256(), NULL) <= 0) {
      EVP_MD_CTX_free((EVP_MD_CTX *)ctx->ctx);
      ctx->ctx = NULL;
    }
  }
}

bool Crypto_Sha256_Update(Crypto_Sha256_Context *ctx,
                                    const uint8_t *input, uint32_t ilen)
{
  if ((ctx == NULL) || (ctx->ctx == NULL) ||
      ((input == NULL) && (ilen > 0U))) {
    return false;
  }
  if (ilen == 0U) {
    return true;
  }

  return crypto_openssl_finish_result(
      EVP_DigestUpdate((EVP_MD_CTX *)ctx->ctx, input, (size_t)ilen));
}

bool Crypto_Sha256_Final(uint8_t digest[SHA256_DIGEST_SIZE],
                                   Crypto_Sha256_Context *ctx)
{
  unsigned int digest_length = 0U;
  int result = 0;

  if ((ctx == NULL) || (ctx->ctx == NULL) || (digest == NULL)) {
    return false;
  }

  result = EVP_DigestFinal_ex((EVP_MD_CTX *)ctx->ctx, digest, &digest_length);
  EVP_MD_CTX_free((EVP_MD_CTX *)ctx->ctx);
  ctx->ctx = NULL;
  if ((result <= 0) || (digest_length != SHA256_DIGEST_SIZE)) {
    ERR_clear_error();
    return false;
  }

  return true;
}

bool Crypto_Sha256_Calculate(const uint8_t *input, uint32_t ilen,
                                       uint8_t digest[SHA256_DIGEST_SIZE])
{
  Crypto_Sha256_Context context;

  memset(&context, 0, sizeof(context));
  Crypto_Sha256_Init(&context);
  if (Crypto_Sha256_Update(&context, input, ilen) != true) {
    if (context.ctx != NULL) {
      EVP_MD_CTX_free((EVP_MD_CTX *)context.ctx);
    }
    return false;
  }

  return Crypto_Sha256_Final(digest, &context);
}

bool Crypto_Sha256_Calculate_Combine(
    const uint8_t *input, uint32_t ilen, const uint8_t *addr_info,
    uint8_t digest[SHA256_DIGEST_SIZE])
{
  Crypto_Sha256_Context context;

  memset(&context, 0, sizeof(context));
  if (addr_info == NULL) {
    return false;
  }

  Crypto_Sha256_Init(&context);
  if ((Crypto_Sha256_Update(&context, addr_info, 8U) != true) ||
      (Crypto_Sha256_Update(&context, input, ilen) != true)) {
    if (context.ctx != NULL) {
      EVP_MD_CTX_free((EVP_MD_CTX *)context.ctx);
    }
    return false;
  }

  return Crypto_Sha256_Final(digest, &context);
}

static bool crypto_openssl_public_encrypt(uint8_t *out,
                                                    uint32_t *out_len,
                                                    const uint8_t *in,
                                                    uint32_t in_len,
                                                    const rsa_pk_t *pk)
{
  EVP_PKEY *key = NULL;
  EVP_PKEY_CTX *context = NULL;
  size_t output_length = 0U;
  bool status = false;

  if ((out == NULL) || (out_len == NULL) || ((in == NULL) && (in_len > 0U)) ||
      (pk == NULL)) {
    return false;
  }

  output_length = (size_t)*out_len;
  key = crypto_openssl_build_key(CRYPTO_OPENSSL_KEY_PUBLIC, pk, NULL);
  context = (key != NULL) ? EVP_PKEY_CTX_new(key, NULL) : NULL;
  if ((context != NULL) && (EVP_PKEY_encrypt_init(context) > 0) &&
      (EVP_PKEY_CTX_set_rsa_padding(context, RSA_PKCS1_PADDING) > 0) &&
      (EVP_PKEY_encrypt(context, out, &output_length, in, (size_t)in_len) >
       0)) {
    *out_len = (uint32_t)output_length;
    status = true;
  }

  EVP_PKEY_CTX_free(context);
  EVP_PKEY_free(key);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

static bool crypto_openssl_private_decrypt(uint8_t *out,
                                                     uint32_t *out_len,
                                                     const uint8_t *in,
                                                     uint32_t in_len,
                                                     const rsa_sk_t *sk)
{
  EVP_PKEY *key = NULL;
  EVP_PKEY_CTX *context = NULL;
  size_t output_length = 0U;
  bool status = false;

  if ((out == NULL) || (out_len == NULL) || ((in == NULL) && (in_len > 0U)) ||
      (sk == NULL)) {
    return false;
  }

  output_length = (size_t)*out_len;
  key = crypto_openssl_build_key(CRYPTO_OPENSSL_KEY_PRIVATE, NULL, sk);
  context = (key != NULL) ? EVP_PKEY_CTX_new(key, NULL) : NULL;
  if ((context != NULL) && (EVP_PKEY_decrypt_init(context) > 0) &&
      (EVP_PKEY_CTX_set_rsa_padding(context, RSA_PKCS1_PADDING) > 0) &&
      (EVP_PKEY_decrypt(context, out, &output_length, in, (size_t)in_len) >
       0)) {
    *out_len = (uint32_t)output_length;
    status = true;
  }

  EVP_PKEY_CTX_free(context);
  EVP_PKEY_free(key);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

static bool crypto_openssl_private_sign(uint8_t *out, uint32_t *out_len,
                                                  const uint8_t *in,
                                                  uint32_t in_len,
                                                  const rsa_sk_t *sk,
                                                  int padding,
                                                  const EVP_MD *md)
{
  EVP_PKEY *key = NULL;
  EVP_PKEY_CTX *context = NULL;
  size_t output_length = 0U;
  bool status = false;

  if ((out == NULL) || (out_len == NULL) || ((in == NULL) && (in_len > 0U)) ||
      (sk == NULL)) {
    return false;
  }

  output_length = (size_t)*out_len;
  key = crypto_openssl_build_key(CRYPTO_OPENSSL_KEY_PRIVATE, NULL, sk);
  context = (key != NULL) ? EVP_PKEY_CTX_new(key, NULL) : NULL;
  if ((context != NULL) && (EVP_PKEY_sign_init(context) > 0) &&
      (EVP_PKEY_CTX_set_rsa_padding(context, padding) > 0) &&
      ((md == NULL) || (EVP_PKEY_CTX_set_signature_md(context, md) > 0)) &&
      ((padding != RSA_PKCS1_PSS_PADDING) ||
       ((EVP_PKEY_CTX_set_rsa_mgf1_md(context, EVP_sha256()) > 0) &&
        (EVP_PKEY_CTX_set_rsa_pss_saltlen(context,
                                          RSA_PSS_SALTLEN_DIGEST) > 0))) &&
      (EVP_PKEY_sign(context, out, &output_length, in, (size_t)in_len) > 0)) {
    *out_len = (uint32_t)output_length;
    status = true;
  }

  EVP_PKEY_CTX_free(context);
  EVP_PKEY_free(key);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

static bool crypto_openssl_public_recover(uint8_t *out,
                                                    uint32_t *out_len,
                                                    const uint8_t *in,
                                                    uint32_t in_len,
                                                    const rsa_pk_t *pk)
{
  EVP_PKEY *key = NULL;
  EVP_PKEY_CTX *context = NULL;
  size_t output_length = 0U;
  bool status = false;

  if ((out == NULL) || (out_len == NULL) || ((in == NULL) && (in_len > 0U)) ||
      (pk == NULL)) {
    return false;
  }

  output_length = (size_t)*out_len;
  key = crypto_openssl_build_key(CRYPTO_OPENSSL_KEY_PUBLIC, pk, NULL);
  context = (key != NULL) ? EVP_PKEY_CTX_new(key, NULL) : NULL;
  if ((context != NULL) && (EVP_PKEY_verify_recover_init(context) > 0) &&
      (EVP_PKEY_CTX_set_rsa_padding(context, RSA_PKCS1_PADDING) > 0) &&
      (EVP_PKEY_verify_recover(context, out, &output_length, in,
                               (size_t)in_len) > 0)) {
    *out_len = (uint32_t)output_length;
    status = true;
  }

  EVP_PKEY_CTX_free(context);
  EVP_PKEY_free(key);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

static bool crypto_openssl_public_verify(const uint8_t *sig, uint32_t sig_len,
                                                  const uint8_t *msg_hash,
                                                  uint32_t hash_len,
                                                  const rsa_pk_t *pk,
                                                  int padding,
                                                  const EVP_MD *md)
{
  EVP_PKEY *key = NULL;
  EVP_PKEY_CTX *context = NULL;
  bool status = false;

  if ((sig == NULL) || (sig_len == 0U) || (msg_hash == NULL) ||
      (pk == NULL)) {
    return false;
  }

  key = crypto_openssl_build_key(CRYPTO_OPENSSL_KEY_PUBLIC, pk, NULL);
  context = (key != NULL) ? EVP_PKEY_CTX_new(key, NULL) : NULL;
  if ((context != NULL) && (EVP_PKEY_verify_init(context) > 0) &&
      (EVP_PKEY_CTX_set_rsa_padding(context, padding) > 0) &&
      ((md == NULL) || (EVP_PKEY_CTX_set_signature_md(context, md) > 0)) &&
      ((padding != RSA_PKCS1_PSS_PADDING) ||
       ((EVP_PKEY_CTX_set_rsa_mgf1_md(context, EVP_sha256()) > 0) &&
        (EVP_PKEY_CTX_set_rsa_pss_saltlen(context,
                                          RSA_PSS_SALTLEN_DIGEST) > 0))) &&
      (EVP_PKEY_verify(context, sig, (size_t)sig_len, msg_hash,
                       (size_t)hash_len) > 0)) {
    status = true;
  }

  EVP_PKEY_CTX_free(context);
  EVP_PKEY_free(key);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

bool Crypto_Rsa_PublicEncrypt(uint8_t *out, uint32_t *out_len,
                                        const uint8_t *in, uint32_t in_len,
                                        const rsa_pk_t *pk)
{
  return crypto_openssl_public_encrypt(out, out_len, in, in_len, pk);
}

bool Crypto_Rsa_PublicDecrypt(uint8_t *out, uint32_t *out_len,
                                        const uint8_t *in, uint32_t in_len,
                                        const rsa_pk_t *pk)
{
  return crypto_openssl_public_recover(out, out_len, in, in_len, pk);
}

bool Crypto_Rsa_PrivateEncrypt(uint8_t *out, uint32_t *out_len,
                                         const uint8_t *in, uint32_t in_len,
                                         const rsa_sk_t *sk)
{
  return crypto_openssl_private_sign(out, out_len, in, in_len, sk,
                                     RSA_PKCS1_PADDING, NULL);
}

bool Crypto_Rsa_PrivateDecrypt(uint8_t *out, uint32_t *out_len,
                                         const uint8_t *in, uint32_t in_len,
                                         const rsa_sk_t *sk)
{
  return crypto_openssl_private_decrypt(out, out_len, in, in_len, sk);
}

bool Crypto_Rsa_Rsassa_Pkcs1_v15_Sign(
    uint8_t *sig, uint32_t *sig_len, const uint8_t *msg_hash, uint32_t hash_len,
    const rsa_sk_t *sk)
{
  if (hash_len != SHA256_DIGEST_SIZE) {
    return false;
  }

  return crypto_openssl_private_sign(sig, sig_len, msg_hash, hash_len, sk,
                                     RSA_PKCS1_PADDING, EVP_sha256());
}

bool Crypto_Rsa_Rsassa_Pss_Sign(uint8_t *sig, uint32_t *sig_len,
                                          const uint8_t *msg_hash,
                                          uint32_t hash_len,
                                          const rsa_sk_t *sk)
{
  if (hash_len != SHA256_DIGEST_SIZE) {
    return false;
  }

  return crypto_openssl_private_sign(sig, sig_len, msg_hash, hash_len, sk,
                                     RSA_PKCS1_PSS_PADDING, EVP_sha256());
}

bool Crypto_Rsa_Rsassa_Pkcs1_v15_Verify(
    const uint8_t *sig, uint32_t sig_len, const uint8_t *msg_hash,
    uint32_t hash_len, const rsa_pk_t *pk)
{
  if (hash_len != SHA256_DIGEST_SIZE) {
    return false;
  }

  return crypto_openssl_public_verify(sig, sig_len, msg_hash, hash_len, pk,
                                      RSA_PKCS1_PADDING, EVP_sha256());
}

bool Crypto_Rsa_Rsassa_Pss_Verify(const uint8_t *sig, uint32_t sig_len,
                                            const uint8_t *msg_hash,
                                            uint32_t hash_len,
                                            const rsa_pk_t *pk)
{
  if (hash_len != SHA256_DIGEST_SIZE) {
    return false;
  }

  return crypto_openssl_public_verify(sig, sig_len, msg_hash, hash_len, pk,
                                      RSA_PKCS1_PSS_PADDING, EVP_sha256());
}

bool Crypto_Aes_Cmac_Calculate(const uint8_t *key, uint32_t key_len,
                                         const uint8_t *input, uint32_t input_len,
                                         uint8_t *mac, uint32_t *mac_len)
{
  const char *cipher_name = crypto_openssl_aes_cmac_cipher_name(key_len);
  OSSL_PARAM params[2];

  if (cipher_name == NULL) {
    return false;
  }

  params[0] = OSSL_PARAM_construct_utf8_string(OSSL_MAC_PARAM_CIPHER,
                                               (char *)cipher_name, 0U);
  params[1] = OSSL_PARAM_construct_end();
  return crypto_openssl_mac_calculate("CMAC", params, key, key_len, input,
                                      input_len, mac, mac_len);
}

bool Crypto_Hmac_Sha256_Calculate(const uint8_t *key, uint32_t key_len,
                                            const uint8_t *input,
                                            uint32_t input_len, uint8_t *mac,
                                            uint32_t *mac_len)
{
  char digest_name[] = "SHA256";
  OSSL_PARAM params[2];

  params[0] = OSSL_PARAM_construct_utf8_string(OSSL_MAC_PARAM_DIGEST,
                                               digest_name, 0U);
  params[1] = OSSL_PARAM_construct_end();
  return crypto_openssl_mac_calculate("HMAC", params, key, key_len, input,
                                      input_len, mac, mac_len);
}

bool Crypto_Aes_Ctr_Crypt(const uint8_t *key, uint32_t key_len,
                                    const uint8_t iv[AES_CTR_IV_SIZE],
                                    const uint8_t *input, uint32_t input_len,
                                    uint8_t *output, uint32_t output_size,
                                    uint32_t *actual_size)
{
  const EVP_CIPHER *cipher = crypto_openssl_aes_ctr_cipher(key_len);
  EVP_CIPHER_CTX *context = NULL;
  uint32_t processed = 0U;
  uint32_t written = 0U;
  int chunk_output = 0;
  int final_output = 0;
  bool status = false;

  if ((cipher == NULL) || (key == NULL) || (iv == NULL) ||
      ((input == NULL) && (input_len > 0U)) || (output == NULL) ||
      (actual_size == NULL) || (output_size < input_len)) {
    return false;
  }

  context = EVP_CIPHER_CTX_new();
  if ((context == NULL) ||
      (EVP_EncryptInit_ex(context, cipher, NULL, key, iv) <= 0) ||
      (EVP_CIPHER_CTX_set_padding(context, 0) <= 0)) {
    goto done;
  }

  while (processed < input_len) {
    uint32_t remaining = input_len - processed;
    int chunk = (remaining > (uint32_t)INT_MAX) ? INT_MAX : (int)remaining;

    if (EVP_EncryptUpdate(context, output + written, &chunk_output,
                          input + processed, chunk) <= 0) {
      goto done;
    }
    processed += (uint32_t)chunk;
    written += (uint32_t)chunk_output;
  }

  if (EVP_EncryptFinal_ex(context, output + written, &final_output) <= 0) {
    goto done;
  }
  written += (uint32_t)final_output;
  *actual_size = written;
  status = true;

done:
  if (status != true) {
    ERR_clear_error();
  }
  EVP_CIPHER_CTX_free(context);
  return status;
}

static bool crypto_openssl_aes_block_crypt(
    const EVP_CIPHER *cipher, const uint8_t *key, const uint8_t *iv,
    const uint8_t *input, uint32_t input_len, bool decrypt, uint8_t *output,
    uint32_t output_size, uint32_t *actual_size)
{
  EVP_CIPHER_CTX *context = NULL;
  uint32_t processed = 0U;
  uint32_t written = 0U;
  int chunk_output = 0;
  int final_output = 0;
  bool status = false;

  if ((cipher == NULL) || (key == NULL) ||
      ((input == NULL) && (input_len > 0U)) || (output == NULL) ||
      (actual_size == NULL) || (output_size < input_len) ||
      ((input_len % AES_BLOCK_SIZE) != 0U)) {
    return false;
  }

  context = EVP_CIPHER_CTX_new();
  if ((context == NULL) ||
      (EVP_CipherInit_ex(context, cipher, NULL, key, iv,
                         (decrypt != false) ? 0 : 1) <= 0) ||
      (EVP_CIPHER_CTX_set_padding(context, 0) <= 0)) {
    goto done;
  }

  while (processed < input_len) {
    uint32_t remaining = input_len - processed;
    int chunk = (remaining > (uint32_t)INT_MAX) ? INT_MAX : (int)remaining;

    if (EVP_CipherUpdate(context, output + written, &chunk_output,
                         input + processed, chunk) <= 0) {
      goto done;
    }
    processed += (uint32_t)chunk;
    written += (uint32_t)chunk_output;
  }

  if (EVP_CipherFinal_ex(context, output + written, &final_output) <= 0) {
    goto done;
  }
  written += (uint32_t)final_output;
  *actual_size = written;
  status = true;

done:
  if (status != true) {
    ERR_clear_error();
  }
  EVP_CIPHER_CTX_free(context);
  return status;
}

bool Crypto_Aes_Cbc_Crypt(const uint8_t *key, uint32_t key_len,
                                    const uint8_t iv[AES_BLOCK_SIZE],
                                    const uint8_t *input, uint32_t input_len,
                                    bool decrypt, uint8_t *output,
                                    uint32_t output_size,
                                    uint32_t *actual_size)
{
  if (iv == NULL) {
    return false;
  }
  return crypto_openssl_aes_block_crypt(
      crypto_openssl_aes_cbc_cipher(key_len), key, iv, input, input_len,
      decrypt, output, output_size, actual_size);
}

bool Crypto_Aes_Ecb_Crypt(const uint8_t *key, uint32_t key_len,
                                    const uint8_t *input, uint32_t input_len,
                                    bool decrypt, uint8_t *output,
                                    uint32_t output_size,
                                    uint32_t *actual_size)
{
  return crypto_openssl_aes_block_crypt(
      crypto_openssl_aes_ecb_cipher(key_len), key, NULL, input, input_len,
      decrypt, output, output_size, actual_size);
}

static bool crypto_openssl_store_bn_right_aligned(const BIGNUM *i_bn,
                                                  uint8_t *o_destination,
                                                  size_t i_destination_size)
{
  int length = 0;

  if ((i_bn == NULL) || (o_destination == NULL)) {
    return false;
  }
  length = BN_num_bytes(i_bn);
  if ((length <= 0) || ((size_t)length > i_destination_size)) {
    return false;
  }

  memset(o_destination, 0, i_destination_size);
  return BN_bn2binpad(i_bn, o_destination + i_destination_size - (size_t)length,
                      length) == length;
}

static bool crypto_openssl_bn_param(const EVP_PKEY *i_key, const char *i_name,
                                    uint8_t *o_destination,
                                    size_t i_destination_size)
{
  BIGNUM *value = NULL;
  bool status = false;

  if ((i_key == NULL) || (i_name == NULL) || (o_destination == NULL)) {
    return false;
  }
  if (EVP_PKEY_get_bn_param(i_key, i_name, &value) > 0) {
    status =
        crypto_openssl_store_bn_right_aligned(value, o_destination,
                                              i_destination_size);
  }
  BN_free(value);
  return status;
}

static EVP_PKEY *crypto_openssl_read_key_file(const char *i_path,
                                              bool i_private)
{
  BIO *bio = NULL;
  EVP_PKEY *key = NULL;

  if (i_path == NULL) {
    return NULL;
  }

  bio = BIO_new_file(i_path, "rb");
  if (bio == NULL) {
    return NULL;
  }
  key = (i_private != false)
            ? PEM_read_bio_PrivateKey(bio, NULL, NULL, NULL)
            : PEM_read_bio_PUBKEY(bio, NULL, NULL, NULL);
  if ((key == NULL) && (BIO_reset(bio) >= 0)) {
    ERR_clear_error();
    key = (i_private != false) ? d2i_PrivateKey_bio(bio, NULL)
                               : d2i_PUBKEY_bio(bio, NULL);
  }
  BIO_free(bio);

  if (key == NULL) {
    ERR_clear_error();
  }
  return key;
}

static EVP_PKEY *crypto_openssl_read_rsa_key_file(const char *i_path,
                                                  bool i_private)
{
  EVP_PKEY *key = crypto_openssl_read_key_file(i_path, i_private);

  if ((key != NULL) && (EVP_PKEY_is_a(key, "RSA") <= 0)) {
    EVP_PKEY_free(key);
    key = NULL;
  }
  if (key == NULL) {
    ERR_clear_error();
  }
  return key;
}

static bool crypto_openssl_is_p256_group(const char *i_group_name)
{
  if (i_group_name == NULL) {
    return false;
  }
  return (strcmp(i_group_name, "prime256v1") == 0) ||
         (strcmp(i_group_name, "secp256r1") == 0) ||
         (strcmp(i_group_name, "P-256") == 0);
}

static EVP_PKEY *crypto_openssl_read_p256_private_key(const char *i_path)
{
  EVP_PKEY *key = crypto_openssl_read_key_file(i_path, true);
  char group_name[CRYPTO_OPENSSL_GROUP_NAME_SIZE];
  size_t group_name_length = 0U;

  memset(group_name, 0, sizeof(group_name));
  if ((key == NULL) || (EVP_PKEY_is_a(key, "EC") <= 0) ||
      (EVP_PKEY_get_utf8_string_param(
           key, OSSL_PKEY_PARAM_GROUP_NAME, group_name, sizeof(group_name),
           &group_name_length) <= 0) ||
      (group_name_length == 0U) ||
      !crypto_openssl_is_p256_group(group_name)) {
    EVP_PKEY_free(key);
    key = NULL;
  }
  if (key == NULL) {
    ERR_clear_error();
  }
  return key;
}

bool Crypto_Rsa_LoadPublicKey(const char *path, rsa_pk_t *key)
{
  EVP_PKEY *pkey = NULL;
  int bits = 0;
  bool status = false;

  if ((path == NULL) || (key == NULL)) {
    return false;
  }

  pkey = crypto_openssl_read_rsa_key_file(path, false);
  if (pkey != NULL) {
    bits = EVP_PKEY_get_bits(pkey);
    status = (bits >= (int)RSA_MIN_MODULUS_BITS) &&
             (bits <= (int)RSA_MAX_MODULUS_BITS) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_N, key->modulus,
                                     sizeof(key->modulus)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_E, key->exponent,
                                     sizeof(key->exponent));
    if (status == true) {
      key->bits = (uint32_t)bits;
    }
  }
  EVP_PKEY_free(pkey);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

bool Crypto_Rsa_LoadPrivateKey(const char *path, rsa_sk_t *key)
{
  EVP_PKEY *pkey = NULL;
  int bits = 0;
  bool status = false;

  if ((path == NULL) || (key == NULL)) {
    return false;
  }

  pkey = crypto_openssl_read_rsa_key_file(path, true);
  if (pkey != NULL) {
    bits = EVP_PKEY_get_bits(pkey);
    status = (bits >= (int)RSA_MIN_MODULUS_BITS) &&
             (bits <= (int)RSA_MAX_MODULUS_BITS) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_N, key->modulus,
                                     sizeof(key->modulus)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_E,
                                     key->public_exponet,
                                     sizeof(key->public_exponet)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_D, key->exponent,
                                     sizeof(key->exponent)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_FACTOR1,
                                     key->prime1, sizeof(key->prime1)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_FACTOR2,
                                     key->prime2, sizeof(key->prime2)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_EXPONENT1,
                                     key->prime_exponent1,
                                     sizeof(key->prime_exponent1)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_EXPONENT2,
                                     key->prime_exponent2,
                                     sizeof(key->prime_exponent2)) &&
             crypto_openssl_bn_param(pkey, OSSL_PKEY_PARAM_RSA_COEFFICIENT1,
                                     key->coefficient,
                                     sizeof(key->coefficient));
    if (status == true) {
      key->bits = (uint32_t)bits;
    }
  }
  EVP_PKEY_free(pkey);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}

bool Crypto_Ecdsa_P256_SignRaw(uint8_t *signature,
                               uint32_t *signature_length,
                               const uint8_t *msg_hash,
                               uint32_t hash_length,
                               const char *private_key_path)
{
  EVP_PKEY *key = NULL;
  EVP_PKEY_CTX *context = NULL;
  ECDSA_SIG *decoded_signature = NULL;
  const BIGNUM *r = NULL;
  const BIGNUM *s = NULL;
  const unsigned char *cursor = NULL;
  uint8_t der_signature[CRYPTO_OPENSSL_ECDSA_P256_DER_MAX_SIZE];
  size_t der_signature_length = sizeof(der_signature);
  bool status = false;

  if ((signature == NULL) || (signature_length == NULL) ||
      (msg_hash == NULL) || (private_key_path == NULL) ||
      (hash_length != SHA256_DIGEST_SIZE) ||
      (*signature_length < ECDSA_P256_RAW_SIGNATURE_SIZE)) {
    return false;
  }

  key = crypto_openssl_read_p256_private_key(private_key_path);
  context = (key != NULL) ? EVP_PKEY_CTX_new(key, NULL) : NULL;
  if ((context == NULL) || (EVP_PKEY_sign_init(context) <= 0) ||
      (EVP_PKEY_CTX_set_signature_md(context, EVP_sha256()) <= 0) ||
      (EVP_PKEY_sign(context, der_signature, &der_signature_length, msg_hash,
                     (size_t)hash_length) <= 0)) {
    goto done;
  }

  cursor = der_signature;
  decoded_signature =
      d2i_ECDSA_SIG(NULL, &cursor, (long)der_signature_length);
  if ((decoded_signature == NULL) ||
      (cursor != der_signature + der_signature_length)) {
    goto done;
  }
  ECDSA_SIG_get0(decoded_signature, &r, &s);
  if (!crypto_openssl_store_bn_right_aligned(
          r, signature, ECDSA_P256_COMPONENT_SIZE) ||
      !crypto_openssl_store_bn_right_aligned(
          s, signature + ECDSA_P256_COMPONENT_SIZE,
          ECDSA_P256_COMPONENT_SIZE)) {
    goto done;
  }

  *signature_length = ECDSA_P256_RAW_SIGNATURE_SIZE;
  status = true;

done:
  ECDSA_SIG_free(decoded_signature);
  EVP_PKEY_CTX_free(context);
  EVP_PKEY_free(key);
  if (status != true) {
    ERR_clear_error();
  }
  return status;
}
