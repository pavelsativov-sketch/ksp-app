"use client";

/**
 * Настройки предпросмотра.
 *
 * Перенесены из удалённого дубля `components/handouts/preview.tsx`: там была
 * панель, которой не было в работающем компоненте, и файл числился
 * мёртвым. Учителю нужен размер шрифта — лист с плотной вёрсткой плохо
 * читается первокласснику, а растянуть его в Word после скачивания нельзя.
 *
 * Настройки влияют только на предпросмотр и печать с экрана. Скачанный
 * .docx не меняется: его размеры задаёт Word. Это указано в подписи, иначе
 * учитель решит, что ползунок «сломал» скачанный файл.
 */
export interface PreviewSettings {
  fontSize: number;
  spacing: number;
  showAnswers: boolean;
  showDescriptors: boolean;
  showImages: boolean;
}

export const DEFAULT_SETTINGS: PreviewSettings = {
  fontSize: 14,
  spacing: 1,
  showAnswers: true,
  showDescriptors: true,
  showImages: true,
};

const SETTINGS_COPY = {
  ru: {
    title: "Настройки",
    fontSize: "Размер шрифта",
    spacing: "Отступы между заданиями",
    answers: "Ответы",
    descriptors: "Дескрипторы",
    images: "Картинки",
    show: "Показать",
    hide: "Скрыть",
    hint: "Влияет на предпросмотр и печать с экрана. Скачанный Word-файл не меняется.",
  },
  kz: {
    title: "Параметрлер",
    fontSize: "Қаріп өлшемі",
    spacing: "Тапсырмалар аралығы",
    answers: "Жауаптар",
    descriptors: "Дескрипторлар",
    images: "Суреттер",
    show: "Көрсету",
    hide: "Жасыру",
    hint: "Тек алдын ала қарау мен экраннан басып шығаруға әсер етеді. Жүктелген Word файлы өзгермейді.",
  },
} as const;

export function SettingsPanel({
  settings,
  onChange,
  language,
}: {
  settings: PreviewSettings;
  onChange: (next: PreviewSettings) => void;
  language: "ru" | "kz";
}) {
  const copy = SETTINGS_COPY[language];
  // Отдельная функция вместо возврата JSX из стрелки: без имени у элемента
  // теряется имя компонента в стеке и в отладке React DevTools.
  function ToggleButton({ settingKey, label }: { settingKey: keyof PreviewSettings; label: string }) {
    return (
    <button
      type="button"
      onClick={() => onChange({ ...settings, [settingKey]: !settings[settingKey] } as PreviewSettings)}
      className={`print:hidden rounded px-2 py-1 text-xs ${
        settings[settingKey] ? "bg-ink text-white" : "bg-primary-soft text-foreground"
      }`}
    >
      {settings[settingKey] ? copy.show : copy.hide}
      <span className="sr-only"> — {label}</span>
    </button>
    );
  }
  const toggle = (key: keyof PreviewSettings, label: string) => (
    <ToggleButton settingKey={key} label={label} />
  );
  return (
    <div className="border-b border-border bg-muted px-4 py-3 print:hidden">
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        <div>
          <label className="mb-1 block text-xs text-muted-foreground" htmlFor="preview-font-size">{copy.fontSize}</label>
          <input
            id="preview-font-size"
            type="range"
            min="11"
            max="20"
            value={settings.fontSize}
            onChange={(e) => onChange({ ...settings, fontSize: Number(e.target.value) })}
            className="w-full"
          />
          <span className="text-xs text-muted-foreground">{settings.fontSize}px</span>
        </div>
        <div>
          <label className="mb-1 block text-xs text-muted-foreground" htmlFor="preview-spacing">{copy.spacing}</label>
          <input
            id="preview-spacing"
            type="range"
            min="0.5"
            max="3"
            step="0.5"
            value={settings.spacing}
            onChange={(e) => onChange({ ...settings, spacing: Number(e.target.value) })}
            className="w-full"
          />
          <span className="text-xs text-muted-foreground">{settings.spacing}×</span>
        </div>
        <div>
          <span className="mb-1 block text-xs text-muted-foreground">{copy.answers}</span>
          {toggle("showAnswers", copy.answers)}
        </div>
        <div>
          <span className="mb-1 block text-xs text-muted-foreground">{copy.descriptors}</span>
          {toggle("showDescriptors", copy.descriptors)}
        </div>
        <div>
          <span className="mb-1 block text-xs text-muted-foreground">{copy.images}</span>
          {toggle("showImages", copy.images)}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{copy.hint}</p>
    </div>
  );
}
