import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OneTimeSecretsDisplay } from './OneTimeSecretsDisplay';

describe('OneTimeSecretsDisplay', () => {
  it('disables Done until checkbox is checked', async () => {
    const onDone = vi.fn();
    render(
      <OneTimeSecretsDisplay
        token="GENERATED-TOKEN-44chars"
        shares={['SHARE1', 'SHARE2', 'SHARE3']}
        threshold={2}
        totalShares={3}
        holderHints={['CTO', 'Sec', 'Ops']}
        onDone={onDone}
      />,
    );
    const done = screen.getByRole('button', { name: /done/i });
    expect(done).toBeDisabled();

    await userEvent.click(screen.getByRole('checkbox'));
    expect(done).not.toBeDisabled();

    await userEvent.click(done);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('writes token to clipboard on per-row Copy', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    render(<OneTimeSecretsDisplay token="ABC" shares={[]} totalShares={0} threshold={0} holderHints={[]} onDone={() => {}} />);
    const copy = screen.getByRole('button', { name: /copy/i });
    await userEvent.click(copy);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ABC');
  });

  it('renders nothing when neither token nor shares are present', () => {
    const { container } = render(<OneTimeSecretsDisplay shares={[]} totalShares={0} threshold={0} holderHints={[]} onDone={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
