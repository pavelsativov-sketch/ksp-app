/**
 * Статичный робот Mekty — тот же облик, что у 3D-модели в scenes.ts (белый глянцевый
 * корпус, тёмный визор, бирюзовые глаза, фиолетовая панель и антенна), но SVG без WebGL.
 * Нужен там, где 3D дорого: вход/регистрация, баннер и маскот кабинета, вторичные
 * блоки главной. Одинаковые id градиентов у нескольких копий безопасны — определения идентичны.
 */
export function RobotStill({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 220" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="mekty-robot-shell" cx="38%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.65" stopColor="#f3f0ff" />
          <stop offset="1" stopColor="#d9d0fb" />
        </radialGradient>
        <radialGradient id="mekty-robot-visor" cx="40%" cy="30%" r="80%">
          <stop offset="0" stopColor="#2a2263" />
          <stop offset="1" stopColor="#120d33" />
        </radialGradient>
        <linearGradient id="mekty-robot-violet" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9b74ff" />
          <stop offset="1" stopColor="#6d3bea" />
        </linearGradient>
        <radialGradient id="mekty-robot-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#6ff2ff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#6ff2ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mekty-robot-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#4828aa" stopOpacity="0.28" />
          <stop offset="1" stopColor="#4828aa" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="100" cy="206" rx="62" ry="10" fill="url(#mekty-robot-shadow)" />

      {/* Руки: левая опущена, правая машет */}
      <rect x="34" y="128" width="26" height="62" rx="13" fill="url(#mekty-robot-shell)" stroke="#e3dcff" transform="rotate(18 47 132)" />
      <rect x="142" y="96" width="26" height="62" rx="13" fill="url(#mekty-robot-shell)" stroke="#e3dcff" transform="rotate(-28 155 150)" />

      {/* Корпус и панель на груди */}
      <ellipse cx="100" cy="160" rx="58" ry="46" fill="url(#mekty-robot-shell)" stroke="#e3dcff" />
      <rect x="74" y="146" width="52" height="32" rx="9" fill="url(#mekty-robot-violet)" />
      <circle cx="100" cy="162" r="9" fill="url(#mekty-robot-glow)" />
      <circle cx="100" cy="162" r="5" fill="#6ff2ff" />

      {/* Антенна */}
      <rect x="97" y="18" width="6" height="22" rx="3" fill="url(#mekty-robot-violet)" />
      <circle cx="100" cy="16" r="12" fill="#b79bff" opacity="0.35" />
      <circle cx="100" cy="16" r="7" fill="#b79bff" />

      {/* Голова, ушки, визор */}
      <circle cx="30" cy="84" r="11" fill="url(#mekty-robot-violet)" />
      <circle cx="170" cy="84" r="11" fill="url(#mekty-robot-violet)" />
      <ellipse cx="100" cy="84" rx="72" ry="56" fill="url(#mekty-robot-shell)" stroke="#e3dcff" />
      <ellipse cx="100" cy="90" rx="56" ry="34" fill="url(#mekty-robot-visor)" />
      <ellipse cx="80" cy="74" rx="18" ry="6" fill="#ffffff" opacity="0.12" />

      {/* Глаза и улыбка */}
      <circle cx="78" cy="86" r="14" fill="url(#mekty-robot-glow)" />
      <circle cx="122" cy="86" r="14" fill="url(#mekty-robot-glow)" />
      <rect x="72" y="76" width="12" height="20" rx="6" fill="#6ff2ff" />
      <rect x="116" y="76" width="12" height="20" rx="6" fill="#6ff2ff" />
      <path d="M90 104 Q100 112 110 104" stroke="#6ff2ff" strokeWidth="3.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
