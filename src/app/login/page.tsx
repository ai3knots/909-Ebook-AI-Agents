import { getBrand } from '@/lib/brands';
import { getActiveBrand } from '@/lib/activeBrand';
import LoginForm, { type LoginBranding } from './LoginForm';

/** Sign-in page in the look of the workspace brand (logo, colours, name). */
export default async function LoginPage() {
  const brand = getBrand(await getActiveBrand());
  const branding: LoginBranding = {
    displayName: brand.company.displayName,
    logoUrl: brand.company.logoUrl,
    pageBg: brand.colors.dark,
    cardBg: `color-mix(in srgb, ${brand.colors.darkBorder} 40%, ${brand.colors.dark})`,
    border: brand.colors.darkBorder,
    inputBg: brand.colors.dark,
  };
  return <LoginForm branding={branding} />;
}
