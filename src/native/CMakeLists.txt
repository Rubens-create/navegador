cmake_minimum_required(VERSION 3.15)
project(display_affinity)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Includes fornecidos pelo cmake-js
include_directories(${CMAKE_JS_INC})

# Obter diretório do node-addon-api dinamicamente via node
execute_process(
    COMMAND node -p "require('node-addon-api').include"
    WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
    OUTPUT_VARIABLE NODE_ADDON_API_DIR
    OUTPUT_STRIP_TRAILING_WHITESPACE
)

string(REPLACE "\"" "" NODE_ADDON_API_DIR "${NODE_ADDON_API_DIR}")
include_directories(${NODE_ADDON_API_DIR})

# Arquivos fonte
set(SOURCE_FILES
    display_affinity.cc
    display_affinity.h
)

# Criar biblioteca compartilhada (.node)
add_library(${PROJECT_NAME} SHARED ${SOURCE_FILES} ${CMAKE_JS_SRC})

# Desativar exceções C++ para o Node-API conforme convenção N-API
target_compile_definitions(${PROJECT_NAME} PRIVATE NAPI_DISABLE_CPP_EXCEPTIONS)

# Vincular com User32.lib para chamar SetWindowDisplayAffinity do Windows
if(WIN32)
    target_link_libraries(${PROJECT_NAME} PRIVATE ${CMAKE_JS_LIB} user32)
endif()

# Definir sufixo .node para o addon nativo do Node.js/Electron
set_target_properties(${PROJECT_NAME} PROPERTIES PREFIX "" SUFFIX ".node")
