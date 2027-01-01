# Project 1B — Bare-metal Spike (M-mode zicfiss)

**Status: scaffolded / next — not started.** This folder was created by the
2026-12-31 restructure that split Project 1 into 1A (Linux on Spike,
complete, in [`../01a-spike-bringup/`](../01a-spike-bringup/)) and 1B (this
project). There is no 1B code, build output, or test result yet, and none is
claimed here. Project 2 (`02-shadow-unwinder/`) is paused until after 1B.

## Scope

Bare-metal RISC-V `zicfiss` bring-up in M-mode on Spike, before the C99
offline unwinder (Project 2):

- Fork `riscv-isa-sim` (Spike) so M-mode `zicfiss` accesses (`sspush` /
  `sspopchk`, `ssp` setup) can reach a physical shadow-stack buffer without
  paging, while preserving normal Linux behavior on the un-forked path
  (Project 1A must still work — do not break the 1A boot).
- Build a bare-metal test program, `fib_baremetal.elf`, with no Linux,
  OpenSBI payload, or initramfs involved (or only a minimal bare-metal boot
  path on Spike itself).
- Allocate a physical shadow-stack buffer in the bare-metal memory map and
  point `ssp` at it, so pushes/pops are checked against real memory.

Planned source files (top level of this folder, matching 1A's layout —
created only when the work starts, deliberately not stubbed in this
scaffold):

| File | Planned role |
| --- | --- |
| `start.S` | Reset entry: set up stack, `mtvec`, and `ssp` / shadow-stack buffer, then jump to `main` |
| `link.ld` | Linker script for the bare-metal load address and sections (including the shadow-stack buffer) |
| trap handler (`mtvec`) | Trap entry installed via `mtvec`; reports faults (e.g. a `sspopchk` mismatch) instead of returning normally |
| `fib_baremetal.c` | Bare-metal fib test exercising `sspush`/`sspopchk`, including a deliberate return-address smash case |
| physical shadow-stack buffer | Memory region reserved in `link.ld` / `start.S` for the hardware shadow stack |

## Environment

Same shared lab image as 1A: build from the repo root with
`docker build -t zicfiss-lab .` (root `Dockerfile`), keep working trees in
the Docker volume at `/work`, and enter with `docker exec -it zicfiss-dev bash`.
Plan a separate fork/build tree under `/work` for the 1B Spike so it does not
overwrite the 1A Spike/Linux trees. Exact clone, configure, and build
commands will be recorded in `logs/commands.sh` as they are run.

## Repo Layout

- `README.md` — this scope note (no reproduce steps or results yet)
- `AGENTS.md` — Project 1B agent notes and current status
- `logs/commands.sh` — header only for now; append every real 1B command
  here (including failures) once the work starts, following 1A's convention
- Planned test sources (`start.S`, `link.ld`, trap handler,
  `fib_baremetal.c`) will live at the top level of this folder when created
