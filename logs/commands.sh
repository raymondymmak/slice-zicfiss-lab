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

# =============================================================================
# 2026-12-30  container: Zicfiss codegen checks
# =============================================================================

/work/install/bin/spike --help | head -n 10
/work/install/bin/spike --isa=rv64gc_zicfiss --help | head -n 5
echo 'int g(int); int f(int x){return g(x)+1;}' | riscv64-linux-gnu-gcc -O2 -march=rv64gc_zicfiss -fcf-protection=return -x c -S -o - -
# assembly for f contained sspush and sspopchk

# =============================================================================
# 2026-12-30  container: Linux + OpenSBI + BusyBox initramfs in /work
# =============================================================================

cd /work
git clone --depth 1 https://github.com/torvalds/linux.git linux
git clone --depth 1 https://github.com/riscv-software-src/opensbi.git opensbi
git clone --depth 1 https://github.com/mirror/busybox.git busybox

cd /work/linux
make ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- defconfig
./scripts/config --enable CONFIG_RISCV_USER_CFI
./scripts/config --enable CONFIG_MMU
./scripts/config --enable CONFIG_BINFMT_ELF
./scripts/config --enable CONFIG_BLK_DEV_INITRD
./scripts/config --enable CONFIG_DEVTMPFS
./scripts/config --enable CONFIG_DEVTMPFS_MOUNT
./scripts/config --enable CONFIG_TMPFS
./scripts/config --enable CONFIG_PROC_FS
./scripts/config --enable CONFIG_SYSFS
./scripts/config --enable CONFIG_SERIAL_EARLYCON
./scripts/config --enable CONFIG_HVC_RISCV_SBI
./scripts/config --enable CONFIG_RISCV_SBI
make ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- olddefconfig
grep -E 'CONFIG_RISCV_USER_CFI=' .config
# CONFIG_RISCV_USER_CFI=y
make -j$(nproc) ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- Image

cd /work/opensbi
make -j$(nproc) CROSS_COMPILE=riscv64-linux-gnu- PLATFORM=generic

cd /work/busybox
make ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- defconfig
sed -i "s/# CONFIG_STATIC is not set/CONFIG_STATIC=y/" .config
# first full BusyBox build failed on CONFIG_TC and SHA1_HWACCEL against this userspace header set
sed -i "s/^CONFIG_TC=y/# CONFIG_TC is not set/" .config
make -j$(nproc) ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- oldconfig </dev/null
make -j$(nproc) ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu-

# pack /work/initramfs with BusyBox, /init, and /dev/console /dev/null /dev/ttyS0
# then: find . | cpio -o -H newc > /work/initramfs.cpio

# =============================================================================
# 2026-12-30  container: Spike boot ISA gotchas
# =============================================================================

/work/install/bin/spike --isa=rv64gc_zicfiss \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# Kernel panic in extract_entropy: badaddr c01027f3 = rdtime
# --isa=rv64gc_zicfiss omitted zicntr, so the time CSR was illegal

/work/install/bin/spike \
  --isa=rv64gc_zba_zbb_zbs_zicntr_zihpm_zkr_zimop_zcmop_zicfiss_sstc \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# Linux reached Run /init, then BusyBox died on vsetivli
# GCC 15 default -march includes V; this --isa did not

/work/install/bin/spike \
  --isa=rv64gcv_zba_zbb_zbs_zicntr_zihpm_zkr_zimop_zcmop_zicfiss_sstc \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# BusyBox then died on c.lbu (Zcb). GCC 15 default -march also includes zcb

/work/install/bin/spike \
  --isa=rv64gcv_zba_zbb_zbc_zbs_zcb_zic64b_zicbom_zicbop_zicboz_zicntr_zicond_zihintpause_zihpm_zimop_zcmop_zawrs_zfa_zfhmin_zkt_zkr_zvbb_zicfiss_sstc \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# reached initramfs shell:
# zicfiss-lab initramfs: userspace is up
# ~ # echo SHELL_PROMPT_OK
# SHELL_PROMPT_OK
# ~ # uname -a
# Linux (none) 7.4.0-gf69035c81d74 ... riscv64 GNU/Linux
# Spike stays in the panic/shell spin until timeout unless you poweroff or kill it.

# =============================================================================
# 2026-12-30  container: pin lab ISA and rebuild BusyBox (Option B)
# =============================================================================
# Narrowing -march works for object files, but Ubuntu static glibc is built
# for the toolchain default and executes vector instructions. Linked binaries
# also inherit glibc Tag_RISCV_arch. Lab ISA is therefore the GCC default
# plus zicfiss, zicfilp, zkr, and sstc.

LAB_ISA=rv64imafdcbv_zic64b_zicbom_zicbop_zicboz_ziccamoa_ziccif_zicclsm_ziccrse_zicntr_zicond_zicsr_zifencei_zihintntl_zihintpause_zihpm_zimop_zmmul_za64rs_zaamo_zalrsc_zawrs_zfa_zfhmin_zca_zcb_zcd_zcmop_zba_zbb_zbs_zkt_zvbb_zve32f_zve32x_zve64d_zve64f_zve64x_zvfhmin_zvkb_zvkt_zvl128b_zvl32b_zvl64b_supm_zicfiss_zicfilp_zkr_sstc

# first rebuild attempt passed CFLAGS="-march=..." and failed to link:
# relocation truncated to fit: R_RISCV_JAL against `__sigjmp_save'
# keep BusyBox default CFLAGS and pass the ISA through EXTRA_CFLAGS

cd /work/busybox
make ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- clean
make -j$(nproc) ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- \
  EXTRA_CFLAGS="-march=${LAB_ISA} -mabi=lp64d"
