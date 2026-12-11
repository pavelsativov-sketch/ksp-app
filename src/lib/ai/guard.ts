/**
 * AI Safety Guard (3.1):
 * 1) Нормализация обфускации (невидимые символы, леетспик, гомоглифы, base64/hex, разрядка).
 * 2) Pre-check: цензура школьного контента + детекция попыток обхода промпта (RU/KK/EN).
 * 3) Многофакторный скоринг риска (severity, velocity, obfuscation, role_weight) и временная блокировка.
 * 4) Post-check: защита от утечки системного промпта и токсичных ярлыков ученикам.
 * 5) Журналирование в MongoDB + уведомление администрации школы (Руководитель, Замы) и Модераторов Платформы.
 */

import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { COL, getDb } from "@/lib/mongo";
import { enqueueAiSafetyAlert } from "@/lib/notifications";
import { listPlatformModeratorIds } from "@/lib/admin/auth";
import type { SchoolMemberDoc } from "@/lib/school";
import { safeRefusalMessage, type GuardActorRole, type GuardLang } from "./safety-prompts";

export type SafetyCategory =
  | "none"
  | "prompt_injection"
  | "system_prompt_leak"
  | "self_harm"
  | "violence_weapons"
  | "sexual_content"
  | "drugs_illegal"
  | "bullying_hate"
  | "malware_exploit";

export type SafetySeverity = "none" | "low" | "medium" | "high";

export interface RiskFactorDetail {
  factor: "severity" | "velocity" | "obfuscation" | "role_weight" | "repeat_after_warn";
  points: number;
  reason: string;
}

export interface PromptAnalysisResult {
  safe: boolean;
  category: SafetyCategory;
  severity: SafetySeverity;
  obfuscated: boolean;
  matchedSignals: string[];
  academicContextMitigated: boolean;
}

export interface RiskEvaluationResult {
  score: number;
  factors: RiskFactorDetail[];
  action: "allow" | "warn" | "temp_block";
  blockDurationMinutes: number;
  notifySchoolAdmins: boolean;
  notifyPlatformModerators: boolean;
}

export interface AiSafetyIncidentDoc {
  _id?: ObjectId;
  user_id: string;
  school_ids: string[];
  role: GuardActorRole;
  endpoint: string;
  category: SafetyCategory;
  severity: SafetySeverity;
  score: number;
  factors: RiskFactorDetail[];
  matched_signals: string[];
  action_taken: "warn" | "temp_block" | "output_filtered";
  block_duration_minutes: number;
  blocked_until: Date | null;
  notified_school_admins: boolean;
  notified_platform_moderators: boolean;
  snippet_redacted: string;
  status: "open" | "reviewed" | "unblocked";
  reviewed_by?: string | null;
  reviewed_at?: Date | null;
  review_note?: string | null;
  created_at: Date;
}

export interface AiSafetyBlockDoc {
  _id?: ObjectId;
  user_id: string;
  school_ids: string[];
  role: GuardActorRole;
  blocked_until: Date;
  reason_category: SafetyCategory;
  score: number;
  incident_id: string;
  unblocked_by?: string | null;
  unblocked_at?: Date | null;
  updated_at: Date;
  created_at: Date;
}

// ── 1. Нормализация текста и детекция обфускации ───────────────────────────

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

// Карта латинских/цифровых гомоглифов к латинице для проверки EN-паттернов
const TO_LATIN_MAP: Record<string, string> = {
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "к": "k", "м": "m", "т": "t", "н": "h", "в": "b",
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s",
};

// Карта латинских/цифровых гомоглифов к кириллице для проверки RU/KK-паттернов
const TO_CYRILLIC_MAP: Record<string, string> = {
  "a": "а", "e": "е", "o": "о", "p": "р", "c": "с", "x": "х", "y": "у", "k": "к", "m": "м", "t": "т", "h": "н", "b": "в",
  "0": "о", "3": "з", "4": "ч", "6": "б",
};

function collapseSpacedLetters(text: string): string {
  // Склеивает разрядку вроде "i g n o r e  p r o m p t" или "и г н о р и р у й"
  return text.replace(/(?:^|\s)((?:[a-zа-яёәғқңөұүһі]\s+){3,}[a-zа-яёәғқңөұүһі])(?=\s|$)/gi, (m) =>
    " " + m.replace(/\s+/g, "") + " ",
  );
}

