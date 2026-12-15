/**
 * Build heap and compile MemoryHigh from free RAM.
 *
 * Floor 2048 MB. Reserve 2 GiB for OS + live starforge.service + sibling tsc,
 * plus 1 GiB headroom so the build never claims the last of MemAvailable.
 * Heap = max(floor, MemAvailable_MB − reserve − headroom). MemoryHigh = heap
 * + native overhead. No MemoryMax. No artificial upper cap beyond that leave-behind.
 *
 * Decision: docs/project-context/docs/decisions/2026-12-15-build-memory-from-free-ram.md
 */

import { readFileSync } from 'node:fs'
import { freemem } from 'node:os'

/** Minimum `--max-old-space-size` (MB). Same floor as install preflight. */
export const BUILD_HEAP_FLOOR_MB = 2048

/**
 * @deprecated Use BUILD_HEAP_FLOOR_MB. Kept so callers that meant the floor
 * keep compiling until renamed.
 */
export const BUILD_HEAP_MB = BUILD_HEAP_FLOOR_MB

/** Left for OS + live app + sibling tsc (MB). Matches MIN_FREE_RAM_BYTES. */
export const BUILD_MEMORY_RESERVE_MB = 2048

/** Extra cushion beyond reserve so MemAvailable is not drained to the edge (MB). */
export const BUILD_MEMORY_HEADROOM_MB = 1024

/** Total leave-behind before sizing the heap (reserve + headroom). */
export const BUILD_MEMORY_LEAVE_BEHIND_MB =
  BUILD_MEMORY_RESERVE_MB + BUILD_MEMORY_HEADROOM_MB

/** Room above the V8 heap for native compiler allocations (MB). */
export const COMPILE_NATIVE_OVERHEAD_MB = 512

const MB = 1024 * 1024

/**
 * Heap MB from currently available bytes.
 * `max(floor, floor(availableMb) − reserve − headroom)`.
 */
export function resolveBuildHeapMb(availableBytes: number): number {
  if (!Number.isFinite(availableBytes) || availableBytes < 0) {
    return BUILD_HEAP_FLOOR_MB
  }
  const availableMb = Math.floor(availableBytes / MB)
  return Math.max(BUILD_HEAP_FLOOR_MB, availableMb - BUILD_MEMORY_LEAVE_BEHIND_MB)
}

/** Soft cgroup MemoryHigh for the compile scope (not a hard cap). */
export function compileMemoryHighForHeap(heapMb: number): string {
  const highMb = Math.max(heapMb, BUILD_HEAP_FLOOR_MB) + COMPILE_NATIVE_OVERHEAD_MB
  return `${highMb}M`
}

/**
 * Linux: MemAvailable from /proc/meminfo. Elsewhere: os.freemem().
 */
export function readAvailableMemoryBytes(): number {
  if (process.platform === 'linux') {
    try {
      const meminfo = readFileSync('/proc/meminfo', 'utf8')
      const match = meminfo.match(/^MemAvailable:\s+(\d+)\s+kB/m)
      if (match?.[1]) {
        return Number(match[1]) * 1024
      }
    } catch {
      // fall through
    }
  }
  return freemem()
}

/** Resolve heap from a live probe of free memory. */
export function resolveBuildHeapMbFromHost(): number {
  return resolveBuildHeapMb(readAvailableMemoryBytes())
}
