"use client"
import { useMemo } from "react";
import {
    createColumnHelper,
    useTable,
    tableFeatures,
    columnVisibilityFeature,
    flexRender,
} from "@tanstack/react-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type ApplicationStatus = "รอตรวจ" | "อนุมัติแล้ว" | "ไม่ผ่าน";

export interface TableType2 {
    name: string;
    email: string;
    type: string;
    appId: string;
    submitted: string;
    status: ApplicationStatus;
    avatar: string;
}

export const applicationData: TableType2[] = [
    { name: "ณัฐวุฒิ ศรีอ่อน", email: "nattawut@example.com", type: "สมาชิกสามัญ", appId: "APP-1006", submitted: "12 พ.ย. 2569", status: "รอตรวจ", avatar: "https://images.shadcnspace.com/assets/profiles/user-11.jpg" },
    { name: "พิมพ์ชนก แก้วมณี", email: "pimchanok@example.com", type: "สมาชิกสมทบ", appId: "APP-1005", submitted: "10 พ.ย. 2569", status: "อนุมัติแล้ว", avatar: "https://images.shadcnspace.com/assets/profiles/user-8.jpg" },
    { name: "วีระพงษ์ ใจดี", email: "weerapong@example.com", type: "สมาชิกสามัญ", appId: "APP-1004", submitted: "9 พ.ย. 2569", status: "รอตรวจ", avatar: "https://images.shadcnspace.com/assets/profiles/user-3.jpg" },
    { name: "สุนิสา รัตนวงศ์", email: "sunisa@example.com", type: "สมาชิกสมทบ", appId: "APP-1003", submitted: "7 พ.ย. 2569", status: "ไม่ผ่าน", avatar: "https://images.shadcnspace.com/assets/profiles/user-4.jpg" },
    { name: "ธนพล จันทร์เพ็ญ", email: "thanaphon@example.com", type: "สมาชิกสามัญ", appId: "APP-1002", submitted: "5 พ.ย. 2569", status: "อนุมัติแล้ว", avatar: "https://images.shadcnspace.com/assets/profiles/user-5.jpg" },
    { name: "กมลชนก พิทักษ์", email: "kamonchanok@example.com", type: "สมาชิกสมทบ", appId: "APP-1001", submitted: "3 พ.ย. 2569", status: "รอตรวจ", avatar: "https://images.shadcnspace.com/assets/profiles/user-12.jpg" },
];

// Colors for status badges
const statusColors: Record<string, string> = {
    "อนุมัติแล้ว": "bg-teal-400/10 text-teal-600 hover:bg-teal-400/10",
    "รอตรวจ": "bg-orange-400/10 text-orange-600 hover:bg-orange-400/10",
    "ไม่ผ่าน": "bg-red-500/10 text-red-600 hover:bg-red-500/10",
};

const features = tableFeatures({ columnVisibilityFeature });

const columnHelper = createColumnHelper<typeof features, TableType2>();

const columns = columnHelper.columns([
    columnHelper.accessor("name", {
        header: () => <span>ผู้สมัคร</span>,
        cell: (info) => (
            <div className="flex gap-3 items-center">
                <img
                    src={info.row.original.avatar}
                    alt="avatar"
                    height={40}
                    width={40}
                    className="h-10 w-10 rounded-full"
                />
                <div>
                    <h6 className="text-sm font-medium">{info.getValue()}</h6>
                    <p className="text-xs text-muted-foreground">
                        {info.row.original.email}
                    </p>
                </div>
            </div>
        ),
    }),
    columnHelper.accessor("appId", {
        header: () => <span>เลขที่ใบสมัคร</span>,
        cell: (info) => (
            <span className="text-sm font-mono">{info.getValue()}</span>
        ),
    }),
    columnHelper.accessor("type", {
        header: () => <span>ประเภทสมาชิก</span>,
        cell: (info) => (
            <span className="text-sm">{info.getValue()}</span>
        ),
    }),
    columnHelper.accessor("submitted", {
        header: () => <span>วันที่ยื่น</span>,
        cell: (info) => (
            <span className="text-sm">{info.getValue()}</span>
        ),
    }),
    columnHelper.accessor("status", {
        header: () => <span>สถานะ</span>,
        cell: (info) => (
            <Badge className={`${statusColors[info.getValue()]} border-0 shadow-none`}>
                {info.getValue()}
            </Badge>
        ),
    }),
    columnHelper.display({
        id: "action",
        header: () => <span className="sr-only">ดำเนินการ</span>,
        cell: () => (
            <a
                href="/backoffice/applications/review"
                className={buttonVariants({ variant: "outline", size: "sm" })}
            >
                ตรวจสอบ
            </a>
        ),    }),
]);

