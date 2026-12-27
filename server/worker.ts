import { assertRuntimeConfig } from './config.ts'
import { drainJobs, runLoop } from './jobs.ts'
assertRuntimeConfig()
await runLoop('worker', 2000, () => drainJobs(50))
