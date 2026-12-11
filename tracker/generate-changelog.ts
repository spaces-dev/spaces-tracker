import { Config } from './config.ts'
import { openRouterHeaders } from './openrouter.ts'
import { escapeHtml, getDeletedFiles, getGitDiff } from './utils.ts'
import type { Stats } from './types.ts'

const MESSAGE_LIMIT = 30_000
const TABLE_OPEN = '<table bordered>'
const TABLE_CLOSE = '</table>'
const DETAILS_OPEN = '<details open>'
const DETAILS_CLOSE = '</details>'
const ALLOWED_SUMMARY_TAGS = new Set(['p', 'ul', 'li', 'b', 'code', 's'])

const SUMMARY_SYSTEM_PROMPT = [
  'You are a technical assistant that analyzes a git diff.',
  'Write a brief summary in Russian for professionals, using brief technical language and light Russian slang.',
  'Name concrete files and symbols. Say what was removed, added, or rewritten. No fluff.',
  'Output Telegram rich HTML only. Allowed tags: <p>, <ul>, <li>, <b>, <code>, <s>. No attributes.',
  'Shape: one <p> with the gist, then one <ul> with 4-8 <li> items.',
  'Put paths and identifiers in <code>. Mention deleted files explicitly in the list.',
  'Do not use Markdown, headings, tables, links, or any other tags.',
].join(' ')

function escapeHtmlAttr(value: string) {
  return escapeHtml(value).replace(/"/g, '&quot;')
}

function decodeBasicEntities(text: string) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, '\'')
}

function unwrapFence(input: string) {
  const trimmed = input.trim()
  if (!trimmed.startsWith('```')) return trimmed

  const firstNewline = trimmed.indexOf('\n')
  if (firstNewline === -1) return trimmed

  const opening = trimmed.slice(0, firstNewline).trim().toLowerCase()
  if (opening !== '```' && opening !== '```html') return trimmed

  const body = trimmed.slice(firstNewline + 1)
  const closeAt = body.lastIndexOf('```')
  if (closeAt === -1) return body.trim()
  return body.slice(0, closeAt).trim()
}

function stripDangerousBlocks(input: string) {
  return input
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
}