riscv64-linux-gnu-readelf -A libbb/xfuncs_printf.o | grep Tag_RISCV_arch
# object now includes zicfilp1p0_zicfiss1p0_..._zkr1p0_..._sstc1p0

cp /work/busybox/busybox /work/initramfs/bin/busybox
cd /work/initramfs
find . | cpio -o -H newc > /work/initramfs.cpio

/work/install/bin/spike \
  --isa="$LAB_ISA" \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# reached initramfs shell:
# zicfiss-lab initramfs: userspace is up
# ~ # echo SHELL_PROMPT_OK
# SHELL_PROMPT_OK
# ~ # uname -a
# Linux (none) 7.4.0-gf69035c81d74 ... riscv64 GNU/Linux

# =============================================================================
# 2026-12-30  container: fib_cfi shadow-stack tests
# =============================================================================
# prctl is the Linux syscall in the C program, not a shell command.
# Kernel 7.4.0 headers use 74/75/76, matching the fallbacks in fib_cfi.c.

grep -E "PR_(GET|SET|LOCK)_SHADOW_STACK_STATUS|PR_SHADOW_STACK_" /work/linux/include/uapi/linux/prctl.h
# PR_GET_SHADOW_STACK_STATUS      74
# PR_SET_SHADOW_STACK_STATUS      75
# PR_SHADOW_STACK_ENABLE         (1UL << 0)
# PR_LOCK_SHADOW_STACK_STATUS      76

LAB_ISA=rv64imafdcbv_zic64b_zicbom_zicbop_zicboz_ziccamoa_ziccif_zicclsm_ziccrse_zicntr_zicond_zicsr_zifencei_zihintntl_zihintpause_zihpm_zimop_zmmul_za64rs_zaamo_zalrsc_zawrs_zfa_zfhmin_zca_zcb_zcd_zcmop_zba_zbb_zbs_zkt_zvbb_zve32f_zve32x_zve64d_zve64f_zve64x_zvfhmin_zvkb_zvkt_zvl128b_zvl32b_zvl64b_supm_zicfiss_zicfilp_zkr_sstc

# first fib_cfi.c kept the naive smash:
#   asm volatile ("li ra, 0xdeadbeef" ::: "ra");
# and returned from main with shadow stacks still enabled.
riscv64-linux-gnu-gcc -O2 -static \
  -march="$LAB_ISA" -mabi=lp64d -fcf-protection=return \
  /host/fib_cfi.c -o /work/fib_cfi
riscv64-linux-gnu-objdump -d /work/fib_cfi | grep -A 25 "<fib>:"
# fib starts with sspush ra; epilogue uses sspopchk t0 before jr t0
# grep -A 25 stops before the epilogue, so dump the whole function
riscv64-linux-gnu-objdump -d /work/fib_cfi | sed -n "/<fib>:/,/<smash_ra>:/p"
riscv64-linux-gnu-objdump -d /work/fib_cfi | sed -n "/<smash_ra>:/,/^$/p"
# GOTCHA: gcc restored the saved ra into t0 after the asm clobber, then
# sspopchk t0 / jr t0. The smash never reached the CFI check.
# Object file has GNU property CFI_SS; the static link dropped it because
# glibc objects do not carry the same AND feature bits.

cp /work/fib_cfi /work/initramfs/fib_cfi
cd /work/initramfs
find . | cpio -o -H newc > /work/initramfs.cpio

/work/install/bin/spike \
  --isa="$LAB_ISA" \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# ~ # ls /fib_cfi
# /fib_cfi
# ~ # /fib_cfi
# Shadow stack status: 0x1 (enabled=1)
# fib(10) = 55
# Segmentation fault
# main sspush ran while SSE was off (zimop nop), then prctl enabled the
# shadow stack, then main sspopchk faulted on the empty ssp
# ~ # /fib_cfi --smash
# Shadow stack status: 0x1 (enabled=1)
# fib(10) = 55
# Triggering intentional ra overwrite...
# ERROR: smash_ra() returned! Shadow stack did NOT enforce!
# Segmentation fault

# fix: smash_ra sspopchk's the overwritten ra and does not return;
# disable the shadow stack before main returns.
riscv64-linux-gnu-gcc -O2 -static \
  -march="$LAB_ISA" -mabi=lp64d -fcf-protection=return \
  /host/fib_cfi.c -o /work/fib_cfi
riscv64-linux-gnu-objdump -d /work/fib_cfi | sed -n "/<fib>:/,/<smash_ra>:/p"
riscv64-linux-gnu-objdump -d /work/fib_cfi | sed -n "/<smash_ra>:/,/^$/p"
# smash_ra now ends with sspush, li ra 0xdeadbeef, sspopchk ra, ret

cp /work/fib_cfi /work/initramfs/fib_cfi
cd /work/initramfs
find . | cpio -o -H newc > /work/initramfs.cpio

/work/install/bin/spike \
  --isa="$LAB_ISA" \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
# ~ # ls /fib_cfi
# /fib_cfi
# ~ # /fib_cfi
# Shadow stack status: 0x1 (enabled=1)
# fib(10) = 55
# ~ # /fib_cfi --smash
# Shadow stack status: 0x1 (enabled=1)
# fib(10) = 55
# Triggering intentional ra overwrite...
# Segmentation fault
# fib_cfi: unhandled signal 11 code 0xa  (SEGV_CPERR)
# epc points at sspopchk ra, ra=0xdeadbeef, badaddr=0x3, cause=0x12
# software-check / backward-CFI violation; smash_ra did not return