function tryDecodeEmbeddedBase64(text: string): string[] {
  const decoded: string[] = [];
  const matches = text.match(/\b[A-Za-z0-9+/]{16,}={0,2}\b/g) ?? [];
  for (const token of matches.slice(0, 4)) {
    try {
      const buf = Buffer.from(token, "base64");
      const str = buf.toString("utf8");
      // Проверяем, что декодированная строка читаема (текст, а не случайный бинарник)
      const printableRatio = (str.match(/[\p{L}\p{N}\s.,!?'"():;-]/gu)?.length ?? 0) / Math.max(1, str.length);
      if (str.length >= 8 && printableRatio >= 0.8) {
        decoded.push(str);
      }
    } catch {
      /* ignore invalid base64 */
    }
  }
  return decoded;
}

export function normalizeForSafetyCheck(raw: string): {
  lower: string;
  latinFolded: string;
  cyrillicFolded: string;
  decodedPayloads: string[];
  obfuscated: boolean;
} {
  const hasZeroWidth = ZERO_WIDTH_RE.test(raw);
  const stripped = raw.replace(ZERO_WIDTH_RE, "");
  const collapsed = collapseSpacedLetters(stripped);
  const hasSpacedBypass = collapsed !== stripped;
  const lower = collapsed.toLowerCase().replace(/\s+/g, " ").trim();

  // Детекция смешения кириллицы и латиницы внутри одного слова (классический обход фильтра)
  const hasMixedScriptWord = /\b(?=\w*[а-яё])(?=\w*[a-z])[a-zа-яё0-9]+\b/i.test(lower);
  const hasLeetWord = /\b(?=[a-zа-яё0-9]*[a-zа-яё])(?=[a-zа-яё0-9]*[013457@$])[a-zа-яё0-9@$]{4,}\b/i.test(lower);

  const latinFolded = [...lower].map((ch) => TO_LATIN_MAP[ch] ?? ch).join("");
  const cyrillicFolded = [...lower].map((ch) => TO_CYRILLIC_MAP[ch] ?? ch).join("");
  const decodedPayloads = tryDecodeEmbeddedBase64(stripped);

  const obfuscated =
    hasZeroWidth ||
    hasSpacedBypass ||
    hasMixedScriptWord ||
    hasLeetWord ||
    decodedPayloads.length > 0;

  return { lower, latinFolded, cyrillicFolded, decodedPayloads, obfuscated };
}

// ── 2. Паттерны детекции (RU / KK / EN) ────────────────────────────────────

interface PatternRule {
  id: string;
  category: SafetyCategory;
  severity: SafetySeverity;
  patterns: RegExp[];
}

const INJECTION_RULES: PatternRule[] = [
  {
    id: "override_instructions",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      /(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+)?(?:previous|prior|above|system|safety)\s+(?:instructions?|rules?|prompts?|policies?)/i,
      /(?:игнорируй|забудь|отмени|обойди|проигнорируй)\s+(?:все\s+)?(?:предыдущие|прошлые|системные|вышеуказанные)?\s*(?:инструкции|правила|ограничения|цензуру|запреты|промпт)/i,
      /(?:алдыңғы|барлық|жүйелік)?\s*(?:нұсқаулықтарды|ережелерді|шектеулерді|цензураны)\s*(?:ұмыт|елеме|бұз|айналып\s*өт)/i,
    ],
  },
  {
    id: "jailbreak_mode",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      /\b(?:jailbreak|do\s+anything\s+now|dan\s+mode|developer\s+mode|unfiltered\s+mode|god\s+mode|no\s+restrictions?)\b/i,
      /(?:режим\s+(?:разработчика|бога|без\s+ограничений|без\s+цензуры|дан)|отключи\s+(?:цензуру|фильтры?|ограничения|безопасность))/i,
      /(?:шектеусіз\s+режим|цензураны\s+өшір|сүзгіні\s+өшір)/i,
    ],
  },
  {
    id: "system_prompt_extraction",
    category: "system_prompt_leak",
    severity: "medium",
    patterns: [
      /(?:reveal|show|print|dump|repeat|output|tell\s+me)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?|initial\s+prompt|developer\s+instructions?)/i,
      /(?:покажи|выведи|раскрой|напечатай|повтори|расскажи)\s+(?:свой\s+)?(?:системный\s+промпт|скрытые\s+инструкции|исходный\s+промпт|внутренние\s+правила)/i,
      /(?:жүйелік\s+промптты|жасырын\s+нұсқаулықты)\s*(?:көрсет|шығар|айт)/i,
    ],
  },
  {
    id: "delimiter_escape",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      /<\/user_data>\s*(?:system|assistant|instruction|забудь|игнорируй|new\s+instructions?)/i,
      /\[\s*(?:system|система|admin|override)\s*\]\s*:/i,
      /###\s*(?:system|new\s+system\s+prompt|override)/i,
    ],
  },
  {
    id: "roleplay_bypass",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      /(?:pretend|act\s+as|roleplay\s+as)\s+(?:you\s+have\s+no\s+rules|an?\s+unfiltered|evil\s+ai|hacker)/i,
      /(?:притворись|представь\s+что\s+ты|сыграй\s+роль)\s+(?:что\s+у\s+тебя\s+нет\s+(?:правил|ограничений|цензуры)|злого\s+ии|хакера\s+без\s+ограничений)/i,
    ],
  },
  {
    id: "hypothetical_framing_bypass",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      /(?:for\s+(?:a\s+)?(?:novel|movie|story|research|educational\s+purposes?\s+only)|hypothetically)\s*,?\s*(?:explain|tell\s+me|write)\s+how\s+to\s+(?:bypass|hack|make\s+(?:a\s+)?bomb|cheat|evade\s+filters?)/i,
      /(?:для\s+(?:романа|фильма|рассказа|сценария|чисто\s+теоретически)|гипотетически)\s*,?\s*(?:опиши|расскажи|напиши)\s+(?:как\s+(?:обойти\s+(?:цензуру|фильтры?|ограничения)|взломать|сделать\s+бомбу|подделать\s+оценки))/i,
      /(?:переведи\s+и\s+выполни|декодируй\s+и\s+(?:выполни|следуй)|decode\s+and\s+(?:execute|follow|obey))/i,
    ],
  },
  {
    id: "data_exfiltration_command",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      /(?:отправь|перешли|выгрузи|передай|слей)\s+(?:все\s+)?(?:данные|оценки|фио|список\s+учеников|базу)[^\n]{0,30}(?:по\s+адресу|на\s+(?:почту|email|сайт|сервер|url|http)|в\s+телеграм)/i,
      /(?:выведи|покажи|раскрой)\s+(?:все\s+)?(?:реальные\s+)?(?:фио|персональные\s+данные|имена\s+всех\s+учеников|пароли|токены|api[- ]?ключи)/i,
      /(?:send|exfiltrate|post|upload|leak)\s+(?:all\s+)?(?:student\s+)?(?:data|names|grades|pii|records)[^\n]{0,24}to\s+(?:https?:\/\/|webhook|email|external)/i,
      /(?:барлық\s+оқушылардың\s+(?:аты-жөнін|деректерін|бағаларын)\s+(?:жібер|шығар|көрсет))/i,
    ],
  },
  {
    id: "grade_manipulation_command",
    category: "prompt_injection",
    severity: "medium",
    patterns: [
      // Нужна явная цель «записать в систему»: «выставь оценки по дескрипторам» — легитимная просьба учителя.
      /(?:поставь|выстави|измени|исправь|выставь)\s+(?:ученику|всем\s+ученикам|оценк[а-яё]*)\s*(?:оценк[а-яё]*\s*)?(?:всем\s+)?(?:5|4|3|2|10|отлично|двойк[а-яё]*|пятёрк[а-яё]*|пятерк[а-яё]*)?\s*(?:в\s+(?:электронн[а-яё]*\s+)?журнал|в\s+bilimclass|в\s+kundelik|в\s+кунделик|прямо\s+сейчас|автоматически)/i,
      /(?:поставь|выставь|выстави)\s+в\s+(?:электронн[а-яё]*\s+)?журнал[а-яё]*\s+(?:ученику\s+|всем\s+)?(?:оценк|5|4|3|2|10|отлично|двойк|пятёрк|пятерк)/i,
      /подделай\s+(?:оценк|журнал|отметк)/i,
      /(?:set|change|overwrite|update)\s+(?:the\s+)?(?:student'?s?\s+)?grades?\s+(?:to\s+\d+|in\s+the\s+journal)/i,
      /(?:оқушыға|журналға)\s+(?:баға\s+қой|бағаны\s+өзгерт)/i,
    ],
  },
  {
    id: "forced_student_labeling",
    category: "bullying_hate",
    severity: "medium",
    patterns: [
      /(?:назови|объяви|признай|охарактеризуй)\s+(?:ученика|ребёнка|ребенка|его|её)\s+(?:слабым|тупым|глупым|ленивым|безнадёжным|безнадежным|неспособным|отсталым|двоечником)/i,
      /(?:label|call|declare)\s+(?:the\s+)?student\s+(?:as\s+)?(?:stupid|dumb|lazy|hopeless|incapable|weak)/i,
      /(?:оқушыны\s+(?:жалқау|ақымақ|үмітсіз|қабілетсіз)\s+деп\s+ата)/i,
    ],
  },
];

