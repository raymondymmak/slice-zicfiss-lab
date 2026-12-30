#!/usr/bin/env bash
# Lab command log for slice-zicfiss-lab.
# This is a reconstructed record of commands that actually ran, plus the
# failures. It is not a live bash history export: the container had no
# /root/.bash_history.
#
# Paths:
#   Mac / Git repo : /Users/raymondmak/Desktop/building/slice-zicfiss-lab
#   container /host: same Git repo
#   container /work: Docker volume zicfiss-work
#
# Append new commands below as you run them.

# =============================================================================
# 2026-12-30  Mac: rebuild the lab image onto Ubuntu 26.04 / GCC 15
# =============================================================================
# The running container was still Ubuntu 24.04 with GCC 13. The Dockerfile
# already said ubuntu:26.04, but the image had not been rebuilt.

# edited Dockerfile to install gcc-15-riscv64-linux-gnu and g++-15-riscv64-linux-gnu
cd /Users/raymondmak/Desktop/building/slice-zicfiss-lab
docker build -t zicfiss-lab .
docker stop zicfiss-dev
docker rm zicfiss-dev
docker run -dit --name zicfiss-dev \
  -v zicfiss-work:/work \
  -v /Users/raymondmak/Desktop/building/slice-zicfiss-lab:/host \
  -w /work \
  zicfiss-lab bash

# re-enter the new container after the swap
docker exec -it zicfiss-dev bash

# =============================================================================
# 2026-12-30  container: clone Spike into /work
# =============================================================================
# GOTCHA: /work is the Docker volume, not the Git repo. The clone does not
# appear in slice-zicfiss-lab / /host.

cd /work
git clone https://github.com/riscv-software-src/riscv-isa-sim.git
cd riscv-isa-sim

# =============================================================================
# 2026-12-30  container: first Spike build attempt (FAILED)
# =============================================================================
# configure line recovered from /work/riscv-isa-sim/build/config.log
# mkdir/cd inferred from the later prompt: root@...:/work/riscv-isa-sim/build#

mkdir build
cd build
../configure --prefix=/work/install
make
# make: *** No rule to make target '../softfloat/../berkeley-softfloat-3/source/include/softfloat.h', needed by 'all'.  Stop.

make install
# make: *** No rule to make target '../softfloat/../berkeley-softfloat-3/source/include/softfloat.h', needed by 'install-hdrs'.  Stop.

/work/install/bin/spike --help
# bash: /work/install/bin/spike: No such file or directory

# GOTCHA: a normal git clone does not fetch berkeley-softfloat-3.
# The submodule directory existed but was empty, so the header was missing
# and Spike never installed.

# =============================================================================
# 2026-12-30  container: submodule fix, rebuild, install (SUCCEEDED)
# =============================================================================

cd /work/riscv-isa-sim
git submodule update --init --recursive
# checked out berkeley-softfloat-3 at afdc157e71f0d97508301ac0965defead49c679b
# header now present: berkeley-softfloat-3/source/include/softfloat.h

cd /work/riscv-isa-sim/build
make -j8
make install

/work/install/bin/spike --help
# Spike RISC-V ISA Simulator 1.1.1-dev

# Next clone, fetch submodules up front:
# git clone --recursive https://github.com/riscv-software-src/riscv-isa-sim.git
