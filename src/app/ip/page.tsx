import { getIpWhitelistStateAction } from "@/actions/ipWhitelist.actions";
import IpWhitelistClient from "./IpWhitelistClient";

export const dynamic = "force-dynamic";

export default async function IpWhitelistPage() {
  const initialState = await getIpWhitelistStateAction();
  return <IpWhitelistClient initialState={initialState} />;
}

