import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '../tabs'

describe('Tabs', () => {
  it('switches panels on tab click', async () => {
    render(
      <Tabs>
        <TabList>
          <Tab>One</Tab>
          <Tab>Two</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>First</TabPanel>
          <TabPanel>Second</TabPanel>
        </TabPanels>
      </Tabs>,
    )
    expect(screen.getByText('First')).toBeVisible()
    await userEvent.click(screen.getByRole('tab', { name: 'Two' }))
    expect(screen.getByText('Second')).toBeVisible()
  })
})
