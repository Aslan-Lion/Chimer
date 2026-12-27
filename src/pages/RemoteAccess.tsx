import { NetworkingSettingsCard } from "../components/networking/NetworkingSettingsCard";
import { DeviceManagerCard } from "../components/networking/DeviceManagerCard";

/**
 * Remote Access: the host's local-networking destination.
 *
 * This page holds the whole Milestone 6 surface — the local server, the pairing
 * code, and the paired-device list. It was moved out of Settings so the remote
 * workflow has a home of its own in the sidebar, matching the remote controller
 * a paired phone sees. The cards are unchanged; the host remains authoritative
 * for every value they render.
 */
export default function RemoteAccessPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <NetworkingSettingsCard />
      <DeviceManagerCard />
    </div>
  );
}
