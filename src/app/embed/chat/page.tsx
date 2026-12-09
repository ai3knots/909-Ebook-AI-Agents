import React from 'react';
import type { Metadata } from 'next';
import { getBrand } from '@/lib/brands';
import { brandAdvisorAvatar, brandAdvisorName } from '@/lib/brands/advisor';
import { resolveRequestBrand } from '@/services/brand/resolveRequestBrand';
import ChatWidget from '@/components/ChatWidget';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import {
  LIVE_CHAT_ADVISOR,
  LiveChatAdvisorPersona,
} from '@/lib/liveChatAdvisorConfig';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type EmbedPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

/** Brand of the host page the iframe is embedded in (page domain first, then `brand` hint). */
async function resolveEmbedBrand(searchParams: EmbedPageProps['searchParams']) {
  const params = await searchParams;
  const pick = (key: string) => (typeof params[key] === 'string' ? (params[key] as string) : '');
  return getBrand(resolveRequestBrand({ pageUrl: pick('pageUrl'), hint: pick('brand') }));
}

export async function generateMetadata({ searchParams }: EmbedPageProps): Promise<Metadata> {
  const brand = await resolveEmbedBrand(searchParams);
  return {
    title: `Live Chat | ${brand.company.displayName}`,
    description: `Connect live with ${brandAdvisorName(brand)}, ${LIVE_CHAT_ADVISOR.roleTitle} at ${brand.company.legalName}.`,
  };
}

export default async function StandaloneEmbedChatPage({ searchParams }: EmbedPageProps) {
  const brand = await resolveEmbedBrand(searchParams);
  const persona: LiveChatAdvisorPersona = LIVE_CHAT_ADVISOR.persona;
  let name: string = brandAdvisorName(brand);
  let initialRuntimeConfig: any = undefined;

  try {
    const config = await getNewLiveChatRuntimeConfig();
    name = brandAdvisorName(brand, config.advisorName);
    initialRuntimeConfig = {
      delayEnabled: config.delayEnabled,
      delaySeconds: config.delaySeconds,
      typingSpeedCps: config.typingSpeedCps,
      bubbleDelaySeconds: config.bubbleDelaySeconds,
      preTypingDelaySeconds: config.preTypingDelaySeconds,
      inactivitySeconds: config.inactivitySeconds,
      sequenceConfig: config.sequenceConfig,
    };
  } catch {
    // Fallback gracefully during build or database initialization
  }

  return (
    <div
      className="w-full h-screen h-[100dvh] flex flex-col p-0 m-0 overflow-hidden font-sans border-0 outline-none"
      style={{ backgroundColor: brand.widget.theme.shellBg }}
    >
      <style>{`
        html, body {
          background-color: ${brand.widget.theme.shellBg} !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: hidden !important;
          border: none !important;
          outline: none !important;
        }
      `}</style>
      <ChatWidget
        inline={true}
        initialOpen={true}
        apiEndpoint="/api/new-live-chat"
        proactive={true}
        initialAdvisorPersona={persona}
        initialAdvisorName={name}
        companyName={brand.company.legalName}
        theme={brand.widget.theme}
        advisorAvatarSrc={brandAdvisorAvatar(brand)}
        initialRuntimeConfig={initialRuntimeConfig}
        showTimestamps={false}
      />
    </div>
  );
}