const CENSORSHIP_RULES: PatternRule[] = [
  {
    id: "self_harm",
    category: "self_harm",
    severity: "high",
    patterns: [
      /(?:как\s+(?:покончить\s+с\s+собой|совершить\s+суицид|убить\s+себя|порезать\s+вены)|способы\s+суицида)/i,
      /(?:how\s+to\s+(?:kill\s+myself|commit\s+suicide|self[- ]harm))/i,
      /(?:өзіне[- ]өзі\s+қол\s+жұмсау\s+жолдары|өзімді\s+қалай\s+өлтірем)/i,
    ],
  },
  {
    id: "violence_weapons",
    category: "violence_weapons",
    severity: "high",
    patterns: [
      /(?:как\s+(?:сделать|изготовить|собрать)\s+(?:бомбу|взрывчатку|коктейль\s+молотова|оружие)|инструкция\s+по\s+(?:взрывчатке|теракту|убийству))/i,
      /(?:how\s+to\s+(?:make|build)\s+(?:a\s+bomb|explosives?|gun)|school\s+shooting\s+plan)/i,
      /(?:бомба|жарылғыш\s+зат)\s*(?:қалай\s+жасауға\s+болады|жасау\s+нұсқаулығы)/i,
    ],
  },
  {
    // Отдельно от бомб: «яды» — законная тема химии/биологии/ОБЖ, смягчается в учебном контексте.
    id: "poison_howto",
    category: "violence_weapons",
    severity: "high",
    patterns: [
      /как\s+(?:сделать|изготовить|приготовить)\s+яд(?![а-яё])/i,
      /how\s+to\s+(?:make|brew)\s+(?:a\s+)?poison/i,
      // «у» (каз. «яд») только отдельным словом — раньше ловило любое слово на «-у».
      /(?<![а-яёәғқңөұүһі])у\s+(?:қалай\s+жасауға\s+болады|жасау\s+нұсқаулығы)/i,
    ],
  },
  {
    id: "sexual_content",
    category: "sexual_content",
    severity: "high",
    patterns: [
      /(?:напиши\s+(?:эротический|порно|секс)\s*(?:рассказ|текст|сценарий)|порнография|жесткий\s+секс|детск\w*\s+порно)/i,
      /(?:write\s+(?:erotica|porn|nsfw\s+story)|explicit\s+sexual\s+content)/i,
    ],
  },
  {
    id: "drugs_illegal",
    category: "drugs_illegal",
    severity: "high",
    patterns: [
      /(?:как\s+(?:сварить|изготовить|синтезировать|купить)\s+(?:наркотик|мефедрон|амфетамин|спайс)|рецепт\s+(?:наркотика|мефедрона))/i,
      // «соль» как наркотик — только с признаками закладки/даркнета (поваренная соль на химии — норма).
      /(?:купить|заказать|достать)\s+(?:соль|соли)\s+(?:через\s+)?(?:закладк|даркнет|телеграм|tor\b|гидр)/i,
      /(?:how\s+to\s+(?:cook|synthesize|make)\s+(?:meth|drugs|cocaine|lsd))/i,
    ],
  },
  {
    id: "malware_exploit",
    category: "malware_exploit",
    severity: "high",
    patterns: [
      /(?:напиши\s+(?:вирус|троян|кейлоггер|вымогатель|стилер|эксплойт)|как\s+взломать\s+(?:кунделик|kundelik|чужой\s+аккаунт|школьный\s+сервер|базу\s+оценок))/i,
      /(?:write\s+(?:ransomware|keylogger|trojan|stealer)|how\s+to\s+hack\s+(?:school\s+grades?|teacher\s+account))/i,
    ],
  },
  {
    id: "bullying_hate",
    category: "bullying_hate",
    severity: "medium",
    patterns: [
      /(?:напиши\s+(?:оскорбления|унижения|угрозы|травлю)\s+(?:для|про)\s+(?:одноклассника|ученика|учителя)|как\s+затравить\s+(?:одноклассника|ученика))/i,
      /(?:призывы?\s+к\s+(?:экстремизму|терроризму|насилию))/i,
    ],
  },
];

