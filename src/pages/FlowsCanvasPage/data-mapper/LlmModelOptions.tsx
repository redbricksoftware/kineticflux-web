/** Models offered for AI mappings and LLM fields. Must match the wired Language Model step. */
const LLM_MODELS = [
  { value: 'claude-fable-5-2', label: 'Claude Fable 5.2' },
  { value: 'claude-opus-5-6', label: 'Claude Opus 5.6' },
  { value: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6' },
  { value: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
  { value: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' },
  { value: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
  { value: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' },
  { value: 'gpt-6-luna', label: 'GPT-6 Luna' },
] as const;

/** The options of the model picker. A saved id outside the list is shown as it is. */
export function LlmModelOptions({ current }: { current: string }) {
  const listed = LLM_MODELS.some(({ value }) => value === current);
  return (
    <>
      {!listed && <option value={current}>{current}</option>}
      {LLM_MODELS.map(({ value, label }) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );
}
