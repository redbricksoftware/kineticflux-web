import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import { TierBadge } from './TierBadge';

describe('TierBadge', () => {
  it('shows just the tier name when unpinned', () => {
    render(<TierBadge tier={TierKeyENUM.FOCUS} />);
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Focus');
  });

  it('shows the tier name and version when pinned', () => {
    render(<TierBadge tier={TierKeyENUM.DEEP} versionPin="2" />);
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Deep 2');
  });

  it('never renders a provider or model name', () => {
    render(<TierBadge tier={TierKeyENUM.SWIFT} versionPin="1" />);
    const text = screen.getByTestId('tier-badge').textContent ?? '';
    expect(text).not.toMatch(/anthropic|openai|google|claude|gpt|gemini/i);
  });
});
