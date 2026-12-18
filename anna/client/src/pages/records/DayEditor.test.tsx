// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutDay, WorkoutGateway } from '@douding/shared'
import { DayEditor } from './DayEditor'
import { WorkoutService } from '../../services/workout.service'

/**
 * 轻量编辑器：回填、校验、防重复提交、写失败保留草稿、
 * 写成功读失败只重试读取（H06 场景）、未保存确认。
 */

const TODAY = '2026-12-18'
const EXISTING: WorkoutDay = {
  date: TODAY,
  bodyParts: ['腿'],
  durationMinutes: 40,
  notes: '深蹲比上次轻松',
}

type DeferredGateway = WorkoutGateway & {
  saveCalls: Array<{ resolve: (day: WorkoutDay) => void; reject: (error: unknown) => void; input: WorkoutDay }>
  getCalls: Array<{ resolve: (day: WorkoutDay | null) => void; reject: (error: unknown) => void }>
}

function createDeferredGateway(): DeferredGateway {
  const saveCalls: DeferredGateway['saveCalls'] = []
  const getCalls: DeferredGateway['getCalls'] = []
  const gateway: WorkoutGateway = {
    saveDay: (input: WorkoutDay) =>
      new Promise((resolve, reject) => {
        saveCalls.push({ resolve, reject, input })
      }),
    getDay: () =>
      new Promise((resolve, reject) => {
        getCalls.push({ resolve, reject })
      }),
    getHome: () => Promise.reject(new Error('getHome 不应被编辑器调用')),
  }
  return Object.assign(gateway, { saveCalls, getCalls }) as DeferredGateway
}

function renderEditor(initial: WorkoutDay | null, gateway: DeferredGateway) {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(
    <DayEditor
      date={initial?.date ?? TODAY}
      today={TODAY}
      initial={initial}
      workout={new WorkoutService(gateway)}
      onClose={onClose}
      onSaved={onSaved}
    />,
  )
  return { onSaved, onClose }
}

const settle = (flush: () => void) =>
  act(async () => {
    flush()
  })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 18, 15, 0, 0).getTime() })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('回填与校验', () => {
  it('编辑已有记录：部位、时长、备注全部回填，日期锁定显示', () => {
    const gateway = createDeferredGateway()
    renderEditor(EXISTING, gateway)
    expect(screen.getByText('编辑训练记录')).toBeTruthy()
    expect(screen.getByText(/12月18日 星期五 · 今天（日期锁定）/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '腿' }).getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByLabelText(/训练时长/) as HTMLInputElement).value).toBe('40')
    expect((screen.getByLabelText(/备注（选填）/) as HTMLTextAreaElement).value).toBe('深蹲比上次轻松')
    // 无日期输入控件（锁定）
    expect(document.querySelector('#editor-duration')).toBeTruthy()
    expect(document.querySelectorAll('input[type="date"]').length).toBe(0)
  })

  it('新增模式：默认 30 分钟、无部位；空部位保存被即时拦截', async () => {
    const gateway = createDeferredGateway()
    renderEditor(null, gateway)
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('至少选择一个训练部位')).toBeTruthy()
    expect(gateway.saveCalls).toHaveLength(0)
  })
})

