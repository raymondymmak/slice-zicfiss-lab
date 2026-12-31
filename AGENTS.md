# Agent instructions

This repo is the Git-tracked lab notebook for a RISC-V Zicfiss / user-CFI bring-up. The working trees live in Docker, not in this folder.

## Paths

| Location | What it is |
| --- | --- |
| Mac `slice-zicfiss-lab` | This Git repo. Also mounted in the container at `/host`. |
| Container `/work` | Docker volume `zicfiss-work`. Clone and build here. |
| Container `/host` | Same files as the Mac repo. Put docs, logs, and proofs here. |

Enter the running lab with:

```bash
docker exec -it zicfiss-dev bash
```

Image `zicfiss-lab` is Ubuntu 26.04 with GCC 15 RISC-V cross tools. Rebuild from this repo's `Dockerfile`, then replace the container while keeping the `zicfiss-work` volume.

## What belongs in Git

Commit only files written under `/host` / this repo: `Dockerfile`, `AGENTS.md`, `logs/commands.sh`, `logs/kernel_cfi.config`, `logs/verified_output.txt`, and later `artifacts/` or `proofs/` if asked.

Keep Linux, OpenSBI, BusyBox, Spike, and build products in `/work`. The Mac volume is case-insensitive; kernel trees need the case-sensitive `/work` volume.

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

BusyBox was rebuilt with `$LAB_ISA`. Linux with `CONFIG_RISCV_USER_CFI=y` boots on Spike to the initramfs shell with the same ISA. Verified with `echo SHELL_PROMPT_OK` and `uname -a`. Later CFI test programs should use the same `-march`.

## Logging

Append every real command to `logs/commands.sh`, including failures. Keep gotchas. Do not replace a failed first attempt with only the cleaned-up rerun.
