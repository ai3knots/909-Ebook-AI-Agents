'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  MessageCircle,
  PhoneCall,
  Menu,
} from 'lucide-react';
import { DEFAULT_BRAND, type BrandKey } from '@/lib/brands';
import { isNavLinkVisible } from '@/lib/brands/dashboard';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
  /** Active dashboard workspace; links its brand cannot open are hidden. */
  brand?: BrandKey;
}

export default function MobileBottomNav({ onOpenMenu, brand = DEFAULT_BRAND }: MobileBottomNavProps) {
  const pathname = usePathname();

  const allNavItems = [
    {
      href: '/',
      label: 'Home',
      icon: LayoutDashboard,
      isActive: pathname === '/',
    },
    {
      href: '/leads',
      label: 'Leads',
      icon: Users,
      isActive: pathname?.startsWith('/leads'),
    },
    {
      href: '/chats',
      label: 'Chats',
      icon: MessageCircle,
      isActive: pathname?.startsWith('/chats') || pathname === '/chat-agent' || pathname === '/new-live-chat',
    },
    {
      href: '/conversations',
      label: 'Calls',
      icon: PhoneCall,
      isActive: pathname?.startsWith('/conversations'),
    },
  ];
  const navItems = allNavItems.filter((item) => isNavLinkVisible(item.href, brand));

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[color:var(--dash-sidebar,#090D14)]/95 backdrop-blur-lg border-t border-slate-800/80 shadow-[0_-8px_30px_rgba(0,0,0,0.5)] px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center justify-around max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center flex-1 py-1.5 px-1 rounded-xl transition-all duration-200 ${
                active
                  ? 'text-amber-400 font-bold scale-[1.02]'
                  : 'text-slate-400 hover:text-slate-200 active:scale-95'
              }`}
            >
              <div
                className={`relative flex items-center justify-center w-9 h-7 rounded-lg transition-all ${
                  active ? 'bg-amber-500/20 shadow-[0_0_12px_rgba(var(--dash-glow,245,158,11),0.35)]' : ''
                }`}
              >
                <Icon size={20} className={active ? 'text-amber-400' : 'text-slate-400'} />
              </div>
              <span className="text-[10px] tracking-tight mt-0.5 leading-none">{item.label}</span>
            </Link>
          );
        })}

        {/* Menu Drawer Opener */}
        <button
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center flex-1 py-1.5 px-1 rounded-xl text-slate-400 hover:text-slate-200 active:scale-95 transition-all duration-200 cursor-pointer"
          title="Open full menu"
          aria-label="Open full menu"
        >
          <div className="flex items-center justify-center w-9 h-7 rounded-lg">
            <Menu size={20} className="text-slate-400" />
          </div>
          <span className="text-[10px] tracking-tight mt-0.5 leading-none">Menu</span>
        </button>
      </div>
    </nav>
  );
}
