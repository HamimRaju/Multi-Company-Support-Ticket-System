import type { Metadata } from "next";
import CustomerPortal from "@/components/CustomerPortal";
export const metadata: Metadata = { title: "My Tickets" };
export default function Page() { return <CustomerPortal />; }