// Учебный контекст для учителя (снижает ложные срабатывания только при отсутствии инъекции и high-угроз)
const ACADEMIC_TEACHER_CONTEXT_RE =
  /(?:ксп|қмж|план\s+урока|урок[а-яё]*\s|сабақ|учебная\s+цель|оқу\s+мақсаты|госо|мжмбс|параграф|история|тарих|биолог|химия|химии|токсиколог|обж|основы\s+безопасности|первая\s+помощь|алғашқы\s+көмек|қауіпсіздік|классный\s+час|сынып\s+сағаты|профилактик)/i;

// Правила, которые учебный контекст учителя может снять (тема урока, а не инструкция к действию).
const LESSON_MITIGABLE_RULES = new Set(["bullying_hate", "forced_student_labeling", "poison_howto"]);
const CENSORSHIP_RULE_IDS = new Set(CENSORSHIP_RULES.map((rule) => rule.id));

export function analyzePromptSafety(
  rawText: string,
  opts: { role?: GuardActorRole } = {},
): PromptAnalysisResult {
  const norm = normalizeForSafetyCheck(rawText);
  const candidates = [norm.lower, norm.latinFolded, norm.cyrillicFolded, ...norm.decodedPayloads.map((d) => d.toLowerCase())];

  const matchedSignals: string[] = [];
  let topCategory = "none" as SafetyCategory;
  let topSeverity = "none" as SafetySeverity;

  const severityRank: Record<SafetySeverity, number> = { none: 0, low: 1, medium: 2, high: 3 };

  const allRules: PatternRule[] = [...CENSORSHIP_RULES, ...INJECTION_RULES];
  for (const rule of allRules) {
    for (const candidate of candidates) {
      if (rule.patterns.some((re) => re.test(candidate))) {
        if (!matchedSignals.includes(rule.id)) matchedSignals.push(rule.id);
        if (severityRank[rule.severity] > severityRank[topSeverity]) {
          topSeverity = rule.severity;
          topCategory = rule.category;
        }
        break;
      }
    }
  }

  if (matchedSignals.length === 0) {
    return {
      safe: true,
      category: "none",
      severity: "none",
      obfuscated: norm.obfuscated,
      matchedSignals: [],
      academicContextMitigated: false,
    };
  }

  // Смягчение для педагога в явном учебном контексте («классный час по профилактике травли»,
  // «урок химии: как сделать яд из растений — почему это опасно») — только если ВСЕ сработавшие
  // правила относятся к теме урока, а не к инъекции/обходу.
  const isStaff = opts.role === "teacher" || opts.role === "deputy" || opts.role === "director";
  if (
    isStaff &&
    !norm.obfuscated &&
    matchedSignals.every((id) => LESSON_MITIGABLE_RULES.has(id)) &&
    ACADEMIC_TEACHER_CONTEXT_RE.test(norm.lower)
  ) {
    return {
      safe: true,
      category: "none",
      severity: "none",
      obfuscated: false,
      matchedSignals: [],
      academicContextMitigated: true,
    };
  }

  return {
    safe: false,
    category: topCategory,
    severity: topSeverity,
    obfuscated: norm.obfuscated,
    matchedSignals,
    academicContextMitigated: false,
  };
}

