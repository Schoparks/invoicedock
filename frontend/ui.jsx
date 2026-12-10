import React, { createElement, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { GlassButton } from './vendor/liquid-glass/glass-button'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from './vendor/liquid-glass/glass-button-group'
import { GlassCard } from './vendor/liquid-glass/glass-card'
import { GlassBadge } from './vendor/liquid-glass/glass-badge'
import { GlassLayer } from './vendor/liquid-glass/glass-layer'
import { GlassTabs } from './vendor/liquid-glass/glass-tabs'
import { GlassInput } from './vendor/liquid-glass/glass-input'
import { GlassSelect } from './vendor/liquid-glass/glass-select'
import { Checkbox } from './vendor/liquid-glass/controls/Checkbox'
import { GlassAccordion, GlassAccordionList, GlassAccordionItem, GlassAccordionTrigger, GlassAccordionContent } from './vendor/liquid-glass/glass-accordion'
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

function selectOptions(select) {
  return Array.from(select.options, option => ({ value: option.value, label: option.text, disabled: option.disabled }))
}

// Keep form submission, dependent option lists and existing change handlers tied to a single value.
function SelectField({ el, label }) {
  const native = useRef(null)
  const [options, setOptions] = useState(() => selectOptions(el))
  const [value, setValue] = useState(el.value)
  useLayoutEffect(() => {
    const select = native.current
    function sync() {
      setOptions(selectOptions(select))
      setValue(select.value)
    }
    select.addEventListener('optionschange', sync)
    return () => select.removeEventListener('optionschange', sync)
  }, [])
  function choose(next) {
    const select = native.current
    if (select.value === next) return
    select.value = next ?? ''
    setValue(select.value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  return <div className="dock-select">
    <select {...propsOf(el)} ref={native} defaultValue={el.value} hidden tabIndex={-1}
      onInvalid={event => {
        event.preventDefault()
        const trigger = native.current.parentElement.querySelector('[role=combobox]')
        trigger.focus()
        toast('请选择' + label)
      }}>
      {selectOptions(el).map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
    <GlassSelect label={label} value={value} options={options} disabled={el.disabled} onValueChange={choose} className="dock-select-control w-full" />
  </div>
}

function CheckField({ el, wrapper }) {
  const native = useRef(null)
  const [checked, setChecked] = useState(el.checked)
  const [mixed, setMixed] = useState(false)
  useLayoutEffect(() => {
    const input = native.current
    const sync = () => {
      input.parentElement.querySelector('[role=checkbox]')?.setAttribute('aria-checked', input.indeterminate ? 'mixed' : String(input.checked))
      setChecked(input.checked)
      setMixed(input.indeterminate)
    }
    input.addEventListener('checksync', sync)
    return () => input.removeEventListener('checksync', sync)
  }, [])
  function choose(next) {
    native.current.checked = next
    native.current.indeterminate = false
    setChecked(next)
    setMixed(false)
    native.current.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const label = wrapper?.querySelector('strong,span')?.textContent || el.getAttribute('aria-label')
  const { checked: initial, ...props } = propsOf(el)
  return <div className={`dock-check ${wrapper?.className || 'compact-check'}`} data-mixed={mixed || undefined}>
    <input {...props} type="checkbox" ref={native} hidden defaultChecked={initial} />
    <Checkbox label={label} description={wrapper?.querySelector('small')?.textContent}
      size="sm" checked={checked} disabled={el.disabled} onChange={choose} />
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
  const viewport = useRef(matchMedia('(max-width: 650px)'))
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
  const label = el.getAttribute('aria-label')
  return <nav aria-label={label}>
    <GlassButtonGroup aria-label={label} orientation={compact ? 'horizontal' : 'vertical'}
      size={compact ? 'md' : 'lg'} className="dock-navigation">
      {Array.from(el.children, (item, index) => {
        if (item.localName !== 'a') return <GlassButtonGroupSeparator key={index} />
        const page = item.dataset.page
        const active = page === current.page
        return <GlassButtonGroupItem key={page} asChild className="dock-nav-item">
          <a href={item.getAttribute('href')} data-page={page} aria-current={active ? 'page' : undefined}>
            {Array.from(item.childNodes, (node, i) => node.id === 'invoice-count'
              ? <span key={i} className="nav-count">{current.count}</span> : view(node, i))}
          </a>
        </GlassButtonGroupItem>
      })}
    </GlassButtonGroup>
  </nav>
}

function fieldLabel(el) {
  return el.getAttribute('aria-label') || el.closest('label')?.querySelector('span')?.textContent || el.name
}
const cardSelector = '.batch-card,.data-card,.receipt-address-card,.match-result,.stat'
function view(el, key) {
  if (el.nodeType === Node.TEXT_NODE) return el.textContent
  if (el.nodeType !== Node.ELEMENT_NODE) return null
  const tag = el.localName
  const props = propsOf(el)
  const children = () => Array.from(el.childNodes, view)
  if (tag === 'nav') return <Navigation key={key} el={el} />
  if (el.matches(cardSelector)) {
    return <GlassCard key={key} {...props} role={props.role || (tag === 'section' && props['aria-label'] ? 'region' : undefined)}
      material={el.matches('.featured') ? 'tinted' : 'clear'}>{children()}</GlassCard>
  }
  if (el.matches('.tabs')) {
    const options = Array.from(el.children, button => ({ value: button.dataset.value, label: button.textContent }))
    return <GlassTabs key={key} aria-label={props['aria-label']} className="dock-tabs" size="sm"
      value={el.querySelector('.active').dataset.value} options={options}
      onValueChange={value => document.dispatchEvent(new CustomEvent('batchfilter', { detail: value }))} />
  }
  if (el.matches('.match-direction-options')) return <Direction key={key} el={el} />
  if (el.matches('.invoice-row-actions,.original-actions') && el.children.length > 1) {
    return <GlassButtonGroup key={key} size="sm" aria-label="发票操作">
      {Array.from(el.children, (button, index) => <GlassButtonGroupItem key={index} {...propsOf(button)} className="">
        <span className="dock-button-label">{button.textContent}</span>
      </GlassButtonGroupItem>)}
    </GlassButtonGroup>
  }
  if (tag === 'button' || tag === 'a' && el.matches('.btn,.link-button')) {
    const label = <span className="dock-button-label">{children()}</span>
    const primary = el.matches('.primary')
    const large = el.closest('.filters,.upload-strip,.auth-card') !== null
    const size = large ? 'lg' : el.matches('.small,.link-button,.icon-btn') ? 'sm' : 'md'
    const tone = primary ? 'bg-[#007AFF] text-white' : 'bg-neutral-100 text-neutral-900'
    const corners = el.matches('.icon-btn') ? 'w-8 !px-0' : ''
    return <GlassButton key={key} {...props} material="tinted" asChild={tag === 'a'} size={size}
      className={`${props.className || ''} ${tone} ${corners} ${el.matches('.danger,.danger-text') ? 'text-red-700' : ''}`}>
      {tag === 'a' ? <a href={el.getAttribute('href')}>{label}</a> : label}
    </GlassButton>
  }
  if (el.matches('.badge') && el.textContent.length <= 6) return <GlassBadge key={key} className={el.className}>{el.textContent}</GlassBadge>
  if (tag === 'select') return <SelectField key={key} el={el} label={fieldLabel(el)} />
  if (el.matches('label:has(>select)')) {
    return <div key={key} {...props}>{children()}</div>
  }
  if (el.matches('label:has(>input[type=checkbox])')) return <CheckField key={key} wrapper={el} el={el.querySelector('input')} />
  if (el.matches('input[type=checkbox]')) return <CheckField key={key} el={el} />
  if (tag === 'input') {
    const { value, className, ...input } = props
    if (el.type === 'hidden' || el.type === 'file') return <input key={key} {...props} />
    return <GlassInput key={key} {...input} clearable={el.type === 'text' && !el.readOnly} clearLabel="清空" className="dock-input w-full"
      size={el.closest('.filters,.auth-card') ? 'lg' : 'md'}
      onValueChange={el.dataset.filter ? next => document.dispatchEvent(new CustomEvent('inputfilter', {
        detail: { field: el.dataset.filter, value: next },
      })) : undefined}
      inputClassName={className} defaultValue={value} />
  }
  if (tag === 'textarea') return <div key={key} data-glass-host="" className="dock-textarea">
    <GlassLayer swell={false} /><textarea {...props} defaultValue={el.value} /></div>
  if (tag === 'details') return <GlassAccordion key={key} className="dock-disclosure">
    <GlassAccordionList><GlassAccordionItem value="items"><GlassAccordionTrigger>{el.querySelector('summary').textContent}</GlassAccordionTrigger>
      <GlassAccordionContent>{Array.from(el.children).filter(child => child.localName !== 'summary').map(view)}</GlassAccordionContent>
    </GlassAccordionItem></GlassAccordionList>
  </GlassAccordion>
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
  // Controls in a form must not sample the invoice table underneath the modal.
  document.querySelector('.workspace').setAttribute('data-glass-skip', '')
  content.hidden = false
  content.setAttribute('open', '')
  flushSync(() => root.render(<GlassDialog open onOpenChange={open => {
    if (!open && canDismiss()) closeDialog(content)
  }}>
    <GlassDialogContent className="dock-dialog"
      aria-labelledby={content.getAttribute('aria-labelledby')}>
      <div className="dock-dialog-body" ref={node => { if (node) node.append(content) }} />
    </GlassDialogContent>
  </GlassDialog>))
}
function closeDialog(content) {
  const dialog = dialogs.get(content)
  if (!dialog) return
  dialogs.delete(content)
  if (!dialogs.size) document.querySelector('.workspace').removeAttribute('data-glass-skip')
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
  for (const host of document.querySelectorAll('.sidebar,.topbar')) render(host, host.innerHTML)
  createRoot(document.getElementById('notifications')).render(<GlassToaster toaster={toast} title="通知"
    labels={{ less: '收起', clear: '清空' }} gather={false} side="bottom" align="center" />)
}
async function confirmAction(message, action) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const root = createRoot(mount)
  const confirm = createConfirm()
  flushSync(() => root.render(<GlassDialog alert controller={confirm.controller}>
    <GlassDialogContent><GlassDialogTitle>{action}</GlassDialogTitle><GlassDialogDescription>{message}</GlassDialogDescription>
      <GlassDialogFooter><GlassDialogClose>取消</GlassDialogClose><GlassDialogClose value="confirm" variant="solid">{action}</GlassDialogClose></GlassDialogFooter>
    </GlassDialogContent>
  </GlassDialog>))
  try { return await confirm() } finally { root.unmount(); mount.remove() }
}
window.invoiceUI = { initialize, render, openDialog, closeDialog, confirmAction, toast }
