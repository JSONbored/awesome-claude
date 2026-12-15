import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  categoryLabel,
  parseTrendingFeed,
  parseRecentUpdatesFeed,
  trendingFeedUrl,
  recentUpdatesFeedUrl,
  resolveConfiguredFeedUrl,
} from "../feed";
import { categoryIcon } from "../raycast-ui";

async function discover(url: string, recent: boolean) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Could not load discovery");
  const parse = recent ? parseRecentUpdatesFeed : parseTrendingFeed;
  return parse(await response.text())
    .entries.filter((e) => e.title && e.updateKind !== "removed")
    .slice(0, 9);
}

export default function Discover() {
  const prefs = getPreferenceValues<Preferences.Widgets.Discover>();
  const recent = prefs.source === "recent";
  const url = (recent ? recentUpdatesFeedUrl : trendingFeedUrl)(
    resolveConfiguredFeedUrl(prefs),
    9,
  );
  const { data, isLoading, error, revalidate } = useCachedPromise(
    discover,
    [url, recent],
    { onError: () => undefined },
  );
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title={recent ? "Show Recent Updates" : "Show Trending Resources"}
            icon={Icon.List}
            onAction={() =>
              launchCommand({
                name: recent ? "recent-updates" : "trending",
                type: LaunchType.UserInitiated,
              })
            }
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    >
      {data?.length ? (
        data.map((entry) => (
          <Widget.List.Item
            id={entry.key}
            key={entry.key}
            title={entry.title}
            subtitle={categoryLabel(entry.category)}
            icon={categoryIcon(entry.category)}
            actions={
              <ActionPanel>
                <Action
                  title="Show in HeyClaude"
                  icon={Icon.MagnifyingGlass}
                  onAction={() =>
                    launchCommand({
                      name: "search",
                      type: LaunchType.UserInitiated,
                      context: { key: entry.category + ":" + entry.slug },
                    })
                  }
                />
              </ActionPanel>
            }
          />
        ))
      ) : (
        <Widget.EmptyState
          title={error ? "Discovery unavailable" : "No resources yet"}
          subtitle="Open HeyClaude to browse"
        />
      )}
    </Widget.List>
  );
}
