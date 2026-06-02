// Updated to Headless UI API (Radix tabs removed in T0.12 migration).
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from './tabs';

describe('Tabs', () => {
  function Sample() {
    return (
      <Tabs>
        <TabList>
          <Tab>A</Tab>
          <Tab>B</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>Panel A</TabPanel>
          <TabPanel>Panel B</TabPanel>
        </TabPanels>
      </Tabs>
    );
  }

  it('renders the initial active panel', () => {
    render(<Sample />);
    expect(screen.getByText('Panel A')).toBeVisible();
  });

  it('switches the active panel when a trigger is clicked', async () => {
    const user = userEvent.setup();
    render(<Sample />);
    await user.click(screen.getByRole('tab', { name: 'B' }));
    expect(screen.getByText('Panel B')).toBeVisible();
  });
});
