// Types for what the Studio lends a page bundle (frontend/shared-ui/src/plugin-ui.ts): exactly these names, no more.
// A stub for `tsc` here; the real module is the Studio's, mapped by its import map at run time.
declare module '@arra/ui' {
  import type { ReactNode } from 'react';
  export function PageShell(props: { children: ReactNode; width?: 'reading' | 'wide' | 'form' | 'full'; className?: string }): ReactNode;
  export function PageHeader(props: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }): ReactNode;
  export function EmptyState(props: { title: ReactNode; children?: ReactNode }): ReactNode;
  export function Segmented(props: { label: string; items: Array<{ key: string; label: string }>; value: string; onChange: (key: string) => void }): ReactNode;
  export function PillRow(props: { label: string; children: ReactNode }): ReactNode;
  export function pillClass(selected: boolean): string;
  export const UI: Record<'btn' | 'btnPrimary' | 'btnDanger' | 'btnGhost' | 'btnXs' | 'input' | 'select' | 'textarea' | 'badge' | 'toggle' | 'checkbox', string>;
}
