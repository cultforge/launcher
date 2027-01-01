/** Every file CultForge hosts, for guilds and the platform. Changes need a live step-up. */
import { StorageFiles } from "@/components/ui/StorageFiles";
import { PageBody, PageHeader } from "@/components/adminkit/shell";
import { platformStorage } from "@/stores/storage";

export function StorageSection() {
  return (
    <>
      <PageHeader title="Storage" desc="Files on storage-cultforge.github.io. Guild mods wait here for review; what you upload belongs to the platform." />
      <PageBody>
        <StorageFiles api={platformStorage} />
      </PageBody>
    </>
  );
}
