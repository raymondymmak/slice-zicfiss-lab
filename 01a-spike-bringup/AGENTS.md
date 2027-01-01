# Project 1A agent notes

Spike + Linux 7.4.0 (`CONFIG_RISCV_USER_CFI=y`) `zicfiss` bring-up (complete). Repo-wide paths and Git rules are in `../AGENTS.md`.

## Docker

Image `zicfiss-lab` is Ubuntu 26.04 with GCC 15 RISC-V cross tools. The `Dockerfile` now lives at the repo root (shared environment, also used by Project 1B). Rebuild from the repo root, then replace the container while keeping the `zicfiss-work` volume:

```bash
docker build -t zicfiss-lab .
```

The Project 1A test program is `/host/01a-spike-bringup/fib_cfi.c`.

## Durable commands

Spike install prefix is `/work/install`. A plain `git clone` of `riscv-isa-sim` leaves `berkeley-softfloat-3` empty. After cloning:

```bash
git submodule update --init --recursive
```

Zicfiss checks that already passed:

```bash
/work/install/bin/spike --isa=rv64gc_zicfiss --help
echo 'int g(int); int f(int x){return g(x)+1;}' | riscv64-linux-gnu-gcc -O2 -march=rv64gc_zicfiss -fcf-protection=return -x c -S -o - -
```

The assembly for `f` must contain `sspush` and `sspopchk`.

Linux is `/work/linux` with `CONFIG_RISCV_USER_CFI=y`. That option needs a CFI-capable toolchain and `CONFIG_MMU=y`.

Boot artifacts:

- kernel: `/work/linux/arch/riscv/boot/Image`
- firmware: `/work/opensbi/build/platform/generic/firmware/fw_jump.elf`
- initrd: `/work/initramfs.cpio`

Lab ISA is the Ubuntu GCC 15 / glibc default plus CFI and boot extras:

```bash
LAB_ISA=rv64imafdcbv_zic64b_zicbom_zicbop_zicboz_ziccamoa_ziccif_zicclsm_ziccrse_zicntr_zicond_zicsr_zifencei_zihintntl_zihintpause_zihpm_zimop_zmmul_za64rs_zaamo_zalrsc_zawrs_zfa_zfhmin_zca_zcb_zcd_zcmop_zba_zbb_zbs_zkt_zvbb_zve32f_zve32x_zve64d_zve64f_zve64x_zvfhmin_zvkb_zvkt_zvl128b_zvl32b_zvl64b_supm_zicfiss_zicfilp_zkr_sstc
```

Compile userspace with `-march=$LAB_ISA -mabi=lp64d`. Check object files, not only the linked binary: static glibc merges its own fat `Tag_RISCV_arch` into the executable. Ubuntu static libc also executes vector instructions, so Spike must keep `v` even if BusyBox itself is compiled narrowly.

BusyBox rebuild:

```bash
cd /work/busybox
make ARCH=riscv CROSS_COMPILE=riscv64-linux-gnu- EXTRA_CFLAGS="-march=$LAB_ISA -mabi=lp64d"
```

Working Spike boot:

```bash
/work/install/bin/spike \
  --isa="$LAB_ISA" \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
```

`--isa=rv64gc_zicfiss` is too narrow. It panics in `extract_entropy` on `rdtime`. A later userspace crash on `vsetivli` / `c.lbu` came from GCC 15 defaults and static glibc.

## Current status

Project 1A is complete. Linux with `CONFIG_RISCV_USER_CFI=y` boots on Spike with `$LAB_ISA`. `/fib_cfi` enables the shadow stack and prints `fib(10) = 55`. `/fib_cfi --smash` is killed with `SEGV_CPERR`, `cause 0x12`, and `badaddr 0x3`. The `spike -d --debug-cmd` trace shows `ssp` drop by 8 on `sspush` and restore after the outer `sspopchk`/`ret`. Proofs are in `logs/kernel_cfi.config` and `logs/verified_output.txt`. Later CFI test programs should use the same `-march`.

## Logging

Append every real Project 1A command to `logs/commands.sh` in this folder, including failures.
