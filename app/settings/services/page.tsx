import { SettingsList } from "@/components/settings/SettingsList";

// The services a lead can be for (its Service dropdown), managed like the lead sources.
export default function Page() {
  return <SettingsList tab={3} endpoint="/settings/services" modalTitle="Add New Service" fieldLabel="New Service Name" editTitle="Edit Service" editLabel="Service Name" noun="Service" />;
}
