import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb, ListChecks } from 'lucide-react';
import { Input, PrimaryButton } from '@/components/ui';
import { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';

export function AddBar({ onAdd }: { onAdd: (text: string, kind: FlowTodoKindENUM) => void }) {
  const { t } = useTranslation('canvas');
  const [text, setText] = useState('');
  // Remembered for the session: adding several ideas in a row shouldn't need re-toggling.
  const [kind, setKind] = useState<FlowTodoKindENUM>(FlowTodoKindENUM.TODO);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAdd(trimmed, kind);
    setText('');
  };

  return (
    <div className="flex items-center gap-2">
      <div className="flex rounded-full border border-black/10 dark:border-white/15" role="group">
        {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control (Todo/Idea); no intent toggle variant for segmented button groups */}
        <button
          type="button"
          data-testid="todos-add-kind-todo"
          aria-pressed={kind === FlowTodoKindENUM.TODO}
          onClick={() => setKind(FlowTodoKindENUM.TODO)}
          className={`flex items-center gap-1 rounded-l-full px-2.5 py-1.5 text-xs ${kind === FlowTodoKindENUM.TODO ? 'bg-indigo-600 text-white' : 'text-foreground/70'}`}
        >
          <ListChecks className="h-3.5 w-3.5" /> {t('todos.kind.TODO')}
        </button>
        {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control (Todo/Idea); no intent toggle variant for segmented button groups */}
        <button
          type="button"
          data-testid="todos-add-kind-idea"
          aria-pressed={kind === FlowTodoKindENUM.IDEA}
          onClick={() => setKind(FlowTodoKindENUM.IDEA)}
          className={`flex items-center gap-1 rounded-r-full px-2.5 py-1.5 text-xs ${kind === FlowTodoKindENUM.IDEA ? 'bg-indigo-600 text-white' : 'text-foreground/70'}`}
        >
          <Lightbulb className="h-3.5 w-3.5" /> {t('todos.kind.IDEA')}
        </button>
      </div>
      <Input
        data-testid="todos-add-input"
        value={text}
        maxLength={500}
        placeholder={t('todos.add.placeholder')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        className="flex-1"
      />
      <PrimaryButton data-testid="todos-add-submit" onClick={submit} disabled={!text.trim()}>
        {t('todos.add.button')}
      </PrimaryButton>
    </div>
  );
}
