import type { Metadata } from "next";
import AgentsAdmin from "@/components/AgentsAdmin";
export const metadata: Metadata = { title: "Agents" };
export default function Page() { return <AgentsAdmin />; }
