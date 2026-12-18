import type { WorkoutDay } from '../contracts/workout'
import { isFutureDateString, isValidLocalDateString } from './date'

export const MIN_DURATION_MINUTES = 1
export const MAX_DURATION_MINUTES = 600
export const MAX_NOTES_LENGTH = 500

export type WorkoutField = 'date' | 'bodyParts' | 'durationMinutes' | 'notes'

export type WorkoutValidationCode =
  | 'INVALID_DATE'
  | 'FUTURE_DATE'
  | 'EMPTY_BODY_PARTS'
  | 'INVALID_DURATION'
  | 'INVALID_NOTES'
  | 'NOTES_TOO_LONG'

export type WorkoutValidationError = {
  field: WorkoutField
  code: WorkoutValidationCode
  message: string
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: WorkoutValidationError }

function fail(field: WorkoutField, code: WorkoutValidationCode, message: string): { ok: false; error: WorkoutValidationError } {
  return { ok: false, error: { field, code, message } }
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
}

/**
 * 解析并校验 saveDay 入参。
 * 前端即时校验与工具端写入前校验共用本函数。
 * today 为可选的用户端本地今天（YYYY-MM-DD），用于拒绝未来日期，避免用云端时区误判。
 */
export function parseSaveDayInput(raw: unknown): ParseResult<WorkoutDay> {
  if (!isRecord(raw)) {
    return fail('date', 'INVALID_DATE', '训练记录必须为对象')
  }

  const date = raw.date
  if (typeof date !== 'string' || !isValidLocalDateString(date)) {
    return fail('date', 'INVALID_DATE', '日期必须为真实存在的本地日历日（YYYY-MM-DD）')
  }

  if (raw.today != null) {
    if (typeof raw.today !== 'string' || !isValidLocalDateString(raw.today)) {
      return fail('date', 'INVALID_DATE', 'today 参数无效，必须为 YYYY-MM-DD')
    }
    if (isFutureDateString(date, raw.today)) {
      return fail('date', 'FUTURE_DATE', '不能打卡未来日期')
    }
  }

  const rawParts = raw.bodyParts
  if (!Array.isArray(rawParts)) {
    return fail('bodyParts', 'EMPTY_BODY_PARTS', '部位必须为字符串数组，且至少选择一项')
  }
  const bodyParts: string[] = []
  for (const part of rawParts) {
    if (typeof part !== 'string') {
      return fail('bodyParts', 'EMPTY_BODY_PARTS', '部位必须为字符串数组，且至少选择一项')
    }
    const trimmed = part.trim()
    if (trimmed !== '' && !bodyParts.includes(trimmed)) {
      bodyParts.push(trimmed)
    }
  }
  if (bodyParts.length === 0) {
    return fail('bodyParts', 'EMPTY_BODY_PARTS', '至少选择一个训练部位')
  }

  const durationMinutes = raw.durationMinutes
  if (
    typeof durationMinutes !== 'number' ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < MIN_DURATION_MINUTES ||
    durationMinutes > MAX_DURATION_MINUTES
  ) {
    return fail(
      'durationMinutes',
      'INVALID_DURATION',
      `训练时长必须为 ${MIN_DURATION_MINUTES}-${MAX_DURATION_MINUTES} 的整数分钟`,
    )
  }

  const rawNotes = raw.notes
  let notes: string | null = null
  if (rawNotes != null) {
    if (typeof rawNotes !== 'string') {
      return fail('notes', 'INVALID_NOTES', '备注必须为字符串或留空')
    }
    const trimmed = rawNotes.trim()
    if (trimmed.length > MAX_NOTES_LENGTH) {
      return fail('notes', 'NOTES_TOO_LONG', `备注不能超过 ${MAX_NOTES_LENGTH} 字`)
    }
    notes = trimmed === '' ? null : trimmed
  }

  return { ok: true, value: { date, bodyParts, durationMinutes, notes } }
}

/** 解析并校验 getDay 入参。 */
export function parseGetDayInput(raw: unknown): ParseResult<{ date: string }> {
  if (!isRecord(raw)) {
    return fail('date', 'INVALID_DATE', '参数必须为对象')
  }
  const date = raw.date
  if (typeof date !== 'string' || !isValidLocalDateString(date)) {
    return fail('date', 'INVALID_DATE', '日期必须为真实存在的本地日历日（YYYY-MM-DD）')
  }
  return { ok: true, value: { date } }
}
