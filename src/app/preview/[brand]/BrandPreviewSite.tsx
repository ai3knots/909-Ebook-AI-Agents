import Script from 'next/script';
import type { BrandConfig } from '@/lib/brands';

const SERVICES = [
  { icon: '📖', title: 'Book Publishing', text: 'Editing, formatting, ISBN and barcode, and distribution to major retail platforms.' },
  { icon: '✍️', title: 'Ghostwriting', text: 'From an idea or a few pages to a finished, publish-ready manuscript.' },
  { icon: '📣', title: 'Book Marketing', text: 'Campaigns that put your book in front of the right readers.' },
];

/**
 * A stand-in brand website with the live chat widget embedded exactly as a real site would
 * (`<script src="/widget.js" data-brand="...">`), for testing each brand's chat end to end.
 */
export default function BrandPreviewSite({ brand, origin }: { brand: BrandConfig; origin: string }) {
  const { company, colors } = brand;
  const snippet = `<!-- ${company.legalName} Live Chat Widget -->\n<script src="${origin}/widget.js" data-brand="${brand.key}" async></script>`;

  return (
    <div className="min-h-screen w-full flex flex-col" style={{ background: colors.dark, color: colors.onDark }}>
      <header
        className="w-full max-w-6xl mx-auto flex items-center justify-between px-6 py-6 border-b"
        style={{ borderColor: colors.darkBorder }}
      >
        <div className="flex items-center gap-3">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm"
            style={{ background: colors.primary, color: colors.onPrimary }}
          >
            {company.badge}
          </span>
          <span className="font-semibold">{company.displayName}</span>
        </div>
        <span
          className="text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full"
          style={{ background: colors.primary, color: colors.onPrimary }}
        >
          Preview · {brand.chat.mode === 'lead_only' ? 'Lead capture chat' : 'Call-first chat'}
        </span>
      </header>

      <main className="w-full max-w-6xl mx-auto px-6 py-16 flex-1">
        <p className="text-sm font-semibold mb-4" style={{ color: colors.onDarkMuted }}>
          {company.tagline}
        </p>
        <h1 className="text-4xl md:text-5xl font-bold max-w-3xl leading-tight">
          Turn your manuscript into a <span style={{ color: colors.primary === colors.dark ? colors.onDark : colors.primary }}>published book</span>
        </h1>
        <p className="mt-6 max-w-2xl text-lg" style={{ color: colors.onDarkMuted }}>
          {company.blurb}
        </p>

        <div className="grid md:grid-cols-3 gap-5 mt-12">
          {SERVICES.map((service) => (
            <div
              key={service.title}
              className="rounded-2xl p-6 border"
              style={{ borderColor: colors.darkBorder, background: 'rgba(255,255,255,0.03)' }}
            >
              <div className="text-2xl mb-3">{service.icon}</div>
              <h3 className="font-semibold mb-2">{service.title}</h3>
              <p className="text-sm" style={{ color: colors.onDarkMuted }}>{service.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 rounded-2xl border p-5" style={{ borderColor: colors.darkBorder }}>
          <p className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: colors.onDarkMuted }}>
            Embed code for {company.websiteLabel}
          </p>
          <pre className="text-xs overflow-x-auto whitespace-pre-wrap" style={{ color: colors.onDark }}>
            <code>{snippet}</code>
          </pre>
        </div>
      </main>

      <footer className="w-full text-center text-xs py-6 border-t" style={{ borderColor: colors.darkBorder, color: colors.onDarkMuted }}>
        {company.legalName} • {company.address} • {company.phone}
      </footer>

      <Script src="/widget.js" data-brand={brand.key} strategy="afterInteractive" />
    </div>
  );
}
