import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  Input,
  Textarea,
  Field,
  Label,
} from '@/components/ui';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';
import type { TemplateRowDTO, PatchTemplateDTO, CategoryRowDTO } from '@/api/templates/types';
import { CATEGORY_PALETTE } from '@/modals/TemplatesCatalogModal/categoryPalette';

interface Props {
  row: TemplateRowDTO | null;
  categories: CategoryRowDTO[];
  onClose: () => void;
  onSave: (templateId: string, body: PatchTemplateDTO) => Promise<void>;
  isSaving?: boolean;
}

/**
 * Inner form component. Receives a guaranteed-non-null row and is keyed by
 * templateId so that React remounts it (and re-initialises useState) whenever
 * a different row is opened — no useEffect/setState-in-effect needed.
 */
function EditTemplateForm({
  row,
  categories,
  onClose,
  onSave,
  isSaving,
}: {
  row: TemplateRowDTO;
  categories: CategoryRowDTO[];
  onClose: () => void;
  onSave: (templateId: string, body: PatchTemplateDTO) => Promise<void>;
  isSaving?: boolean;
}) {
  const { t } = useTranslation('admin');
  const [name, setName] = useState(row.name);
  const [description, setDescription] = useState(row.description ?? '');
  const [icon, setIcon] = useState(row.icon ?? '');
  const [gradient, setGradient] = useState(row.gradient ?? '0');
  const [aiSummary, setAiSummary] = useState(row.aiSummary ?? '');
  const [aiUsageNotes, setAiUsageNotes] = useState(row.aiUsageNotes ?? '');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(
    row.categories.map((c) => c.categoryId),
  );

  const toggleCategory = (categoryId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const body: PatchTemplateDTO = {
      name: name.trim() || undefined,
      description: description.trim() === '' ? null : description.trim(),
      icon: icon.trim() === '' ? null : icon.trim(),
      gradient: gradient.trim() === '' ? null : gradient.trim(),
      aiSummary: aiSummary.trim() === '' ? null : aiSummary.trim(),
      aiUsageNotes: aiUsageNotes.trim() === '' ? null : aiUsageNotes.trim(),
      categoryIds: selectedCategoryIds,
    };
    void onSave(row.templateId, body);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field>
        <Label htmlFor="edit-template-name">{t('templates.editDialog.nameLabel')}</Label>
        <Input
          id="edit-template-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={255}
          required
        />
      </Field>

      <Field>
        <Label htmlFor="edit-template-description">{t('templates.editDialog.descLabel')}</Label>
        <Textarea
          id="edit-template-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder={t('templates.editDialog.descPlaceholder')}
        />
      </Field>

      <Field>
        <Label>{t('templates.editDialog.iconLabel')}</Label>
        <IconPickerField value={icon} onChange={setIcon} />
      </Field>

      <Field>
        <Label>{t('templates.editDialog.colorLabel')}</Label>
        <GradientPickerField value={gradient} onChange={setGradient} />
      </Field>

      {categories.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">{t('templates.editDialog.categoriesLabel')}</span>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const palette = CATEGORY_PALETTE[cat.color] ?? { bg: 'bg-slate-100', text: 'text-slate-700' };
              const selected = selectedCategoryIds.includes(cat.categoryId);
              return (
                // eslint-disable-next-line no-restricted-syntax -- aria-pressed toggle chip (category multi-select); no Catalyst intent equivalent
                <button
                  key={cat.categoryId}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleCategory(cat.categoryId)}
                  className={[
                    'rounded-full px-2.5 py-0.5 text-xs font-medium transition-opacity',
                    palette.bg,
                    palette.text,
                    selected ? 'ring-2 ring-offset-1 ring-current opacity-100' : 'opacity-50 hover:opacity-80',
                  ].join(' ')}
                >
                  {cat.icon} {cat.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 rounded border border-dashed border-slate-200 p-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t('templates.editDialog.aiMetadataLabel')}
        </span>
        <Field>
          <Label htmlFor="edit-template-ai-summary">{t('templates.editDialog.aiSummaryLabel')}</Label>
          <Textarea
            id="edit-template-ai-summary"
            value={aiSummary}
            onChange={(e) => setAiSummary(e.target.value)}
            rows={2}
            placeholder={t('templates.editDialog.aiSummaryPlaceholder')}
          />
        </Field>
        <Field>
          <Label htmlFor="edit-template-ai-usage-notes">{t('templates.editDialog.aiUsageNotesLabel')}</Label>
          <Textarea
            id="edit-template-ai-usage-notes"
            value={aiUsageNotes}
            onChange={(e) => setAiUsageNotes(e.target.value)}
            rows={3}
            placeholder={t('templates.editDialog.aiUsageNotesPlaceholder')}
          />
        </Field>
      </div>

      <div className="flex justify-end gap-2">
        <CancelButton type="button" onClick={onClose}>{t('common:actions.cancel')}</CancelButton>
        <SaveButton type="submit" disabled={isSaving}>
          {isSaving ? t('templates.editDialog.saving') : t('common:actions.save')}
        </SaveButton>
      </div>
    </form>
  );
}

export function EditTemplateDialog({ row, categories, onClose, onSave, isSaving }: Props) {
  const { t } = useTranslation('admin');
  return (
    <FormDialog
      open={row !== null}
      onClose={onClose}
      title={t('templates.editDialog.title')}
      description={row ? row.templateId : t('templates.editDialog.title')}
      footer={null}
      size="lg"
    >
      {row && (
        <EditTemplateForm
          key={row.templateId}
          row={row}
          categories={categories}
          onClose={onClose}
          onSave={onSave}
          isSaving={isSaving}
        />
      )}
    </FormDialog>
  );
}
