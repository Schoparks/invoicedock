import React, { createElement, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { AppMark, OverviewArt, SymbolIcon } from './symbols'
import { Toolbar, ToolbarLink, ToolbarSeparator } from '@ui-sdk/react/toolbar'
import { Dialog, DialogContent, DialogBackdrop } from '@ui-sdk/react/dialog'
import { GlassTabs } from './vendor/liquid-glass/glass-tabs'
import { GlassDialog, GlassDialogContent, GlassDialogTitle, GlassDialogDescription, GlassDialogFooter, GlassDialogClose, createConfirm } from './vendor/liquid-glass/glass-dialog'
import { GlassToaster, createToaster } from './vendor/liquid-glass/glass-toast'


// Business views supply escaped HTML. Decode it once, then render its controls as React components.
const attrNames = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', maxlength: 'maxLength',
  minlength: 'minLength', autocomplete: 'autoComplete', inputmode: 'inputMode',
  readonly: 'readOnly', spellcheck: 'spellCheck', autocapitalize: 'autoCapitalize',
  colspan: 'colSpan', rowspan: 'rowSpan', referrerpolicy: 'referrerPolicy',
}
const booleanAttrs = new Set(['required', 'disabled', 'hidden', 'checked', 'readonly', 'multiple', 'open'])
function propsOf(el) {
  const props = {}
  for (const { name, value } of el.attributes) {
    if (name === 'style') {
      props.style = {}
      for (const property of el.style) {
        const key = property.replace(/-([a-z])/g, (_, char) => char.toUpperCase())
        props.style[key] = el.style.getPropertyValue(property)
      }
    } else {
      props[attrNames[name] || name] = booleanAttrs.has(name) ? true : value
    }
  }
  return props
}

// Native controls stay in the form, including dependent selects and mixed checkboxes.
function TextField({ input, value }) {
  const field = useRef(null)
  function clear() {
    field.current.value = ''
    field.current.dispatchEvent(new Event('input', { bubbles: true }))
    field.current.focus()
  }
  return <span className="text-field">
    <input ref={field} {...input} placeholder={input.placeholder || ' '} defaultValue={value} />
    <button type="button" className="clear-field" aria-label="清空" onClick={clear}><SymbolIcon name="close" /></button>
  </span>
}

function Direction({ el }) {
  const options = Array.from(el.querySelectorAll('label'), label => ({
    label: label.textContent, value: label.querySelector('input').value,
  }))
  const [value, setValue] = useState(el.querySelector(':checked').value)
  return <><GlassTabs aria-label="匹配方式" value={value} onValueChange={setValue} options={options} />
    <input type="hidden" name="direction" value={value} /></>
}

function Navigation({ el }) {
  const viewport = useRef(matchMedia('(max-width: 760px)'))
  const [compact, setCompact] = useState(viewport.current.matches)
  const [current, setCurrent] = useState({ page: 'invoices', count: 0 })
  useLayoutEffect(() => {
    const media = viewport.current
    const resize = () => setCompact(media.matches)
    const navigate = event => setCurrent(event.detail)
    media.addEventListener('change', resize)
    document.addEventListener('docknavigation', navigate)
    return () => {
      media.removeEventListener('change', resize)
      document.removeEventListener('docknavigation', navigate)
    }
  }, [])
  useLayoutEffect(() => {
    if (!compact) return
    const link = document.querySelector('.dock-nav-item[aria-current]')
    const nav = link?.closest('nav')
    if (nav) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2
  }, [current.page, compact])
  const label = el.getAttribute('aria-label')
  return <nav aria-label={label}>
    <Toolbar aria-label={label} orientation={compact ? 'horizontal' : 'vertical'} className="dock-navigation">
      {Array.from(el.children, (item, index) => {
        if (item.localName !== 'a') return <ToolbarSeparator key={index} className="nav-divider" />
        const page = item.dataset.page
        const active = page === current.page
        return <ToolbarLink key={page} className="dock-nav-item" href={item.getAttribute('href')}
          data-page={page} aria-current={active ? 'page' : undefined}>
          <SymbolIcon name={page} className="nav-icon" />
          {Array.from(item.childNodes, (node, i) => node.id === 'invoice-count'
            ? <span key={i} className="nav-count">{current.count}</span> : view(node, i))}
        </ToolbarLink>
      })}
    </Toolbar>
  </nav>
}

function BatchTabs({ el }) {
  const options = Array.from(el.children, button => ({ value: button.dataset.value, label: button.textContent }))
  const [value, setValue] = useState(el.querySelector('.active').dataset.value)
  return <GlassTabs aria-label={el.getAttribute('aria-label')} className="dock-tabs" size="sm"
    value={value} options={options} onValueChange={next => {
      setValue(next)
      document.dispatchEvent(new CustomEvent('batchfilter', { detail: next }))
    }} />
}

