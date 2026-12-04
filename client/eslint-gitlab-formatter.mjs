import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const REPORT_PATH = path.resolve(process.cwd(), 'gl-code-quality-report.json')

export default function gitlabCodeQualityFormatter(results) {
  const repoRoot = path.resolve(process.cwd(), '..')
  const issues = []
  const lines = []
  let errorCount = 0
  let warningCount = 0

  for (const result of results) {
    const relPath = path.relative(repoRoot, result.filePath).split(path.sep).join('/')

    for (const msg of result.messages) {
      const line = msg.line || 1
      const column = msg.column || 1
      const ruleId = msg.ruleId || 'eslint'
      const isError = msg.severity === 2

      if (isError) errorCount += 1
      else warningCount += 1

      const fingerprint = crypto
        .createHash('sha256')
        .update(`${relPath}:${line}:${column}:${ruleId}:${msg.message}`)
        .digest('hex')

      issues.push({
        description: `${msg.message}${msg.ruleId ? ` (${msg.ruleId})` : ''}`,
        check_name: ruleId,
        fingerprint,
        severity: isError ? 'major' : 'minor',
        location: {
          path: relPath,
          lines: { begin: line },
        },
      })

      const level = isError ? 'error' : 'warning'
      lines.push(`${relPath}:${line}:${column} [${level}] ${msg.message} (${ruleId})`)
    }
  }

  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(issues, null, 2)}\n`, 'utf8')

  if (lines.length === 0) return ''
  lines.push(`\n${errorCount} error(s), ${warningCount} warning(s)`)
  return `${lines.join('\n')}\n`
}
