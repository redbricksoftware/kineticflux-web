import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { S3CredentialsForm } from '../S3CredentialsForm';

describe('S3CredentialsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders required credential fields', () => {
    render(<S3CredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/access key id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/secret access key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^region$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/default bucket/i)).toBeInTheDocument();
  });

  it('emits credsJson with the typed accessKeyId via onChange', () => {
    const onChange = vi.fn();
    render(<S3CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/access key id/i), { target: { value: 'AKIA1234' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ accessKeyId: 'AKIA1234' }));
  });

  it('emits secretAccessKey via onChange', () => {
    const onChange = vi.fn();
    render(<S3CredentialsForm value={{ accessKeyId: 'AKIA' }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/secret access key/i), { target: { value: 'shh' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ accessKeyId: 'AKIA', secretAccessKey: 'shh' }),
    );
  });

  it('emits region via onChange', () => {
    const onChange = vi.fn();
    render(<S3CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/^region$/i), { target: { value: 'us-east-1' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ region: 'us-east-1' }));
  });

  it('emits bucket via onChange', () => {
    const onChange = vi.fn();
    render(<S3CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/default bucket/i), { target: { value: 'my-data' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ bucket: 'my-data' }));
  });

  it('shows an inline error when the bucket name violates S3 naming rules', () => {
    render(<S3CredentialsForm value={{ bucket: 'INVALID_BUCKET' }} onChange={vi.fn()} />);
    expect(screen.getByText(/bucket must match s3 naming rules/i)).toBeInTheDocument();
  });

  it('shows an inline error when accessKeyId is too short / has lowercase chars', () => {
    render(<S3CredentialsForm value={{ accessKeyId: 'abc' }} onChange={vi.fn()} />);
    expect(screen.getByText(/access key id must be uppercase/i)).toBeInTheDocument();
  });

  it('renders the Advanced section collapsed by default', () => {
    render(<S3CredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.queryByLabelText(/endpoint/i)).not.toBeInTheDocument();
  });

  it('reveals endpoint + forcePathStyle when Advanced is expanded', () => {
    render(<S3CredentialsForm value={{}} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));
    expect(screen.getByLabelText(/endpoint/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/force path-style/i)).toBeInTheDocument();
  });

  it('emits endpoint via onChange when set', () => {
    const onChange = vi.fn();
    render(<S3CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));
    fireEvent.change(screen.getByLabelText(/endpoint/i), { target: { value: 'https://minio.example.com' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ endpoint: 'https://minio.example.com' }),
    );
  });

  it('emits forcePathStyle via onChange when the checkbox is toggled', () => {
    const onChange = vi.fn();
    render(<S3CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));
    fireEvent.click(screen.getByLabelText(/force path-style/i));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ forcePathStyle: true }));
  });
});
