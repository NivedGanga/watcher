type SkeletonVariant = 'text' | 'paragraph' | 'list' | 'question' | 'setup' | 'approval' | 'page';

const lines = <><span className="skeleton-bar" /><span className="skeleton-bar" /><span className="skeleton-bar" /></>;

export function Skeleton({ label, variant = 'paragraph' }: { label: string; variant?: SkeletonVariant }) {
  const Tag = variant === 'text' ? 'span' : 'div';
  return (
    <Tag className={`skeleton skeleton-${variant}`} role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      {variant === 'text' ? <span className="skeleton-bar" aria-hidden="true" /> : (
        <div className="skeleton-content" aria-hidden="true">
          {variant === 'page' ? <>
            <div className="skeleton-page-heading">{lines}</div>
            {[0, 1].map((row) => <div className="card" key={row}><span className="skeleton-bar skeleton-title" /><div className="skeleton-row">{lines}</div><div className="skeleton-row">{lines}</div></div>)}
          </> : variant === 'list' ? (
            [0, 1].map((row) => <div className="skeleton-row" key={row}>{lines}</div>)
          ) : variant === 'question' ? <>
            <div className="skeleton-copy">{lines}</div>
            {[0, 1, 2].map((option) => <span className="skeleton-bar skeleton-option" key={option} />)}
            <span className="skeleton-bar skeleton-action" />
          </> : variant === 'approval' ? <>
            {[0, 1, 2].map((row) => <div className="skeleton-detail" key={row}><span className="skeleton-bar" /><span className="skeleton-bar" /></div>)}
            <span className="skeleton-bar skeleton-action" />
          </> : <div className="skeleton-copy">{lines}</div>}
        </div>
      )}
    </Tag>
  );
}

export function AppSkeleton() {
  return <main className="app-loading" aria-busy="true">
    <header className="app-header"><div className="header-inner"><div className="brand"><img src="/icons/snitch-wordmark.svg?v=46e9def6" alt="Snitch" /></div></div></header>
    <div className="workspace-nav skeleton-navigation" aria-hidden="true"><div className="nav-inner"><span className="skeleton-bar" /><span className="skeleton-bar" /><span className="skeleton-bar" /></div></div>
    <div className="page inbox-page"><Skeleton label="Loading your workspace…" variant="page" /></div>
  </main>;
}

export function PendingLabel({ pending, label, children }: { pending: boolean; label: string; children: string }) {
  return <span className="pending-label">
    <span className={pending ? 'pending-copy' : undefined} aria-hidden={pending || undefined}>{children}</span>
    {pending && <><span className="skeleton-bar pending-bar" aria-hidden="true" /><span className="sr-only">{label}</span></>}
  </span>;
}
