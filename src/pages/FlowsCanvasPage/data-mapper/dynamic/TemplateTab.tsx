import { useTranslation } from 'react-i18next';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';
import type {
  DynamicFieldTemplateConfigDTO,
  TemplateTokenDTO,
} from '@kineticflux/shared-dto/dist/components/data-mapper/dynamic-field.dto';

interface TemplateTabProps {
  config: DynamicFieldTemplateConfigDTO;
  sourceSchema: SchemaTreeDTO;
  onChange: (config: DynamicFieldTemplateConfigDTO) => void;
}

/** Recursively collect all leaf paths from a SchemaTreeDTO as JSONPath strings. */
function collectLeafPaths(node: SchemaTreeDTO, prefix = '$'): string[] {
  switch (node.kind) {
    case 'scalar':
      return [prefix];
    case 'array':
      return collectLeafPaths(node.element, `${prefix}[*]`);
    case 'object': {
      const paths: string[] = [];
      for (const [key, child] of Object.entries(node.fields)) {
        paths.push(...collectLeafPaths(child, `${prefix}.${key}`));
      }
      return paths;
    }
  }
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
    tokens.push({ kind: 'fieldRef', path: match[1].trim() });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    tokens.push({ kind: 'literal', value: text.slice(lastIndex) });
  }
  return tokens;
}

export function TemplateTab({ config, sourceSchema, onChange }: TemplateTabProps) {
  const { t } = useTranslation('canvas');
  const leafPaths = collectLeafPaths(sourceSchema);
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
      <textarea
        value={text}
        onChange={(e) => handleTextChange(e.target.value)}
        rows={4}
        placeholder={t('dataMapper.aiPromptPlaceholder')}
        className="w-full rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 px-3 py-2 text-sm font-mono resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
        spellCheck={false}
      />
      {leafPaths.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {leafPaths.map((path) => (
            <button
              key={path}
              type="button"
              onClick={() => insertFieldRef(path)}
              title={path}
              className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 text-xs font-mono hover:bg-blue-200 dark:hover:bg-blue-800/60 transition-colors max-w-[200px] truncate"
            >
              {path.replace(/^\$\.?/, '')}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
