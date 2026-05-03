type Listener = (nodeId: string) => void;
let listener: Listener | null = null;
export function setAdvancedClickListener(l: Listener | null) { listener = l; }
export function emitAdvancedClick(nodeId: string) { listener?.(nodeId); }
