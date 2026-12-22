import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'

import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)

interface WasmExports {
  __wbindgen_start: () => void
}
type Compiler = () => Record<string, never>
interface Runtime {
  QueryCompiler: Compiler
  __wbg_set_wasm: (exports: WasmExports) => void
}
interface CompilerWasm {
  getQueryCompilerWasmModule: () => Promise<Record<string, never>>
  getRuntime: () => Promise<Runtime>
}
interface Loader {
  loadQueryCompiler: (config: {
    activeProvider: string
    clientVersion: string
    compilerWasm: CompilerWasm
  }) => Promise<Compiler>
}

// Exercise the installed loader at its WASM seam. Importing the generated client
// hides this isolate-wide cache behind a database connection.
const createLoader = (extension: string) => {
  const source = readFileSync(
    require.resolve(`@prisma/client/runtime/wasm-compiler-edge.${extension}`),
    'utf-8',
  )
  const start = source.indexOf('async loadQueryCompiler(')
  const method = source.slice(start, source.indexOf('}};', start) + 1)
  const cache = /\b(?<cache>\w+)=\{\},\w+=\{$/u.exec(source.slice(start - 40, start))?.groups?.cache
  const errorClass = /throw new (?<errorClass>[$\w.]+)\(/u.exec(method)?.groups?.errorClass
  if (cache === undefined || errorClass === undefined) {
    throw new Error('Prisma compiler loader shape changed; review the patch')
  }
  const instantiate = vi.fn<() => void>()
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, sonarjs/code-eval -- SAFETY: Execute only the pinned, installed Prisma method in an isolated VM with fake WASM; Loader matches that method's checked dependency contract.
  const loader = runInNewContext(`({${method}})`, {
    [cache]: {},
    // The CommonJS build reads the error class from an imported module object.
    [errorClass.split('.')[0]]: errorClass.includes('.')
      ? { [errorClass.split('.')[1]]: Error }
      : Error,
    WebAssembly: {
      Instance: class {
        exports = { __wbindgen_start: vi.fn<() => void>() }
        constructor() {
          instantiate()
        }
      },
    },
  }) as Loader
  return {
    instantiate,
    load: async (compilerWasm: CompilerWasm) =>
      await loader.loadQueryCompiler({
        activeProvider: 'postgresql',
        clientVersion: '7.10.1',
        compilerWasm,
      }),
  }
}

const queryCompiler: Compiler = () => ({})

const compilerWasm = () => {
  const runtime: Runtime = {
    QueryCompiler: queryCompiler,
    __wbg_set_wasm: vi.fn<(exports: WasmExports) => void>(),
  }
  return {
    getQueryCompilerWasmModule: vi
      .fn<CompilerWasm['getQueryCompilerWasmModule']>()
      .mockResolvedValue({}),
    getRuntime: vi.fn<CompilerWasm['getRuntime']>().mockResolvedValue(runtime),
  }
}

describe.each(['js', 'mjs'])('Prisma %s compiler request lifetime', (extension) => {
  it('lets a second request initialize while the first request is stalled', async () => {
    const { load, instantiate } = createLoader(extension)
    const compiler = compilerWasm()
    const runtime = await compiler.getRuntime()
    const blocked = Promise.withResolvers<Runtime>()
    const first = load({ ...compiler, getRuntime: async () => await blocked.promise })
    const second = load(compiler)
    // The unpatched dependency waits on the first request's cached promise.
    await expect(Promise.race([second, delay(100, 'stalled')])).resolves.toBe(runtime.QueryCompiler)
    blocked.resolve(runtime)
    const ready = await second
    await expect(first).resolves.toBe(ready)
    expect(instantiate).toHaveBeenCalledOnce()
  })

  it('does not poison subsequent requests when the first compiler load fails', async () => {
    const { load } = createLoader(extension)
    const failedCompiler = compilerWasm()
    failedCompiler.getRuntime.mockRejectedValue(new Error('request ended'))
    await expect(load(failedCompiler)).rejects.toThrow('request ended')
    await expect(load(compilerWasm())).resolves.toBeTypeOf('function')
  })
})
