import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { executeWithFallback } from "@/lib/ai/providers";
import { COL, getDb, isMongoConfigured } from "@/lib/mongo";
import { reserveQuotaOrResponse } from "@/lib/billing/quota";
import { analyzeOutputSafety, guardAiRequest, guardErrorResponse, recordOutputFilteredIncident } from "@/lib/ai/guard";
import { hardenSystemPrompt } from "@/lib/ai/safety-prompts";
import { isStudentOnlyUser } from "@/lib/school-permissions";
import { redactStudentName, restoreStudentName, studentPlaceholder } from "@/lib/school/student-pseudonym";
import { getLocale } from "@/lib/i18n/server";
import { log } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120; // каскад провайдеров до 90 с (executeWithFallback)

/** Ошибки на языке интерфейса учителя (cookie locale). */
const MSG = {
  ru: {
    student: "Доступ запрещён: школьные инструменты педагога недоступны роли «Ученик».",
    rate: "Слишком много запросов. Подождите минуту.",
    json: "Некорректный запрос.",
    noTool: "Не указан инструмент.",
    unknown: "Неизвестный инструмент.",
    failed: "Не удалось сформировать документ. Попробуйте ещё раз.",
  },
  kk: {
    student: "Қолжетімділік жоқ: педагогтің мектеп құралдары «Оқушы» рөліне ашық емес.",
    rate: "Сұраныс тым көп. Бір минут күтіңіз.",
    json: "Сұраныс дұрыс емес.",
    noTool: "Құрал көрсетілмеген.",
    unknown: "Белгісіз құрал.",
    failed: "Құжатты жасау мүмкін болмады. Қайталап көріңіз.",
  },
} as const;

async function messages() {
  return MSG[(await getLocale()) === "kk" ? "kk" : "ru"];
}

