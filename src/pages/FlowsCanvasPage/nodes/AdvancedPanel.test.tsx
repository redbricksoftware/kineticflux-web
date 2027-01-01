import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { I18nextProvider } from 'react-i18next';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import enCanvas from '@/i18n/resources/en/canvas.json';
import esCanvas from '@/i18n/resources/es/canvas.json';
import frCanvas from '@/i18n/resources/fr/canvas.json';
import { AdvancedPanel } from './AdvancedPanel';

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div data-testid="secret-picker" />,
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

const manifest: ComponentManifestDTO = {
  componentId: 'x', vendor: 'v', name: 'x', displayName: 'X', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
 changelog: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'normal', displayName: 'Normal' },
    { type: InputTypeENUM.STRING, name: 'tokenUrl', displayName: 'Token URL', advanced: true },
  ],
  outputs: [],
};

describe('AdvancedPanel', () => {
  it('renders only advanced inputs', () => {
    render(
      <AdvancedPanel
        manifest={manifest}
        data={{}}
        organizationId="o"
        onClose={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Token URL')).toBeInTheDocument();
    expect(screen.queryByText('Normal')).not.toBeInTheDocument();
  });

  it('renders the displayName subtitle', () => {
    render(
      <AdvancedPanel
        manifest={manifest}
        data={{}}
        organizationId="o"
        onClose={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/X — additional configuration/)).toBeInTheDocument();
  });

  it('goes by the defaults of what was not set (web-911-07)', () => {
    const gated = {
      ...manifest,
      name: 'webhook_trigger',
      inputs: [
        { type: InputTypeENUM.DROPDOWN, name: 'mode', displayName: 'Mode', options: ['basic', 'own'], value: 'own' },
        { type: InputTypeENUM.BOOLEAN, name: 'requireSignature', displayName: 'Require signature', value: true },
        { type: InputTypeENUM.STRING, name: 'ownUrl', displayName: 'Own URL', advanced: true, activeWhen: { mode: 'own' } },
        { type: InputTypeENUM.STRING, name: 'basicUrl', displayName: 'Basic URL', advanced: true, activeWhen: { mode: 'basic' } },
        { type: InputTypeENUM.MULTILINE_STRING, name: 'curlExample', displayName: 'cURL', value: 'WITH-A-KEY', advanced: true, readOnly: true },
      ],
    } as unknown as ComponentManifestDTO;
    render(<AdvancedPanel manifest={gated} data={{}} organizationId="o" onClose={vi.fn()} onChange={vi.fn()} />);
    expect(screen.getByText('Own URL')).toBeInTheDocument();
    expect(screen.queryByText('Basic URL')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(/WITH-A-KEY/)).not.toBeInTheDocument();
    expect(screen.getByDisplayValue(/hmac|signature/i)).toBeInTheDocument();
  });

  it('renders empty-state message when no advanced inputs exist', () => {
    const noAdvanced: ComponentManifestDTO = {
      ...manifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'normal', displayName: 'Normal' }],
    };
    render(
      <AdvancedPanel
        manifest={noAdvanced}
        data={{}}
        organizationId="o"
        onClose={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/No advanced inputs/)).toBeInTheDocument();
  });

  it('places overlapPolicy and priorityTier under Advanced for Schedule trigger', () => {
    const schedule: ComponentManifestDTO = {
      ...manifest,
      componentId: 'generic.schedule_trigger',
      displayName: 'Schedule',
      inputs: [
        { type: InputTypeENUM.INTEGER, name: 'interval', displayName: 'Every N', value: 1, advanced: true },
        { type: InputTypeENUM.MULTISELECT, name: 'daysOfWeek', displayName: 'Days of week', options: ['MON'], value: ['MON'], advanced: true },
        { type: InputTypeENUM.INTEGER, name: 'dayOfMonth', displayName: 'Day of month', value: 1, advanced: true },
        { type: InputTypeENUM.DROPDOWN, name: 'overlapPolicy', displayName: 'If a previous run is still running', options: ['SKIP', 'ALLOW'], value: 'SKIP' },
        { type: InputTypeENUM.DROPDOWN, name: 'priorityTier', displayName: 'Run priority', options: ['DEFAULT', 'HIGH', 'LOW'], value: 'DEFAULT', advanced: true },
      ],
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdvancedPanel
          manifest={schedule}
          data={{}}
          organizationId="o"
          onClose={vi.fn()}
          onChange={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText('If a previous run is still running')).toBeInTheDocument();
    expect(screen.getByText('Run priority')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Skip' })).toHaveValue('SKIP');
    expect(screen.getByRole('option', { name: 'Allow overlap' })).toHaveValue('ALLOW');
    expect(screen.getByRole('option', { name: 'Default' })).toHaveValue('DEFAULT');
    expect(screen.getByRole('option', { name: 'High' })).toHaveValue('HIGH');
    expect(screen.getByRole('option', { name: 'Low' })).toHaveValue('LOW');
    expect(screen.queryByText('Every N')).not.toBeInTheDocument();
    expect(screen.queryByText('Days of week')).not.toBeInTheDocument();
    expect(screen.queryByText('Day of month')).not.toBeInTheDocument();
  });

  it.each([
    ['en', enCanvas, { SKIP: 'Skip', ALLOW: 'Allow overlap', DEFAULT: 'Default', HIGH: 'High', LOW: 'Low' }],
    ['es', esCanvas, { SKIP: 'Omitir', ALLOW: 'Permitir superposición', DEFAULT: 'Predeterminada', HIGH: 'Alta', LOW: 'Baja' }],
    ['fr', frCanvas, { SKIP: 'Ignorer', ALLOW: 'Autoriser le chevauchement', DEFAULT: 'Par défaut', HIGH: 'Haute', LOW: 'Basse' }],
  ])('localizes Schedule Advanced enum option labels in %s while preserving wire values', async (lng, canvasBundle, labels) => {
    const i18n = createInstance();
    await i18n.use(initReactI18next).init({
      lng,
      resources: { [lng]: { canvas: canvasBundle } },
      defaultNS: 'canvas',
      interpolation: { escapeValue: false },
    });
    const schedule: ComponentManifestDTO = {
      ...manifest,
      componentId: 'generic.schedule_trigger',
      displayName: 'Schedule',
      inputs: [
        { type: InputTypeENUM.DROPDOWN, name: 'overlapPolicy', displayName: 'If a previous run is still running', options: ['SKIP', 'ALLOW'], value: 'SKIP' },
        { type: InputTypeENUM.DROPDOWN, name: 'priorityTier', displayName: 'Run priority', options: ['DEFAULT', 'HIGH', 'LOW'], value: 'DEFAULT', advanced: true },
      ],
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={qc}>
          <AdvancedPanel manifest={schedule} data={{}} organizationId="o" onClose={vi.fn()} onChange={vi.fn()} />
        </QueryClientProvider>
      </I18nextProvider>,
    );
    for (const [value, label] of Object.entries(labels)) {
      expect(screen.getByRole('option', { name: label })).toHaveValue(value);
    }
  });
});
