import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import AppLayoutClient from "@/components/AppLayoutClient";
import { Toaster } from "react-hot-toast";
import { getCurrentAgentId } from "@/actions/agent.actions";
import { getLayoutAgentInfo } from "@/services/agent/layoutAgentInfo.service";
import { getBrand } from "@/lib/brands";
import { getActiveBrandContext } from "@/lib/activeBrand";
import { dashboardThemeVars } from "@/lib/brands/dashboardTheme";

const inter = Inter({ subsets: ["latin"] });

/** Tab title and icon follow the workspace brand; brands without an icon keep the 3Knots one. */
export async function generateMetadata(): Promise<Metadata> {
  const { company } = getBrand((await getActiveBrandContext()).active);
  const faviconUrl = company.faviconUrl;
  return {
    title: `${company.displayName} | Dashboard`,
    description: "Manage leads and live chats",
    icons: {
      icon: faviconUrl
        ? [{ url: faviconUrl, type: "image/png" }]
        : [
            { url: "/3knots-icon.png", type: "image/png" },
            { url: "/favicon.ico", sizes: "any" },
          ],
      shortcut: faviconUrl || "/3knots-icon.png",
      apple: company.appleIconUrl || faviconUrl || "/3knots-icon.png",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [currentAgentId, { active, allowed, signedIn }] = await Promise.all([
    getCurrentAgentId().then((id) => id || ""),
    getActiveBrandContext(),
  ]);
  // The agent switcher only shows to signed-in users of brands with AI calls. Skipping the
  // ElevenLabs lookups elsewhere keeps the login page, the chat embed and Studio pages fast.
  const needsAgentInfo = signedIn && getBrand(active).capabilities.aiOutboundCall;
  const { currentAgentName, allAgents } = needsAgentInfo
    ? await getLayoutAgentInfo(currentAgentId)
    : { currentAgentName: "", allAgents: [] };

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${inter.className} bg-gray-50 flex min-h-screen text-slate-900`}
        // Workspace colours: re-maps the dashboard's amber/orange to the active brand's palette.
        style={dashboardThemeVars(active)}
      >
        <AppLayoutClient
          allAgents={allAgents}
          currentAgentId={currentAgentId}
          currentAgentName={currentAgentName}
          workspace={{ active, allowed }}
        >
          {children}
        </AppLayoutClient>
        <Toaster position="top-right" toastOptions={{ duration: 3000 }} />
      </body>
    </html>
  );
}