export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  if (await isStudentOnlyUser(auth.user.id)) {
    return NextResponse.json(
      { error: (await messages()).student },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!isMongoConfigured()) return NextResponse.json({ docs: [] });

  const url = new URL(req.url);
  const tool = url.searchParams.get("tool") || undefined;

  try {
    const db = await getDb();
    const docs = await db
      .collection(COL.schoolAiDocs)
      .find({ owner_id: auth.user.id, ...(tool ? { tool } : {}) })
      .sort({ created_at: -1 })
      .limit(10)
      .toArray();
    return NextResponse.json(
      {
        docs: docs.map((d) => ({
          id: String(d._id),
          tool: d.tool,
          title: d.title,
          content: d.content,
          createdAt: d.created_at instanceof Date ? d.created_at.toISOString() : "",
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ docs: [] });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  if (await isStudentOnlyUser(auth.user.id)) {
    return NextResponse.json(
      { error: (await messages()).student },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rl = await checkRateLimitAsync(`school:ai-tools:${auth.user.id}`, 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json({ error: (await messages()).rate }, { status: 429 });
  }

  let body: {
    tool: "sor-soch" | "vsk-spravka" | "characteristic" | "homeroom" | "iom";
    params: Record<string, unknown>;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: (await messages()).json }, { status: 400 });
  }

  const { tool } = body;
  const params: Record<string, unknown> =
    body.params && typeof body.params === "object"
      ? body.params
      : (body as unknown as Record<string, unknown>);
  if (!tool) {
    return NextResponse.json({ error: (await messages()).noTool }, { status: 400 });
  }

  let systemPrompt = "";
  let userPrompt = "";
  const lang = params.language === "kz" || params.language === "kk" ? "kz" : "ru";
  // ФИО ученика к ИИ не отправляется: в промпте метка, имя возвращается в ответ на сервере.
  const studentName = tool === "characteristic" || tool === "iom" ? String(params.studentName ?? "").trim().slice(0, 200) : "";
  const studentLabel = studentPlaceholder(lang);
  const nameInstruction = lang === "kz"
    ? `\nОқушының аты-жөнінің орнына әрдайым дәл ${studentLabel} белгісін жаз (аты-жөнін ойдан шығарма).`
    : `\nВместо имени учащегося везде пиши ровно метку ${studentLabel} (не придумывай ФИО).`;

  if (tool === "sor-soch") {
    const subject = String(params.subject || "Предмет");
    const grade = String(params.grade || "7");
    const quarter = String(params.quarter || "1");
    const workType = String(params.workType || "СОР №1");
    const maxScore = Number(params.maxScore || 20);
    const scoresRaw = String(params.scores || "");
    const topic = String(params.topic || "");

    systemPrompt = `Ты — ведущий методист-эксперт школ Республики Казахстан (МОН / МП РК). 
Ты составляешь официальный педагогический анализ результатов суммативного оценивания (СОР / СОЧ) в строгом соответствии с критериальной системой оценивания РК.
Документ должен быть полностью готов для сдачи завучу и включения в портфолио педагога.`;

    userPrompt = `Составь полный педагогический анализ результатов суммативного оценивания:
- Предмет: ${subject}
- Класс: ${grade}
- Четверть: ${quarter}
- Вид работы: ${workType}
- Максимальный балл: ${maxScore}
${topic ? `- Тема / разделы: ${topic}` : ""}
- Исходные баллы учащихся класса (через запятую или список): ${scoresRaw || "не указаны — дай шаблон анализа без выдуманных цифр, оставив места для данных"}

В отчёте обязательно предоставь:
1. Статистические показатели:
   - Всего учащихся писали работу
   - Качество знаний (% учащихся с оценками «4» и «5» / балл >= 70%, т. е. ≥ 7 из 10)
   - Успеваемость (% учащихся без двойки / балл >= 40%)
   - Средний балл
2. Анализ по уровням мыслительной деятельности:
   - Знание и понимание (доля освоения)
   - Применение (доля освоения)
   - Навыки высокого порядка / анализ и синтез (доля освоения)
3. Достигнутые цели обучения и сильные стороны класса.
4. Выявленные типичные затруднения и пробелы учащихся (с указанием конкретных понятий/правил).
5. Причины допущенных ошибок.
6. Конкретный план коррекционной работы и методические рекомендации для учителя (темы для повторения, дифференцированные задания, график консультаций).

Форматируй текст аккуратно с заголовками, пунктами и табличными данными в Markdown.`;

  } else if (tool === "vsk-spravka") {
    const inspectionType = String(params.inspectionType || "Посещение уроков");
    const target = String(params.target || "Учителя предметной кафедры");
    const date = String(params.date || new Date().toLocaleDateString("ru-RU"));
    const purpose = String(params.purpose || "Контроль соблюдения требований ГОСО");
    const notes = String(params.notes || "");

    systemPrompt = `Ты — опытный заместитель директора по учебно-воспитательной работе (завуч) школы Республики Казахстан.
Ты составляешь официальные аналитические справки по итогам внутришкольного контроля (ВШК) в соответствии с Типовыми правилами деятельности организаций образования РК.
Стиль — строго деловой, объективный, доказательный, профессиональный.`;

    userPrompt = `Составь официальную аналитическую справку по итогам внутришкольного контроля:
- Направление проверки: ${inspectionType}
- Объект контроля: ${target}
- Сроки/Дата проверки: ${date}
- Цель контроля: ${purpose}
${notes ? `- Фактические наблюдения / замечания / сильные стороны: ${notes}` : ""}

Структура справки:
1. Шапка документа: «СПРАВКА по итогам внутришкольного контроля»
2. Вводная часть: Основание проверки (план ВШК), сроки, цель, состав проверяющих, методы контроля.
3. Констатирующая часть (Анализ увиденного):
   - Положительные аспекты и методические успехи
   - Выявленные недочёты и отклонения от требований
   - Конкретные факты и примеры
4. Выводы: Общая оценка результативности по проверяемому направлению.
5. Рекомендации и управленческие решения:
   - Кому адресованы (учителям-предметникам, классным руководителям, руководителю МО)
   - Конкретные сроки устранения замечаний
   - Повестка рассмотрения (на заседании МО / совещании при завуче / педсовете).

Форматируй в чистый Markdown, готовый к распечатке.`;

  } else if (tool === "characteristic") {
    const grade = String(params.grade || "7 класс");
    const purpose = String(params.purpose || "Для комиссии ПМПК");
    const academic = String(params.academic || "не указано");
    const behavior = String(params.behavior || "не указано");
    const social = String(params.social || "не указано");
    const additional = String(params.additional || "");

    systemPrompt = `Ты — квалифицированный педагог-психолог и классный руководитель общеобразовательной школы Казахстана.
Ты составляешь официальную психолого-педагогическую характеристику на учащегося, полностью соответствующую требованиям районных отделов образования, ПМПК и комиссий по делам несовершеннолетних.`;

    userPrompt = `Составь официальную психолого-педагогическую характеристику:
- ФИО учащегося: ${studentLabel}
- Класс: ${grade}
- Цель составления / Куда предоставляется: ${purpose}
- Учебная деятельность: ${academic}
- Поведение и дисциплина: ${behavior}
- Взаимоотношения с коллективом и взрослыми: ${social}
${additional ? `- Дополнительные сведения: ${additional}` : ""}

Обязательные разделы характеристики:
1. Общие анкетные данные учащегося.
2. Состав семьи и условия воспитания.
3. Особенности познавательной сферы (внимание, память, мышление, темп деятельности).
4. Отношение к учебной деятельности и успеваемость по предметам.
5. Особенности личности и характера (эмоционально-волевая сфера, самооценка).
6. Взаимоотношения с одноклассниками и педагогами.
7. Внеурочная занятость, интересы, склонности.
8. Заключение и психолого-педагогические рекомендации для дальнейшей работы.

Стиль изложения — корректный, объективный, научный, доброжелательный.
Не придумывай факты, которых нет во входных данных: где сведений нет, оставь строку «____» для заполнения учителем.`;

  } else if (tool === "homeroom") {
    const topic = String(params.topic || "Безопасность в цифровой среде и профилактика буллинга");
    const grade = String(params.grade || "8 класс");
    const quarter = String(params.quarter || "2 четверть");
    const agendaCustom = String(params.agendaCustom || "");

    systemPrompt = `Ты — опытный классный руководитель и методист воспитательной работы в школе Казахстана.
Ты готовишь исчерпывающий пакет документов для проведения родительского собрания в соответствии с программой воспитания «Біртұтас тәрбие» РК.`;

    userPrompt = `Подготовь полный пакет материалов к родительскому собранию:
- Класс: ${grade}
- Четверть: ${quarter}
- Тема собрания: ${topic}
${agendaCustom ? `- Дополнительные вопросы: ${agendaCustom}` : ""}

Пакет должен содержать 4 готовых документа:
1. Повестка дня родительского собрания (с регламентом времени).
2. Выступление классного руководителя (полный текст доклада на 5–7 минут: доступный, убедительный, с практическими советами родителям).
3. Памятка для родителей (краткие правила и рекомендации в виде списка «Что делать / Чего избегать»).
4. Готовый Протокол родительского собрания (с графами: присутствовали, повестка, слушали, постановили / решения собрания).

Каждый раздел выдели чётким заголовком в Markdown.`;

  } else if (tool === "iom") {
    const subject = String(params.subject || "Математика");
    const grade = String(params.grade || "6 класс");
    const trackType = String(params.trackType || "Ликвидация пробелов в знаниях (слабоуспевающий)");
    const gaps = String(params.gaps || "не указаны — оставь места для заполнения учителем");
    const period = String(params.period || "1 месяц (4 недели)");

    systemPrompt = `Ты — ведущий педагог-методист по индивидуализации образовательного процесса в школах РК.
Ты составляешь Индивидуальный образовательный маршрут (ИОМ) учащегося по ликвидации пробелов или развитию одарённости.`;

    userPrompt = `Составь подробный Индивидуальный образовательный маршрут (ИОМ):
- Учащийся: ${studentLabel}
- Предмет: ${subject}
- Класс: ${grade}
- Направленность маршрута: ${trackType}
- Выявленные пробелы / Западающие темы: ${gaps}
- Срок реализации: ${period}

Структура документа:
1. Пояснительная записка: цель, задачи, ожидаемый результат.
2. Диагностическая карта затруднений учащегося.
3. Понедельный план работы (4 недели):
   - Неделя 1-4: Тема ликвидации пробела, цели обучения, формы работы (индивидуальная консультация, тренажёр, парная работа), конкретные дидактические задания.
4. Система контроля и промежуточной диагностики (тесты, карточки ФО).
5. Рекомендации родителям по поддержке ученика дома.
6. Критерии успешности завершения маршрута.

Форматируй в структурированный Markdown.`;

  } else {
    return NextResponse.json({ error: (await messages()).unknown }, { status: 400 });
  }

  if (studentName) {
    userPrompt = redactStudentName(userPrompt, studentName, lang) + nameInstruction;
  } else if (tool === "characteristic" || tool === "iom") {
    userPrompt += nameInstruction;
  }
  const guardLang = lang === "kz" ? "kk" : "ru";
  if (lang === "kz") {
    systemPrompt += "\nМАҢЫЗДЫ ТАЛАП: Бүкіл ресми құжатты тек қана ҚАЗАҚ ТІЛІНДЕ (ресми педагогикалық-іскери стильде) құрастыр.";
    userPrompt += "\n\nҚұжатты толығымен қазақ тілінде жаз.";
  }

  const guard = await guardAiRequest({
    userId: auth.user.id,
    text: userPrompt,
    endpoint: "/api/school/ai-tools",
    lang: guardLang,
  });
  if (!guard.allowed) return guardErrorResponse(guard);
  if (guard.role === "student") {
    return NextResponse.json(
      { error: (await messages()).student },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const hardenedSystem = hardenSystemPrompt(systemPrompt, { lang: guardLang, role: guard.role, domain: "general" });

  // Школьный документ — вспомогательный AI-материал: тратит квоту assist.
  const quota = await reserveQuotaOrResponse(auth.user, "assist");
  if (!quota.ok) return quota.response;

  try {
    const rawCompletion = await executeWithFallback("enhance", async (client, model) => {
      const response = await client.chat.completions.create({
        model,
        temperature: 0.3,
        messages: [
          { role: "system", content: hardenedSystem },
          { role: "user", content: userPrompt },
        ],
      });
      return response.choices[0]?.message?.content || "";
    });
    const outCheck = analyzeOutputSafety(rawCompletion, guardLang);
    if (!outCheck.safe) {
      void recordOutputFilteredIncident({
        userId: auth.user.id,
        schoolIds: guard.schoolIds,
        role: guard.role,
        endpoint: "/api/school/ai-tools",
        reason: outCheck.reason ?? "filtered",
      });
    }
    const completion = tool === "characteristic" || tool === "iom"
      ? restoreStudentName(outCheck.sanitized, studentName, lang)
      : outCheck.sanitized;
    await quota.reservation.finalize(Boolean(completion.trim()));

    if (isMongoConfigured() && completion.trim()) {
      try {
        const db = await getDb();
        const title = String(
          params.studentName || params.topic || params.target || params.workType || tool,
        ).slice(0, 140);
        await db.collection(COL.schoolAiDocs).insertOne({
          owner_id: auth.user.id,
          tool,
          title,
          content: completion,
          language: lang,
          created_at: new Date(),
        });
      } catch {
        // Ошибка сохранения истории не должна блокировать выдачу документа учителю
      }
    }

    return NextResponse.json({
      ok: true,
      result: completion,
      tool,
    });
  } catch (error) {
    await quota.reservation.finalize(false).catch(() => {});
    // Текст ошибки провайдера учителю не показываем: он на английском и может содержать служебные детали.
    log.error("school ai-tools failed", { userId: auth.user.id, tool, reason: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: (await messages()).failed }, { status: 500 });
  }
}
