#pragma once
enum { MBEDTLS_MD_SHA256 };
inline const EVP_MD* mbedtls_md_info_from_type(int) { return EVP_sha256(); }
inline int mbedtls_md_hmac(const EVP_MD* md, const uint8_t* key, size_t k, const uint8_t* in, size_t n, uint8_t* out) { return HMAC(md, key, k, in, n, out, nullptr) ? 0 : 1; }
