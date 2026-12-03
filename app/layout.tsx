import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { localPlanningPreviewEnabled } from "@/lib/observatory/local-planning-preview";

import { AppShell } from "@/components/layout/AppShell";
import { PromptCaptureProvider } from "@/components/prompts/PromptCaptureProvider";
import { getCurrentUserAccess } from "@/lib/auth/access";
import { getPublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { themeInitScript } from "@/lib/theme/init";

import "./globals.css";
import "./agent-status.css";

export const metadata: Metadata = {
  title: "402v",
  description: "Notes, sites, fragments, and family archives.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

type RootLayoutProps = {
  children: ReactNode;
};

export default async function RootLayout({ children }: RootLayoutProps) {
  async function getUserAccess() {
    if (!getPublicEnv().configured) {
      return { canPublish: false, email: null };
    }

    try {
      const supabase = await createSupabaseServerClient();
      const access = await getCurrentUserAccess(supabase);
      return { canPublish: access.canPublish, email: access.email };
    } catch {
      return { canPublish: false, email: null };
    }
  }
  const userAccess = await getUserAccess();
  const CaptureProvider = localPlanningPreviewEnabled(process.env) ? Fragment : PromptCaptureProvider;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <CaptureProvider>
          <AppShell
            canPublish={userAccess.canPublish}
            userEmail={userAccess.email}
          >
            {children}
          </AppShell>
        </CaptureProvider>
      </body>
    </html>
  );
}
