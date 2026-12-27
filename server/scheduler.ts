import { assertRuntimeConfig } from './config.ts'
import { runLoop, schedulerTick } from './jobs.ts'
assertRuntimeConfig()
await runLoop('scheduler', 15_000, schedulerTick)
