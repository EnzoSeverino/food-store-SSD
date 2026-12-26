import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import { HomePage } from '@/pages/home'
import { cn } from '@/shared/lib/cn'

const SRC_ROOT = resolve(process.cwd(), 'src')
const TEST_FILE_PATTERN = /\.test\.(ts|tsx)$/
const IMPORT_SPECIFIER_PATTERN = /(?:from\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\))/g

function collectSourceFiles(dir: string): string[] {
  const results: string[] = []

  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stats = statSync(fullPath)

    if (stats.isDirectory()) {
      if (fullPath === join(SRC_ROOT, 'test')) {
        continue
      }
      results.push(...collectSourceFiles(fullPath))
      continue
    }

    if ((entry.endsWith('.ts') || entry.endsWith('.tsx')) && !TEST_FILE_PATTERN.test(entry)) {
      results.push(fullPath)
    }
  }

  return results
}

function toPosix(path: string): string {
  return path.split(sep).join('/')
}

function extractSpecifiers(filePath: string): string[] {
  const content = readFileSync(filePath, 'utf8')
  const specifiers: string[] = []

  for (const match of content.matchAll(IMPORT_SPECIFIER_PATTERN)) {
    const spec = match[1] ?? match[2]
    if (spec) {
      specifiers.push(spec)
    }
  }

  return specifiers
}

describe('FSD public APIs', () => {
  it('resolves the home page slice through its index', () => {
    expect(typeof HomePage).toBe('function')
  })

  it('resolves the shared cn helper through the alias', () => {
    expect(cn('p-2')).toBe('p-2')
  })
})

describe('FSD architectural boundaries', () => {
  const sourceFiles = collectSourceFiles(SRC_ROOT)

  it('forbids cross-feature imports between sibling feature slices', () => {
    const violations: string[] = []

    for (const file of sourceFiles) {
      const rel = toPosix(relative(SRC_ROOT, file))
      const srcMatch = /^features\/([^/]+)\//.exec(rel)
      if (!srcMatch) continue

      const srcSlice = srcMatch[1]
      for (const spec of extractSpecifiers(file)) {
        const aliasMatch = /^@\/features\/([^/]+)/.exec(spec)
        if (aliasMatch && aliasMatch[1] !== srcSlice) {
          violations.push(`${rel} -> ${spec}`)
        }
        if (spec.startsWith('../../') && /^(\.\.\/)+features\/([^/]+)/.test(spec)) {
          const relMatch = /^(\.\.\/)+features\/([^/]+)/.exec(spec)
          if (relMatch && relMatch[2] !== srcSlice) {
            violations.push(`${rel} -> ${spec}`)
          }
        }
      }
    }

    expect(violations).toEqual([])
  })

  it('forbids deep imports bypassing slice public API index.ts', () => {
    const violations: string[] = []

    for (const file of sourceFiles) {
      const rel = toPosix(relative(SRC_ROOT, file))

      for (const spec of extractSpecifiers(file)) {
        const match = /^@\/(features|pages|widgets)\/([^/]+)\/(.+)$/.exec(spec)
        if (!match) continue

        const [, layer, slice] = match
        if (!rel.startsWith(`${layer}/${slice}/`)) {
          violations.push(`${rel} -> ${spec}`)
        }
      }
    }

    expect(violations).toEqual([])
  })

  it('forbids model segments from importing ui segments', () => {
    const violations: string[] = []

    for (const file of sourceFiles) {
      const rel = toPosix(relative(SRC_ROOT, file))
      if (!rel.includes('/model/')) continue

      for (const spec of extractSpecifiers(file)) {
        if (/\/ui(\/|$)/.test(spec) || /^\.\.\/ui(\/|$)/.test(spec)) {
          violations.push(`${rel} -> ${spec}`)
        }
      }
    }

    expect(violations).toEqual([])
  })

  it('enforces downward-only FSD layer dependencies', () => {
    const forbiddenByLayer: Record<string, RegExp> = {
      shared: /^@\/(features|widgets|pages|app)(\/|$)/,
      features: /^@\/(widgets|pages|app)(\/|$)/,
      widgets: /^@\/(pages|app)(\/|$)/,
      pages: /^@\/app(\/|$)/,
    }
    const violations: string[] = []

    for (const file of sourceFiles) {
      const rel = toPosix(relative(SRC_ROOT, file))
      const layer = rel.split('/')[0]
      const forbidden = forbiddenByLayer[layer]
      if (!forbidden) continue

      for (const spec of extractSpecifiers(file)) {
        if (forbidden.test(spec)) {
          violations.push(`${rel} -> ${spec}`)
        }
      }
    }

    expect(violations).toEqual([])
  })
})
