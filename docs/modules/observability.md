---
status: accepted
owner: observability
last_reviewed: 2026-12-02
purpose: Minimal module boundary
---

# Observability module

Bounded, sanitized, timestamped measurements; missing/stale is unknown, not zero or healthy.

Monitoring samples a bounded Termux process inventory only on demand. A fixed,
optional local Python sysconf/CLOCK_BOOTTIME probe verifies tick conversion and
checks Node system uptime against the boot clock. Two observations of the same
PID and start ticks supply CPU delta over monotonic elapsed milliseconds; 100%
is one logical CPU, not total-device utilization. Process uptime is boot time
minus kernel start time. Missing clock access, invalid counters, process reuse
or unobserved values yield null, not zero. No package installation, background
sampler, process control or Shizuku authorization is required. Full inventory
retains its prior raw observations without the extra sampling delay.
