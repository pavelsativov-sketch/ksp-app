import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool } from "@/lib/school/active";
import { NoSchool } from "@/components/school/no-school";
import { StudentsClient } from "@/components/school/students-client";

export const dynamic = "force-dynamic";

export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ class?: string }> }) {
  const user = await getCurrentUser();
  if (!user) return <NoSchool />;
  const school = await getActiveSchool(user.id);
  // Без школы ученики ведутся в Электронном журнале — туда и ведёт NoSchool.
  if (!school || !school._id) return <NoSchool />;
  // ?class= приходит из карточки класса: сразу показываем его учеников.
  const { class: initialClass } = await searchParams;
  return <StudentsClient schoolId={school._id.toString()} initialClass={initialClass?.slice(0, 20) ?? ""} />;
}
