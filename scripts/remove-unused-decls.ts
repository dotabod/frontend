import { spawnSync } from 'node:child_process'
import path from 'node:path'

import type { Node, SourceFile } from 'ts-morph'
import { Project, SyntaxKind } from 'ts-morph'
import { z } from 'zod'

const spanSchema = z.object({ line: z.number().int().positive(), offset: z.number().int().min(0) })
const unusedCodeSchema = z.object({ code: z.literal('eslint(no-unused-vars)') })
const diagnosticSchema = unusedCodeSchema.extend({
  filename: z.string(),
  labels: z.array(z.object({ span: spanSchema })).min(1),
  message: z.string(),
})
type Diagnostic = z.infer<typeof diagnosticSchema>

const oxlint = path.join(import.meta.dirname, '../node_modules/.bin/oxlint')
const result = spawnSync(oxlint, ['--format=json'], { encoding: 'utf-8' })
if (result.error) {
  throw result.error
}
const reportSchema = z.object({ diagnostics: z.array(z.unknown()) })
const { diagnostics } = reportSchema.parse(JSON.parse(result.stdout))

const byFile = new Map<string, Diagnostic[]>()
let unusedCount = 0
for (const entry of diagnostics) {
  if (!unusedCodeSchema.safeParse(entry).success) {
    continue
  }

  const diagnostic = diagnosticSchema.parse(entry)
  const group = byFile.get(diagnostic.filename) ?? []
  group.push(diagnostic)
  byFile.set(diagnostic.filename, group)
  unusedCount += 1
}
console.log(`Found ${unusedCount} no-unused-vars diagnostics`)

const project = new Project({
  skipAddingFilesFromTsConfig: true,
  tsConfigFilePath: 'tsconfig.json',
})

let removed = 0
let renamed = 0
let skipped = 0

const isRemovable = (node: Node): node is Node & { remove: () => void } =>
  'remove' in node && typeof node.remove === 'function'

const fixDeclaration = (source: SourceFile, diagnostic: Diagnostic) => {
  const { filename, labels, message } = diagnostic
  const { line, offset } = labels[0].span
  const ident = source.getDescendantAtPos(offset)
  if (!ident) {
    console.warn(`  skip (no node): ${filename}:${line}`)
    skipped += 1
    return
  }

  const parent = ident.getParent()
  if (!parent) {
    skipped += 1
    return
  }

  if (message.includes('Parameter')) {
    ident.replaceWithText(`_${ident.getText()}`)
    renamed += 1
    return
  }

  let toRemove = parent
  const kind = parent.getKind()
  if (kind === SyntaxKind.VariableDeclaration || kind === SyntaxKind.BindingElement) {
    // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- ts-morph creates its own nodes.
    toRemove = parent.getFirstAncestorByKind(SyntaxKind.VariableStatement) ?? parent
  }
  if (!isRemovable(toRemove)) {
    console.warn(`  skip (node cannot be removed): ${filename}:${line}`)
    skipped += 1
    return
  }
  try {
    toRemove.remove()
    removed += 1
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`  failed to remove ${filename}:${line} — ${reason}`)
    skipped += 1
  }
}

for (const [filename, diags] of byFile) {
  const source = project.addSourceFileAtPathIfExists(filename)
  if (!source) {
    console.warn(`  skip (not found): ${filename}`)
    skipped += diags.length
    continue
  }

  diags.sort((a, b) => b.labels[0].span.offset - a.labels[0].span.offset)

  for (const d of diags) {
    fixDeclaration(source, d)
  }

  source.saveSync()
}

console.log(`\nRemoved: ${removed}  Renamed: ${renamed}  Skipped: ${skipped}`)
