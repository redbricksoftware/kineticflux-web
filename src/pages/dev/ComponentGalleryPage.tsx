/**
 * /dev/components — Component Gallery
 *
 * Dev-only QA surface. Renders every intent-layer component in all states and
 * both light/dark themes. NOT user-facing; i18n is intentionally omitted here.
 */

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Plus } from 'lucide-react'
import {
  // Buttons
  SaveButton,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
  DeleteButton,
  IconButton,
  // Links
  AppLink,
  ExternalLink,
  // Badges
  StatusBadge,
  RunStatusBadge,
  // Fields
  TextField,
  TextareaField,
  SelectField,
  SwitchField,
  CheckboxField,
  ListboxField,
  ComboboxField,
  RadioField,
  ListboxOption,
  ComboboxOption,
  Radio,
  // Dialogs
  ConfirmDialog,
  DangerConfirmDialog,
  FormDialog,
  // Page scaffolding
  PageHeader,
  Section,
  EmptyState,
  LoadingState,
  ErrorState,
  // Table
  DataTable,
  TableEmpty,
  // Tabs
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  // Feedback
  Banner,
  useToast,
  // Tooltip
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
  // Misc
  Heading,
  Text,
  Divider,
  Label,
  Field,
} from '@/components/ui'
import type { DataTableColumn } from '@/components/ui'
import { ThemeToggle } from '@/components/ui/ThemeToggle'

// ---------------------------------------------------------------------------
// Form section
// ---------------------------------------------------------------------------

interface GalleryFormValues {
  requiredText: string
  optionalText: string
  bio: string
  role: string
  enableFeature: boolean
  agreeTerms: boolean
  plan: string
  search: string
  tier: string
}

const PLANS = ['starter', 'pro', 'enterprise'] as const
// Combobox takes a mutable T[]. Hoisted rather than spread at the call site so
// the identity stays stable across renders — it feeds a virtualizer.
const PLAN_OPTIONS = [...PLANS]

