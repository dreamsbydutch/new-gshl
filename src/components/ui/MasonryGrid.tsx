"use client";

import { Children, isValidElement } from "react";
import { useMasonryLayout } from "@gshl-hooks/features/useMasonryLayout";
import type { MasonryGridProps } from "@gshl-lib/types/ui-props";

export function MasonryGrid({ children, className = "" }: MasonryGridProps) {
  const ref = useMasonryLayout();
  return (
    <div ref={ref} className={`gshl-masonry ${className}`}>
      {Children.toArray(children).map((child, index) => (
        <div
          key={isValidElement(child) ? child.key : index}
          className="gshl-masonry-item"
        >
          <div className="gshl-masonry-content">{child}</div>
        </div>
      ))}
    </div>
  );
}