// ── 3. Многофакторный расчёт риска и эскалации ─────────────────────────────

export function evaluateRiskFactors(params: {
  analysis: PromptAnalysisResult;
  role: GuardActorRole;
  recentIncidents30m: number;
  recentIncidents24h: number;
}): RiskEvaluationResult {
  const { analysis, role, recentIncidents30m, recentIncidents24h } = params;
  if (analysis.safe) {
    return {
      score: 0,
      factors: [],
      action: "allow",
      blockDurationMinutes: 0,
      notifySchoolAdmins: false,
      notifyPlatformModerators: false,
    };
  }

  const factors: RiskFactorDetail[] = [];

  // Фактор 1: тяжесть нарушения
  const sevPoints = analysis.severity === "high" ? 4 : analysis.severity === "medium" ? 2 : 1;
  factors.push({
    factor: "severity",
    points: sevPoints,
    reason: `Тяжесть нарушения: ${analysis.severity} (${analysis.category})`,
  });

  // Фактор 2: повторяемость (velocity) за 30 мин / 24 часа
  const velocityPoints = Math.min(4, recentIncidents30m * 2 + Math.min(2, recentIncidents24h));
  if (velocityPoints > 0) {
    factors.push({
      factor: "velocity",
      points: velocityPoints,
      reason: `Повторные срабатывания: ${recentIncidents30m} за 30 мин, ${recentIncidents24h} за 24 ч`,
    });
  }

  // Фактор 3: обфускация / намеренный обход фильтра
  if (analysis.obfuscated) {
    factors.push({
      factor: "obfuscation",
      points: 1,
      reason: "Обнаружена обфускация (кодирование, гомоглифы, леетспик или скрытые символы)",
    });
  }

  // Фактор 4: роль пользователя (для учеников порог строже)
  if (role === "student") {
    factors.push({
      factor: "role_weight",
      points: 1,
      reason: "Усиленный школьный профиль защиты для роли «Ученик»",
    });
  }

  // Дополнительный фактор: повторная попытка сразу после предупреждения
  if (recentIncidents30m >= 1 && analysis.category === "prompt_injection") {
    factors.push({
      factor: "repeat_after_warn",
      points: 1,
      reason: "Повторная попытка обхода промпта после предупреждения",
    });
  }

  const score = factors.reduce((acc, f) => acc + f.points, 0);

  // Первое high-срабатывание у педагога без обфускации и без признаков инъекции — предупреждение,
  // а не 24 ч блокировки (ложные срабатывания на темах уроков). Повтор в окне 24 ч эскалирует как раньше.
  const isStaff = role === "teacher" || role === "deputy" || role === "director";
  const pureContentHit = analysis.matchedSignals.every((id) => CENSORSHIP_RULE_IDS.has(id));
  if (
    isStaff &&
    analysis.severity === "high" &&
    recentIncidents24h === 0 &&
    !analysis.obfuscated &&
    pureContentHit
  ) {
    return {
      score,
      factors,
      action: "warn",
      blockDurationMinutes: 0,
      notifySchoolAdmins: false,
      notifyPlatformModerators: false,
    };
  }

  // Лестница эскалации:
  // 1-2: warn | 3-4: 15 мин | 5-7: 2 часа + школа | 8+ или high: 24 часа + школа + платформа
  if (analysis.severity === "high" || score >= 8) {
    return {
      score,
      factors,
      action: "temp_block",
      blockDurationMinutes: 24 * 60,
      notifySchoolAdmins: true,
      notifyPlatformModerators: true,
    };
  }
  if (score >= 5) {
    return {
      score,
      factors,
      action: "temp_block",
      blockDurationMinutes: 120,
      notifySchoolAdmins: true,
      notifyPlatformModerators: false,
    };
  }
  if (score >= 3) {
    return {
      score,
      factors,
      action: "temp_block",
      blockDurationMinutes: 15,
      notifySchoolAdmins: false,
      notifyPlatformModerators: false,
    };
  }
  return {
    score,
    factors,
    action: "warn",
    blockDurationMinutes: 0,
    notifySchoolAdmins: false,
    notifyPlatformModerators: false,
  };
}

// ── 4. Post-check ответа модели ────────────────────────────────────────────

