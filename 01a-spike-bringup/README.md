# Project 1A — Spike + Linux bring-up

Reproducible Dockerized bring-up of **RISC-V `zicfiss` hardware shadow stacks** on **Spike + Linux 7.4.0 (`CONFIG_RISCV_USER_CFI=y`)**, built as a ramp-up milestone for shadow-stack call-stack profiling. This is Project 1A (complete); Project 1B (bare-metal M-mode `zicfiss`) is in [`../01b-baremetal-spike/`](../01b-baremetal-spike/).

## Verified Results

| Check | Outcome |
| :--- | :--- |
| **Clean run (`/fib_cfi`)** | `prctl` (`74/75/76`, `ENABLE=1`) succeeds, `fib(10) = 55`, exits `0` |
| **Smashed-`ra` run (`/fib_cfi --smash`)** | Killed by `SIGSEGV` (`code 0xa` / `SEGV_CPERR`), `cause 0x12` (18), `badaddr 0x3`, `ra = 0xdeadbeef` at `sspopchk ra` |
| **`ssp` trace (`spike -d --debug-cmd`)** | `0x00007fffb437e000` → `0x00007fffb437dff8` on `fib` `sspush`, back to `0x00007fffb437e000` after outer `sspopchk`/`ret` (`t0 = 0x10554`) |

Raw captures are in `logs/verified_output.txt`. The kernel CFI lines from `.config` are in `logs/kernel_cfi.config`.

## Stack & Pinned Configuration

- **Container:** Ubuntu 26.04, `riscv64-linux-gnu-gcc` (GCC 15, `-fcf-protection=return`)
- **Simulator / Firmware:** Spike (`riscv-isa-sim`), OpenSBI (`fw_jump.elf`)
- **Kernel / Rootfs:** Linux `7.4.0-gf69035c81d74` (`CONFIG_RISCV_USER_CFI=y`), static BusyBox `initramfs.cpio`
- **Pinned ISA (`$LAB_ISA`):** GCC 15 default baseline + `zicfiss`, `zicfilp`, `zkr`, `sstc` (exact commands and flags in `logs/commands.sh`)

```bash
LAB_ISA=rv64imafdcbv_zic64b_zicbom_zicbop_zicboz_ziccamoa_ziccif_zicclsm_ziccrse_zicntr_zicond_zicsr_zifencei_zihintntl_zihintpause_zihpm_zimop_zmmul_za64rs_zaamo_zalrsc_zawrs_zfa_zfhmin_zca_zcb_zcd_zcmop_zba_zbb_zbs_zkt_zvbb_zve32f_zve32x_zve64d_zve64f_zve64x_zvfhmin_zvkb_zvkt_zvl128b_zvl32b_zvl64b_supm_zicfiss_zicfilp_zkr_sstc
```

Working trees live in the container volume at `/work`. This Git repo is mounted at `/host`. Run the Docker commands from the repo root so `/host/01a-spike-bringup/` is visible in the container.

## Reproduce

1. Build the image and start the lab container:

```bash
docker build -t zicfiss-lab .
docker run -dit --name zicfiss-dev \
  -v zicfiss-work:/work \
  -v "$(pwd)":/host \
  -w /work \
  zicfiss-lab bash
docker exec -it zicfiss-dev bash
```

2. Build Spike, Linux, OpenSBI, BusyBox, and the initramfs with the commands in `logs/commands.sh`. After cloning Spike, fetch the missing softfloat submodule:

```bash
git submodule update --init --recursive
```

3. Compile the test program with the pinned ISA and pack it into the initramfs:

```bash
riscv64-linux-gnu-gcc -O2 -static \
  -march="$LAB_ISA" -mabi=lp64d -fcf-protection=return \
  /host/01a-spike-bringup/fib_cfi.c -o /work/fib_cfi
cp /work/fib_cfi /work/initramfs/fib_cfi
cd /work/initramfs
find . | cpio -o -H newc > /work/initramfs.cpio
```

4. Boot Spike with the pinned ISA:

```bash
/work/install/bin/spike \
  --isa="$LAB_ISA" \
  --kernel /work/linux/arch/riscv/boot/Image \
  --initrd /work/initramfs.cpio \
  /work/opensbi/build/platform/generic/firmware/fw_jump.elf
```

5. At the initramfs `#` prompt, run `/fib_cfi` and `/fib_cfi --smash`.

6. Reproduce the `ssp` trace with `spike -d --debug-cmd`. Point `/init` at `/fib_cfi` for that capture, then restore the shell init afterward. The working command file is in `logs/commands.sh`.

## Key Bring-Up Gotchas Logged

- **ISA alignment:** Ubuntu 26.04's static `glibc` uses GCC 15 default extensions (`v`, `zcb`, etc.), so BusyBox, `fib_cfi`, and Spike are pinned to one shared `$LAB_ISA`.
- **`prctl` constants:** Upstream Linux 7.4.0 uses `74/75/76` (not `76/75/77` from older patches).
- **`main()` frame balance:** `sspush` in `main`'s prologue runs as a no-op before `prctl` enables shadow stacks, so `main` disables shadow stacks before returning to avoid an unmatched `sspopchk`.
- **Demand-paged shadow stack:** The first `sspush` takes a store page fault while Linux lazily maps the `R=0, W=1, X=0` shadow-stack page.
- **Debugging `ssp`:** Ubuntu OpenOCD 0.12 hits Sv57/trigger quirks and rejects reads on `R=0, W=1, X=0` PTEs; `spike -d --debug-cmd` reads `ssp` cleanly without OpenOCD.

## Repo Layout

- `fib_cfi.c` — clean and `--smash` `zicfiss` test program
- `logs/commands.sh` — exact build, boot, capture commands, and the recorded outcomes
- `logs/kernel_cfi.config` — `CONFIG_RISCV_USER_CFI=y` and related lines from the live kernel `.config`
- `logs/verified_output.txt` — raw `/fib_cfi`, `/fib_cfi --smash`, and `ssp` trace excerpts
- `AGENTS.md` — Project 1A durable commands, Docker rebuild, and current status
- `../Dockerfile` — shared reproducible toolchain environment (repo root; also used by Project 1B)
- `../AGENTS.md` — repo-wide lab paths, Git rules, and logging
