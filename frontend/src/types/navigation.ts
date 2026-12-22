import { ReactNode } from 'react';

export interface PageInfo {
  title: string;
  subtitle: string;
  icon: ReactNode;
}

export interface SidebarNavItem {
  label: string;
  href: string;
  icon: ReactNode;
  badge?: string | number;
  highlight?: boolean;
}
