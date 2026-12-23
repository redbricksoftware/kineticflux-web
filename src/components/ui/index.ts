// ── Intent wrappers (Layer 3) ─────────────────────────────────────────────
export * from './buttons'
export * from './links'
export * from './badges'
// fields.tsx re-exports ListboxOption, ListboxLabel, ComboboxOption,
// ComboboxLabel, Radio, RadioGroup — omit those from the Catalyst re-exports
// below to avoid duplicate export names.
export * from './fields'
export * from './number-input'
export * from './dialogs'
export * from './page'
export * from './data-table'
export * from './feedback'
export * from './query-states'
export * from './unsaved-work'
export * from './tabs'
export * from './tooltip'
// ui/avatar.tsx (Radix-backed) — keep the existing avatar; Catalyst Avatar is
// not re-exported to avoid a name conflict.
export * from './avatar'

// ── Curated stock Catalyst primitives ────────────────────────────────────
// For layouts an intent wrapper doesn't cover.
// Pages import from @/components/ui — never from @/components/catalyst/*
// directly (enforced by the ESLint guardrail added in T0.15).
export { Input, InputGroup } from '@/components/catalyst/input'
export { Select } from '@/components/catalyst/select'
export { Textarea } from '@/components/catalyst/textarea'
export { Checkbox, CheckboxGroup } from '@/components/catalyst/checkbox'
export { Switch, SwitchGroup } from '@/components/catalyst/switch'
// Radio/RadioGroup/Listbox* /Combobox* already exported via fields.tsx — skip.
export { Fieldset, Legend, FieldGroup, Field, Label, Description, ErrorMessage } from '@/components/catalyst/fieldset'
export { DialogTitle, DialogDescription, DialogBody, DialogActions } from '@/components/catalyst/dialog'
export {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/catalyst/table'
export {
  Pagination,
  PaginationPrevious,
  PaginationNext,
  PaginationList,
  PaginationPage,
  PaginationGap,
} from '@/components/catalyst/pagination'
export {
  Dropdown,
  DropdownButton,
  DropdownMenu,
  DropdownItem,
  DropdownHeader,
  DropdownSection,
  DropdownHeading,
  DropdownLabel,
  DropdownDescription,
  DropdownShortcut,
  DropdownDivider,
} from '@/components/catalyst/dropdown'
export {
  DescriptionList,
  DescriptionTerm,
  DescriptionDetails,
} from '@/components/catalyst/description-list'
export { Heading, Subheading } from '@/components/catalyst/heading'
export { Text, TextLink, Strong, Code } from '@/components/catalyst/text'
export { Divider } from '@/components/catalyst/divider'
export { Badge, BadgeButton } from '@/components/catalyst/badge'
