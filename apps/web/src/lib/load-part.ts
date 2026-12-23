import { toast } from "sonner";

/** A tab that was open while the site was updated asks for files that are gone. */
function suggestReload() {
  toast.error("A part of this page could not be loaded", {
    // One message, however often it fails, and until it is answered.
    id: "part-not-loaded",
    duration: Infinity,
    description: "The site may have been updated. Reload the page to go on.",
    action: { label: "Reload", onClick: () => window.location.reload() },
  });
}

/** Loads a part of the site that a visitor asks for. If that fails, it says so and gives nothing. */
export async function loadPart<T>(
  load: () => Promise<T>,
  onFailure = suggestReload,
): Promise<T | undefined> {
  try {
    return await load();
  } catch {
    onFailure();
    return undefined;
  }
}
