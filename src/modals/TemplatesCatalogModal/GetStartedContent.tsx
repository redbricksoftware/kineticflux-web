import { useListTemplates } from '@/api/templates/useListTemplates';
import { TemplateCard } from './TemplateCard';
import { BlankFlowCard } from './BlankFlowCard';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface GetStartedContentProps {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function GetStartedContent({ selectedKey, onSelect }: GetStartedContentProps) {
  const { data: templates, isLoading } = useListTemplates({ scope: 'PLATFORM' });
  const featured = (templates ?? []).slice(0, 6);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">Get started</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Start with a blank flow or pick a ready-made template.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground" role="status">Loading templates…</p>
      ) : (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="list"
          aria-label="Template options"
        >
          {/* Pinned blank-flow card */}
          <div role="listitem" className="h-full">
            <BlankFlowCard
              selected={selectedKey === 'blank'}
              onSelect={() => onSelect(selectedKey === 'blank' ? null : 'blank')}
            />
          </div>

          {/* First 6 platform templates */}
          {featured.map((tpl) => (
            <div key={tpl.templateId} role="listitem" className="h-full">
              <TemplateCard
                template={tpl}
                selected={selectedKey === `tpl:${tpl.templateId}`}
                onSelect={() => {
                  const key = `tpl:${tpl.templateId}`;
                  onSelect(selectedKey === key ? null : key);
                }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
