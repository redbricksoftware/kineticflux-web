import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  ConnectorCategoryENUM,
  ConnectorStatusENUM,
  ConnectorAuthTypeENUM,
} from '@kineticflux/shared-dto/dist/shared/enums';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { ConnectorPickerStep } from '../ConnectorPickerStep';

function makeConnector(overrides: Partial<CatalogConnectorDTO> = {}): CatalogConnectorDTO {
  const authType = overrides.authType ?? ConnectorAuthTypeENUM.BOT_TOKEN;
  return {
    connectorId: overrides.connectorId ?? 'conn-default',
    vendor: overrides.vendor ?? 'default',
    displayName: overrides.displayName ?? 'Default',
    category: overrides.category ?? ConnectorCategoryENUM.OTHER,
    icon: overrides.icon ?? null,
    authType,
    allowedAuthTypes: overrides.allowedAuthTypes ?? [authType],
    status: overrides.status ?? ConnectorStatusENUM.GA,
    docsUrl: overrides.docsUrl ?? null,
    deprecationNote: overrides.deprecationNote ?? null,
  };
}

const slack = makeConnector({
  connectorId: 'conn-slack',
  vendor: 'slack',
  displayName: 'Slack',
  category: ConnectorCategoryENUM.COMMUNICATIONS,
});
const twilio = makeConnector({
  connectorId: 'conn-twilio',
  vendor: 'twilio',
  displayName: 'Twilio',
  category: ConnectorCategoryENUM.COMMUNICATIONS,
});
const s3 = makeConnector({
  connectorId: 'conn-s3',
  vendor: 's3',
  displayName: 'AWS S3',
  category: ConnectorCategoryENUM.STORAGE,
  authType: ConnectorAuthTypeENUM.S3_ACCESS_KEY,
});
const sftp = makeConnector({
  connectorId: 'conn-sftp',
  vendor: 'sftp',
  displayName: 'SFTP',
  category: ConnectorCategoryENUM.STORAGE,
  authType: ConnectorAuthTypeENUM.SFTP,
});
const adp = makeConnector({
  connectorId: 'conn-adp',
  vendor: 'adp',
  displayName: 'ADP',
  category: ConnectorCategoryENUM.HR_PAYROLL,
});
const deprecatedFoo = makeConnector({
  connectorId: 'conn-foo',
  vendor: 'foo',
  displayName: 'Foo (old)',
  category: ConnectorCategoryENUM.OTHER,
  status: ConnectorStatusENUM.DEPRECATED,
  deprecationNote: 'Use Foo v2 instead.',
});
const betaBar = makeConnector({
  connectorId: 'conn-bar',
  vendor: 'bar',
  displayName: 'Bar',
  category: ConnectorCategoryENUM.OTHER,
  status: ConnectorStatusENUM.BETA,
});
const s3Amazon = makeConnector({
  connectorId: 'conn-s3-amazon',
  vendor: 's3',
  displayName: 'Amazon S3',
  category: ConnectorCategoryENUM.AMAZON,
  authType: ConnectorAuthTypeENUM.S3_ACCESS_KEY,
});
const azureBlob = makeConnector({
  connectorId: 'conn-azure-blob',
  vendor: 'azure-blob',
  displayName: 'Azure Blob Storage',
  category: ConnectorCategoryENUM.MICROSOFT,
});
const googleConn = makeConnector({
  connectorId: 'conn-google',
  vendor: 'google',
  displayName: 'Google',
  category: ConnectorCategoryENUM.GOOGLE,
  authType: ConnectorAuthTypeENUM.OAUTH2,
});

const fullCatalog = [slack, twilio, s3, sftp, adp, betaBar, deprecatedFoo];

describe('ConnectorPickerStep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders one card per non-deprecated connector', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^slack$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^twilio$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^aws s3$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sftp$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^adp$/i })).toBeInTheDocument();
  });

  it('renders category section headers', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /communications/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /storage/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /hr.*payroll/i })).toBeInTheDocument();
  });

  it('filters cards by the search input (case-insensitive)', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={vi.fn()} />);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'sla' } });
    expect(screen.getByRole('button', { name: /^slack$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^twilio$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^aws s3$/i })).not.toBeInTheDocument();
  });

  it('calls onChange with the connectorId when a card is clicked', () => {
    const onChange = vi.fn();
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    expect(onChange).toHaveBeenCalledWith('conn-slack');
  });

  it('marks the selected card as aria-pressed=true', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="conn-slack" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^slack$/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^twilio$/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders deprecated connectors as disabled cards', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={vi.fn()} />);
    const fooCard = screen.getByRole('button', { name: /foo \(old\)/i });
    expect(fooCard).toBeDisabled();
  });

  it('does not call onChange when a deprecated card is clicked', () => {
    const onChange = vi.fn();
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={onChange} />);
    const fooCard = screen.getByRole('button', { name: /foo \(old\)/i });
    fireEvent.click(fooCard);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders BETA status badge on cards in BETA status', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={vi.fn()} />);
    const barCard = screen.getByRole('button', { name: /^bar/i });
    // Status badge text appears as a child of the card.
    expect(barCard.textContent?.toLowerCase()).toContain('beta');
  });

  it('hides system-vendor connectors from the grid', () => {
    const withSystem = [
      ...fullCatalog,
      makeConnector({
        connectorId: 'conn-system',
        vendor: 'system',
        displayName: 'System',
        category: ConnectorCategoryENUM.OTHER,
      }),
    ];
    render(<ConnectorPickerStep catalog={withSystem} value="" onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /^system$/i })).not.toBeInTheDocument();
  });

  it('shows an empty hint when the search matches nothing', () => {
    render(<ConnectorPickerStep catalog={fullCatalog} value="" onChange={vi.fn()} />);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'zzzz-nothing-matches' } });
    expect(screen.getByText(/no connectors match/i)).toBeInTheDocument();
  });

  it('renders AMAZON, MICROSOFT, and GOOGLE connectors under their correct category headers', () => {
    const catalog = [s3Amazon, azureBlob, googleConn];
    render(<ConnectorPickerStep catalog={catalog} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^amazon s3$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^azure blob storage$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^google$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^amazon$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^microsoft$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^google$/i })).toBeInTheDocument();
  });
});
