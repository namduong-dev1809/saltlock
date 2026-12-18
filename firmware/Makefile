CXX ?= g++
CXXFLAGS ?= -O2 -Wall -Wextra -std=c++17

test: build/test_saltlock
	./build/test_saltlock

build/test_saltlock: test/test_saltlock.cpp src/saltlock.cpp src/saltlock.h
	mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ test/test_saltlock.cpp src/saltlock.cpp

.PHONY: test
