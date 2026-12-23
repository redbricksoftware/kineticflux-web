import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createInstance } from 'i18next';
import i18n from '@/i18n';
import fr from '@/i18n/resources/fr/assist.json';
import { ErrorBlock } from '../blocks/ErrorBlock';
import { unsavedChangesIn } from '../lib/unsavedChanges';

const t = i18n.getFixedT('en', 'assist');
const message = (changes: string) => `The flow was changed while the assistant was working on it. That version was kept, and the assistant's changes were not saved${changes}. Ask again, and the assistant starts from the flow as it is now.`;

describe('what the assistant changed and svc did not save (svc-947-01)', () => {
  it('is listed under the text', () => {
    render(<ErrorBlock code="flow_changed_meanwhile" message={message(': added "Send; mail"; changed "HTTP \\"A\\"" (url, headers); removed "Old"; changed the connections between steps; and 2 more')} />);
    expect(screen.getByText(/That version was kept/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['New step Send; mail', 'HTTP "A": url, headers', 'Removal of step Old', 'Connections between steps', 'and 2 more']);
  });

  it('is told in the language of the user', async () => {
    const french = createInstance();
    await french.init({ lng: 'fr', keySeparator: false, resources: { fr: { assist: fr } } });
    expect(unsavedChangesIn(message(': added "A"'), french.getFixedT('fr', 'assist'))).toEqual(['Nouvelle étape A']);
  });

  it('is shown as svc wrote it when the words are new', () => {
    expect(unsavedChangesIn(message(': renamed "A"; added "B"'), t)).toEqual(['renamed "A"; added "B"']);
  });

  it('is not listed when svc names nothing', () => {
    expect(unsavedChangesIn(message(''), t)).toBeUndefined();
  });
});
