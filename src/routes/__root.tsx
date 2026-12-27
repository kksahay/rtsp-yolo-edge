import type { ReactNode } from "react";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import appCss from "~/styles/app.css?url";

const SITE_TITLE =
  "RTSP YOLO Edge — Real-Time Object Detection & KPI Telemetry on Cloudflare Workers";
const SITE_DESCRIPTION =
  "Production TanStack Start vision console on Cloudflare Workers running live edge object detection, YOLO NMS tracking, ROI zone monitoring, and KPI telemetry on RTSP and Intel IoT DevKit video streams.";

const getSiteOriginFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const url = getRequestUrl();
    return { origin: url.origin, href: url.href };
  } catch {
    return { origin: "", href: "" };
  }
});

export const Route = createRootRoute({
  loader: async () => getSiteOriginFn(),
  head: ({ loaderData }) => {
    const origin = loaderData?.origin ?? "";
    const pageUrl = loaderData?.href || origin || "/";
    const ogImageUrl = origin ? `${origin}/og-image.png` : "/og-image.png";

    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: SITE_TITLE },
        { name: "description", content: SITE_DESCRIPTION },
        { name: "application-name", content: "RTSP YOLO Edge" },
        { name: "theme-color", content: "#0B0D10" },
        { name: "color-scheme", content: "dark" },
        { name: "page-type", content: "software" },
        { name: "site-kind", content: "software" },
        { name: "robots", content: "index, follow" },
        // Open Graph
        { property: "og:type", content: "website" },
        { property: "og:url", content: pageUrl },
        { property: "og:locale", content: "en_US" },
        { property: "og:site_name", content: "RTSP YOLO Edge" },
        { property: "og:title", content: SITE_TITLE },
        { property: "og:description", content: SITE_DESCRIPTION },
        { property: "og:image", content: ogImageUrl },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        {
          property: "og:image:alt",
          content:
            "RTSP YOLO Edge optical viewfinder showing live pedestrian, cyclist, and vehicle bounding boxes with confidence scores on Cloudflare Workers",
        },
        // Twitter Card
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: SITE_TITLE },
        { name: "twitter:description", content: SITE_DESCRIPTION },
        { name: "twitter:image", content: ogImageUrl },
        {
          name: "twitter:image:alt",
          content:
            "RTSP YOLO Edge object detection viewfinder and edge telemetry preview",
        },
      ],
      links: [
        ...(origin ? [{ rel: "canonical", href: pageUrl }] : []),
        { rel: "stylesheet", href: appCss },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        {
          rel: "preconnect",
          href: "https://fonts.gstatic.com",
          crossOrigin: "anonymous",
        },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap",
        },
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "icon", type: "image/png", sizes: "512x512", href: "/favicon.png" },
        {
          rel: "apple-touch-icon",
          sizes: "180x180",
          href: "/apple-touch-icon.png",
        },
        { rel: "manifest", href: "/site.webmanifest" },
      ],
    };
  },
  component: RootComponent,
});

function RootComponent() {
  const loaderData = Route.useLoaderData();
  const origin = loaderData?.origin ?? "";
  const ogImageUrl = origin ? `${origin}/og-image.png` : "/og-image.png";
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "RTSP YOLO Edge",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web, Cloudflare Workers",
    description: SITE_DESCRIPTION,
    url: origin || undefined,
    image: ogImageUrl,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  });

  return (
    <RootDocument jsonLd={jsonLd}>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({
  children,
  jsonLd,
}: Readonly<{ children: ReactNode; jsonLd: string }>) {
  return (
    <html lang="en" className="dark" data-type="software">
      <head>
        <HeadContent />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      </head>
      <body className="min-h-screen bg-canvas text-ink">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
