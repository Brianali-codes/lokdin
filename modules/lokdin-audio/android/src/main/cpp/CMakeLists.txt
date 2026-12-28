cmake_minimum_required(VERSION 3.22.1)
project("lokdin_audio")

find_package(oboe REQUIRED CONFIG)

add_library(lokdin_audio SHARED
    LokdinDspEngine.cpp
    LokdinJniBridge.cpp
)

target_link_libraries(lokdin_audio
    oboe::oboe
    log
)