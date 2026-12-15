/** @type {import("next").NextConfig} */

// origem do CRM (aberto dentro do Portal num iframe que passa por /crm/abrir)
const CRM_ORIGIN = (() => {
  try {
    return new URL(process.env.CRM_URL || "https://cleber-gil-crm-vendas.vercel.app").origin;
  } catch {
    return "https://cleber-gil-crm-vendas.vercel.app";
  }
})();

const dev = process.env.NODE_ENV !== "production";

// Next 14 injeta scripts inline na página; por isso 'unsafe-inline' em script-src.
// O ganho principal aqui: nada de scripts/conexões de outros domínios, nada de o portal
// ser aberto dentro de site de terceiros, formulários só enviam para o próprio portal.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  `frame-src 'self' ${CRM_ORIGIN}`,
  "frame-ancestors 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

module.exports = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // páginas logadas e APIs não ficam em cache de navegador/proxy
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};
