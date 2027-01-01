import type { ReactNode } from 'react'
import * as Headless from '@headlessui/react'
import clsx from 'clsx'
import { useController } from 'react-hook-form'
import type { Control, FieldValues, Path, RegisterOptions } from 'react-hook-form'
import { Field, Label, Description, ErrorMessage } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Textarea } from '@/components/catalyst/textarea'
import { Select } from '@/components/catalyst/select'
import { Switch } from '@/components/catalyst/switch'
import { Checkbox } from '@/components/catalyst/checkbox'
import { Listbox, ListboxOption, ListboxLabel } from '@/components/catalyst/listbox'
import { Combobox, ComboboxOption, ComboboxLabel } from '@/components/catalyst/combobox'
import { RadioGroup, Radio } from '@/components/catalyst/radio'

interface BaseFieldProps<T extends FieldValues> {
  control: Control<T>
  name: Path<T>
  label: ReactNode
  description?: ReactNode
  rules?: RegisterOptions<T, Path<T>>
}

// NOTE: Catalyst controls (Input, Textarea, Select, Listbox, Combobox) accept
// `invalid?: boolean` from Headless UI, which renders `data-invalid=""` on the
// element itself. Catalyst's CSS uses `data-invalid:` selectors on the element's
// OWN attribute — an ancestor div with data-invalid does NOT propagate styling.
// Therefore `invalid` goes directly on the control, not on a wrapper.
// Switch, Checkbox, and RadioGroup do NOT accept invalid — for those we only
// render the conditional <ErrorMessage>.

export function TextField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
  type = 'text',
  ...input
}: BaseFieldProps<T> & { type?: string } & Omit<React.ComponentProps<typeof Input>, 'name'>) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field>
      <Label>{label}</Label>
      {description ? <Description>{description}</Description> : null}
      {/* Coerce value so the input is controlled from the first render even when
          the parent useForm omits defaultValues (field.value would be undefined,
          which makes React treat the input as uncontrolled until first input and
          then warn "changing an uncontrolled input to be controlled"). */}
      <Input {...input} type={type} {...field} value={field.value ?? ''} invalid={!!fieldState.error} />
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

export function TextareaField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
  ...rest
}: BaseFieldProps<T> & Omit<React.ComponentProps<typeof Textarea>, 'name'>) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field>
      <Label>{label}</Label>
      {description ? <Description>{description}</Description> : null}
      <Textarea {...rest} {...field} value={field.value ?? ''} invalid={!!fieldState.error} />
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

export function SelectField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
  children,
  ...rest
}: BaseFieldProps<T> & Omit<React.ComponentProps<typeof Select>, 'name'>) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field>
      <Label>{label}</Label>
      {description ? <Description>{description}</Description> : null}
      <Select {...rest} {...field} invalid={!!fieldState.error}>
        {children}
      </Select>
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

// Switch does not accept invalid — error message only.
export function SwitchField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
}: BaseFieldProps<T>) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field className="flex items-center justify-between gap-4">
      <span>
        <Label>{label}</Label>
        {description ? <Description>{description}</Description> : null}
      </span>
      <Switch checked={!!field.value} onChange={field.onChange} name={field.name} />
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

// Checkbox does not accept invalid — error message only.
export function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
}: BaseFieldProps<T>) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field className="flex items-center gap-2">
      <Checkbox checked={!!field.value} onChange={field.onChange} name={field.name} />
      <span>
        <Label>{label}</Label>
        {description ? <Description>{description}</Description> : null}
      </span>
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

// ListboxField — Listbox accepts invalid.
export function ListboxField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
  children,
  placeholder,
  'aria-label': ariaLabel,
}: BaseFieldProps<T> & {
  children?: ReactNode
  placeholder?: ReactNode
  'aria-label'?: string
}) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field>
      <Label>{label}</Label>
      {description ? <Description>{description}</Description> : null}
      <Listbox
        value={field.value}
        onChange={field.onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        invalid={!!fieldState.error}
      >
        {children}
      </Listbox>
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

// ComboboxField — Combobox accepts invalid.
export function ComboboxField<T extends FieldValues, Option = unknown>({
  control,
  name,
  label,
  description,
  rules,
  options,
  displayValue,
  filter,
  children,
  placeholder,
  'aria-label': ariaLabel,
}: BaseFieldProps<T> & {
  options: Option[]
  displayValue: (value: Option | null) => string | undefined
  filter?: (value: Option, query: string) => boolean
  children: (value: NonNullable<Option>) => React.ReactElement
  placeholder?: string
  'aria-label'?: string
}) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field>
      <Label>{label}</Label>
      {description ? <Description>{description}</Description> : null}
      <Combobox
        value={field.value as Option}
        onChange={field.onChange}
        options={options}
        displayValue={displayValue}
        filter={filter}
        placeholder={placeholder}
        aria-label={ariaLabel}
        invalid={!!fieldState.error}
      >
        {children}
      </Combobox>
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

// RadioField — RadioGroup does not accept invalid — error message only.
export function RadioField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  rules,
  children,
}: BaseFieldProps<T> & { children?: ReactNode }) {
  const { field, fieldState } = useController({ control, name, rules })
  return (
    <Field>
      <Label>{label}</Label>
      {description ? <Description>{description}</Description> : null}
      <RadioGroup value={field.value} onChange={field.onChange} name={field.name}>
        {children}
      </RadioGroup>
      {fieldState.error ? <ErrorMessage>{fieldState.error.message}</ErrorMessage> : null}
    </Field>
  )
}

// Re-export Listbox/Combobox/Radio primitives so callers can build option lists
// without importing from catalyst directly.
export { ListboxOption, ListboxLabel }
export { Combobox, ComboboxOption, ComboboxLabel }
export { Radio, RadioGroup }

/**
 * A field in small type, for the canvas and its dialogs. The label and every description are
 * tied to the control inside it. An `id` or `aria-describedby` on the control would break that:
 * Headless UI replaces them.
 */
export function CompactField({ className, ...props }: { className?: string } & Omit<Headless.FieldProps, 'as' | 'className'>) {
  return <Headless.Field {...props} className={clsx('flex flex-col gap-1', className)} />
}

export function CompactLabel(props: Omit<Headless.LabelProps, 'as'>) {
  return <Headless.Label {...props} />
}

export function CompactDescription(props: Omit<Headless.DescriptionProps, 'as'>) {
  return <Headless.Description {...props} />
}