function FormSection() {
  const { control, handleSubmit, reset } = useForm<GalleryFormValues>({
    defaultValues: {
      requiredText: '',
      optionalText: 'Pre-filled value',
      bio: '',
      role: '',
      enableFeature: false,
      agreeTerms: false,
      plan: '',
      search: '',
      tier: '',
    },
  })

  const onSubmit = (data: GalleryFormValues) => {
    if (import.meta.env.DEV) console.log('Gallery form submitted:', data)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-lg space-y-4">
      <TextField
        control={control}
        name="requiredText"
        label="Required text field"
        description="This field must be filled in."
        rules={{ required: 'This field is required' }}
        placeholder="Enter a value…"
      />
      <TextField
        control={control}
        name="optionalText"
        label="Optional text field (pre-filled)"
        placeholder="Optional…"
      />
      <TextareaField
        control={control}
        name="bio"
        label="Bio (textarea)"
        description="A short description."
        placeholder="Tell us about yourself…"
      />
      <SelectField control={control} name="role" label="Role (select)">
        <option value="">Pick a role…</option>
        <option value="admin">Admin</option>
        <option value="editor">Editor</option>
        <option value="viewer">Viewer</option>
      </SelectField>
      <ListboxField control={control} name="plan" label="Plan (listbox)" placeholder="Pick a plan…">
        {PLANS.map((p) => (
          <ListboxOption key={p} value={p}>
            {p}
          </ListboxOption>
        ))}
      </ListboxField>
      <ComboboxField
        control={control}
        name="search"
        label="Search (combobox)"
        options={PLAN_OPTIONS}
        displayValue={(v) => v ?? ''}
        placeholder="Type to search…"
      >
        {(option) => <ComboboxOption key={option} value={option}>{option}</ComboboxOption>}
      </ComboboxField>
      <RadioField control={control} name="tier" label="Tier (radio)">
        <Field className="flex items-center gap-2">
          <Radio value="free" />
          <Label>Free</Label>
        </Field>
        <Field className="flex items-center gap-2">
          <Radio value="paid" />
          <Label>Paid</Label>
        </Field>
      </RadioField>
      <SwitchField control={control} name="enableFeature" label="Enable feature (switch)" />
      <CheckboxField control={control} name="agreeTerms" label="Agree to terms (checkbox)" />
      <div className="flex gap-2 pt-2">
        <SaveButton type="submit">Validate</SaveButton>
        <CancelButton type="button" onClick={() => reset()}>
          Reset
        </CancelButton>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Dialog section
// ---------------------------------------------------------------------------

function DialogSection() {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [dangerOpen, setDangerOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)

  return (
    <div className="flex flex-wrap gap-3">
      <SecondaryButton onClick={() => setConfirmOpen(true)}>Open ConfirmDialog</SecondaryButton>
      <DeleteButton onClick={() => setDangerOpen(true)}>Open DangerConfirmDialog</DeleteButton>
      <PrimaryButton onClick={() => setFormOpen(true)}>Open FormDialog</PrimaryButton>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title="Confirm action"
        description="Are you sure you want to proceed? This cannot be undone."
        confirmLabel="Confirm"
        cancelLabel="Cancel"
      />

      <DangerConfirmDialog
        open={dangerOpen}
        onClose={() => setDangerOpen(false)}
        onConfirm={() => setDangerOpen(false)}
        title="Delete item"
        description="This will permanently delete the item. Are you sure?"
        confirmLabel="Delete"
        cancelLabel="Cancel"
      />

      <FormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Edit details"
        description="Update the form below and save."
        footer={
          <>
            <CancelButton onClick={() => setFormOpen(false)}>Cancel</CancelButton>
            <SaveButton onClick={() => setFormOpen(false)}>Save</SaveButton>
          </>
        }
      >
        <Text>Form content goes here.</Text>
      </FormDialog>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Table section
// ---------------------------------------------------------------------------

interface SampleRow {
  id: string
  name: string
  status: string
  runs: number
}

const SAMPLE_ROWS: SampleRow[] = [
  { id: '1', name: 'Slack Notifier', status: 'COMPLETED', runs: 42 },
  { id: '2', name: 'Data Sync', status: 'RUNNING', runs: 7 },
  { id: '3', name: 'Error Reporter', status: 'FAILED', runs: 3 },
]

const TABLE_COLUMNS: DataTableColumn<SampleRow>[] = [
  { key: 'name', label: 'Flow name' },
  { key: 'status', label: 'Status', render: (row) => <RunStatusBadge status={row.status} /> },
  { key: 'runs', label: 'Runs', render: (row) => String(row.runs) },
]

// ---------------------------------------------------------------------------
// Toast section
// ---------------------------------------------------------------------------

function ToastSection() {
  const toast = useToast()
  return (
    <div className="flex flex-wrap gap-3">
      <PrimaryButton onClick={() => toast.success('Saved!', 'Your changes have been saved.')}>
        Fire success toast
      </PrimaryButton>
      <SecondaryButton onClick={() => toast.error('Error', 'Something went wrong.')}>
        Fire error toast
      </SecondaryButton>
      <CancelButton onClick={() => toast.info('Note', 'FYI — an informational message.')}>
        Fire info toast
      </CancelButton>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main gallery page
// ---------------------------------------------------------------------------

export function ComponentGalleryPage() {
  return (
    <TooltipProvider>
      <div className="mx-auto max-w-5xl px-4 py-8">
        <PageHeader
          title="Component Gallery"
          description="Visual QA surface for the Catalyst intent layer. Every component rendered in all states."
          actions={<ThemeToggle />}
        />

        {/* ── 1. Buttons ─────────────────────────────────────────────── */}
        <Section title="Buttons">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <SaveButton>Save</SaveButton>
              <PrimaryButton>Primary</PrimaryButton>
              <SecondaryButton>Secondary</SecondaryButton>
              <CancelButton>Cancel</CancelButton>
              <DeleteButton>Delete</DeleteButton>
              <IconButton aria-label="Add">
                <Plus data-slot="icon" size={16} />
              </IconButton>
            </div>
            <Text className="text-xs text-zinc-500">Disabled state</Text>
            <div className="flex flex-wrap items-center gap-3">
              <SaveButton disabled>Save</SaveButton>
              <PrimaryButton disabled>Primary</PrimaryButton>
              <SecondaryButton disabled>Secondary</SecondaryButton>
              <CancelButton disabled>Cancel</CancelButton>
              <DeleteButton disabled>Delete</DeleteButton>
              <IconButton disabled aria-label="Add">
                <Plus data-slot="icon" size={16} />
              </IconButton>
            </div>
          </div>
        </Section>

        <Divider className="my-6" />

        {/* ── 2. Links ───────────────────────────────────────────────── */}
        <Section title="Links">
          <div className="flex flex-wrap gap-4">
            <AppLink href="/flows">Internal app link (/flows)</AppLink>
            <ExternalLink href="https://tailwindcss.com">
              External link (tailwindcss.com)
            </ExternalLink>
          </div>
        </Section>

        <Divider className="my-6" />

        {/* ── 3. Status badges ───────────────────────────────────────── */}
        <Section title="Status Badges">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Text className="mr-2 text-xs text-zinc-500 self-center">StatusBadge intents:</Text>
              <StatusBadge intent="success">success</StatusBadge>
              <StatusBadge intent="warning">warning</StatusBadge>
              <StatusBadge intent="danger">danger</StatusBadge>
              <StatusBadge intent="neutral">neutral</StatusBadge>
              <StatusBadge intent="info">info</StatusBadge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Text className="mr-2 text-xs text-zinc-500 self-center">RunStatusBadge:</Text>
              {['BUILDING', 'BUILT', 'CACHED', 'FAILED', 'RUNNING', 'COMPLETED', 'CANCELLED'].map(
                (s) => (
                  <RunStatusBadge key={s} status={s} />
                ),
              )}
            </div>
          </div>
        </Section>

        <Divider className="my-6" />

        {/* ── 4. Form fields ─────────────────────────────────────────── */}
        <Section title="Form Fields (react-hook-form)">
          <Text className="mb-4 text-sm text-zinc-500">
            Submit without filling in the required field to see the error state.
          </Text>
          <FormSection />
        </Section>

        <Divider className="my-6" />

        {/* ── 5. Dialogs ─────────────────────────────────────────────── */}
        <Section title="Dialogs">
          <DialogSection />
        </Section>

        <Divider className="my-6" />

        {/* ── 6. Page scaffolding ────────────────────────────────────── */}
        <Section title="Page Scaffolding">
          <div className="space-y-4">
            <div>
              <Heading level={3} className="mb-2 text-sm font-medium text-zinc-500">
                EmptyState
              </Heading>
              <EmptyState
                title="No flows yet"
                description="Create your first flow to get started."
                action={<PrimaryButton>Create flow</PrimaryButton>}
              />
            </div>
            <div>
              <Heading level={3} className="mb-2 text-sm font-medium text-zinc-500">
                LoadingState
              </Heading>
              <LoadingState label="Loading flows…" />
            </div>
            <div>
              <Heading level={3} className="mb-2 text-sm font-medium text-zinc-500">
                ErrorState
              </Heading>
              <ErrorState
                title="Failed to load"
                description="Could not fetch flows from the server."
                action={<SecondaryButton>Retry</SecondaryButton>}
              />
            </div>
          </div>
        </Section>

        <Divider className="my-6" />

        {/* ── 7. Table ───────────────────────────────────────────────── */}
        <Section title="Table">
          <div className="space-y-6">
            <div>
              <Text className="mb-2 text-xs text-zinc-500">With rows</Text>
              <DataTable
                columns={TABLE_COLUMNS}
                rows={SAMPLE_ROWS}
                rowKey={(r) => r.id}
              />
            </div>
            <div>
              <Text className="mb-2 text-xs text-zinc-500">Empty (TableEmpty)</Text>
              <DataTable
                columns={TABLE_COLUMNS}
                rows={[]}
                rowKey={(r) => r.id}
                emptyState={<TableEmpty>No flows found. Create one to get started.</TableEmpty>}
              />
            </div>
          </div>
        </Section>

        <Divider className="my-6" />

        {/* ── 8. Tabs ────────────────────────────────────────────────── */}
        <Section title="Tabs">
          <Tabs>
            <TabList>
              <Tab>Overview</Tab>
              <Tab>Settings</Tab>
              <Tab>Logs</Tab>
            </TabList>
            <TabPanels>
              <TabPanel>
                <Text className="mt-4">Overview panel — content for the first tab.</Text>
              </TabPanel>
              <TabPanel>
                <Text className="mt-4">Settings panel — content for the second tab.</Text>
              </TabPanel>
              <TabPanel>
                <Text className="mt-4">Logs panel — content for the third tab.</Text>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </Section>

        <Divider className="my-6" />

        {/* ── 9. Feedback / Banner ───────────────────────────────────── */}
        <Section title="Feedback">
          <div className="space-y-3">
            <div className="space-y-2">
              <Text className="text-xs text-zinc-500">Banners</Text>
              <Banner intent="success" title="Changes saved">
                Your flow has been updated successfully.
              </Banner>
              <Banner intent="warning" title="Approaching limit">
                You have used 80% of your monthly run quota.
              </Banner>
              <Banner intent="danger" title="Run failed">
                The last execution encountered an unrecoverable error.
              </Banner>
              <Banner intent="info" title="Maintenance scheduled">
                Planned downtime on Saturday at 2 AM UTC.
              </Banner>
            </div>
            <div>
              <Text className="mb-2 text-xs text-zinc-500">Toasts (fires via useToast)</Text>
              <ToastSection />
            </div>
          </div>
        </Section>

        <Divider className="my-6" />

        {/* ── 10. Tooltip ────────────────────────────────────────────── */}
        <Section title="Tooltip">
          <Tooltip>
            <TooltipTrigger asChild>
              <SecondaryButton>Hover me</SecondaryButton>
            </TooltipTrigger>
            <TooltipContent>This is a tooltip — extra context for the action.</TooltipContent>
          </Tooltip>
        </Section>
      </div>
    </TooltipProvider>
  )
}
