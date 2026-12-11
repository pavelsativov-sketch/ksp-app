import { redirect } from "next/navigation";

/** История задач живёт на /school/agents. */
export default function AgentHistoryRedirect() {
  redirect("/school/agents");
}
