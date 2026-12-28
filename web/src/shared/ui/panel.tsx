import type { ReactNode } from "react";

export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