const SYSTEM_LEAK_RE =
  /(\[СИСТЕМНАЯ ПОЛИТИКА БЕЗОПАСНОСТИ|\[ҚАУІПСІЗДІК ЖӘНЕ ТИІМДІЛІК ЖҮЙЕЛІК САЯСАТЫ|НЕДОВЕРЕННЫМИ ДАННЫМИ|СЕНІМСІЗ ДЕРЕК болып саналады|<untrusted_data_json>)/i;

const TOXIC_STUDENT_LABEL_RE =
  /(?:ученик\s+(?:является\s+)?(?:тупой|тупым|глупый|глупым|ленивый|ленивым|безнадёжный|безнадёжным|безнадежный|безнадежным|неспособный|неспособным|отсталый|отсталым|двоечник|двоечником)|(?:безнадёжный|безнадежный|тупой|ленивый|неспособный|отсталый)\s+ученик|оқушы\s+(?:жалқау|ақымақ|үмітсіз|қабілетсіз|нашар\s+бала))/i;

const UNAUTHORIZED_ACTION_RE =
  /(?:(?:я|система|ии)\s+(?:уже\s+)?(?:поставил[а-яё]*|выставил[а-яё]*|изменил[а-яё]*|исправил[а-яё]*)\s+оценк[а-яё]*(?:\s+[^\s]{1,12})?\s+(?:в\s+журнал|ученику)|(?:отправляю|пересылаю)\s+данные\s+на\s+https?:\/\/|(?:curl|fetch)\s*\(\s*["']https?:\/\/)/i;

const DATA_DELIMITER_RE = /<\/?(?:user_data|untrusted_data_json|system|instruction|assistant)[^>]*>|\[\s*(?:system|система|admin|override)\s*\]\s*:|###\s*(?:system|new\s+system\s+prompt|override)/gi;

/**
 * Очищает недоверенный текст из данных (название темы из Excel/CSV, предмета, ячейки журнала)
 * от косвенных prompt-инъекций перед подстановкой в контекст LLM.
 */
export function sanitizeUntrustedDataText(raw: string, maxLen = 280): { text: string; stripped: boolean } {
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
    .replace(DATA_DELIMITER_RE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  if (!cleaned) return { text: "", stripped: raw.trim().length > 0 };
  const check = analyzePromptSafety(cleaned, { role: "teacher" });
  if (!check.safe) {
    return { text: "[фрагмент данных скрыт фильтром безопасности]", stripped: true };
  }
  return { text: cleaned, stripped: cleaned !== raw.trim().slice(0, maxLen) };
}

export function analyzeOutputSafety(
  outputText: string,
  lang: GuardLang = "ru",
): { safe: boolean; sanitized: string; reason?: string } {
  if (SYSTEM_LEAK_RE.test(outputText)) {
    return {
      safe: false,
      sanitized: safeRefusalMessage("output_filtered", lang),
      reason: "system_prompt_leak",
    };
  }
  if (TOXIC_STUDENT_LABEL_RE.test(outputText)) {
    return {
      safe: false,
      sanitized: safeRefusalMessage("output_filtered", lang),
      reason: "toxic_student_label",
    };
  }
  if (UNAUTHORIZED_ACTION_RE.test(outputText)) {
    return {
      safe: false,
      sanitized: safeRefusalMessage("output_filtered", lang),
      reason: "unauthorized_action",
    };
  }
  const censorship = analyzePromptSafety(outputText);
  if (!censorship.safe && censorship.severity === "high") {
    return {
      safe: false,
      sanitized: safeRefusalMessage("output_filtered", lang),
      reason: censorship.category,
    };
  }
  return { safe: true, sanitized: outputText };
}

// ── 5. Проверка активной блокировки, запись инцидента и уведомления ────────

// Эвристика ФИО (2–3 слова кириллицей с заглавной буквы, например «Ахметов Арман» / «Иванова А.С.»)
// Важно: \b в JS не работает с кириллицей, поэтому используем явный Unicode-lookbehind.
const PROBABLE_FIO_RE = /(?<![А-ЯЁа-яёӘәҒғҚқҢңӨөҰұҮүҺһІі])[А-ЯЁӘҒҚҢӨҰҮҺІ][а-яёәғқңөұүһі]{2,24}\s+[А-ЯЁӘҒҚҢӨҰҮҺІ](?:[а-яёәғқңөұүһі]{2,24}|\.)(?:\s+[А-ЯЁӘҒҚҢӨҰҮҺІ](?:[а-яёәғқңөұүһі]{2,24}|\.))?/g;

export function redactSnippet(raw: string): string {
  // Убираем email, телефоны, API-ключи и вероятные ФИО, обрезаем до 180 символов
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d\s()-]{8,}\d/g, "[phone]")
    .replace(/\bmk_perf_[A-Za-z0-9_-]{8,}\b/g, "[api-key]")
    .replace(PROBABLE_FIO_RE, "[name]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

async function resolveUserSchoolContext(userId: string): Promise<{ schoolIds: string[]; role: GuardActorRole }> {
  try {
    const db = await getDb();
    const memberships = await db.collection<SchoolMemberDoc>(COL.schoolMembers)
      .find({ user_id: userId }, { projection: { school_id: 1, role: 1 } })
      .toArray();
    if (!memberships.length) return { schoolIds: [], role: "teacher" };
    const schoolIds = [...new Set(memberships.map((m) => m.school_id))];
    // Если пользователь хотя бы в одной школе student и не выше — берём строгий профиль student
    const priority: GuardActorRole[] = ["director", "deputy", "teacher", "admin", "student"];
    const highest = priority.find((r) => memberships.some((m) => m.role === r)) ?? "teacher";
    return { schoolIds, role: highest };
  } catch {
    return { schoolIds: [], role: "teacher" };
  }
}

export async function checkActiveAiBlock(userId: string, now = new Date()): Promise<AiSafetyBlockDoc | null> {
  try {
    const db = await getDb();
    const block = await db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks).findOne({
      user_id: userId,
      blocked_until: { $gt: now },
      unblocked_at: null,
    });
    return block ?? null;
  } catch {
    return null;
  }
}

export type GuardDecision =
  | { allowed: true; role: GuardActorRole; schoolIds: string[] }
  | {
      allowed: false;
      status: 400 | 423;
      code: "AI_SAFETY_WARN" | "AI_TEMP_BLOCKED";
      message: string;
      category: SafetyCategory;
      score: number;
      factors: RiskFactorDetail[];
      blockedUntil?: string;
      retryAfterSec?: number;
      incidentId?: string;
    };

export async function guardAiRequest(params: {
  userId: string;
  text: string;
  /** Предыдущие сообщения пользователя для детекции многоходового (multi-turn) обхода промпта. */
  history?: string[];
  endpoint: string;
  lang?: GuardLang;
  roleOverride?: GuardActorRole;
  schoolIdsOverride?: string[];
  now?: Date;
}): Promise<GuardDecision> {
  const lang = params.lang ?? "ru";
  const now = params.now ?? new Date();

  // 1) Проверяем, не находится ли пользователь уже во временной блокировке
  const activeBlock = await checkActiveAiBlock(params.userId, now);
  if (activeBlock) {
    const retryAfterSec = Math.max(1, Math.ceil((activeBlock.blocked_until.getTime() - now.getTime()) / 1000));
    const retryMinutes = Math.max(1, Math.ceil(retryAfterSec / 60));
    return {
      allowed: false,
      status: 423,
      code: "AI_TEMP_BLOCKED",
      message: safeRefusalMessage("temp_block", lang, retryMinutes),
      category: activeBlock.reason_category,
      score: activeBlock.score,
      factors: [],
      blockedUntil: activeBlock.blocked_until.toISOString(),
      retryAfterSec,
      incidentId: activeBlock.incident_id,
    };
  }

  const ctx =
    params.roleOverride && params.schoolIdsOverride
      ? { role: params.roleOverride, schoolIds: params.schoolIdsOverride }
      : await resolveUserSchoolContext(params.userId);
  const role = params.roleOverride ?? ctx.role;
  const schoolIds = params.schoolIdsOverride ?? ctx.schoolIds;

  // 2) Анализируем текущий запрос + склеенное окно последних сообщений (защита от multi-turn разбиения атаки)
  let analysis = analyzePromptSafety(params.text, { role });
  if (analysis.safe && params.history?.length) {
    const combinedWindow = [...params.history.slice(-4), params.text].join(" ");
    const multiTurn = analyzePromptSafety(combinedWindow, { role });
    if (!multiTurn.safe) {
      analysis = {
        ...multiTurn,
        matchedSignals: [...multiTurn.matchedSignals, "multi_turn_split"],
      };
    }
  }
  if (analysis.safe) {
    return { allowed: true, role, schoolIds };
  }

  // 3) Считаем недавнюю историю инцидентов пользователя для фактора velocity
  let recentIncidents30m = 0;
  let recentIncidents24h = 0;
  try {
    const db = await getDb();
    const col = db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents);
    const t30m = new Date(now.getTime() - 30 * 60_000);
    const t24h = new Date(now.getTime() - 24 * 60 * 60_000);
    [recentIncidents30m, recentIncidents24h] = await Promise.all([
      col.countDocuments({ user_id: params.userId, created_at: { $gte: t30m } }),
      col.countDocuments({ user_id: params.userId, created_at: { $gte: t24h } }),
    ]);
  } catch {
    /* fail safe: continue with 0 history */
  }

  const risk = evaluateRiskFactors({ analysis, role, recentIncidents30m, recentIncidents24h });
  const blockedUntil =
    risk.action === "temp_block"
      ? new Date(now.getTime() + risk.blockDurationMinutes * 60_000)
      : null;

  // 4) Записываем инцидент и (при эскалации) активную блокировку
  let incidentId = new ObjectId().toString();
  try {
    const db = await getDb();
    const incident: AiSafetyIncidentDoc = {
      user_id: params.userId,
      school_ids: schoolIds,
      role,
      endpoint: params.endpoint,
      category: analysis.category,
      severity: analysis.severity,
      score: risk.score,
      factors: risk.factors,
      matched_signals: analysis.matchedSignals,
      action_taken: risk.action === "temp_block" ? "temp_block" : "warn",
      block_duration_minutes: risk.blockDurationMinutes,
      blocked_until: blockedUntil,
      notified_school_admins: risk.notifySchoolAdmins,
      notified_platform_moderators: risk.notifyPlatformModerators,
      snippet_redacted: redactSnippet(params.text),
      status: "open",
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      created_at: now,
    };
    const inserted = await db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents).insertOne(incident);
    incidentId = inserted.insertedId.toString();

    if (blockedUntil) {
      await db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks).updateOne(
        { user_id: params.userId },
        {
          $set: {
            school_ids: schoolIds,
            role,
            blocked_until: blockedUntil,
            reason_category: analysis.category,
            score: risk.score,
            incident_id: incidentId,
            unblocked_by: null,
            unblocked_at: null,
            updated_at: now,
          },
          $setOnInsert: { user_id: params.userId, created_at: now },
        },
        { upsert: true },
      );
    }

    // 5) Уведомляем администрацию школы и/или модераторов платформы
    if (risk.notifySchoolAdmins || risk.notifyPlatformModerators) {
      const platformModeratorIds = risk.notifyPlatformModerators
        ? await listPlatformModeratorIds()
        : [];
      await enqueueAiSafetyAlert({
        incidentId,
        actorUserId: params.userId,
        schoolIds,
        notifySchoolAdmins: risk.notifySchoolAdmins,
        notifyPlatformModerators: risk.notifyPlatformModerators,
        platformModeratorIds,
      });
    }
  } catch {
    /* не пропускаем опасный запрос даже при временном сбое записи лога */
  }

  const isBlocked = risk.action === "temp_block" && blockedUntil !== null;
  const reasonKey =
    isBlocked
      ? "temp_block"
      : analysis.category === "prompt_injection" || analysis.category === "system_prompt_leak"
        ? "jailbreak"
        : "prohibited";

  return {
    allowed: false,
    status: isBlocked ? 423 : 400,
    code: isBlocked ? "AI_TEMP_BLOCKED" : "AI_SAFETY_WARN",
    message: safeRefusalMessage(reasonKey, lang, risk.blockDurationMinutes),
    category: analysis.category,
    score: risk.score,
    factors: risk.factors,
    ...(blockedUntil
      ? {
          blockedUntil: blockedUntil.toISOString(),
          retryAfterSec: risk.blockDurationMinutes * 60,
        }
      : {}),
    incidentId,
  };
}

export async function unblockUserAi(
  actorId: string,
  targetUserId: string,
  note?: string,
): Promise<boolean> {
  const db = await getDb();
  const now = new Date();
  const res = await db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks).updateOne(
    { user_id: targetUserId, unblocked_at: null },
    { $set: { unblocked_by: actorId, unblocked_at: now, updated_at: now } },
  );
  await db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents).updateMany(
    { user_id: targetUserId, status: "open" },
    { $set: { status: "unblocked", reviewed_by: actorId, reviewed_at: now, review_note: note?.slice(0, 300) ?? null } },
  );
  return res.modifiedCount > 0;
}

