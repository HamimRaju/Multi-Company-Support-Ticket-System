import type { Metadata } from "next";
import TicketQueue from "@/components/TicketQueue";
export const metadata: Metadata = { title: "Ticket Queue" };
export default function Page() { return <TicketQueue />; }
