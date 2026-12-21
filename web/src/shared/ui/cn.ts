import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['caption', 'small', 'body', 'title', 'heading', 'display', 'stat'],
      radius: ['control', 'card', 'panel', 'pill', 'stage'],
      shadow: ['raised', 'overlay'],
    },
  },
});

export function cn(...classes: ClassValue[]): string {
  return merge(clsx(classes));
}