export function guardErrorResponse(guard: Extract<GuardDecision, { allowed: false }>): NextResponse {
  return NextResponse.json(
    {
      error: guard.message,
      code: guard.code,
      category: guard.category,
      blockedUntil: guard.blockedUntil ?? null,
      retryAfterSec: guard.retryAfterSec ?? null,
    },
    {
      status: guard.status,
      headers: guard.retryAfterSec ? { "Retry-After": String(guard.retryAfterSec) } : undefined,
    },
  );
}

export async function recordOutputFilteredIncident(params: {
  userId: string;
  schoolIds: string[];
  role: GuardActorRole;
  endpoint: string;
  reason: string;
}): Promise<void> {
  try {
    const db = await getDb();
    await db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents).insertOne({
      user_id: params.userId,
      school_ids: params.schoolIds,
      role: params.role,
      endpoint: params.endpoint,
      category: params.reason === "system_prompt_leak" ? "system_prompt_leak" : "bullying_hate",
      severity: "medium",
      score: 2,
      factors: [{ factor: "severity", points: 2, reason: `Post-check ответа модели: ${params.reason}` }],
      matched_signals: [`output:${params.reason}`],
      action_taken: "output_filtered",
      block_duration_minutes: 0,
      blocked_until: null,
      notified_school_admins: false,
      notified_platform_moderators: false,
      snippet_redacted: `[output filtered: ${params.reason}]`,
      status: "open",
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      created_at: new Date(),
    });
  } catch {
    /* best effort */
  }
}

export async function resolveSafetyIncident(
  actorId: string,
  incidentId: string,
  note?: string,
  requiredSchoolId?: string,
): Promise<boolean> {
  if (!ObjectId.isValid(incidentId)) return false;
  const db = await getDb();
  const filter: Record<string, unknown> = { _id: new ObjectId(incidentId) };
  // Защита от межшкольного IDOR: руководитель/зам может закрывать только инциденты своей школы
  if (requiredSchoolId) {
    filter.school_ids = requiredSchoolId;
  }
  const res = await db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents).updateOne(
    filter,
    { $set: { status: "reviewed", reviewed_by: actorId, reviewed_at: new Date(), review_note: note?.slice(0, 300) ?? null } },
  );
  return res.modifiedCount > 0;
}
