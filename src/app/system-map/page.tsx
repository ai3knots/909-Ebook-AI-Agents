import { Metadata } from 'next';
import SystemMapClient from './SystemMapClient';

export const metadata: Metadata = {
  title: 'System Map & API Directory | 3Knots AI Engine',
  description: 'Complete architecture registry of UI Views, Server-Side APIs, Webhooks, and Action Modules.',
};

export default function SystemMapPage() {
  return <SystemMapClient />;
}
