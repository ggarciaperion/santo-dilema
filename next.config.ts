import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-DNS-Prefetch-Control",   value: "on" },
  { key: "X-Frame-Options",          value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options",   value: "nosniff" },
  { key: "Referrer-Policy",          value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy",       value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  // Content-Security-Policy — prevents XSS, clickjacking, data injection
  // secure.mlstatic.com es el CDN de MercadoPago Bricks: el iframe del formulario
  // de tarjeta, sus scripts, estilos e imágenes se sirven desde ese dominio.
  // Sin él el Brick queda en spinner eterno (onReady nunca se dispara).
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // http2.mlstatic.com en script-src: el SDK carga cardPayment.js desde ese CDN
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.mercadopago.com https://www.mercadopago.com https://secure.mlstatic.com https://http2.mlstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://secure.mlstatic.com https://http2.mlstatic.com",
      "font-src 'self' https://fonts.gstatic.com data: https://secure.mlstatic.com https://http2.mlstatic.com",
      "img-src 'self' data: blob: https://res.cloudinary.com https://*.vercel.app https://santodilema.com https://www.santodilema.com https://secure.mlstatic.com https://http2.mlstatic.com https://www.mercadolibre.com https://www.mercadolivre.com",
      "connect-src 'self' https://api.mercadopago.com https://secure.mlstatic.com https://http2.mlstatic.com https://errors.mercadopago.com https://restcountries.eu wss: https:",
      // frame-src: cardPayment Brick renderiza iframes de campos seguros desde secure-fields.mercadopago.com
      "frame-src https://www.mercadopago.com https://sdk.mercadopago.com https://secure.mlstatic.com https://http2.mlstatic.com https://secure-fields.mercadopago.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      { source: "/fit",    destination: "/menu", permanent: true },
      { source: "/fat",    destination: "/menu", permanent: true },
      { source: "/tacos",  destination: "/menu", permanent: true },
      { source: "/combos", destination: "/menu", permanent: true },
    ];
  },
};

export default nextConfig;
