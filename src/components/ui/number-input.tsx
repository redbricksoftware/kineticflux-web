import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/catalyst/input'

interface Limits {
  /** Only whole numbers. */
  whole?: boolean
  min?: number
  max?: number
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

/** What the text means: undefined for no number, NaN for text that is none or not one within the limits. */
export function readNumber(text: string, { whole = false, min = -Infinity, max = Infinity }: Limits = {}): number | undefined {
  if (text.trim() === '') return undefined
  const value = NUMBER.test(text.trim()) ? Number(text) : NaN
  // Not isInteger: a larger one is stored as another number than the one that was typed.
  const isUsable = (whole ? Number.isSafeInteger(value) : Number.isFinite(value)) && value >= min && value <= max
  return isUsable ? value + 0 : NaN // + 0: "-0" is 0
}

/** The number as text; anything else that is stored, as it is. */
const textOf = (value: unknown): string =>
  value === undefined || value === null || Number.isNaN(value) ? '' : typeof value === 'string' ? value : typeof value === 'number' ? String(value) : JSON.stringify(value)

/**
 * A number as it is being typed. A field of type "number" has no text to ask for on the way to a number ("-", "1e"):
 * it says that it is empty, so what is typed next is taken for all there is, and 1e3 becomes 3.
 *
 * `onChange` gets NaN for text that cannot be used, and nobody else has to know why: the field says so when it is
 * left, and `canBeSaved` and a native form refuse it.
 */
export function useNumberText(value: unknown, onChange: (value: number | undefined) => void, limits: Limits) {
  const { t } = useTranslation('common')
  const [text, setText] = useState(() => textOf(value))
  const [seen, setSeen] = useState(value)
  const [isTold, setIsTold] = useState(false)
  const read = readNumber(text, limits)

  // Another value replaces the text. The same one in another spelling is what is being typed.
  if (!Object.is(value, seen)) {
    setSeen(value)
    if (!Object.is(read, value ?? undefined)) {
      setText(textOf(value))
      setIsTold(false)
    }
  }

  // What was stored before and nobody changed is not refused: it would block every other change.
  const isRefused = Number.isNaN(read) && text !== textOf(value)
  const { whole, min, max } = limits
  const reason =
    min !== undefined && max !== undefined ? t('number.between', { min, max })
    : min !== undefined ? t('number.atLeast', { min })
    : whole ? t('number.whole')
    : t('number.none')

  return {
    error: isRefused && isTold ? reason : null,
    isRefused,
    field: {
      ref: (field: HTMLInputElement | null) => {
        field?.setCustomValidity(isRefused ? reason : '')
      },
      value: text,
      onInvalid: () => setIsTold(true),
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        setText(e.target.value)
        setIsTold(false)
        const typed = readNumber(e.target.value, limits)
        if (!Object.is(typed, value ?? undefined)) onChange(typed)
      },
      onBlur: () => {
        if (isRefused) setIsTold(true)
        else setText(textOf(value))
      },
    },
  }
}

export function NumberInput({
  value,
  onChange,
  whole,
  min,
  max,
  invalid,
  ...input
}: Limits & {
  value: number | undefined
  /** NaN: what is typed is no such number. */
  onChange: (value: number | undefined) => void
} & Omit<React.ComponentProps<typeof Input>, 'type' | 'value' | 'onChange' | 'onBlur' | 'min' | 'max' | 'defaultValue'>) {
  const { error, field } = useNumberText(value, onChange, { whole, min, max })
  return (
    <>
      <Input {...input} type="text" inputMode={whole ? 'numeric' : 'decimal'} {...field} invalid={invalid || error !== null} />
      {error && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </>
  )
}
