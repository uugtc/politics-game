import { useEffect, useState } from "react";
import type { PlayerView, SlotId, TimelineEntry } from "@politics/protocol";
export type NoticeTarget = "investigation" | "survey" | "timeline";
export interface CampaignNotice { id: string; entry: TimelineEntry; target: NoticeTarget; districtId?: string; slotId?: SlotId }
export function useCampaignNotices(view: PlayerView) {
  const storageKey = `campaign-read:${view.matchId}:${view.candidateId}`;
  const [read, setRead] = useState<string[]>(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]"); return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === "string") : []; }
    catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(read)); } catch { /* Private browsing can disable storage. */ } }, [storageKey, read]);
  let pollIndex = 0;
  const notices: CampaignNotice[] = [
    ...view.self.notifications.flatMap((entry, index): CampaignNotice[] => {
      if (!["poll", "investigate", "funds"].includes(entry.kind)) return [];
      const districtId = entry.kind === "poll" ? view.self.polls[pollIndex++]?.districtId : undefined;
      return [{ id: `private:${index}`, entry, target: entry.kind === "investigate" ? "investigation" : entry.kind === "poll" ? "survey" : "timeline", ...(districtId ? { districtId } : {}), ...(entry.details?.slotId ? { slotId: entry.details.slotId } : {}) }];
    }),
    ...view.timeline.flatMap((entry, index): CampaignNotice[] => ["exposure", "news", "news-medium"].includes(entry.kind) ? [{ id: `public:${index}`, entry, target: "timeline" }] : []),
  ].sort((a,b) => b.entry.at - a.entry.at);
  const unread = notices.filter(n => !read.includes(n.id));
  const mark = (items: CampaignNotice[]) => setRead(previous => [...new Set([...previous, ...items.map(n => n.id)])]);
  return { notices, unread, mark };
}
