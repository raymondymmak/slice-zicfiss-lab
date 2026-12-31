#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <signal.h>
#include <sys/prctl.h>

#ifndef PR_GET_SHADOW_STACK_STATUS
#define PR_GET_SHADOW_STACK_STATUS  74
#define PR_SET_SHADOW_STACK_STATUS  75
#define PR_SHADOW_STACK_ENABLE      (1UL << 0)
#endif

__attribute__((noinline))
long fib(int n) {
    if (n <= 1) return n;
    return fib(n - 1) + fib(n - 2);
}

__attribute__((noinline, noreturn))
void smash_ra(void) {
    /* smash_ra() already sspush'ed the real return address. Overwrite ra
     * and sspopchk it so the compiler cannot restore the saved ra from
     * the ordinary stack and hide the mismatch. */
    asm volatile (
        "li ra, 0xdeadbeef\n\t"
        "sspopchk ra\n\t"
        "jr ra"
        ::: "ra", "memory");
    __builtin_unreachable();
}

int main(int argc, char **argv) {
    unsigned long status = 0;

    if (prctl(PR_SET_SHADOW_STACK_STATUS, PR_SHADOW_STACK_ENABLE, 0, 0, 0) != 0) {
        perror("prctl(PR_SET_SHADOW_STACK_STATUS)");
        return 1;
    }

    if (prctl(PR_GET_SHADOW_STACK_STATUS, &status, 0, 0, 0) != 0) {
        perror("prctl(PR_GET_SHADOW_STACK_STATUS)");
        return 1;
    }
    printf("Shadow stack status: 0x%lx (enabled=%d)\n", status, !!(status & PR_SHADOW_STACK_ENABLE));

    int n = 10;
    printf("fib(%d) = %ld\n", n, fib(n));

    if (argc > 1 && strcmp(argv[1], "--smash") == 0) {
        printf("Triggering intentional ra overwrite...\n");
        fflush(stdout);
        smash_ra();
        printf("ERROR: smash_ra() returned! Shadow stack did NOT enforce!\n");
        return 2;
    }

    /* main() ran sspush while shadow stacks were still off, so that push
     * was a zimop no-op. Disable before returning or main's sspopchk pops
     * an empty shadow stack and faults after the successful fib print. */
    if (prctl(PR_SET_SHADOW_STACK_STATUS, 0, 0, 0, 0) != 0) {
        perror("prctl(disable shadow stack)");
        return 1;
    }

    return 0;
}
