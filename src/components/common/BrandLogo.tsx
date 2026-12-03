import { cn } from '@/utils/cn';

interface BrandLogoProps {
  collapsed?: boolean;
  className?: string;
  showTagline?: boolean;
}

export function BrandLogo({ collapsed = false, className, showTagline = false }: BrandLogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#7657F6] via-[#6366F1] to-[#22D3EE] shadow-glow">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M4 16.5L12 4L20 16.5L12 13.2L4 16.5Z"
            fill="white"
            fillOpacity="0.96"
          />
          <path
            d="M12 13.2V20.5"
            stroke="#0B1020"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="12" cy="10.2" r="1.4" fill="#0B1020" />
        </svg>
      </div>
      {!collapsed && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span className="text-[15px] font-bold tracking-tight text-foreground">
              InterviewPilot
            </span>
            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary dark:bg-primary/20 dark:text-[#B4A0FF]">
              AI
            </span>
          </div>
          {showTagline && (
            <span className="mt-1 text-[11px] font-medium text-muted-foreground">
              Prepare. Practice. Perform.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
