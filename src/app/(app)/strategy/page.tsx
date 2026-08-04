import { redirect } from "next/navigation";

import { MARKETING_TOPIC_HREF } from "@/lib/routes/dashboard";

/** Compatibility shim — Marketing Topic UI lives on the dashboard. */
export default function StrategyPage() {
  redirect(MARKETING_TOPIC_HREF);
}
