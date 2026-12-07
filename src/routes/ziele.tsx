import { createFileRoute } from "@tanstack/react-router";

import {
  ZIELE_REITER,
  ZielePage,
  type ZieleReiter,
} from "@/features/ziele/ZielePage";

type ZieleSearch = { tab?: ZieleReiter; jahr?: number };

export const Route = createFileRoute("/ziele")({
  validateSearch: (search: Record<string, unknown>): ZieleSearch => {
    const jahr = Number(search.jahr);
    return {
      tab: ZIELE_REITER.find((r) => r === search.tab),
      jahr:
        Number.isInteger(jahr) && jahr > 2000 && jahr < 2100 ? jahr : undefined,
    };
  },
  head: () => ({ meta: [{ title: "Ziele & OKR — Grenz & Co." }] }),
  component: function ZieleRoute() {
    const { tab, jahr } = Route.useSearch();
    return (
      <ZielePage
        reiter={tab ?? "okr"}
        okrJahr={jahr ?? new Date().getFullYear() + 1}
      />
    );
  },
});
