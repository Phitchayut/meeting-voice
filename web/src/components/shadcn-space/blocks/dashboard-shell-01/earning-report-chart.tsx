"use client";

import * as React from "react";
import { Label, Pie, PieChart } from "recharts";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const chartData = [
  { browser: "สมาชิกสามัญ", visitors: 60, fill: "var(--color-blue-500)" },
  { browser: "สมาชิกวิสามัญ", visitors: 20, fill: "var(--color-sky-400)" },
  { browser: "สมาชิกสมทบ", visitors: 20, fill: "rgba(56, 189, 248, 0.5)" },
];

const chartConfig = {
  visitors: {
    label: "สมาชิก",
  },
  สมาชิกสามัญ: {
    label: "สมาชิกสามัญ",
    color: "var(--color-blue-500)",
  },
  สมาชิกวิสามัญ: {
    label: "สมาชิกวิสามัญ",
    color: "var(--color-sky-400)",
  },
  สมาชิกสมทบ: {
    label: "สมาชิกสมทบ",
    color: "var(--color-blue-500)",
  },
} satisfies ChartConfig;

export default function EarningReportChart() {
  const totalVisitors = React.useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.visitors, 0);
  }, []);

  const CustomerSegmentation = [
    {
      id: 1,
      customer: "สมาชิกสามัญ",
      tagColor: "muted-foreground",
      borderColor: "bg-blue-500",
      badgeColor: "bg-teal-400/10",
      earning: 7480,
      growthPercentage: "+4.7%",
    },
    {
      id: 2,
      customer: "สมาชิกวิสามัญ",
      tagColor: "muted-foreground",
      borderColor: "bg-sky-400",
      badgeColor: "bg-teal-400/10",
      earning: 3290,
      growthPercentage: "+2.1%",
    },
    {
      id: 3,
      customer: "สมาชิกสมทบ",
      tagColor: "muted-foreground",
      borderColor: "bg-sky-400/50",
      badgeColor: "bg-teal-400/10",
      earning: 1710,
      growthPercentage: "-1.7%",
    },
  ];

  return (
    <Card className="h-full w-full py-6 gap-6">
      <CardHeader className="px-6">
        <CardTitle>
          <h4 className="text-lg font-semibold">สมาชิกแยกตามประเภท</h4>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col justify-between gap-2 flex-1 px-6">
        <ChartContainer
          config={chartConfig}
          className="aspect-square max-h-[250px]"
        >
          <PieChart>
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent hideLabel />}
            />
            <Pie isAnimationActive={false} 
              data={chartData}
              dataKey="visitors"
              nameKey="browser"
              innerRadius={65}
              strokeWidth={50}
            >
              <Label
                content={({ viewBox }) => {
                  if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                    return (
                      <text
                        x={viewBox.cx}
                        y={viewBox.cy}
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        <tspan
                          x={viewBox.cx}
                          y={(viewBox.cy || 0) - 10}
                          className="fill-muted-foreground text-sm"
                        >
                          ทั้งหมด
                        </tspan>
                        <tspan
                          x={viewBox.cx}
                          y={(viewBox.cy || 0) + 15}
                          className="fill-foreground text-xl font-medium"
                        >
                          12,480
                        </tspan>
                      </text>
                    );
                  }
                }}
              />
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="flex flex-col gap-3">
          {CustomerSegmentation.map((item) => (
            <div key={item.id} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div
                  className={cn(item.borderColor, "w-1 h-4 rounded-full")}
                ></div>
                <h6 className={cn("text-sm font-medium leading-tight")}>
                  {item.customer}
                </h6>
              </div>
              <div className="flex items-center gap-1">
                <h6 className="text-sm font-medium">{item.earning.toLocaleString()} คน</h6>
                <Badge
                  className={cn(
                    item.badgeColor,
                    `text-${item.tagColor}`,
                    "shadow-none",
                  )}
                >
                  {item.growthPercentage}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
