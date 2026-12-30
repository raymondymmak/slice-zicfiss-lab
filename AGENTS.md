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

Commit only files written under `/host` / this repo: `Dockerfile`, `AGENTS.md`, `logs/commands.sh`, and later `artifacts/` or `proofs/` if asked.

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

Intended Spike boot:

```bash
/work/install/bin/spike --isa=rv64gc_zicfiss \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
```

## Current status

Spike, the CFI kernel `Image`, OpenSBI, and the initramfs are built. The first boot reached OpenSBI and Linux, then panicked at `t=0` with an illegal instruction in `extract_entropy` (`badaddr: c01027f3`). The init shell has not been reached. Record the cause and fix in `logs/commands.sh` after it is known.

## Logging

Append every real command to `logs/commands.sh`, including failures. Keep gotchas. Do not replace a failed first attempt with only the cleaned-up rerun.
