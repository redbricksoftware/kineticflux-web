import { createElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ComponentCategoryENUM } from '@kineticflux/shared-dto/enums/index';
import { RAIL_CATEGORIES, type CategoryMeta } from './categories';

interface Props {
  categories?: ReadonlyArray<CategoryMeta>;
  activeCategoryKey: ComponentCategoryENUM | null;
  emptyCategoryKeys: ReadonlySet<ComponentCategoryENUM>;
  onCategoryClick: (key: ComponentCategoryENUM) => void;
}

export function PaletteRail({
  categories = RAIL_CATEGORIES,
  activeCategoryKey,
  emptyCategoryKeys,
  onCategoryClick,
}: Props) {
  const { t } = useTranslation('canvas');
  return (
    <div className="w-11 bg-[#3F5765] text-white flex flex-col items-center py-3 gap-1.5">
      {categories.map((cat) => {
        const isEmpty = emptyCategoryKeys.has(cat.key);
        const isActive = activeCategoryKey === cat.key;

        return (
          // eslint-disable-next-line no-restricted-syntax -- rail nav button with active/empty state-machine className; isActive/isEmpty drive 3+ class branches with no intent variant
          <button
            key={cat.key}
            type="button"
            aria-label={t(cat.label)}
            aria-disabled={isEmpty ? 'true' : undefined}
            onClick={isEmpty ? undefined : () => onCategoryClick(cat.key)}
            className={[
              'w-9 h-9 rounded flex items-center justify-center transition-colors',
              isEmpty
                ? 'opacity-40 cursor-default'
                : 'hover:bg-white/10 cursor-pointer',
              isActive
                ? 'ring-2 ring-white/40 text-white'
                : 'text-white/60 hover:text-white',
            ].join(' ')}
          >
            {createElement(cat.icon, { size: 18 })}
          </button>
        );
      })}
    </div>
  );
}
