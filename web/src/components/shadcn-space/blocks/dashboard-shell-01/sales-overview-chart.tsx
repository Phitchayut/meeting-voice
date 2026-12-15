"use client";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

const chartData = [
  { month: "ม.ค.", expense: 31, profit: 31, earning: 31 },
  { month: "ก.พ.", expense: 83, profit: 83, earning: 83 },
  { month: "มี.ค.", expense: 53, profit: 53, earning: 53 },
  { month: "เม.ย.", expense: 36, profit: 36, earning: 36 },
  { month: "พ.ค.", expense: 64, profit: 64, earning: 64 },
  { month: "มิ.ย.", expense: 47, profit: 47, earning: 47 },
  { month: "ก.ค.", expense: 95, profit: 95, earning: 95 },
  { month: "ส.ค.", expense: 69, profit: 69, earning: 69 },
  { month: "ก.ย.", expense: 29, profit: 29, earning: 29 },
  { month: "ต.ค.", expense: 73, profit: 73, earning: 73 },
  { month: "พ.ย.", expense: 27, profit: 27, earning: 27 },
  { month: "ธ.ค.", expense: 53, profit: 53, earning: 53 },
];

const chartConfig = {
  expense: {
    label: "สมัครใหม่",
    color: "var(--color-blue-500)",
  },
  profit: {
    label: "อนุมัติ",
    color: "var(--color-sky-400)",
  },
  earning: {
    label: "ต่ออายุ",
    color: "rgba(56, 189, 248, 0.5)",
  },
} satisfies ChartConfig;

export default function SalesOverviewChart() {
  const Countries = [
    {
      id: 1,
      title: "ต่ออายุ",
      color: "bg-sky-400/50",
    },
    {
      id: 2,
      title: "อนุมัติ",
      color: "bg-sky-400",
    },
    {
      id: 3,
      title: "สมัครใหม่",
      color: "bg-blue-500",
    },
  ];

  return (
    <Card className="w-full py-6 gap-6">
      <CardHeader className="flex sm:flex-row flex-col justify-between sm:items-center items-start gap-3 px-6">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-lg font-medium">ใบสมัครรายเดือน</CardTitle>
          <div className="flex items-center gap-2">
            <h3 className="text-3xl font-medium text-card-foreground">
              1,386 ใบ
            </h3>
            <Badge
              className={cn("bg-teal-400/10 text-muted-foreground shadow-none")}
            >
              +18%
            </Badge>
            <span className="text-xs text-muted-foreground">
              เทียบกับปีก่อน
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {Countries.map((item) => (
            <div key={item.id} className="flex items-center gap-2">
              <span className={cn("w-2.5 h-2.5 rounded-full", item.color)} />
              <p className="text-sm text-muted-foreground">{item.title}</p>
            </div>
          ))}
        </div>
      </CardHeader>
      <CardContent className="px-6">
        <ChartContainer config={chartConfig} className="h-[300px] w-full">
          <BarChart accessibilityLayer data={chartData}>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              stroke="rgba(144, 164, 174, 0.3)"
            />
            <XAxis
              dataKey="month"
              tickLine={false}
              tickMargin={10}
              axisLine={false}
              tickFormatter={(value) => value}
              fontSize={12}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              fontSize={12}
              tickFormatter={(value) => `${value}`}
              domain={[0, 300]}
              ticks={[0, 100, 200, 300]}
            />
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            <Bar isAnimationActive={false} 
              dataKey="expense"
              stackId="a"
              fill="var(--color-expense)"
              radius={[0, 0, 4, 4]}
              barSize={20}
            />
            <Bar isAnimationActive={false} 
              dataKey="profit"
              stackId="a"
              fill="var(--color-profit)"
              radius={[0, 0, 0, 0]}
              barSize={20}
            />
            <Bar isAnimationActive={false} 
              dataKey="earning"
              stackId="a"
              fill="var(--color-earning)"
              radius={[4, 4, 0, 0]}
              barSize={20}
            />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
