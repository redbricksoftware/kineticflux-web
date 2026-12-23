import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ErrorBlock } from '../blocks/ErrorBlock';

it('says as a hint that the steps are not connected, without the code of svc (web-916-06)', () => {
  const { container } = render(<ErrorBlock code="unwired_multi_node_flow" message="Heads up: the canvas now has 3 nodes but no edges." />);
  expect(screen.getByTestId('assist-warning-block')).toHaveTextContent(/The steps of this flow are not connected/);
  expect(container).not.toHaveTextContent('unwired_multi_node_flow');
});

it('shows the code and the message of other errors', () => {
  const { container } = render(<ErrorBlock code="tool_error" message="boom" />);
  expect(container).toHaveTextContent('tool_error: boom');
});
