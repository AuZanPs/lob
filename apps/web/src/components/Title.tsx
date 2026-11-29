import { useEffect } from 'react';

/** Sets the tab title for the screen that renders it. */
export function Title({ children }: { children: string }) {
  useEffect(() => {
    document.title = children;
  }, [children]);
  return null;
}
