import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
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
  const [name, setName] = useState(row.name);
  const [description, setDescription] = useState(row.description ?? '');
  const [icon, setIcon] = useState(row.icon ?? '');
  const [gradient, setGradient] = useState(row.gradient ?? '');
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
      <div className="flex flex-col gap-1">
        <Label htmlFor="edit-template-name">Name</Label>
        <Input
          id="edit-template-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={255}
          required
        />
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="edit-template-description">Description</Label>
        <Textarea
          id="edit-template-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="Optional description"
        />
      </div>

      <div className="flex gap-3">
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="edit-template-icon">Icon</Label>
          <Input
            id="edit-template-icon"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            maxLength={64}
            placeholder="e.g. ⚙"
          />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="edit-template-gradient">Gradient</Label>
          <Input
            id="edit-template-gradient"
            value={gradient}
            onChange={(e) => setGradient(e.target.value)}
            maxLength={32}
            placeholder="e.g. from-blue-500"
          />
        </div>
      </div>

      {categories.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Categories</span>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const palette = CATEGORY_PALETTE[cat.color] ?? { bg: 'bg-slate-100', text: 'text-slate-700' };
              const selected = selectedCategoryIds.includes(cat.categoryId);
              return (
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
          AI Metadata
        </span>
        <div className="flex flex-col gap-1">
          <Label htmlFor="edit-template-ai-summary">AI Summary</Label>
          <Textarea
            id="edit-template-ai-summary"
            value={aiSummary}
            onChange={(e) => setAiSummary(e.target.value)}
            rows={2}
            placeholder="Short description shown to the AI agent when selecting templates."
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="edit-template-ai-usage-notes">AI Usage Notes</Label>
          <Textarea
            id="edit-template-ai-usage-notes"
            value={aiUsageNotes}
            onChange={(e) => setAiUsageNotes(e.target.value)}
            rows={3}
            placeholder="Free-form guidance: when and how to use this template."
          />
        </div>
      </div>

      <DialogFooter className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save'}</Button>
      </DialogFooter>
    </form>
  );
}

export function EditTemplateDialog({ row, categories, onClose, onSave, isSaving }: Props) {
  return (
    <Dialog open={row !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Template</DialogTitle>
          <DialogDescription className="text-xs text-muted-fg">
            {row ? row.templateId : 'Edit template metadata'}
          </DialogDescription>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}
