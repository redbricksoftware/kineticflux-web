/**
 * WEB-TEST-006: KeyboardMappingProvider (pickUp/mapTo/cancel + aria-live
 * announcements) previously had zero test coverage — the only pointer-free
 * way to author field mappings in the Data Mapper was entirely unguarded.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { KeyboardMappingProvider } from './KeyboardMappingContext';
import { useKeyboardMapping } from './useKeyboardMapping';

function Consumer({ onCreateMapping }: { onCreateMapping: (s: string, t: string) => void }) {
  const kbd = useKeyboardMapping();
  return (
    <div>
      <span data-testid="picked">{kbd.pickedSourcePath ?? '(none)'}</span>
      <span data-testid="announcement">{kbd.announcement}</span>
      <button type="button" onClick={() => kbd.pickUp('$.firstName')}>pick up</button>
      <button type="button" onClick={() => kbd.mapTo('$.target', onCreateMapping)}>map to</button>
      <button type="button" onClick={() => kbd.cancel()}>cancel</button>
    </div>
  );
}

describe('KeyboardMappingProvider / useKeyboardMapping', () => {
  it('throws when used outside a KeyboardMappingProvider', () => {
    // Swallow the expected React error-boundary console.error noise.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Consumer onCreateMapping={vi.fn()} />)).toThrow(
      /useKeyboardMapping must be used within KeyboardMappingProvider/,
    );
    spy.mockRestore();
  });

  it('starts with nothing picked and an empty announcement', () => {
    render(
      <KeyboardMappingProvider>
        <Consumer onCreateMapping={vi.fn()} />
      </KeyboardMappingProvider>,
    );
    expect(screen.getByTestId('picked')).toHaveTextContent('(none)');
    expect(screen.getByTestId('announcement')).toHaveTextContent('');
  });

  it('pickUp sets pickedSourcePath and announces the pick-up', () => {
    render(
      <KeyboardMappingProvider>
        <Consumer onCreateMapping={vi.fn()} />
      </KeyboardMappingProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'pick up' }));
    expect(screen.getByTestId('picked')).toHaveTextContent('$.firstName');
    expect(screen.getByTestId('announcement')).toHaveTextContent('Pick up field for keyboard mapping');
  });

  it('mapTo no-ops (does not call onCreateMapping) when nothing has been picked up', () => {
    const onCreateMapping = vi.fn();
    render(
      <KeyboardMappingProvider>
        <Consumer onCreateMapping={onCreateMapping} />
      </KeyboardMappingProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'map to' }));
    expect(onCreateMapping).not.toHaveBeenCalled();
    expect(screen.getByTestId('picked')).toHaveTextContent('(none)');
  });

  it('mapTo calls onCreateMapping with the picked source and target, then resets pickedSourcePath', () => {
    const onCreateMapping = vi.fn();
    render(
      <KeyboardMappingProvider>
        <Consumer onCreateMapping={onCreateMapping} />
      </KeyboardMappingProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'pick up' }));
    fireEvent.click(screen.getByRole('button', { name: 'map to' }));
    expect(onCreateMapping).toHaveBeenCalledWith('$.firstName', '$.target');
    expect(screen.getByTestId('picked')).toHaveTextContent('(none)');
    expect(screen.getByTestId('announcement')).toHaveTextContent('Map $.firstName to this field');
  });

  it('cancel resets pickedSourcePath and announces the cancellation', () => {
    render(
      <KeyboardMappingProvider>
        <Consumer onCreateMapping={vi.fn()} />
      </KeyboardMappingProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'pick up' }));
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.getByTestId('picked')).toHaveTextContent('(none)');
    expect(screen.getByTestId('announcement')).toHaveTextContent('Cancel keyboard mapping');
  });

  it('renders the announcement in an aria-live=polite status region', () => {
    render(
      <KeyboardMappingProvider>
        <Consumer onCreateMapping={vi.fn()} />
      </KeyboardMappingProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'pick up' }));
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Pick up field for keyboard mapping');
  });
});
