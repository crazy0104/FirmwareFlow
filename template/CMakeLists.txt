cmake_minimum_required(VERSION 3.16)

project(template_project
    VERSION 1.0.0
    LANGUAGES C
)

set(OPENSSL_USE_STATIC_LIBS TRUE)
find_package(OpenSSL 3.0 REQUIRED COMPONENTS Crypto)

configure_file(
    "${CMAKE_CURRENT_SOURCE_DIR}/core/include/tool_firmware_editor_version.h.in"
    "${CMAKE_CURRENT_BINARY_DIR}/generated/tool_firmware_editor_version.h"
    @ONLY
)

add_library(tool_firmware_editor_core STATIC
    core/src/tool_firmware_editor_api.c
    core/src/tool_firmware_editor_core.c
    core/src/crypto_support.c
    core/src/crypto_openssl.c
    core/src/platform_port.c
)

target_compile_features(tool_firmware_editor_core PUBLIC c_std_99)
target_compile_definitions(tool_firmware_editor_core PUBLIC TOOL_FIRMWARE_EDITOR_STATIC)
target_include_directories(tool_firmware_editor_core
    PUBLIC
        "${CMAKE_CURRENT_SOURCE_DIR}/core/include"
        "${CMAKE_CURRENT_BINARY_DIR}/generated"
)
target_link_libraries(tool_firmware_editor_core PRIVATE OpenSSL::Crypto)

if(WIN32)
    target_link_libraries(tool_firmware_editor_core PRIVATE ws2_32 crypt32 bcrypt)
endif()

add_executable(template_project
    src/main.c
)

target_compile_features(template_project PRIVATE c_std_99)

target_include_directories(template_project
    PRIVATE
        "${CMAKE_CURRENT_SOURCE_DIR}/core/include"
)

target_link_libraries(template_project PRIVATE tool_firmware_editor_core)
