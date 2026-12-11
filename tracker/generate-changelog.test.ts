import { describe, expect, it } from 'vitest'
import {
  buildChangelogHtml,
  formatTable,
  richHtmlToPlainText,
  sanitizeRichHtml,
  splitTelegramMessage,
} from './generate-changelog.ts'
import type { SourcemapFile, Stats } from './types.ts'

function emptyStats(): Stats {
  return {
    isNotChanged: false,
    changed: [],
    added: [],
    removed: [],
    failed: [],
  }
}

function sourcemapFile(path: string, extra?: Partial<SourcemapFile>): SourcemapFile {
  return {
    path,
    isAdded: false,
    isChanged: true,
    fileSize: '1.2 kB (+100 B)',
    lastCommitDate: '2 hours ago',
    ...extra,
  }
}

function manyRows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    path: `spaces/JS/file-${String(index).padStart(4, '0')}.js`,
    size: '1.2 kB (+100 B)',
    date: '2 hours ago',
  }))
}

describe('buildChangelogHtml', () => {
  it('закрывает h4 у Added и Failed', () => {
    const html = buildChangelogHtml({
      ...emptyStats(),
      added: [
        sourcemapFile('spaces/JS/new.js', {
          isAdded: true,
          isChanged: false,
        }),
      ],
      failed: [
        {
          path: 'spaces/JS/broken.js',
          error: 'timeout',
        },
      ],
    })

    expect(html).toContain('<h4>Added files: 1</h4>')
    expect(html).toContain('<h4>Failed downloads: 1</h4>')
    expect(html).not.toContain('Removed files')
    expect(html).not.toMatch(/<h4>Added files: 1<h4>/)
    expect(html).not.toMatch(/<h4>Failed downloads: 1<h4>/)
  })

  it('рендерит таблицу с bordered и строками на отдельных линиях', () => {
    const html = buildChangelogHtml({
      ...emptyStats(),
      changed: [
        sourcemapFile('spaces/JS/chat.js'),
      ],
    }, {
      commitSha: 'abc123',
    })

    expect(html).toContain('<table bordered>')
    expect(html).toContain('\n<tr><th>File</th>')
    expect(html).toContain('\n<tr><td><a href=')
    expect(html).toContain('</table>')
  })
})

describe('removed files', () => {
  it('берёт список из git, а не stats.removed, и ссылается на parent SHA', () => {
    const html = buildChangelogHtml({
      ...emptyStats(),
      removed: ['/js/chat.js'],
      changed: [
        sourcemapFile('spaces/JS/chat.js'),
      ],
    }, {
      removed: ['kinotam/JS/chat.js'],
      commitSha: 'fff999aaa',
      parentSha: 'abc123def',
      summary: '<p>Суть</p><ul><li>снесли <code>chat.js</code></li></ul>',
      model: 'test-model',
    })

    expect(html).toContain('<h4>Removed files: 1</h4>')
    expect(html).toContain('blob/fff999aaa/spaces/JS/chat.js')
    expect(html).toContain('blob/abc123def/kinotam/JS/chat.js')
    expect(html).toContain('>kinotam/JS/chat.js</a>')
    expect(html).not.toContain('<s>')
    expect(html).not.toContain('/js/chat.js')
    expect(html).not.toContain('blob/master/kinotam/JS/chat.js')
    expect(html.indexOf('<h4>Changed')).toBeLessThan(html.indexOf('<h4>Removed'))
    expect(html.indexOf('<h4>Removed')).toBeLessThan(html.indexOf('<details'))
  })
})

describe('sanitizeRichHtml', () => {
  it('оставляет разрешённые теги и вырезает ссылки со скриптами', () => {
    const html = sanitizeRichHtml([
      '<script>alert(1)</script>',
      '<ul>',
      '<li><b onclick="x">kinotam:</b> <a href="https://evil.example">текст</a> <code>a > b</code></li>',
      '</ul>',
    ].join(''))

    expect(html).toContain('<ul><li><b>kinotam:</b> текст <code>a &gt; b</code></li></ul>')
    expect(html).not.toContain('<a')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('alert(1)')
    expect(html).not.toContain('onclick')
  })

  it('оборачивает голый текст в абзац', () => {
    expect(sanitizeRichHtml('просто текст > diff')).toBe('<p>просто текст &gt; diff</p>')
  })

  it('снимает html-ограждение', () => {
    expect(sanitizeRichHtml('```html\n<p>суть</p>\n```')).toBe('<p>суть</p>')
  })
})

describe('richHtmlToPlainText', () => {
  it('снимает теги и не оставляет html-сущности', () => {
    const plain = richHtmlToPlainText('<p>a &gt; b</p><ul><li><code>chat.js</code></li></ul>')

    expect(plain).toContain('a > b')
    expect(plain).toContain('- chat.js')
    expect(plain).not.toContain('<')
    expect(plain).not.toContain('&gt;')
  })
})

describe('formatTable', () => {
  it('экранирует спецсимволы в href', () => {
    const html = formatTable([
      { path: 'spaces/JS/a&b".js', size: '10 B' },
    ], { commitSha: 'abc123' })
    const href = html.match(/href="([^"]*)"/)?.[1]

    expect(href).toContain('&amp;')
    expect(href).toContain('%22')
    expect(href).not.toContain('&b')
    expect(href).not.toContain('"')
  })
})

describe('splitTelegramMessage', () => {
  it('не отдаёт пустой первый чанк на гигантской однострочной таблице', () => {
    const rows = manyRows(500)
      .map((row) => `<tr><td>${row.path}</td><td>${row.size}</td><td>${'updated-recently'.repeat(4)}</td></tr>`)
      .join('')
    const message = `<table bordered>${rows}</table>`

    expect(message.length).toBeGreaterThan(30_000)

    const chunks = splitTelegramMessage(message)

    expect(chunks.length).toBeGreaterThan(0)
    expect(chunks.every((chunk) => chunk.trim().length > 0)).toBe(true)
    expect(chunks[0]?.startsWith('<table')).toBe(true)
  })

  it('после сплита каждый кусок таблицы имеет open/close', () => {
    const html = [
      '<h4>Changed files: 250</h4>',
      formatTable(manyRows(250), { commitSha: 'abc123' }),
    ].join('\n')

    expect(html.length).toBeGreaterThan(30_000)

    const chunks = splitTelegramMessage(html)

    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((chunk) => chunk.trim().length > 0)).toBe(true)

    for (const chunk of chunks) {
      if (chunk.includes('<table')) {
        expect(chunk).toContain('<table bordered>')
        expect(chunk).toContain('</table>')
      }
    }
  })

  it('не оставляет пустых чанков на пробельном хвосте', () => {
    expect(splitTelegramMessage('   \n\n')).toEqual([])
  })
})
