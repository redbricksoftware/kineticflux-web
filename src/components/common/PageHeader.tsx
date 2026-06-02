import type { ReactNode } from 'react';
import { Heading } from '@/components/catalyst/heading';
import { Text } from '@/components/catalyst/text';
import { Divider } from '@/components/catalyst/divider';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  return (
    <div className="mb-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Heading>{title}</Heading>
          {subtitle && <Text className="mt-1">{subtitle}</Text>}
        </div>
        {action && <div className="flex items-center gap-2">{action}</div>}
      </div>
      <Divider className="mt-4" />
    </div>
  );
}
