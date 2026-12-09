'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import Topbar from '@/components/Topbar';
import MobileBottomNav from '@/components/MobileBottomNav';
import ConvaiWidget from '@/components/ConvaiWidget';
import ChatWidget from '@/components/ChatWidget';
import type { WorkspaceInfo } from '@/components/sidebar/WorkspaceSwitcher';
import { DEFAULT_BRAND, getBrand } from '@/lib/brands';

export default function AppLayoutClient({
  children,
  allAgents = [],
  currentAgentId = '',
  currentAgentName = '',
  workspace = { active: DEFAULT_BRAND, allowed: [DEFAULT_BRAND] },
}: {
  children: React.ReactNode;
  allAgents?: any[];
  currentAgentId?: string;
  currentAgentName?: string;
  workspace?: WorkspaceInfo;
}) {
  const pathname = usePathname();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const isFullScreenPage =
    pathname === '/login' ||
    pathname === '/demo' ||
    Boolean(pathname?.startsWith('/embed')) ||
    Boolean(pathname?.startsWith('/preview/'));

  if (isFullScreenPage) {
    return <>{children}</>;
  }

  // Determine active widget behavior
  const isChatDetailsPage = pathname?.startsWith('/chats/') && pathname !== '/chats';
  const isChatPage = pathname === '/chats' || pathname === '/chat-agent' || pathname === '/new-live-chat';

  return (
    <>
      <Sidebar 
        mobileOpen={mobileSidebarOpen} 
        onClose={() => setMobileSidebarOpen(false)} 
        workspace={workspace}
      />

      {/* Main Content Wrapper - fluid left margin for mobile */}
      <div className="ml-0 md:ml-[260px] flex-1 flex flex-col min-w-0 bg-slate-50 min-h-screen">
        <Topbar
          agents={allAgents}
          currentAgentId={currentAgentId}
          currentAgentName={currentAgentName}
          onToggleMobileMenu={() => setMobileSidebarOpen((prev) => !prev)}
          showAgentSwitcher={getBrand(workspace.active).capabilities.aiOutboundCall}
          defaultTitle={getBrand(workspace.active).company.displayName}
        />

        <main className="p-3 sm:p-6 lg:p-8 pb-28 md:pb-8 max-w-[1300px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Sticky Bottom Navigation Bar */}
      <MobileBottomNav onOpenMenu={() => setMobileSidebarOpen(true)} brand={workspace.active} />

      {/* No floating widget on chat details page, live-chat page, new-live-chat page, live-stats page, or system-map directory */}
      {isChatDetailsPage || pathname === '/new-live-chat' || pathname === '/live-stats' || pathname === '/system-map' ? null : isChatPage ? (
        <ChatWidget />
      ) : (
        getBrand(workspace.active).capabilities.aiOutboundCall ? <ConvaiWidget agentId={currentAgentId} /> : null
      )}
    </>
  );
}
