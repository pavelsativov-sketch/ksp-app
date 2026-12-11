import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// В dev React использует eval() для восстановления стека и hot-reload, а
// Strict Mode / Turbopack добавляют inline-скрипты. Без 'unsafe-eval' в
// development-консоли каждой страницы сыпалась ошибка:
//   "eval() is not supported in this environment..." React requires eval() in dev
// В production эти директивы не нужны и опасны, поэтому добавляем их только в dev.
const scriptSrc = isDev ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";

const baseCspDirectives = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  // Внешние картинки в браузере — только обложки каталога «Арман-ПВ»
  // (static.wixstatic.com). Картинки ИИ (в т.ч. Pollinations) и QR приходят
  // как data:, кадры браузера агента — blob: или /api.
  "img-src 'self' data: blob: https://static.wixstatic.com",
  // Monaco раздаётся локально из public/monaco/vs (scripts/copy-monaco.mjs):
  // сторонние CDN (jsdelivr/unpkg) полностью исключены из script-src и connect-src,
  // чтобы закрыть вектор CSP-обхода через публичные npm-пакеты.
  "style-src 'self' 'unsafe-inline'",
  `script-src ${scriptSrc}`,
  // Все вызовы ИИ-провайдеров (и Presenton) выполняются на сервере — клиенту
  // нужен только свой API. WebSocket в клиенте нет; ws: wss: — только для HMR в dev.
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  // workerSrc у Monaco это blob:-чанок — разрешаем создание воркеров из blob.
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
];

// frame-ancestors 'none' / X-Frame-Options: DENY запрещали встраивать даже
// собственные страницы: /school показывает /plans/new и /school/dashboard
// внутри iframe-приложений, и браузер блокировал их пустым окном.
// SAMEORIGIN достаточно для кабинета, а страницы аутентификации жёстко
// закрыты через frame-ancestors 'none' + DENY отдельным правилом ниже.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  // HSTS: браузер запоминает, что на этот домен ходят только по HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: [
      ...baseCspDirectives.slice(0, 3),
      "frame-ancestors 'self'",
      ...baseCspDirectives.slice(3),
    ].join("; "),
  },
];

// Страницы входа, регистрации и восстановления пароля никогда не должны
// встраиваться в iframe — даже со своего домена (защита от clickjacking/фишинга).
const strictAuthHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: [
      ...baseCspDirectives.slice(0, 3),
      "frame-ancestors 'none'",
      ...baseCspDirectives.slice(3),
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  experimental: {
    // Tree-shaking крупных UI-библиотек: ускоряет компиляцию webpack и уменьшает JS-чанки.
    optimizePackageImports: [
      "lucide-react",
      "@radix-ui/react-dialog",
      "@radix-ui/react-select",
      "@radix-ui/react-tabs",
      "@radix-ui/react-label",
      "@radix-ui/react-slot",
    ],
  },
  // Dev-сервер на локальной машине доступен и как localhost, и как
  // 127.0.0.1 — без этого HMR/WebSocket dev-клиента падают
  // (ERR_INVALID_HTTP_RESPONSE), что ломало гидрацию в разработке.
  allowedDevOrigins: ["localhost", "127.0.0.1", "172.20.10.5"],
  serverExternalPackages: [
    "pdf-parse",
    "pdfjs-dist",
    "playwright",
    "playwright-core",
    // Трассировка Respan (src/instrumentation.ts) патчит классы SDK openai в
    // рантайме. Если Next вкомпилирует свою копию openai в чанк, инстанс в
    // роутах окажется другим объектом и трейсы не появятся. Выносим оба пакета
    // в нативный require, чтобы у серверного кода и инструментатора был один
    // и тот же модуль.
    "openai",
    "@respan/respan",
  ],
  webpack(config, { isServer, webpack }) {
    // На Node 22+/24 встроенный WasmHash (xxhash64) в webpack падает с
    // TypeError: Cannot read properties of undefined (reading 'length') at WasmHash._updateWithBuffer.
    // Нативный sha256 через OpenSSL устраняет сбой сборки локально и на Vercel (Node 24.x).
    config.output = {
      ...config.output,
      hashFunction: "sha256",
    };
    // Инструментация (src/instrumentation.ts) импортирует @respan/respan →
    // @opentelemetry/sdk-node → @grpc/grpc-js, который требует Node-билтины
    // (stream, net, dns, …). В браузерном бандле их нет, и сборка клиента
    // падала с «Can't resolve 'stream'», из-за чего в dev React не монтировался
    // (мёртвые страницы). Серверные модули в клиенте не используются — исключаем.
    if (!isServer) {
      config.plugins.push(
        new webpack.IgnorePlugin({
          resourceRegExp: /@respan|@opentelemetry|@grpc|@traceloop/,
        }),
      );
      config.resolve.fallback = {
        ...config.resolve.fallback,
        stream: false,
        net: false,
        dns: false,
        tls: false,
        http2: false,
        fs: false,
        path: false,
        os: false,
        crypto: false,
        zlib: false,
        http: false,
        https: false,
        child_process: false,
        worker_threads: false,
        events: false,
      };
    }
    return config;
  },
  // Платные тарифы убраны; старые ссылки на /pricing и /redeem ведут в продукт.
  async redirects() {
    return [
      { source: "/pricing", destination: "/", permanent: true },
      { source: "/redeem", destination: "/dashboard", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/(login|register|forgot-password|reset-password)", headers: strictAuthHeaders },
    ];
  },
};

export default nextConfig;
