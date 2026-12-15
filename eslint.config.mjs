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

// Phone numbers, emails, URLs, slugs and codes always read left to right. On
// Persian/Arabic pages they must sit in an LTR island, or "+98 912…" shows
// as "912… 98+" and "#3847" as "3847#": wrap shown values in <Ltr> (or give
// their element dir="ltr"), pass them to t() through ltr(), and give the
// input that holds one dir="ltr" (type tel/email/url get it from CSS).
const LTR_FIELDS = new Set(['phone', 'phone_number', 'customer_phone', 'guest_phone', 'contactPhone', 'mobile',
  'email', 'customer_email', 'guest_email', 'website', 'url', 'slug', 'order_number', 'confirmation_code',
  'iban', 'postal_code', 'postalCode', 'zip', 'ip_address', 'gatewayRef', 'card_number'])
const ltrField = (node) => {
  if (node?.type === 'ChainExpression') node = node.expression
  if (node?.type === 'LogicalExpression') return ltrField(node.left) || ltrField(node.right)
  // errors.email is a validation message, not the address
  let root = node?.object
  while (root?.type === 'MemberExpression') root = root.object
  if (root?.type === 'Identifier' && /errors$/i.test(root.name)) return null
  return node?.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
    && LTR_FIELDS.has(node.property.name) ? node.property.name : null
}
const jsxAttr = (opening, name) => opening.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === name)
const attrText = (a) => (a?.value?.type === 'Literal' ? String(a.value.value) : '')
const ltrValues = {
  meta: {
    type: 'problem',
    messages: {
      shown: '`.{{field}}` reads left to right; wrap it in <Ltr> from @/components/ui (or give its element dir="ltr").',
      message: '`.{{field}}` reads left to right; pass it to t() as ltr(value) from @/utils/bidi.',
      input: 'This field holds a left-to-right value ({{what}}); give it dir="ltr".',
      icon: 'dir="ltr" here also turns the row around, so the icon lands on the wrong side in Persian/Arabic; put only the value in <Ltr>.',
      contact: 'The phone/email icon must stay on the left of its value in every language, and the number must be a call link; use <PhoneLink> / <EmailLink> from @/components/ui.',
    },
  },
  create(context) {
    // Icons: lucide components imported in this file, or a raw <svg>.
    const icons = new Set()
    const contactIcons = new Set()
    const hasIcon = (el) => el.children.some((c) => c.type === 'JSXElement' && c.openingElement.name.type === 'JSXIdentifier'
      && (c.openingElement.name.name === 'svg' || icons.has(c.openingElement.name.name)))
    const isolated = (el) => {
      const o = el?.openingElement
      if (!o) return false
      const tag = o.name.type === 'JSXIdentifier' ? o.name.name : ''
      if (tag === 'Ltr' || tag === 'bdi' || tag === 'code' || jsxAttr(o, 'dir')) return true
      if (tag === 'span' && /\bfont-mono\b/.test(attrText(jsxAttr(o, 'className')))) return true
      if (tag === 'a') {
        const href = jsxAttr(o, 'href')?.value
        const lead = href?.type === 'Literal' ? href.value
          : href?.expression?.type === 'TemplateLiteral' ? href.expression.quasis[0].value.cooked : ''
        // globals.css makes a tel:/mailto: link LTR only when it holds no icon
        if (/^(tel|mailto):/.test(lead ?? '') && !hasIcon(el)) return true
      }
      return false
    }
    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'lucide-react') return
        for (const sp of node.specifiers) {
          icons.add(sp.local.name)
          if (/^(Phone|Mail)$/.test(sp.imported?.name ?? '')) contactIcons.add(sp.local.name)
        }
      },
      JSXElement(node) {
        const o = node.openingElement
        if (o.name.type !== 'JSXIdentifier' || /^(input|textarea|select|svg)$/.test(o.name.name)) return
        // A phone/mail icon next to the value itself, in a hand-made row
        const isValue = (c) => c.type === 'JSXExpressionContainer'
          ? [c.expression, c.expression.consequent, c.expression.alternate].some((e) => e && ltrField(e))
          : c.type === 'JSXElement' && isolated(c)
        const contact = node.children.some((c) => c.type === 'JSXElement' && contactIcons.has(c.openingElement.name.name))
        if (contact && node.children.some(isValue)) context.report({ node: o, messageId: 'contact' })
        else if (attrText(jsxAttr(o, 'dir')) === 'ltr' && hasIcon(node)) context.report({ node: o, messageId: 'icon' })
      },
      JSXExpressionContainer(node) {
        if (node.parent.type !== 'JSXElement') return
        const e = node.expression
        const parts = e.type === 'TemplateLiteral' ? e.expressions
          : e.type === 'ConditionalExpression' ? [e.consequent, e.alternate]
          : e.type === 'LogicalExpression' && e.operator === '&&' ? [e.right]
          : [e]
        for (const part of parts) {
          const f = ltrField(part)
          if (f && !isolated(node.parent)) context.report({ node: part, messageId: 'shown', data: { field: f } })
        }
      },
      Property(node) {
        const call = node.parent?.parent
        if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || !/^t[A-Z]?\w*$/.test(call.callee.name)) return
        const value = node.value.type === 'TemplateLiteral' ? node.value.expressions : [node.value]
        for (const part of value) {
          const f = ltrField(part)
          if (f) context.report({ node: part, messageId: 'message', data: { field: f } })
        }
      },
      JSXOpeningElement(node) {
        const tag = node.name.type === 'JSXIdentifier' ? node.name.name : ''
        if (!/^(input|Input|textarea|Textarea)$/.test(tag) || jsxAttr(node, 'dir')) return
        const type = attrText(jsxAttr(node, 'type'))
        if (['tel', 'email', 'url', 'checkbox', 'radio', 'hidden', 'file', 'password', 'number', 'color', 'range'].includes(type)) return
        let what = null
        const mode = attrText(jsxAttr(node, 'inputMode'))
        const auto = attrText(jsxAttr(node, 'autoComplete'))
        if (['tel', 'email', 'url'].includes(mode)) what = `inputMode="${mode}"`
        else if (/^(tel|email|url)\b/.test(auto)) what = `autoComplete="${auto}"`
        else {
          const value = jsxAttr(node, 'value')?.value?.expression
          const f = ltrField(value)
          if (f) what = `.${f}`
          for (const a of node.attributes) {
            if (what || a.type !== 'JSXSpreadAttribute') continue
            const c = a.argument
            const name = c.type === 'CallExpression' && c.arguments[0]?.type === 'Literal' && /register$/.test(c.callee.name ?? c.callee.property?.name ?? '')
              ? String(c.arguments[0].value).split('.').pop() : null
            if (name && LTR_FIELDS.has(name)) what = `register('${name}')`
          }
        }
        if (what) context.report({ node, messageId: 'input', data: { what } })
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
  plugins: { samoon: { rules: { 'logical-classes': logicalClasses, 'localized-dates': localizedDates, 'ltr-values': ltrValues } } },
  rules: { 'samoon/logical-classes': 'error', 'samoon/localized-dates': 'error', 'samoon/ltr-values': 'error' },
})

export default eslintConfig