export function sanitizeRichHtml(input: string) {
  const source = stripDangerousBlocks(unwrapFence(input))
  const parts: string[] = []
  const stack: string[] = []
  let index = 0

  const pushText = (text: string) => {
    if (!text) return
    parts.push(escapeHtml(decodeBasicEntities(text)))
  }

  while (index < source.length) {
    if (source[index] !== '<') {
      const next = source.indexOf('<', index)
      const end = next === -1
        ? source.length
        : next
      pushText(source.slice(index, end))
      index = end
      continue
    }

    if (stack.at(-1) === 'code') {
      const closeAt = source.toLowerCase().indexOf('</code>', index)
      if (closeAt === -1) {
        pushText(source.slice(index))
        break
      }
      pushText(source.slice(index, closeAt))
      parts.push('</code>')
      stack.pop()
      index = closeAt + '</code>'.length
      continue
    }

    const rest = source.slice(index)
    const closeMatch = rest.match(/^<\/([a-z][\w:-]*)\s*>/i)
    if (closeMatch) {
      const tag = closeMatch[1].toLowerCase()
      index += closeMatch[0].length
      if (!ALLOWED_SUMMARY_TAGS.has(tag)) continue
      const openIndex = stack.lastIndexOf(tag)
      if (openIndex === -1) continue
      while (stack.length > openIndex) {
        parts.push(`</${stack.pop()}>`)
      }
      continue
    }

    const openMatch = rest.match(/^<([a-z][\w:-]*)\b[^>]*>/i)
    if (openMatch) {
      const tag = openMatch[1].toLowerCase()
      const raw = openMatch[0]
      index += raw.length
      const selfClosing = raw.endsWith('/>')
      if (!ALLOWED_SUMMARY_TAGS.has(tag) || selfClosing) continue
      parts.push(`<${tag}>`)
      stack.push(tag)
      continue
    }

    pushText('<')
    index += 1
  }

  while (stack.length > 0) {
    parts.push(`</${stack.pop()}>`)
  }

  const html = parts.join('').trim()
  const textOnly = html.replace(/<[^>]+>/g, '').trim()
  if (!textOnly) {
    const plain = escapeHtml(source.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
    return plain
      ? `<p>${plain}</p>`
      : ''
  }

  if (/<(?:p|ul)\b/.test(html)) return html
  if (/<li\b/.test(html)) return `<ul>${html}</ul>`
  return `<p>${html}</p>`
}

export function richHtmlToPlainText(html: string) {
  const withItems = html
    .replace(/<li>/gi, '\n- ')
    .replace(/<\/p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')

  return decodeBasicEntities(withItems)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function generateAiSummary(diff: string): Promise<{ summary: string, model?: string }> {
  if (!process.env.OPENROUTER_API_KEY) {
    console.log('⚠️ OPENROUTER_API_KEY is not set')
    return {
      summary: sanitizeRichHtml('OPENROUTER_API_KEY is not set'),
    }
  }

  let lastError = ''

  for (const model of Config.Models) {
    try {
      console.log(`🤔 Generating summary with ${model}...`)

      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: openRouterHeaders(process.env.OPENROUTER_API_KEY),
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: SUMMARY_SYSTEM_PROMPT,
            },
            { role: 'user', content: diff },
          ],
        }),
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`OpenRouter API error (${response.status}): ${text}`)
      }

      const data = await response.json()
      const summary = data.choices?.[0]?.message?.content || ''
      if (summary) {
        return {
          summary: sanitizeRichHtml(summary),
          model,
        }
      }
    } catch (error: any) {
      console.error(`Failed to generate summary with ${model}:`, error.message)
      lastError = error.message
    }
  }

  return {
    summary: sanitizeRichHtml(`Failed to generate summary: ${lastError}`),
  }
}

export interface ChangelogExtras {
  summary?: string
  model?: string
  removed?: string[]
  commitSha?: string
  parentSha?: string
}

export function buildChangelogHtml(
  stats: Stats,
  extras?: ChangelogExtras,
) {
  const lines: string[] = []
  const removed = extras?.removed ?? []

  if (stats.changed.length > 0) {
    lines.push(`<h4>Changed files: ${stats.changed.length}</h4>`)
    lines.push(
      formatTable(
        stats.changed.map((file) => ({
          path: file.path,
          size: file.fileSize,
          date: file.lastCommitDate,
        })),
        { commitSha: extras?.commitSha },
      ),
    )
  }

  if (stats.added.length > 0) {
    lines.push(`<h4>Added files: ${stats.added.length}</h4>`)
    lines.push(
      formatTable(
        stats.added.map((file) => ({
          path: file.path,
          size: file.fileSize,
        })),
        { commitSha: extras?.commitSha },
      ),
    )
  }

  if (removed.length > 0) {
    lines.push(`<h4>Removed files: ${removed.length}</h4>`)
    lines.push(
      formatTable(
        removed.map((file) => ({
          path: file,
          deleted: true,
        })),
        { parentSha: extras?.parentSha },
      ),
    )
  }

  if (stats.failed.length > 0) {
    lines.push(`<h4>Failed downloads: ${stats.failed.length}</h4>`)
    const errorTable = formatTable(
      stats.failed.map((file) => ({
        path: file.path,
        size: file.error,
      })),
      { commitSha: extras?.commitSha },
    ).replace('<th>Size</th>', '<th>Error</th>')
    lines.push(errorTable)
  }

  if (extras?.summary) {
    const label = extras.model
      ? `Summary (${extras.model})`
      : 'Summary'
    lines.push(`${DETAILS_OPEN}<summary>${escapeHtml(label)}</summary>`)
    lines.push(extras.summary.trim())
    lines.push(DETAILS_CLOSE)
  }

  return lines.join('\n')
}

