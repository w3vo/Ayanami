import type { JSX, ReactNode } from 'react'

interface PageHeaderProps {
  eyebrow?: string
  title: string
  description?: ReactNode
  aside?: ReactNode
}

export function PageHeader({
  eyebrow,
  title,
  description,
  aside
}: PageHeaderProps): JSX.Element {
  return (
    <header className="mb-9 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.24em] text-ayanami-accent/70">
            {eyebrow}
          </p>
        )}
        <h1 className="text-[32px] font-semibold leading-[39px] tracking-[-0.02em] text-ayanami-highlight">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-[13px] leading-[18px] text-ayanami-accent-strong">
            {description}
          </p>
        )}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </header>
  )
}
