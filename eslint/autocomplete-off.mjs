// Browsers never suggest values in Oilio fields: every text-entry element sets
// autoComplete="off" (#262). Non-text inputs (hidden, checkbox, radio, file,
// buttons, range, color) are not text entry and are skipped. The design
// system's search fields (SearchInput, ToolbarSearch) already default to off.

const TEXT_ENTRY = new Set([
  'input',
  'textarea',
  'Input',
  'Textarea',
  'InputGroupInput',
  'CommandInput',
  'PhoneInput',
])

const NON_TEXT_TYPES = new Set([
  'hidden',
  'checkbox',
  'radio',
  'file',
  'submit',
  'button',
  'reset',
  'range',
  'color',
  'image',
])

function attribute(node, name) {
  return node.attributes.find((a) => a.type === 'JSXAttribute' && a.name.name === name)
}

function literal(attr) {
  if (!attr?.value) return null
  if (attr.value.type === 'Literal') return attr.value.value
  if (attr.value.type === 'JSXExpressionContainer' && attr.value.expression.type === 'Literal')
    return attr.value.expression.value
  return null
}

export default {
  meta: {
    type: 'problem',
    messages: {
      off: 'Set autoComplete="off" on every text field: Oilio never lets the browser suggest values (#262).',
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== 'JSXIdentifier' || !TEXT_ENTRY.has(node.name.name)) return
        const type = literal(attribute(node, 'type'))
        if (typeof type === 'string' && NON_TEXT_TYPES.has(type)) return
        if (literal(attribute(node, 'autoComplete')) === 'off') return
        context.report({ node, messageId: 'off' })
      },
    }
  },
}
