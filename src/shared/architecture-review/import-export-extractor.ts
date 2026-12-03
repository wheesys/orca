const TS_JS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const PYTHON_EXTENSIONS = new Set(['.py', '.pyi'])
const GO_EXTENSIONS = new Set(['.go'])
const RUST_EXTENSIONS = new Set(['.rs'])
const JVM_EXTENSIONS = new Set(['.java', '.kt', '.kts'])
const C_FAMILY_EXTENSIONS = new Set(['.c', '.cc', '.cpp', '.cxx', '.h', '.hpp'])

const NOISY_SYMBOLS = new Set([
  'default',
  'index',
  'get',
  'set',
  'run',
  'init',
  'main',
  'test',
  'props',
  'state',
  'type',
  'data',
  'value',
  'error',
  'result',
  'config',
  'options',
  'item',
  'items',
  'list',
  'node',
  'self',
  'this'
])

function getFileExtension(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  const dot = base.lastIndexOf('.')
  return dot === -1 ? '' : base.slice(dot).toLowerCase()
}

function addSymbol(set: Set<string>, raw: string | undefined): void {
  if (!raw) {
    return
  }
  const name = raw.trim()
  if (name.length < 3) {
    return
  }
  if (NOISY_SYMBOLS.has(name.toLowerCase())) {
    return
  }
  set.add(name)
}

function collectMatches(
  content: string,
  regex: RegExp,
  onMatch: (match: RegExpExecArray) => void
): void {
  regex.lastIndex = 0
  let match = regex.exec(content)
  while (match !== null) {
    onMatch(match)
    match = regex.exec(content)
  }
}

function extractTsJs(content: string, imports: Set<string>, exportedSymbols: Set<string>): void {
  collectMatches(
    content,
    /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"\n]+)['"]/g,
    (m) => {
      if (m[1]) {
        imports.add(m[1])
      }
    }
  )
  collectMatches(content, /\b(?:import|require)\(\s*['"]([^'"\n]+)['"]\s*\)/g, (m) => {
    if (m[1]) {
      imports.add(m[1])
    }
  })
  collectMatches(
    content,
    /(?:^|\n)[ \t]*export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|type|interface|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g,
    (m) => addSymbol(exportedSymbols, m[1])
  )
  collectMatches(content, /(?:^|\n)[ \t]*export\s+(?:type\s+)?\{([^}]+)\}/g, (m) => {
    const body = m[1] ?? ''
    for (const part of body.split(',')) {
      const cleaned = part.trim().replace(/^type\s+/, '')
      const aliasParts = cleaned.split(/\s+as\s+/)
      const exported = (aliasParts[1] ?? aliasParts[0] ?? '').trim()
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exported)) {
        addSymbol(exportedSymbols, exported)
      }
    }
  })
}

function extractPython(content: string, imports: Set<string>, exportedSymbols: Set<string>): void {
  collectMatches(content, /(?:^|\n)[ \t]*from\s+([A-Za-z0-9_.]+)\s+import\b/g, (m) => {
    if (m[1]) {
      imports.add(m[1])
    }
  })
  collectMatches(content, /(?:^|\n)[ \t]*import\s+([A-Za-z0-9_.,\s]+)/g, (m) => {
    for (const part of (m[1] ?? '').split(',')) {
      const mod = part
        .trim()
        .split(/\s+as\s+/)[0]
        ?.trim()
      if (mod) {
        imports.add(mod)
      }
    }
  })
  collectMatches(content, /(?:^|\n)(?:async\s+def|def|class)\s+([A-Za-z][A-Za-z0-9_]*)/g, (m) => {
    if (m[1] && !m[1].startsWith('_')) {
      addSymbol(exportedSymbols, m[1])
    }
  })
}

function extractGo(content: string, imports: Set<string>, exportedSymbols: Set<string>): void {
  collectMatches(
    content,
    /(?:^|\n)[ \t]*import\s+(?:[A-Za-z_][A-Za-z0-9_]*\s+)?"([^"\n]+)"/g,
    (m) => {
      if (m[1]) {
        imports.add(m[1])
      }
    }
  )
  collectMatches(content, /(?:^|\n)[ \t]*import\s*\(([\s\S]*?)\)/g, (m) => {
    collectMatches(m[1] ?? '', /"([^"\n]+)"/g, (inner) => {
      if (inner[1]) {
        imports.add(inner[1])
      }
    })
  })
  collectMatches(
    content,
    /(?:^|\n)(?:func\s+(?:\([^)]+\)\s*)?|type\s+)([A-Z][A-Za-z0-9_]*)/g,
    (m) => addSymbol(exportedSymbols, m[1])
  )
}

function extractRust(content: string, imports: Set<string>, exportedSymbols: Set<string>): void {
  collectMatches(content, /(?:^|\n)[ \t]*(?:pub\s+)?use\s+([^;\n]+);/g, (m) => {
    const raw = m[1]?.trim()
    if (raw) {
      imports.add(raw)
    }
  })
  collectMatches(
    content,
    /(?:^|\n)[ \t]*pub(?:\([^)]*\))?\s+(?:async\s+)?(?:fn|struct|enum|trait|type|const|mod)\s+([A-Za-z_][A-Za-z0-9_]*)/g,
    (m) => addSymbol(exportedSymbols, m[1])
  )
}

function extractJvm(content: string, imports: Set<string>, exportedSymbols: Set<string>): void {
  collectMatches(content, /(?:^|\n)[ \t]*import\s+([A-Za-z0-9_.*]+)/g, (m) => {
    if (m[1]) {
      imports.add(m[1])
    }
  })
  collectMatches(
    content,
    /(?:^|\n)[ \t]*(?:public\s+)?(?:abstract\s+|final\s+|sealed\s+|data\s+)?(?:class|interface|enum|object|fun)\s+([A-Za-z_][A-Za-z0-9_]*)/g,
    (m) => addSymbol(exportedSymbols, m[1])
  )
}

function extractCFamily(content: string, imports: Set<string>, exportedSymbols: Set<string>): void {
  collectMatches(content, /(?:^|\n)[ \t]*#include\s+["<]([^">\n]+)[">]/g, (m) => {
    if (m[1]) {
      imports.add(m[1])
    }
  })
  collectMatches(content, /(?:^|\n)[ \t]*(?:class|struct|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/g, (m) =>
    addSymbol(exportedSymbols, m[1])
  )
}

export function extractImportsAndExports(
  filePath: string,
  content: string
): { imports: string[]; exportedSymbols: string[] } {
  const ext = getFileExtension(filePath)
  const imports = new Set<string>()
  const exportedSymbols = new Set<string>()

  if (TS_JS_EXTENSIONS.has(ext)) {
    extractTsJs(content, imports, exportedSymbols)
  } else if (PYTHON_EXTENSIONS.has(ext)) {
    extractPython(content, imports, exportedSymbols)
  } else if (GO_EXTENSIONS.has(ext)) {
    extractGo(content, imports, exportedSymbols)
  } else if (RUST_EXTENSIONS.has(ext)) {
    extractRust(content, imports, exportedSymbols)
  } else if (JVM_EXTENSIONS.has(ext)) {
    extractJvm(content, imports, exportedSymbols)
  } else if (C_FAMILY_EXTENSIONS.has(ext)) {
    extractCFamily(content, imports, exportedSymbols)
  }

  return {
    imports: Array.from(imports),
    exportedSymbols: Array.from(exportedSymbols)
  }
}
