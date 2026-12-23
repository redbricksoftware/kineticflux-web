import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { FormSubmissionBlock } from '../blocks/FormSubmissionBlock';

it.each([
  [{ __confirmation: true as const, confirmed: true }, 'You confirmed this action.'],
  [{ __confirmation: true as const, confirmed: false }, 'You cancelled this action.'],
  [{ channel: 'C1', name: 'x' }, 'Submitted: channel, name'],
])('says what was answered (web-912-04): %o', (values, text) => {
  expect(render(<FormSubmissionBlock values={values} />).container).toHaveTextContent(text);
});
