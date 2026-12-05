# the bytecode compiler for this computer: -DQUICKJS=<folder>
cmake_minimum_required(VERSION 3.22)
project(qjsbc C)
add_subdirectory(${CMAKE_CURRENT_SOURCE_DIR}/../quickjs quickjs)
add_executable(qjsbc main.c)
target_link_libraries(qjsbc PRIVATE lupine_quickjs)
