import { redirect } from "next/navigation";

export const metadata = {
  title: "Mekty",
  description: "Все инструменты Mekty доступны свободно без платных тарифов.",
};

export default function PricingPage() {
  redirect("/");
}
