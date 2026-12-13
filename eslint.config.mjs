import { dirname } from 'path'
import { fileURLToPath } from 'url'
import { FlatCompat } from '@eslint/eslintrc'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const compat = new FlatCompat({ baseDirectory: __dirname })

// Physical left/right Tailwind classes do not flip for Persian/Arabic (RTL).
// Use the logical ones: ms/me, ps/pe, start/end, text-start/end,
// border-s/e, rounded-s/e. left-1/2 / right-1/2 stay allowed (centring).
const PHYSICAL = /^(?:-?m[lr]-.+|p[lr]-.+|-?(?:left|right)-.+|text-(?:left|right)|border-[lr](?:-.+)?|rounded-[lr](?:-.+)?)$/
const ALLOWED = /^-?(?:left|right)-(?:1\/2|side$|to-)/
const physicalClassIn = (text) => {
  if (typeof text !== 'string') return null
  for (const token of text.split(/\s+/)) {
    const core = token.split(':').pop() // drop variants such as sm: / hover:
    if (PHYSICAL.test(core) && !ALLOWED.test(core)) return core
  }
  return null
}
const logicalClasses = {
  meta: { type: 'problem', messages: { physical: '"{{cls}}" does not flip in RTL; use the logical class (ms/me, ps/pe, start/end, text-start/end, border-s/e).' } },
  create(context) {
    const check = (node, text) => {
      const cls = physicalClassIn(text)
      if (cls) context.report({ node, messageId: 'physical', data: { cls } })
    }
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    }
  },
}

// Dates must follow the viewer's language (Persian calendar for fa) and time
// zone: format them with useDateTime() from '@/i18n/hooks' (or
// src/lib/datetime.ts), never with the browser's own default locale/zone.
const localizedDates = {
  meta: {
    type: 'problem',
    messages: {
      bare: '{{what}} ignores the app language and time zone; use useDateTime() from @/i18n/hooks (dt.format / dt.day / dt.clock).',
      nativeInput: '<input type="{{type}}"> is always Gregorian; use DateField / DateTimeField from @/components/ui/DateField.',
      raw: '`{{what}}` is shown as the server sent it (Gregorian, Latin digits); write it with dt.day / dt.clock / dt.format.',
    },
  },
  create(context) {
    // The formatter itself and the few places that only read a zone or a year.
    const own = /src[\\/](lib[\\/](datetime|calendar-month|site-footer)|components[\\/]layout[\\/]footer[\\/]SiteFooterView)\.tsx?$/.test(context.filename)
    // Fields that hold a date, a wall-clock time or a moment.
    const TIME_FIELDS = new Set(['date', 'time', 'end_time', 'ends', 'starts', 'at', 'local_date', 'local_time', 'local_end_time',
      'reserved_at', 'created_at', 'updated_at', 'starts_at', 'ends_at', 'ready_at', 'used_at', 'expires_at', 'last_activity_at'])
    const timeField = (node) => node?.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
      && TIME_FIELDS.has(node.property.name) ? node.property.name : null
    const report = (node, field) => context.report({ node, messageId: 'raw', data: { what: `.${field}` } })
    return {
      // {res.date} as page text, or `${res.time}` inside text.
      JSXExpressionContainer(node) {
        if (node.parent.type !== 'JSXElement' && node.parent.type !== 'JSXFragment') return
        const e = node.expression
        const parts = e.type === 'TemplateLiteral' ? e.expressions
          : e.type === 'ConditionalExpression' ? [e.consequent, e.alternate].flatMap((x) => (x.type === 'TemplateLiteral' ? x.expressions : [x]))
          : [e]
        for (const part of parts) { const f = timeField(part); if (f) report(part, f) }
      },
      // t('key', { time: res.time })
      Property(node) {
        const call = node.parent?.parent
        if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || !/^t[A-Z]?\w*$/.test(call.callee.name)) return
        const value = node.value.type === 'TemplateLiteral' ? node.value.expressions : [node.value]
        for (const part of value) { const f = timeField(part); if (f) report(part, f) }
      },
      NewExpression(node) {
        if (own) return
        const c = node.callee
        if (c.type === 'MemberExpression' && c.object.name === 'Intl' && c.property.name === 'DateTimeFormat' && node.arguments.length) {
          context.report({ node, messageId: 'bare', data: { what: 'new Intl.DateTimeFormat()' } })
        }
      },
      JSXAttribute(node) {
        if (node.name.name !== 'type' || node.value?.type !== 'Literal') return
        if (node.value.value === 'date' || node.value.value === 'datetime-local') {
          context.report({ node, messageId: 'nativeInput', data: { type: node.value.value } })
        }
      },
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return
        const name = callee.property.name
        if (name === 'dateTime' && callee.object.type === 'Identifier' && callee.object.name === 'format') {
          context.report({ node, messageId: 'bare', data: { what: 'useFormatter().dateTime()' } })
        } else if (name === 'toLocaleDateString' || name === 'toLocaleTimeString') {
          context.report({ node, messageId: 'bare', data: { what: `${name}()` } })
        } else if (name === 'toLocaleString' && callee.object.type === 'NewExpression' && callee.object.callee.name === 'Date') {
          context.report({ node, messageId: 'bare', data: { what: 'new Date().toLocaleString()' } })
        }
      },
    }
  },
}

const eslintConfig = [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'react/display-name': 'off',
      'prefer-const': 'error',
    },
  },
  {
    // P9.5.4 Phase J — localization guard rail. Scoped to directories
    // already fully migrated to next-intl (P9.5.3/P9.5.4); flags literal
    // JSX text as a warning (never an error — this must not block
    // legitimate runtime values or fail CI on its own) so a future edit
    // that reintroduces a hardcoded string in these directories is
    // visible in lint output. Not extended repo-wide: the ~120 files
    // documented as remaining work in docs/P9.5.4_LOCALIZATION_AUDIT.md
    // are still legitimately English and would make this rule noise
    // rather than signal there.
    files: [
      'src/components/admin/configuration/**/*.tsx',
      'src/components/admin/platform-admin/**/*.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'warn',
        {
          selector: 'JSXText[value=/[A-Za-z]{3,}/]',
          message: "Literal JSX text in an already-localized Console/Platform-admin directory — use useTranslations()/t('key') instead (P9.5.4 Phase J).",
        },
      ],
    },
  },
]

eslintConfig.push({
  files: ['src/**/*.{ts,tsx}'],
  // Modal picks physical sides on purpose (side="left"/"right"); tests may assert class names.
  ignores: ['src/components/ui/Modal.tsx', 'src/test/**'],
  plugins: { samoon: { rules: { 'logical-classes': logicalClasses, 'localized-dates': localizedDates } } },
  rules: { 'samoon/logical-classes': 'error', 'samoon/localized-dates': 'error' },
})

export default eslintConfig
