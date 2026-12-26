import Link from "next/link";
import { CountBadge } from "@/components/ui/badge";
import { CheckCircle2, ChevronRight, ListTodo } from "lucide-react";
import { Panel, PanelHeader, PanelList } from "@/components/ui/page";

export interface DashboardTodoItem {
  title: string;
  /** Aantal open punten, als dat meer zegt dan de titel. */
  count?: number;
  href: string;
}

function DashboardTodoList({ items }: { items: DashboardTodoItem[] }) {
  return (
    <Panel>
      <PanelHeader
        count={items.length}
        icon={ListTodo}
        iconClassName="bg-primary-soft text-primary"
        title="To do"
      />

      {items.length === 0 ? (
        <div className="flex items-center gap-3 px-4 py-4 sm:px-5">
          <CheckCircle2 className="h-5 w-5 text-primary" />
          <p className="text-sm text-muted-foreground">Alles is bijgewerkt.</p>
        </div>
      ) : (
        <PanelList>
          {items.map((item) => (
            <Link
              className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle focus-visible:bg-subtle focus-visible:outline-none sm:px-5"
              href={item.href}
              key={item.title}
            >
              <span
                aria-hidden="true"
                className="h-5 w-5 shrink-0 rounded-md border-2 border-border-strong bg-card"
              />
              <span className="min-w-0 flex-1 text-sm font-medium leading-5 group-hover:text-primary">
                {item.title}
              </span>
              {item.count && item.count > 1 ? <CountBadge>{item.count}</CountBadge> : null}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </PanelList>
      )}
    </Panel>
  );
}

export { DashboardTodoList };
