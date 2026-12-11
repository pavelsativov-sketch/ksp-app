import type { Locale } from "@/lib/i18n/dictionaries";

export const schoolReportCopy: Record<Locale, {
  reportTitle: string;
  section: string;
  field: string;
  value: string;
  note: string;
  source: string;
  metadata: string;
  school: string;
  period: string;
  allPeriod: string;
  filters: string;
  noFilters: string;
  exportedAt: string;
  timeZone: string;
  methodology: string;
  disclosure: string;
  sourceEntered: string;
  sourceComputed: string;
  noData: string;
  overview: string;
  students: string;
  teachers: string;
  classes: string;
  attendanceRate: string;
  qualityScore: string;
  curriculumProgress: string;
  attendanceSection: string;
  class: string;
  percent: string;
  attendanceCount: string;
  qualitySection: string;
  subject: string;
  averagePercent: string;
  curriculumSection: string;
  subjectClass: string;
  completedLessons: string;
  totalLessons: string;
  noSubject: string;
  csvDownload: string;
  print: string;
  reportsTitle: string;
  reportsLead: string;
  schoolYear: string;
  reportsKicker: string;
  noReportData: string;
  noReportDataHint: string;
  summaryAria: string;
  attendanceNote: string;
  qualityNote: string;
  qualityScoreNote: string;
  curriculumNote: string;
  attendanceEmpty: string;
  qualityEmpty: string;
  curriculumEmpty: string;
  restricted: string;
  allClasses: string;
  allSubjects: string;
  lowData: string;
  smallGroupNote: string;
  perfSection: string;
  perfLead: string;
  perfEmpty: string;
  matrix: string;
  matrixHint: string;
  hard: string;
  declining: string;
  noDecline: string;
  weeks: string;
  perWeek: string;
  below: string;
  studentsShort: string;
  recordsShort: string;
  teachersWithData: string;
  qualityShort: string;
  gapsShort: string;
  qualityShareHeader: string;
}> = {
  ru: {
    reportTitle: "Отчёт школы",
    section: "Раздел",
    field: "Показатель",
    value: "Значение",
    note: "Пояснение",
    source: "Источник данных",
    metadata: "Метаданные отчёта",
    school: "Школа",
    period: "Период",
    allPeriod: "Весь доступный период",
    filters: "Фильтры",
    noFilters: "Не применялись; включены все доступные записи",
    exportedAt: "Дата и время формирования",
    timeZone: "Часовой пояс",
    methodology: "Методика и происхождение",
    disclosure: "Сформировано из данных, внесённых пользователями приложения; не является официальной государственной выгрузкой.",
    sourceEntered: "Запись, внесённая пользователем в приложение",
    sourceComputed: "Расчёт приложения по сохранённым записям",
    noData: "Нет данных",
    overview: "Сводка",
    students: "Учащиеся",
    teachers: "Педагоги",
    classes: "Классы",
    attendanceRate: "Посещаемость",
    qualityScore: "Качество знаний",
    curriculumProgress: "Выполнение КТП",
    attendanceSection: "Посещаемость по классам",
    class: "Класс",
    percent: "Доля присутствующих",
    attendanceCount: "Количество отметок",
    qualitySection: "Результаты по предметам",
    subject: "Предмет",
    averagePercent: "Средний процент от максимального балла",
    curriculumSection: "Учебные программы",
    subjectClass: "Предмет · класс",
    completedLessons: "Пройдено уроков",
    totalLessons: "Всего уроков",
    noSubject: "Без предмета",
    csvDownload: "Скачать CSV",
    print: "Печать",
    reportsTitle: "Отчёт школы",
    reportsLead: "Сводные показатели по журналу школы и результатам, загруженным учителями. ФИО учащихся и индивидуальные оценки в отчёт не включены.",
    schoolYear: "учебный год",
    reportsKicker: "Аналитика школы",
    noReportData: "Пока нет данных для отчёта",
    noReportDataHint: "Добавьте учащихся, отметки посещаемости, оценки или учебные программы. Отчёт обновится автоматически.",
    summaryAria: "Сводные показатели",
    attendanceNote: "Доля присутствующих среди сохранённых отметок",
    qualityNote: "Доля учащихся со средним результатом ≥ 70 % от максимума («4» и «5»); рядом — средний процент",
    qualityScoreNote: "Доля учащихся со средним результатом на «4» и «5» (≥ 7 из 10, т. е. ≥ 70 % от максимума)",
    curriculumNote: "Завершённые уроки / все уроки в КТП",
    attendanceEmpty: "Отметок посещаемости пока нет.",
    qualityEmpty: "Оценок пока нет.",
    curriculumEmpty: "Учебных программ пока нет.",
    restricted: "Доступ к сводным школьным отчётам ограничен полномочиями директора и заместителя.",
    allClasses: "Все классы",
    allSubjects: "Все предметы",
    lowData: "мало данных",
    smallGroupNote: "Группы меньше 5 учеников скрыты, чтобы нельзя было вычислить конкретного ребёнка.",
    perfSection: "Результаты из аналитики учителей",
    perfLead: "Работы, загруженные учителями школы в «Аналитику успеваемости»: только сводные показатели, без ФИО.",
    perfEmpty: "Учителя школы ещё не загрузили результаты в аналитику за этот период.",
    matrix: "Класс × предмет",
    matrixHint: "Средний % освоения; ниже — доля качества (средний ≥ 70 %) и доля учеников с пробелами (тема < 50 %).",
    hard: "Самые трудные темы",
    declining: "Классы со снижением",
    noDecline: "Устойчивого снижения не видно.",
    weeks: "нед.",
    perWeek: "п.п./нед.",
    below: "с пробелом",
    studentsShort: "уч.",
    recordsShort: "записей",
    teachersWithData: "Учителей с данными",
    qualityShort: "качество",
    gapsShort: "пробелы",
    qualityShareHeader: "Качество знаний (доля учащихся со средним ≥ 70 %)",
  },
  kk: {
    reportTitle: "Мектеп есебі",
    section: "Бөлім",
    field: "Көрсеткіш",
    value: "Мәні",
    note: "Түсіндірме",
    source: "Дереккөзі",
    metadata: "Есеп метадеректері",
    school: "Мектеп",
    period: "Кезең",
    allPeriod: "Қолжетімді толық кезең",
    filters: "Сүзгілер",
    noFilters: "Қолданылмады; барлық қолжетімді жазба қамтылды",
    exportedAt: "Жасалған күні мен уақыты",
    timeZone: "Уақыт белдеуі",
    methodology: "Әдістеме және дерек көзі",
    disclosure: "Қолданба пайдаланушылары енгізген деректерден жасалды; бұл мемлекеттік ресми есеп емес.",
    sourceEntered: "Қолданбаға пайдаланушы енгізген жазба",
    sourceComputed: "Сақталған жазбалар бойынша қолданба есептеген көрсеткіш",
    noData: "Дерек жоқ",
    overview: "Жиынтық",
    students: "Оқушылар",
    teachers: "Педагогтер",
    classes: "Сыныптар",
    attendanceRate: "Қатысу",
    qualityScore: "Білім сапасы",
    curriculumProgress: "КТЖ орындалуы",
    attendanceSection: "Сыныптар бойынша қатысу",
    class: "Сынып",
    percent: "Қатысқандар үлесі",
    attendanceCount: "Белгілер саны",
    qualitySection: "Пәндер бойынша нәтижелер",
    subject: "Пән",
    averagePercent: "Ең жоғары балға қатысты орташа пайыз",
    curriculumSection: "Оқу бағдарламалары",
    subjectClass: "Пән · сынып",
    completedLessons: "Өтілген сабақтар",
    totalLessons: "Барлық сабақ",
    noSubject: "Пән көрсетілмеген",
    csvDownload: "CSV жүктеу",
    print: "Басып шығару",
    reportsTitle: "Мектеп есебі",
    reportsLead: "Мектеп журналы мен мұғалімдер жүктеген нәтижелер бойынша жиынтық көрсеткіштер. Оқушылардың аты-жөні мен жеке бағалары есепке енгізілмеген.",
    schoolYear: "оқу жылы",
    reportsKicker: "Мектеп аналитикасы",
    noReportData: "Есепке әзірге дерек жоқ",
    noReportDataHint: "Оқушыларды, қатысу белгілерін, бағаларды немесе оқу бағдарламаларын қосыңыз. Есеп автоматты түрде жаңартылады.",
    summaryAria: "Жиынтық көрсеткіштер",
    attendanceNote: "Сақталған қатысу белгілерінің ішіндегі қатысқандар үлесі",
    qualityNote: "Орташа нәтижесі ең жоғары балдың ≥ 70 % («4» және «5») оқушылар үлесі; қасында — орташа пайыз",
    qualityScoreNote: "Орташа нәтижесі «4» және «5» (10-нан ≥ 7, яғни ең жоғары балдың ≥ 70 %) оқушылар үлесі",
    curriculumNote: "Орындалған сабақтар / КТЖ-дегі барлық сабақ",
    attendanceEmpty: "Қатысу белгілері әзірге жоқ.",
    qualityEmpty: "Бағалар әзірге жоқ.",
    curriculumEmpty: "Оқу бағдарламалары әзірге жоқ.",
    restricted: "Мектеп бойынша жиынтық есептерге директор мен орынбасардың өкілеттігімен ғана қол жеткізуге болады.",
    allClasses: "Барлық сынып",
    allSubjects: "Барлық пән",
    lowData: "дерек аз",
    smallGroupNote: "Нақты баланы анықтап қоймас үшін 5 оқушыдан аз топтар жасырылған.",
    perfSection: "Мұғалімдер талдауындағы нәтижелер",
    perfLead: "Мектеп мұғалімдері «Үлгерім талдауына» жүктеген жұмыстар: тек жиынтық көрсеткіштер, аты-жөнсіз.",
    perfEmpty: "Бұл кезеңде мектеп мұғалімдері талдауға нәтиже жүктемеген.",
    matrix: "Сынып × пән",
    matrixHint: "Орташа меңгеру %; төменде — сапа үлесі (орташа ≥ 70 %) және олқылығы бар оқушылар үлесі (тақырып < 50 %).",
    hard: "Ең қиын тақырыптар",
    declining: "Нәтижесі төмендеген сыныптар",
    noDecline: "Тұрақты төмендеу байқалмайды.",
    weeks: "апта",
    perWeek: "т.б./апта",
    below: "олқылықпен",
    studentsShort: "оқушы",
    recordsShort: "жазба",
    teachersWithData: "Деректері бар мұғалім",
    qualityShort: "сапа",
    gapsShort: "олқылық",
    qualityShareHeader: "Білім сапасы (орташасы ≥ 70 % оқушылар үлесі)",
  },
};
