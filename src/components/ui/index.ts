/**
 * Generic UI primitive components barrel
 */
export { default as Button } from '@/components/ui/Button';
export type { ButtonProps, ButtonVariant, ButtonSize } from '@/components/ui/Button';

export { default as Modal } from '@/components/ui/Modal';
export type { ModalProps, ModalSize } from '@/components/ui/Modal';

export { default as Badge, StatusBadge, ChannelBadge, PpcOriginBadge } from '@/components/ui/Badge';
export type { BadgeProps, BadgeTone } from '@/components/ui/Badge';

export { default as Card, StatCard } from '@/components/ui/Card';
export type { CardProps, StatCardProps, StatCardTone } from '@/components/ui/Card';

export { default as SearchInput } from '@/components/ui/SearchInput';
export type { SearchInputProps } from '@/components/ui/SearchInput';

export { default as EmptyState } from '@/components/ui/EmptyState';
export type { EmptyStateProps } from '@/components/ui/EmptyState';

export { default as Avatar } from '@/components/ui/Avatar';
export type { AvatarProps, AvatarSize } from '@/components/ui/Avatar';

export { default as PaginationBar } from '@/components/ui/PaginationBar';
export type { PaginationBarProps } from '@/components/ui/PaginationBar';

// Existing shared UI controls
export { default as ConfirmModal } from '@/components/ConfirmModal';
export { default as AgentSwitcher } from '@/components/AgentSwitcher';
export { default as PhoneNumberSelector } from '@/components/PhoneNumberSelector';
export { default as CleanDbClientButton } from '@/components/CleanDbClientButton';
