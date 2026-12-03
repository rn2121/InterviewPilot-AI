import { useMemo } from 'react';
import { CalendarDays, Flame } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { buildStudyCalendar, calculateActiveStreak } from '@/data/userData';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';

const intensityClasses: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#1A243C] border-border/50',
  1: 'bg-[#7657F6]/25 border-[#7657F6]/30',
  2: 'bg-[#7657F6]/50 border-[#7657F6]/50',
  3: 'bg-[#7657F6]/80 border-[#7657F6]/70',
  4: 'bg-[#22D3EE] border-[#22D3EE]',
};

export function StudyCalendar() {
  const activities = useAppStore((s) => s.activities);

  const calendarDays = useMemo(() => buildStudyCalendar(activities), [activities]);
  const streakDays = useMemo(() => calculateActiveStreak(activities), [activities]);
  const activeDays = calendarDays.filter((d) => d.actionsCount > 0).length;
  const totalActions = calendarDays.reduce((acc, d) => acc + d.actionsCount, 0);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <CalendarDays className="h-4 w-4 text-[#22D3EE]" />
            Study Calendar (28 Days)
          </CardTitle>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
            <Flame className="h-3.5 w-3.5" />
            {streakDays}d streak
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-7 gap-2">
          {calendarDays.map((day) => (
            <Tooltip key={day.isoDay} delayDuration={100}>
              <TooltipTrigger asChild>
                <div
                  className={cn(
                    'flex h-8 cursor-default items-center justify-center rounded-lg border text-[10px] font-medium transition-transform hover:scale-105',
                    intensityClasses[day.intensity],
                    day.intensity >= 3 ? 'text-white' : 'text-muted-foreground'
                  )}
                >
                  {day.dayShort}
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <p className="font-semibold">{day.dateLabel}</p>
                <p className="text-muted-foreground">
                  {day.actionsCount > 0
                    ? `${day.actionsCount} ${day.actionsCount === 1 ? 'activity' : 'activities'} recorded`
                    : 'No activity yet'}
                </p>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
          <span>
            <strong className="text-foreground">{activeDays}/28</strong> active days ·{' '}
            <strong className="text-foreground">{totalActions}</strong>{' '}
            {totalActions === 1 ? 'activity' : 'activities'}
          </span>
          <div className="flex items-center gap-1">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={cn('h-2.5 w-2.5 rounded-sm border', intensityClasses[lvl])}
              />
            ))}
            <span>More</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
