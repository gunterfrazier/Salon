/** Shared page title, context and primary actions for staff workflows. */
export function StaffPageHeader({ title, description, actions }: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="wrap-anywhere text-3xl leading-tight font-extrabold tracking-tight md:text-4xl">{title}</h1>
        {description && <div className="mt-1 wrap-anywhere text-sm text-muted">{description}</div>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