describe('保存语义（H06）', () => {
  function fillForm() {
    fireEvent.click(screen.getByRole('button', { name: '胸' }))
    setNativeValue(screen.getByLabelText(/训练时长/) as HTMLInputElement, '45')
  }

  it('保存成功并读回一致后回调 onSaved；读回调用与保存同一日期', async () => {
    const gateway = createDeferredGateway()
    const { onSaved, onClose } = renderEditor(null, gateway)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(gateway.saveCalls).toHaveLength(1)

    await settle(() => {
      gateway.saveCalls[0]!.resolve({ ...gateway.saveCalls[0]!.input })
    })
    expect(gateway.getCalls).toHaveLength(1)
    await settle(() => {
      gateway.getCalls[0]!.resolve(gateway.saveCalls[0]!.input)
    })
    expect(onSaved).toHaveBeenCalledWith(TODAY, gateway.saveCalls[0]!.input)
    expect(onClose).not.toHaveBeenCalled() // 关闭由调用方负责
  })

  it('写失败：保留草稿并提示可重试，不触发读回', async () => {
    const gateway = createDeferredGateway()
    renderEditor(null, gateway)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await settle(() => {
      gateway.saveCalls[0]!.reject(new Error('STORAGE_UPSTREAM 存储服务暂时不可用，请稍后重试'))
    })
    expect(screen.getByText(/保存失败：STORAGE_UPSTREAM/)).toBeTruthy()
    // 草稿保留
    expect(screen.getByRole('button', { name: '胸' }).getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByLabelText(/训练时长/) as HTMLInputElement).value).toBe('45')
    expect(gateway.getCalls).toHaveLength(0)
  })

  it('写成功读失败：显示"已保存，暂时无法读取"，只允许重试读取（保存按钮禁用）', async () => {
    const gateway = createDeferredGateway()
    renderEditor(null, gateway)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await settle(() => {
      gateway.saveCalls[0]!.resolve({ ...gateway.saveCalls[0]!.input })
    })
    await settle(() => {
      gateway.getCalls[0]!.reject(new Error('STORAGE_UPSTREAM 存储服务暂时不可用'))
    })
    expect(screen.getByText('已保存，暂时无法读取最新内容')).toBeTruthy()
    const saveButton = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement
    expect(saveButton.disabled).toBe(true)
    expect(screen.getByRole('button', { name: /重新读取/ })).toBeTruthy()

    // 读回重试成功后正常回调
    await settle(() => {
      fireEvent.click(screen.getByRole('button', { name: /重新读取/ }))
    })
    expect(gateway.getCalls).toHaveLength(2)
    await settle(() => {
      gateway.getCalls[1]!.resolve(EXISTING)
    })
    expect(screen.queryByText('已保存，暂时无法读取最新内容')).toBeNull()
  })

  it('连点保存只产生一次写入（防重复提交）', async () => {
    const gateway = createDeferredGateway()
    renderEditor(null, gateway)
    fillForm()
    const save = screen.getByRole('button', { name: '保存' })
    fireEvent.click(save)
    await settle(() => {}) // 让 React 状态落地
    fireEvent.click(save)
    fireEvent.click(save)
    expect(gateway.saveCalls).toHaveLength(1)
    await settle(() => {
      gateway.saveCalls[0]!.resolve({ ...gateway.saveCalls[0]!.input })
    })
  })

  it('保存中禁止关闭（Esc 无效）；完成前草稿不被丢弃', async () => {
    const gateway = createDeferredGateway()
    const { onClose } = renderEditor(null, gateway)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    // 保存中按 Esc
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '关闭编辑器' }).getAttribute('disabled')).not.toBeNull()
    await settle(() => {
      gateway.saveCalls[0]!.reject(new Error('STORAGE_UPSTREAM 暂时不可用'))
    })
  })
})

describe('未保存修改保护', () => {
  it('有修改时关闭需确认；放弃修改后才关闭', async () => {
    const gateway = createDeferredGateway()
    const { onClose } = renderEditor(null, gateway)
    fireEvent.click(screen.getByRole('button', { name: '胸' }))
    fireEvent.click(screen.getByRole('button', { name: '关闭编辑器' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText('有未保存的修改')).toBeTruthy()

    // 继续编辑：保留草稿
    fireEvent.click(screen.getByRole('button', { name: '继续编辑' }))
    expect(screen.getByRole('button', { name: '胸' }).getAttribute('aria-pressed')).toBe('true')

    // 放弃修改：关闭
    fireEvent.click(screen.getByRole('button', { name: '关闭编辑器' }))
    fireEvent.click(screen.getByRole('button', { name: '放弃修改' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('无修改时关闭直接生效', () => {
    const gateway = createDeferredGateway()
    const { onClose } = renderEditor(null, gateway)
    fireEvent.click(screen.getByRole('button', { name: '关闭编辑器' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
