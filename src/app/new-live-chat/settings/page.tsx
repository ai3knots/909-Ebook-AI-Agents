import React from "react";
import { getNewLiveChatRuntimeConfig } from "@/actions/newLiveChatHub.actions";
import LiveChatSettingsClient from "./LiveChatSettingsClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Live Chat Configuration & Settings | Studio CRM",
  description: "Configure Live Chat AI Model, Natural Typing Delays, Inactivity Timers, and ElevenLabs Telephony.",
};

export default async function NewLiveChatSettingsPage() {
  const config = await getNewLiveChatRuntimeConfig();

  return <LiveChatSettingsClient initialConfig={config} />;
}

