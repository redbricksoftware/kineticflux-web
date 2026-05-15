interface Props {
  reason: string;
  onRequest: () => void;
}

export function ProServiceQuoteSuggestionCard({ reason, onRequest }: Props) {
  return (
    <div className="border-l-4 border-blue-500 bg-blue-50 p-4 my-2 rounded">
      <h3 className="font-semibold">Need a hand?</h3>
      <p className="text-sm my-2">{reason}</p>
      <button
        onClick={onRequest}
        className="px-3 py-1 bg-blue-600 text-white rounded"
      >
        Request quote
      </button>
    </div>
  );
}