interface DatatableProps {
    status?: ApplicationStatus | "ทั้งหมด";
    query?: string;
    type?: string;
    limit?: number;
    showExport?: boolean;
}

const Datatable = ({ status = "ทั้งหมด", query = "", type = "ทั้งหมด", limit, showExport = true }: DatatableProps) => {
    const data = useMemo(() => {
        const q = query.trim().toLowerCase();
        const filtered = applicationData.filter(
            (row) =>
                (status === "ทั้งหมด" || row.status === status) &&
                (type === "ทั้งหมด" || row.type === type) &&
                (!q || row.name.toLowerCase().includes(q) || row.appId.toLowerCase().includes(q) || row.email.toLowerCase().includes(q)),
        );
        return limit ? filtered.slice(0, limit) : filtered;
    }, [status, query, type, limit]);

    const table = useTable({
        features,
        data,
        columns,
    });

    const handleDownload = () => {
        const headers = ["ชื่อ", "อีเมล", "เลขที่ใบสมัคร", "ประเภทสมาชิก", "วันที่ยื่น", "สถานะ"];

        const csvRows = data.map((item) =>
            [
                `"${item.name}"`,
                `"${item.email}"`,
                `"${item.appId}"`,
                `"${item.type}"`,
                `"${item.submitted}"`,
                `"${item.status}"`,
            ].join(",")
        );

        const csvContent = "\uFEFF" + [headers.join(","), ...csvRows].join("\n");

        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", "applications.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    return (
        <div className="w-full">
            {showExport && (
                <div className="flex items-center justify-end mb-3">
                    <Button
                        onClick={handleDownload}
                        variant="outline"
                        className="inline-flex items-center gap-2 cursor-pointer"
                    >
                        <Download size={15} />
                        ส่งออก CSV
                    </Button>
                </div>
            )}

            <div className="border rounded-md border-border overflow-hidden bg-card">
                <div className="overflow-x-auto">
                    <Table className="min-w-full">
                        <TableHeader>
                            {table.getHeaderGroups().map((headerGroup) => (
                                <TableRow key={headerGroup.id}>
                                    {headerGroup.headers.map((header) => (
                                        <TableHead
                                            key={header.id}
                                            className="text-sm font-medium text-left border-b border-border px-4 py-3 h-auto text-muted-foreground"
                                        >
                                            {header.isPlaceholder
                                                ? null
                                                : flexRender(
                                                    header.column.columnDef.header,
                                                    header.getContext(),
                                                )}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            ))}
                        </TableHeader>
                        <TableBody className="divide-y divide-border">
                            {table.getRowModel().rows.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                                        ไม่พบรายการที่ตรงกับเงื่อนไข
                                    </TableCell>
                                </TableRow>
                            )}
                            {table.getRowModel().rows.map((row) => (
                                <TableRow key={row.id}>
                                    {row.getVisibleCells().map((cell) => (
                                        <TableCell
                                            key={cell.id}
                                            className="whitespace-nowrap py-3 px-4"
                                        >
                                            {flexRender(
                                                cell.column.columnDef.cell,
                                                cell.getContext(),
                                            )}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </div>
        </div>
    );
};

export default Datatable;
