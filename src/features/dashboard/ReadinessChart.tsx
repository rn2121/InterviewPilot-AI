import {
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
} from 'recharts';
import { useAppStore } from '@/store/appStore';

interface ReadinessGaugeProps {
  score: number;
  label: string;
}

export function ReadinessGauge({ score, label }: ReadinessGaugeProps) {
  const theme = useAppStore((s) => s.theme);
  const data = [{ name: 'Readiness', value: score, fill: '#7657F6' }];

  return (
    <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart
          cx="50%"
          cy="50%"
          innerRadius="74%"
          outerRadius="96%"
          barSize={12}
          data={data}
          startAngle={220}
          endAngle={-40}
        >
          <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
          <RadialBar
            background={{ fill: theme === 'dark' ? '#1E293B' : '#E2E8F0' }}
            dataKey="value"
            cornerRadius={8}
          />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-3xl font-extrabold tracking-tight text-foreground">{score}%</span>
        <span className="mt-0.5 text-[11px] font-medium text-[#22D3EE]">{label}</span>
      </div>
    </div>
  );
}
