"use client"
import { Icon } from '@iconify/react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const StatisticsCard = () => {
    const EcommerceActions = [
        {
            title: 'ชั่วโมง CPD ปีนี้',
            subtitle: '28 / 40',
            cardIcon: 'solar:square-academic-cap-line-duotone',
            badgeColor: 'bg-teal-400/10',
            statusValue: '+6 ชม.',
            statusIcon: 'solar:course-up-line-duotone',
        },
        {
            title: 'สมาชิกหมดอายุ',
            subtitle: '31 มี.ค. 2570',
            cardIcon: 'solar:calendar-line-duotone',
            badgeColor: 'bg-orange-400/10',
            statusValue: 'อีก 4 เดือน',
            statusIcon: 'solar:course-down-line-duotone',
        },
        {
            title: 'ค่าบำรุงค้างชำระ',
            subtitle: '0 บาท',
            cardIcon: 'solar:wallet-line-duotone',
            badgeColor: 'bg-teal-400/10',
            statusValue: 'ชำระครบ',
            statusIcon: 'solar:course-up-line-duotone',
        },
        {
            title: 'ใบรับรองของฉัน',
            subtitle: '3 ฉบับ',
            cardIcon: 'solar:document-line-duotone',
            badgeColor: 'bg-teal-400/10',
            statusValue: 'ล่าสุด 1 ต.ค.',
            statusIcon: 'solar:course-up-line-duotone',
        },
    ];

    return (
        <div className="w-full">
            <Card className="p-0">
                <CardContent className="flex items-center w-full lg:flex-nowrap flex-wrap px-0">
                    {EcommerceActions.map((item, index) => {
                        return (
                            <div
                                className="lg:w-3/12 md:w-6/12 w-full border-e border-border last:border-e-0"
                                key={index}
                            >
                                <div className="p-6">
                                    <div className="flex flex-col gap-1">
                                        <div className="flex justify-between items-start">
                                            <h5 className="text-base font-medium">{item.title}</h5>
                                            <div className={`p-3 rounded-full outline outline-border text-primary`}>
                                                <Icon icon={item.cardIcon} width={16} height={16} />
                                            </div>
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <h5 className="text-2xl font-semibold">{item.subtitle}</h5>
                                            <div className="flex items-center gap-2">
                                                <Badge className={`${item.badgeColor} text-muted-foreground`}>
                                                    <div className="flex items-center gap-1">
                                                        {item.statusValue}
                                                        <Icon icon={item.statusIcon} width={14} height={14} />
                                                    </div>
                                                </Badge>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </CardContent>
            </Card>
        </div>
    );
}
export default StatisticsCard;
