FROM ubuntu:26.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    git curl wget vim \
    build-essential autoconf automake autotools-dev pkg-config \
    device-tree-compiler libboost-regex-dev libboost-system-dev \
    bc bison flex libssl-dev libelf-dev libncurses-dev \
    python3 gawk cpio rsync \
    gcc-15-riscv64-linux-gnu g++-15-riscv64-linux-gnu \
    gcc-riscv64-linux-gnu g++-riscv64-linux-gnu \
    binutils-riscv64-linux-gnu \
    gdb-multiarch \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /work
