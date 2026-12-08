import { redirect } from "next/navigation";

export const metadata = { title: "Mekty" };

export default function RedeemPage() {
  redirect("/profile");
}
