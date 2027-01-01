import type { ComponentPropsWithoutRef } from 'react';

/**
 * For Markdown that an AI wrote. An image would be fetched from its address as
 * soon as the text is shown, without a click: show it as a link instead.
 */
export function ImageAsLink({ src, alt }: Pick<ComponentPropsWithoutRef<'img'>, 'src' | 'alt'>) {
  if (typeof src !== 'string' || !src) return <>{alt}</>;
  return (
    <a
      href={src}
      target="_blank"
      rel="noopener noreferrer"
      className="text-indigo-600 underline underline-offset-2 hover:opacity-80 dark:text-indigo-400"
    >
      {alt || src}
    </a>
  );
}
