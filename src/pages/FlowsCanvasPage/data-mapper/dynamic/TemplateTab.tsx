import { useTranslation } from 'react-i18next';
import { Textarea } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import type {
  DynamicFieldTemplateConfigDTO,
  TemplateTokenDTO,
} from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { FieldChips } from './FieldChips.js';

interface TemplateTabProps {
  config: DynamicFieldTemplateConfigDTO;
  sourceSchema: SchemaTreeDTO;
  onChange: (config: DynamicFieldTemplateConfigDTO) => void;
}

/** Convert a token array to a display string with `{{path}}` placeholders. */
function tokensToText(tokens: TemplateTokenDTO[]): string {
  return tokens
    .map((tok) => (tok.kind === 'literal' ? tok.value : `{{${tok.path}}}`))
    .join('');
}

/** Parse a template string into a TemplateTokenDTO array. */
function parseTemplate(text: string): TemplateTokenDTO[] {
  const tokens: TemplateTokenDTO[] = [];
  const regex = /\{\{([^}]+)\}\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'literal', value: text.slice(lastIndex, match.index) });
    }
    tokens.push({ kind: 'fieldRef', path: (match[1] ?? '').trim() });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    tokens.push({ kind: 'literal', value: text.slice(lastIndex) });
  }
  return tokens;
}

export function TemplateTab({ config, sourceSchema, onChange }: TemplateTabProps) {
  const { t } = useTranslation('canvas');
  const text = tokensToText(config.tokens);

  function handleTextChange(value: string) {
    onChange({ tokens: parseTemplate(value) });
  }

  function insertFieldRef(path: string) {
    const newText = text + `{{${path}}}`;
    onChange({ tokens: parseTemplate(newText) });
  }

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={text}
        onChange={(e) => handleTextChange(e.target.value)}
        rows={4}
        placeholder={t('dataMapper.aiPromptPlaceholder')}
        className="font-mono text-sm"
        spellCheck={false}
      />
      <FieldChips sourceSchema={sourceSchema} onInsert={insertFieldRef} />
    </div>
  );
}
