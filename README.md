# slice-zicfiss-lab

Lab notebook for RISC-V `zicfiss` hardware shadow stacks and shadow-stack call-stack profiling.

Working trees live in the Docker volume at `/work`. This Git repo is mounted in the container at `/host`.

## Phases

| Folder | Work | Status |
| --- | --- | --- |
| [`01-spike-bringup/`](01-spike-bringup/) | Spike + Linux 7.4.0 (`CONFIG_RISCV_USER_CFI=y`) `zicfiss` bring-up | Complete |
| `02-shadow-unwinder/` | C99 offline shadow-stack unwinder | In progress |
| `03-perf-integration/` | Planned | Planned |
| `04-chipyard-rtl/` | Planned | Planned |
| `05-firesim-eval/` | Planned | Planned |

Project 1 details, reproduce steps, and proofs are in [`01-spike-bringup/README.md`](01-spike-bringup/README.md).