export async function generateChangelog(stats: Stats) {
  const deleted = await getDeletedFiles()
  const diff = await getGitDiff()
  const { summary, model } = await generateAiSummary(diff)
  const commitMessage = `chore: Changed ${stats.changed.length + stats.added.length} files

${model
  ? `Summary: ${model}`
  : 'Summary'}
${richHtmlToPlainText(summary)}
`

  return {
    commitMessage,
    renderTelegramMessage: (commitSha: string) => splitTelegramMessage(buildChangelogHtml(stats, {
      summary,
      model,
      removed: deleted.paths,
      parentSha: deleted.parentSha,
      commitSha,
    })),
  }
}

interface TableRow {
  path: string
  size?: string
  date?: string | null
  deleted?: boolean
}

interface FileLinkShas {
  commitSha?: string
  parentSha?: string
}

function blobUrl(sha: string, path: string) {
  return encodeURI(`https://github.com/${process.env.REPOSITORY}/blob/${sha}/${path}`)
}

export function formatTable(rows: TableRow[], shas: FileLinkShas = {}) {
  if (rows.length === 0) return ''

  const hasSize = rows.some((row) => row.size)
  const hasDate = rows.some((row) => row.date)

  const headerRow = [
    '<tr>',
    '<th>File</th>',
    hasSize ? '<th>Size</th>' : '',
    hasDate ? '<th>Last update</th>' : '',
    '</tr>',
  ].filter(Boolean).join('')

  const bodyRows = rows.map((row) => {
    const sha = row.deleted
      ? shas.parentSha
      : shas.commitSha
    const fileUrl = sha
      ? blobUrl(sha, row.path)
      : ''
    const label = escapeHtml(row.path)
    const fileCell = fileUrl
      ? `<td><a href="${escapeHtmlAttr(fileUrl)}">${label}</a></td>`
      : `<td>${label}</td>`
    const sizeCell = hasSize
      ? `<td>${row.size
        ? escapeHtml(row.size)
        : ''}</td>`
      : ''
    const dateCell = hasDate
      ? `<td>${row.date
        ? escapeHtml(row.date)
        : ''}</td>`
      : ''
    return `<tr>${fileCell}${sizeCell}${dateCell}</tr>`
  })

  return [
    TABLE_OPEN,
    headerRow,
    ...bodyRows,
    TABLE_CLOSE,
  ].join('\n')
}

function getClosingTag(openTag: string) {
  if (openTag === DETAILS_OPEN) return DETAILS_CLOSE
  if (openTag.startsWith('<table')) return TABLE_CLOSE
  return ''
}

function getOpenTag(line: string) {
  if (line.includes(DETAILS_OPEN)) return DETAILS_OPEN
  const tableOpen = line.match(/<table\b[^>]*>/)
  if (tableOpen) return tableOpen[0]
  return null
}

export function splitTelegramMessage(message: string): string[] {
  const chunks: string[] = []
  let currentChunk = ''
  let currentOpenTag: string | null = null

  for (const line of message.split('\n')) {
    const newOpenTag = getOpenTag(line)
    const isClosing = line.includes(DETAILS_CLOSE) || line.includes(TABLE_CLOSE)
    const potentialChunk = currentChunk + (currentChunk ? '\n' : '') + line

    if (potentialChunk.length > MESSAGE_LIMIT) {
      if (currentChunk.trim()) {
        const closedChunk = currentOpenTag
          ? currentChunk + getClosingTag(currentOpenTag)
          : currentChunk
        chunks.push(closedChunk)
      }
      currentChunk = currentOpenTag
        ? `${currentOpenTag}\n${line}`
        : line
    } else {
      currentChunk = potentialChunk
    }

    if (newOpenTag) currentOpenTag = newOpenTag
    if (isClosing) currentOpenTag = null
  }

  if (currentChunk.trim()) {
    if (currentOpenTag) currentChunk += getClosingTag(currentOpenTag)
    chunks.push(currentChunk)
  }

  return chunks
}
