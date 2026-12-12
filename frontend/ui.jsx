import React, { createElement, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { AppMark, OverviewArt, SymbolIcon } from './symbols'
import { Toolbar, ToolbarLink, ToolbarSeparator } from '@ui-sdk/react/toolbar'
import { Dialog, DialogContent, DialogBackdrop } from '@ui-sdk/react/dialog'
import { GlassTabs } from './vendor/liquid-glass/glass-tabs'
import { GlassSelect } from './vendor/liquid-glass/glass-select'
import { GlassButton } from './vendor/liquid-glass/glass-button'
import { GlassInput } from './vendor/liquid-glass/glass-input'
import { GlassCard } from './vendor/liquid-glass/glass-card'
import { Checkbox } from './vendor/liquid-glass/controls/Checkbox'
import { GlassLayer } from './vendor/liquid-glass/glass-layer'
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

// GlassInput's default shadow extends beyond the padding of scrolling forms.
const fieldOptics = { light: .17, rimWidth: .6, shadow: 0 }
const actionOptics = { light: .38, rimWidth: .65, shadow: .48, shadowOffset: .48 }
const cardOptics = {
  bendMode: 'bezel', bendDepth: .16, refraction: .6, rimShine: .16, light: .06,
  dark: { tintColor: '#24252d', borderAlpha: .08 },
}

function selectOptions(select) {
  return Array.from(select.options, option => ({ value: option.value, label: option.text, disabled: option.disabled }))
}

// The hidden field participates in FormData and constraint validation. Only GlassSelect handles interaction.
function SelectField({ el }) {
  const native = useRef(null)
  const label = el.getAttribute('aria-label') || el.closest('label')?.querySelector('span')?.textContent || el.name
  const [options, setOptions] = useState(() => selectOptions(el))
  const [value, setValue] = useState(el.value)
  useLayoutEffect(() => {
    const select = native.current
    function replace({ detail }) {
      const source = document.createElement('select')
      source.innerHTML = detail
      setOptions(selectOptions(source))
      setValue(source.value)
    }
    select.addEventListener('optionschange', replace)
    return () => select.removeEventListener('optionschange', replace)
  }, [])
  function choose(next) {
    const select = native.current
    if (next == null || next === select.value) return
    select.value = next
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  return <div className="select-field" title={el.title || undefined}>
    <select {...propsOf(el)} ref={native} hidden tabIndex={-1} value={value}
      onChange={event => setValue(event.target.value)}
      onInvalid={event => {
        event.preventDefault()
        event.target.parentElement.querySelector('[role=combobox]').focus()
        toast('请选择' + label)
      }}>
      {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
    <GlassSelect label={label} options={options} value={value} disabled={el.disabled}
      onValueChange={choose} tempo="quick" className="dock-select" />
  </div>
}

function CheckField({ el, wrapper }) {
  const native = useRef(null)
  const [checked, setChecked] = useState(el.checked)
  const [mixed, setMixed] = useState(false)
  useLayoutEffect(() => {
    const input = native.current
    const sync = () => {
      setChecked(input.checked)
      setMixed(input.indeterminate)
    }
    input.addEventListener('checksync', sync)
    return () => input.removeEventListener('checksync', sync)
  }, [])
  useLayoutEffect(() => {
    const control = native.current.parentElement.querySelector('[role=checkbox]')
    control.setAttribute('aria-checked', mixed ? 'mixed' : String(checked))
  }, [mixed, checked])
  function choose(next) {
    const input = native.current
    input.checked = next
    input.indeterminate = false
    setChecked(next)
    setMixed(false)
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const { checked: initial, ...props } = propsOf(el)
  const label = wrapper?.querySelector('strong,span')?.textContent || el.getAttribute('aria-label')
  return <div className={`dock-check ${wrapper?.className || 'compact-check'}`}>
    <input {...props} ref={native} hidden defaultChecked={initial} />
    <Checkbox size="sm" label={label} description={wrapper?.querySelector('small')?.textContent}
      checked={checked} disabled={el.disabled} onChange={choose} />
  </div>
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
  if (el.matches('.stat,.batch-card,.data-card,.match-result')) {
    return <GlassCard key={key} {...props} role={tag === 'article' ? 'article' : props.role} optics={cardOptics} tint={.78} blur={14}>{children()}</GlassCard>
  }
  if (el.matches('.import-tools')) return <div key={key} {...props} data-glass-host="">
    <GlassLayer material="tinted" optics={actionOptics} pull={false} swell={false} />
    {children()}
  </div>
  if (tag === 'button' || tag === 'a' && el.matches('.btn,.link-button')) {
    const label = <span className="dock-button-label">{children()}</span>
    if (el.matches('.btn:not(.ghost)') &&
        !el.closest('.import-tools,.batch-actions,.member-actions,.original-actions,.receipt-address-copy')) {
      return <GlassButton key={key} type="button" {...props} asChild={tag === 'a'} tempo="quick"
        size={el.matches('.small') ? 'sm' : 'md'}
        material={el.matches('.primary,.danger') ? 'tinted' : 'clear'} tint={.58} pull={false}>
        {tag === 'a' ? <a>{label}</a> : label}
      </GlassButton>
    }
    return createElement(tag, { key, ...(tag === 'button' && { type: 'button' }), ...props }, label)
  }
  if (tag === 'select') return <SelectField key={key} el={el} />
  if (el.matches('label:has(>select)')) return <div key={key} {...props}>{children()}</div>
  if (el.matches('label:has(>input[type=checkbox])')) {
    return <CheckField key={key} wrapper={el} el={el.querySelector('input')} />
  }
  if (el.matches('input[type=checkbox]')) return <CheckField key={key} el={el} />
  if (tag === 'input') {
    if (el.type === 'hidden' || el.type === 'file') return <input key={key} {...props} />
    const { value, className, ...input } = props
    return <GlassInput key={key} {...input} defaultValue={value} className="text-field w-full"
      inputClassName={className} size={el.closest('.currency-input,.auth-card') ? 'lg' : 'md'}
      material="tinted" optics={fieldOptics} clearLabel="清空" clearable={!!el.dataset.filter && el.type === 'text'}
      onValueChange={el.dataset.filter ? next => document.dispatchEvent(new CustomEvent('inputfilter', {
        detail: { field: el.dataset.filter, value: next },
      })) : undefined} />
  }
  if (tag === 'textarea') return <div key={key} data-glass-host="" className="dock-textarea">
    <GlassLayer material="tinted" optics={fieldOptics} swell={false} pull={false} />
    <textarea {...props} defaultValue={el.value} />
  </div>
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
// The kit samples the DOM for refraction. Never sample text behind a modal backdrop.
function syncGlassBackdrop() {
  for (const el of document.querySelectorAll('.workspace,.sidebar')) {
    el.toggleAttribute('data-glass-skip', dialogs.size > 0)
  }
}
function openDialog(content, canDismiss) {
  if (dialogs.has(content)) return
  const opener = document.activeElement
  const mount = document.createElement('div')
  document.body.append(mount)
  const root = createRoot(mount)
  dialogs.set(content, { root, mount, opener })
  syncGlassBackdrop()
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
  syncGlassBackdrop()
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
  const mode = matchMedia('(prefers-color-scheme: dark)')
  const syncTheme = () => document.documentElement.classList.toggle('dark', mode.matches)
  syncTheme()
  mode.addEventListener('change', syncTheme)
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
