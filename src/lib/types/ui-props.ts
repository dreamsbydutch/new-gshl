import type { ReactNode } from "react";

export interface MasonryGridProps {
  children: ReactNode;
  className?: string;
}

export interface SectionHeadingProps {
  id: string;
  title: string;
  href?: string;
  action?: string;
}
