import { cn } from "@/lib/utils";

export function TeamLogo({
  name,
  logo,
  className,
}: {
  name: string;
  logo: string | null | undefined;
  className?: string;
}) {
  if (logo) {
    return <img src={logo} alt="" className={cn("size-10 shrink-0 object-contain", className)} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-display text-sm text-accent",
        className,
      )}
    >
      {name.slice(0, 2).toLocaleUpperCase("tr-TR")}
    </span>
  );
}