function view(el, key) {
  if (el.nodeType === Node.TEXT_NODE) return el.textContent
  if (el.nodeType !== Node.ELEMENT_NODE) return null
  const tag = el.localName
  const props = propsOf(el)
  const children = () => Array.from(el.childNodes, view)
  if (tag === 'nav') return <Navigation key={key} el={el} />
  if (el.matches('.brand-symbol')) return <AppMark key={key} />
  if (el.hasAttribute('data-symbol')) return <SymbolIcon key={key} name={el.dataset.symbol} />
  if (el.hasAttribute('data-art')) return <OverviewArt key={key} sent={el.dataset.art === 'sent'} />
  if (el.matches('.tabs')) return <BatchTabs key={key} el={el} />
  if (el.matches('.match-direction-options')) return <Direction key={key} el={el} />
  if (tag === 'button' || tag === 'a' && el.matches('.btn,.link-button')) {
    return createElement(tag, { key, ...(tag === 'button' && { type: 'button' }), ...props },
      <span className="dock-button-label">{children()}</span>)
  }
  if (tag === 'select') {
    return <span className="select-field" key={key}>
      <select {...props} defaultValue={el.value}>
        {Array.from(el.options, option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.text}</option>)}
      </select>
    </span>
  }
  if (tag === 'input') {
    const { value, checked, ...input } = props
    if (el.type === 'checkbox') return <input key={key} {...input} value={value} defaultChecked={checked} />
    if (el.type === 'text' && !el.readOnly && !el.disabled) return <TextField key={key} input={input} value={value} />
    return <input key={key} {...input} defaultValue={value} />
  }
  if (tag === 'textarea') return <textarea key={key} {...props} defaultValue={el.value} />
  if (tag === 'br' || tag === 'img' || tag === 'hr') return createElement(tag, { ...props, key })
  return createElement(tag, { ...props, key }, children())
}

const roots = new Map()
function clear(target) {
  for (const [host, root] of [...roots].reverse()) {
    if (target.contains(host)) {
      root.unmount()
      roots.delete(host)
    }
  }
}
function render(target, markup) {
  clear(target)
  const template = document.createElement('template')
  template.innerHTML = markup
  const root = createRoot(target)
  roots.set(target, root)
  flushSync(() => root.render(Array.from(template.content.childNodes, view)))
}

// The same content element holds in-flight forms and viewers while the SDK manages the modal stack.
const dialogs = new Map()
function openDialog(content, canDismiss) {
  if (dialogs.has(content)) return
  const opener = document.activeElement
  const mount = document.createElement('div')
  document.body.append(mount)
  const root = createRoot(mount)
  dialogs.set(content, { root, mount, opener })
  content.hidden = false
  content.setAttribute('open', '')
  flushSync(() => root.render(<Dialog open onOpenChange={open => {
    if (!open && canDismiss()) closeDialog(content)
  }}>
    <DialogBackdrop className="dock-dim" />
    <DialogContent className="dock-dialog"
      onKeyDown={event => {
        if (event.metaKey && event.key === '.' && canDismiss()) {
          event.preventDefault()
          closeDialog(content)
        }
      }}
      aria-labelledby={content.getAttribute('aria-labelledby')}>
      <div className="dock-dialog-body" ref={node => { if (node) node.append(content) }} />
    </DialogContent>
  </Dialog>))
}
function closeDialog(content) {
  const dialog = dialogs.get(content)
  if (!dialog) return
  dialogs.delete(content)
  content.removeAttribute('open')
  content.dispatchEvent(new Event('close'))
  clear(content)
  content.remove()
  dialog.root.unmount()
  dialog.mount.remove()
  if (dialog.opener?.isConnected) dialog.opener.focus({ preventScroll: true })
}

const toast = createToaster({ duration: 4000 })
function initialize() {
  const sidebar = document.querySelector('.sidebar')
  render(sidebar, sidebar.innerHTML)
  createRoot(document.getElementById('notifications')).render(<GlassToaster toaster={toast} title="通知"
    labels={{ less: '收起', clear: '清空' }} gather={false} side="bottom" align="center" />)
}
async function confirmAction(message, action) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const root = createRoot(mount)
  const confirm = createConfirm()
  flushSync(() => root.render(<GlassDialog alert controller={confirm.controller}>
    <GlassDialogContent className="dock-alert"><GlassDialogTitle>{action}</GlassDialogTitle><GlassDialogDescription>{message}</GlassDialogDescription>
      <GlassDialogFooter><GlassDialogClose>取消</GlassDialogClose><GlassDialogClose value="confirm" variant={/^(删除|移除|移出|解散|退出|撤销|标记退回)/.test(action) ? 'destructive' : 'solid'}>{action}</GlassDialogClose></GlassDialogFooter>
    </GlassDialogContent>
  </GlassDialog>))
  try { return await confirm() } finally { root.unmount(); mount.remove() }
}
window.invoiceUI = { initialize, render, openDialog, closeDialog, confirmAction, toast }
